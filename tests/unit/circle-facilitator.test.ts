import { describe, expect, it } from 'vitest';
import { keccak256, toBytes, verifyTypedData } from 'viem';
import {
  createCircleFacilitatorService,
  X402_MOCK_PAY_TO,
  X402_MOCK_SELLER_PRIVATE_KEY,
} from '@/services/circle-facilitator';
import type { X402PaymentRequirements, X402ResourceInfo } from '@/lib/x402-v2';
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
  payTo: X402_MOCK_PAY_TO,
  maxTimeoutSeconds: 300,
  extra: { name: 'USDC', version: '2', assetTransferMethod: 'eip3009' },
};

function facilitator(overrides: Partial<Parameters<typeof createCircleFacilitatorService>[0]> = {}) {
  return createCircleFacilitatorService({
    network: requirements.network,
    asset: requirements.asset as `0x${string}`,
    payTo: requirements.payTo,
    sellerPrivateKey: X402_MOCK_SELLER_PRIVATE_KEY,
    facilitatorBaseUrl: 'https://facilitator.example',
    ...overrides,
  });
}

describe('Circle Facilitator service', () => {
  it('settles a cryptographically valid exact authorization in deterministic mock mode', async () => {
    const service = facilitator({ mock: true });
    const payload = await signExactPayment({ requirements, resource });
    const result = await service.settleExact({ paymentId: 'x402ps_test_payment', payload, requirements, resource });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.outcome.success).toBe(true);
      expect(result.outcome.transaction).toMatch(/^0x[0-9a-f]{64}$/);
      expect(result.outcome.amount).toBe('50000');
    }
  });

  it('refuses a mock payment whose authorization signature does not match its payer', async () => {
    const service = facilitator({ mock: true });
    const payload = await signExactPayment({ requirements, resource });
    payload.payload.authorization.from = X402_MOCK_PAY_TO;
    const result = await service.settleExact({ paymentId: 'x402ps_bad_signature', payload, requirements, resource });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('SETTLEMENT_NOT_SUCCESSFUL');
      expect(result.outcome?.errorReason).toBe('invalid_exact_evm_payload_signature');
    }
  });

  it('posts the x402 settle body with a seller-scoped payment identifier and bearer auth', async () => {
    const calls: Array<{ url: string; init?: RequestInit; body: Record<string, unknown> }> = [];
    const fetchImpl: typeof fetch = async (url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      calls.push({ url: String(url), init, body });
      return new Response(JSON.stringify({
        success: true,
        payer: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
        transaction: `0x${'ab'.repeat(32)}`,
        network: requirements.network,
        amount: requirements.amount,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    const service = facilitator({ circleApiKey: 'circle-test-key', fetchImpl });
    const payload = await signExactPayment({ requirements, resource });
    const result = await service.settleExact({ paymentId: 'x402ps_fetch_shape', payload, requirements, resource });

    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://facilitator.example/v1/facilitator/x402/settle');
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer circle-test-key');
    expect(calls[0].body.x402Version).toBe(2);
    const paymentPayload = calls[0].body.paymentPayload as Record<string, unknown>;
    const extensions = paymentPayload.extensions as Record<string, unknown>;
    expect(extensions['payment-identifier']).toEqual({ info: { required: true, id: 'x402ps_fetch_shape' } });
    expect(calls[0].body.paymentRequirements).toMatchObject({
      scheme: 'exact',
      network: requirements.network,
      amount: requirements.amount,
    });
  });

  it('signs a verifiable keyless seller proof bound to the exact request body', async () => {
    const service = facilitator();
    const body = JSON.stringify({ test: 'body' });
    const encoded = await service.buildSellerProof({
      purpose: 'settle',
      method: 'POST',
      body,
      payTo: X402_MOCK_PAY_TO,
    });
    const envelope = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      signature: `0x${string}`;
      network: string;
      payTo: `0x${string}`;
      nonce: `0x${string}`;
      issuedAt: number;
      expiresAt: number;
    };
    expect(envelope.network).toBe(requirements.network);
    expect(envelope.payTo).toBe(X402_MOCK_PAY_TO);
    expect(envelope.expiresAt - envelope.issuedAt).toBe(300);
    const valid = await verifyTypedData({
      address: X402_MOCK_PAY_TO,
      domain: { name: 'Circle Facilitator Seller Request', version: '1', chainId: 5042002 },
      types: {
        SellerRequest: [
          { name: 'purpose', type: 'string' },
          { name: 'method', type: 'string' },
          { name: 'bodyHash', type: 'bytes32' },
          { name: 'network', type: 'string' },
          { name: 'payTo', type: 'address' },
          { name: 'nonce', type: 'bytes32' },
          { name: 'issuedAt', type: 'uint64' },
          { name: 'expiresAt', type: 'uint64' },
        ],
      },
      primaryType: 'SellerRequest',
      message: {
        purpose: 'settle',
        method: 'POST',
        bodyHash: keccak256(toBytes(body)),
        network: requirements.network,
        payTo: X402_MOCK_PAY_TO,
        nonce: envelope.nonce,
        issuedAt: BigInt(envelope.issuedAt),
        expiresAt: BigInt(envelope.expiresAt),
      },
      signature: envelope.signature,
    });
    expect(valid).toBe(true);
  });

  it('reports unconfigured when the seller key does not control payTo', () => {
    const service = createCircleFacilitatorService({
      network: requirements.network,
      asset: requirements.asset as `0x${string}`,
      payTo: `0x${'99'.repeat(20)}`,
      sellerPrivateKey: X402_MOCK_SELLER_PRIVATE_KEY,
    });
    const status = service.status();
    expect(status.configured).toBe(false);
    expect(status.reason).toMatch(/does not control payTo/);
  });
});
