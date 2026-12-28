// Route-level x402 payment test. This locks the money boundary end to end:
// 402 discovery → buyer-signed exact authorization → mock Circle settlement →
// paid score → idempotent same-input retry → rejection of cross-input reuse.

import type { NextRequest } from 'next/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

process.env.X402_NETWORK = 'eip155:5042002';
process.env.X402_USDC_CONTRACT = '0x3600000000000000000000000000000000000000';
process.env.X402_PLACEMENT_SCORE_PRICE_MICRO_USDC = '50000';
process.env.X402_PUBLIC_BASE_URL = 'https://versions.persidian.com';
delete process.env.ARC_RPC_URL;
delete process.env.PLATFORM_WALLET;
delete process.env.PLATFORM_WALLET_PRIVATE_KEY;
delete process.env.X402_PAY_TO;
delete process.env.X402_SELLER_PRIVATE_KEY;
delete process.env.CIRCLE_API_KEY;

const { getTestDb: _getTestDb, initTestDb: _initTestDb, resetTestDb: _resetTestDb } = await import('../helpers/db');
const { vi: _vi } = await import('vitest');
_vi.mock('@/lib/db', () => ({
  get db() { return _getTestDb(); },
}));

const { POST } = await import('../../src/app/api/v1/x402/placement-score/route');
const { services } = await import('../../src/lib/services');
const { createListingsService } = await import('../../src/services/listings');
const { AGREEMENT_VERSION } = await import('../../src/lib/agreement');
const { x402PaymentClaims } = await import('../../src/lib/schema');
const { signExactPayment, encodePaymentHeader, decodeHeader } = await import('../helpers/x402');
const { X402_MOCK_PAY_TO } = await import('../../src/services/circle-facilitator');
type X402PaymentRequired = import('../../src/lib/x402-v2').X402PaymentRequired;
type X402SettlementResponse = import('../../src/lib/x402-v2').X402SettlementResponse;

const SUPPLIER = `0x${'a'.repeat(40)}`;
const ENDPOINT = 'http://localhost/api/v1/x402/placement-score';

beforeAll(async () => {
  await _initTestDb();
});

beforeEach(async () => {
  await _resetTestDb();
});

afterEach(() => {
  _vi.restoreAllMocks();
});

