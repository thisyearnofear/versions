import { describe, expect, it } from 'vitest';
import {
  buildPaymentRequired,
  decodeX402Header,
  encodeX402Header,
  hashStableJson,
  paymentIdentifierFor,
  validateExactPaymentPayload,
  type X402PaymentRequirements,
  type X402ResourceInfo,
} from '@/lib/x402-v2';
import { signExactPayment } from '../helpers/x402';

const resource: X402ResourceInfo = {
  url: 'http://localhost/api/v1/x402/placement-score',
  description: 'test resource',
  mimeType: 'application/json',
};

const requirements: X402PaymentRequirements = {
  scheme: 'exact',
  network: 'eip155:5042002',
  amount: '50000',
  asset: '0x3600000000000000000000000000000000000000',
  payTo: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
  maxTimeoutSeconds: 300,
  extra: { name: 'USDC', version: '2', assetTransferMethod: 'eip3009' },
};

describe('x402 v2 protocol helpers', () => {
  it('round-trips payment-required headers as base64 JSON', () => {
    const required = buildPaymentRequired({ resource, requirements });
    const decoded = decodeX402Header(encodeX402Header(required)) as typeof required;
    expect(decoded.x402Version).toBe(2);
    expect(decoded.accepts[0]).toMatchObject({
      scheme: 'exact',
      network: 'eip155:5042002',
      amount: '50000',
    });
  });

  it('validates a correctly shaped exact payment payload', async () => {
    const payload = await signExactPayment({ requirements, resource });
    const result = validateExactPaymentPayload({ input: payload, requirements, resourceUrl: resource.url });
    expect(result.ok).toBe(true);
  });

  it('rejects a payment for the wrong amount before any settlement attempt', async () => {
    const payload = await signExactPayment({ requirements, resource });
    payload.accepted.amount = '1';
    payload.payload.authorization.value = '1';
    const result = validateExactPaymentPayload({ input: payload, requirements, resourceUrl: resource.url });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/amount/);
  });

  it('rejects expired authorizations before any settlement attempt', async () => {
    const payload = await signExactPayment({ requirements, resource, validForSeconds: -10 });
    const result = validateExactPaymentPayload({ input: payload, requirements, resourceUrl: resource.url });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/expired/);
  });

  it('derives a facilitator-safe deterministic payment identifier from the authorization', async () => {
    const first = await signExactPayment({ requirements, resource, nonce: `0x${'11'.repeat(32)}` });
    const second = await signExactPayment({ requirements, resource, nonce: `0x${'11'.repeat(32)}` });
    const other = await signExactPayment({ requirements, resource, nonce: `0x${'22'.repeat(32)}` });
    const id = paymentIdentifierFor(first);
    expect(id).toBe(paymentIdentifierFor(second));
    expect(id).not.toBe(paymentIdentifierFor(other));
    expect(id).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
  });

  it('hashes JSON objects independently of key insertion order', () => {
    expect(hashStableJson({ b: [2, { d: 4, c: 3 }], a: 1 })).toBe(hashStableJson({ a: 1, b: [2, { c: 3, d: 4 }] }));
  });
});