function request(body: unknown, paymentHeader?: string): NextRequest {
  return new Request(ENDPOINT, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(paymentHeader ? { 'PAYMENT-SIGNATURE': paymentHeader } : {}),
    },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

async function seedCoffeeListing() {
  const res = await createListingsService().create({
    supplierWallet: SUPPLIER,
    kind: 'placement',
    title: 'Cold Brew Kit',
    supplierName: 'Cold Brew Co',
    summary: 'Coffee objects for lo-fi night-drive videos.',
    tags: ['coffee', 'focus', 'night-drive'],
    images: ['ipfs://creative-1'],
    tier: 'paid',
    pricing: { model: 'cpm', cpmUsdc: '4.5' },
    agreementVersion: AGREEMENT_VERSION,
  });
  if (!res.ok) throw new Error(`listing seed failed: ${res.code}`);
}

async function claims() {
  return _getTestDb().select().from(x402PaymentClaims);
}

describe('POST /api/v1/x402/placement-score', () => {
  it('discovers price, settles one exact mock payment, serves an idempotent retry, and rejects cross-input reuse', async () => {
    await seedCoffeeListing();
    const input = {
      query: 'coffee focus route-case',
      limit: 3,
      targetImpressions: 10_000,
      budgetUsdc: '50',
    };

    const unpaid = await POST(request(input));
    expect(unpaid.status).toBe(402);
    expect(unpaid.headers.get('payment-required')).toBeTruthy();
    expect(unpaid.headers.get('access-control-expose-headers')).toContain('PAYMENT-REQUIRED');
    const unpaidBody = await unpaid.json();
    expect(unpaidBody.error.code).toBe('PAYMENT_REQUIRED');
    const required = decodeHeader<X402PaymentRequired>(unpaid.headers.get('payment-required'));
    expect(required.resource.url).toBe('https://versions.persidian.com/api/v1/x402/placement-score');
    expect(required.accepts[0]).toMatchObject({
      scheme: 'exact',
      network: 'eip155:5042002',
      amount: '50000',
      payTo: X402_MOCK_PAY_TO,
      maxTimeoutSeconds: 300,
    });

    const paymentPayload = await signExactPayment({
      requirements: required.accepts[0],
      resource: required.resource,
    });
    const paid = await POST(request(input, encodePaymentHeader(paymentPayload)));
    expect(paid.status).toBe(200);
    const settlementHeader = decodeHeader<X402SettlementResponse>(paid.headers.get('payment-response'));
    expect(settlementHeader.success).toBe(true);
    expect(settlementHeader.transaction).toMatch(/^0x[0-9a-f]{64}$/);
    const paidBody = await paid.json();
    expect(paidBody.success).toBe(true);
    expect(paidBody.data.payment).toMatchObject({
      scheme: 'exact',
      network: 'eip155:5042002',
      amount_micro_usdc: '50000',
      amount_usdc: '0.05',
    });
    expect(paidBody.data.recommendations[0]).toMatchObject({
      title: 'Cold Brew Kit',
      action: { type: 'reserve_paid_slot', endpoint: '/api/v1/slots' },
    });
    expect(paidBody.data.recommendations[0].price.estimated_cost_usdc).toBe('45');

    const retry = await POST(request(input, encodePaymentHeader(paymentPayload)));
    expect(retry.status).toBe(200);
    const retryBody = await retry.json();
    expect(retryBody.data.payment.id).toBe(paidBody.data.payment.id);
    expect(retryBody.data.payment.transaction).toBe(paidBody.data.payment.transaction);
    expect(retryBody.data.generated_at).toBe(paidBody.data.generated_at);

    const reused = await POST(request({ ...input, limit: 2 }, encodePaymentHeader(paymentPayload)));
    expect(reused.status).toBe(402);
    const reusedBody = await reused.json();
    expect(reusedBody.error.code).toBe('X402_PAYMENT_REUSED');

    const rows = await claims();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: 'settled',
      network: 'eip155:5042002',
      amountMicroUsdc: '50000',
    });
    expect(rows[0].responseBody).toBeTruthy();
  });

  it('does not fulfill when the exact-payment signature is invalid', async () => {
    await seedCoffeeListing();
    const input = { query: 'coffee focus invalid-signature-case', limit: 3 };
    const unpaid = await POST(request(input));
    const required = decodeHeader<X402PaymentRequired>(unpaid.headers.get('payment-required'));
    const payload = await signExactPayment({ requirements: required.accepts[0], resource: required.resource });
    payload.payload.authorization.from = X402_MOCK_PAY_TO;

    const res = await POST(request(input, encodePaymentHeader(payload)));
    expect(res.status).toBe(402);
    const body = await res.json();
    expect(body.error.code).toBe('X402_SETTLEMENT_FAILED');
    const settlement = decodeHeader<X402SettlementResponse>(res.headers.get('payment-response'));
    expect(settlement.success).toBe(false);
    expect(settlement.errorReason).toBe('invalid_exact_evm_payload_signature');
    const rows = await claims();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('failed');
  });


  it('does not fulfill a pending settlement, then serves the same signed payment when Circle completes it', async () => {
    await seedCoffeeListing();
    const input = { query: 'coffee focus pending-settlement-case', limit: 3 };
    const unpaid = await POST(request(input));
    const required = decodeHeader<X402PaymentRequired>(unpaid.headers.get('payment-required'));
    const paymentPayload = await signExactPayment({ requirements: required.accepts[0], resource: required.resource });
    const payer = paymentPayload.payload.authorization.from;
    const service = services();
    let calls = 0;
    _vi.spyOn(service.circleFacilitator, 'settleExact').mockImplementation(async (args) => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: false,
          code: 'SETTLEMENT_NOT_SUCCESSFUL',
          message: 'Circle Facilitator accepted the payment but settlement is still pending; retry the same signed payment.',
          paymentId: args.paymentId,
          outcome: {
            success: false,
            errorReason: 'settlement_pending',
            transaction: '',
            network: args.requirements.network,
            payer,
            extensions: {
              'settlement-status': {
                status: 'pending',
                paymentId: 'circle-payment-pending-case',
                statusUrl: 'https://api.circle.com/v1/facilitator/x402/status/circle-payment-pending-case',
              },
            },
          },
        };
      }
      return {
        ok: true,
        paymentId: args.paymentId,
        outcome: {
          success: true,
          transaction: `0x${'cd'.repeat(32)}`,
          network: args.requirements.network,
          payer,
          amount: args.requirements.amount,
        },
      };
    });

    const pending = await POST(request(input, encodePaymentHeader(paymentPayload)));
    expect(pending.status).toBe(402);
    const pendingBody = await pending.json();
    expect(pendingBody.error.code).toBe('X402_SETTLEMENT_PENDING');
    expect(pendingBody.data).toBeUndefined();
    let rows = await claims();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('processing');
    expect(rows[0].facilitatorPaymentId).toBe('circle-payment-pending-case');
    expect(rows[0].responseBody).toBeNull();

    const completed = await POST(request(input, encodePaymentHeader(paymentPayload)));
    expect(completed.status).toBe(200);
    const completedBody = await completed.json();
    expect(completedBody.data.payment.transaction).toBe(`0x${'cd'.repeat(32)}`);
    rows = await claims();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('settled');
    expect(calls).toBe(2);
  });

  it('returns 502 and keeps the claim retryable when Circle itself is unreachable', async () => {
    await seedCoffeeListing();
    const input = { query: 'coffee focus facilitator-outage-case', limit: 3 };
    const unpaid = await POST(request(input));
    const required = decodeHeader<X402PaymentRequired>(unpaid.headers.get('payment-required'));
    const paymentPayload = await signExactPayment({ requirements: required.accepts[0], resource: required.resource });
    const service = services();
    _vi.spyOn(service.circleFacilitator, 'settleExact').mockResolvedValue({
      ok: false,
      code: 'FACILITATOR_UNREACHABLE',
      message: 'Circle Facilitator could not be reached: test outage',
      paymentId: 'x402ps_facilitator_outage',
    });

    const res = await POST(request(input, encodePaymentHeader(paymentPayload)));
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.error.code).toBe('X402_FACILITATOR_UNAVAILABLE');
    const rows = await claims();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('processing');
    expect(rows[0].errorReason).toBeNull();
  });

  it('validates the input before asking for payment', async () => {
    const res = await POST(request({ query: 'no' }));
    expect(res.status).toBe(400);
    expect(res.headers.get('payment-required')).toBeNull();
    const body = await res.json();
    expect(body.error.code).toBe('INVALID_PLACEMENT_SCORE_REQUEST');
  });
});
