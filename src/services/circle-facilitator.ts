// MODULAR: Circle Facilitator Service client for x402 exact payments.
// CLEAN: this service owns Circle authentication, seller-proof signing, and
//        /settle transport. Routes stay responsible for HTTP semantics;
//        x402-v2.ts stays responsible for protocol validation.

import { createHash, randomBytes } from 'node:crypto';
import { keccak256, toBytes, verifyTypedData } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  networkChainId,
  type X402PaymentPayload,
  type X402PaymentRequirements,
  type X402ResourceInfo,
} from '../lib/x402-v2';
import { log } from '../lib/logger';

export const DEFAULT_CIRCLE_FACILITATOR_BASE_URL = 'https://api.circle.com';
// Deterministic development identity derived in-process rather than reusing a
// public Hardhat key. It is for mock settlement only and must never be treated
// as a production treasury key.
export const X402_MOCK_SELLER_PRIVATE_KEY =
  `0x${createHash('sha256').update('versions-x402-mock-seller-v1').digest('hex')}` as `0x${string}`;
export const X402_MOCK_PAY_TO = privateKeyToAccount(X402_MOCK_SELLER_PRIVATE_KEY).address;

export interface CircleFacilitatorConfig {
  network: string;
  asset: `0x${string}`;
  payTo?: string | null;
  sellerPrivateKey?: string | null;
  circleApiKey?: string | null;
  facilitatorBaseUrl?: string;
  requestTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  mock?: boolean;
}

export interface CircleFacilitatorStatus {
  configured: boolean;
  authMode: 'circle-api-key' | 'keyless-trial' | 'mock' | 'unconfigured';
  network: string;
  asset: string;
  payTo: string | null;
  facilitatorBaseUrl: string;
  reason: string | null;
}

export interface CircleSettleOutcome {
  success?: boolean;
  payer?: string;
  transaction?: string;
  network?: string;
  amount?: string;
  errorReason?: string;
  errorMessage?: string;
  extensions?: Record<string, unknown>;
  [key: string]: unknown;
}

export type CircleSettleResult =
  | { ok: true; outcome: CircleSettleOutcome; paymentId: string }
  | {
      ok: false;
      code: 'NOT_CONFIGURED' | 'FACILITATOR_HTTP_ERROR' | 'FACILITATOR_UNREACHABLE' | 'SETTLEMENT_NOT_SUCCESSFUL';
      message: string;
      paymentId: string;
      outcome?: CircleSettleOutcome;
      httpStatus?: number;
    };

function normalizePrivateKey(raw: string | null | undefined): `0x${string}` | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  return (trimmed.startsWith('0x') ? trimmed : `0x${trimmed}`) as `0x${string}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function baseUrlWithoutSlash(raw: string | undefined): string {
  return (raw || DEFAULT_CIRCLE_FACILITATOR_BASE_URL).replace(/\/+$/, '');
}

export function createCircleFacilitatorService(config: CircleFacilitatorConfig) {
  const facilitatorBaseUrl = baseUrlWithoutSlash(config.facilitatorBaseUrl);
  const fetchImpl = config.fetchImpl ?? fetch;
  const timeoutMs = config.requestTimeoutMs ?? 12_000;
  const sellerKey = normalizePrivateKey(config.sellerPrivateKey) ?? (config.mock ? X402_MOCK_SELLER_PRIVATE_KEY : null);
  const effectivePayTo = config.payTo ?? (config.mock ? X402_MOCK_PAY_TO : null);
  const chainId = networkChainId(config.network);

  function status(): CircleFacilitatorStatus {
    if (!effectivePayTo) {
      return {
        configured: false,
        authMode: 'unconfigured',
        network: config.network,
        asset: config.asset,
        payTo: null,
        facilitatorBaseUrl,
        reason: 'X402 payTo is not configured',
      };
    }
    if (!sellerKey) {
      return {
        configured: false,
        authMode: 'unconfigured',
        network: config.network,
        asset: config.asset,
        payTo: effectivePayTo,
        facilitatorBaseUrl,
        reason: 'seller private key is not configured',
      };
    }
    if (!chainId) {
      return {
        configured: false,
        authMode: 'unconfigured',
        network: config.network,
        asset: config.asset,
        payTo: effectivePayTo,
        facilitatorBaseUrl,
        reason: 'network must be an eip155 CAIP-2 identifier',
      };
    }
    const account = privateKeyToAccount(sellerKey);
    if (account.address.toLowerCase() !== effectivePayTo.toLowerCase()) {
      return {
        configured: false,
        authMode: 'unconfigured',
        network: config.network,
        asset: config.asset,
        payTo: effectivePayTo,
        facilitatorBaseUrl,
        reason: 'seller private key does not control payTo',
      };
    }
    return {
      configured: true,
      authMode: config.mock ? 'mock' : config.circleApiKey ? 'circle-api-key' : 'keyless-trial',
      network: config.network,
      asset: config.asset,
      payTo: effectivePayTo,
      facilitatorBaseUrl,
      reason: null,
    };
  }

  /**
   * Circle keyless seller proof. Every proof gets a fresh random nonce while
   * bodyHash binds the proof to the exact facilitator request bytes. Payment
   * retry idempotency is carried by the x402 payment-identifier extension,
   * not by reusing seller-proof nonces.
   */
  async function buildSellerProof(args: {
    purpose: 'verify' | 'settle' | 'status';
    method: 'GET' | 'POST';
    body: string;
    payTo: string;
  }): Promise<string> {
    if (!sellerKey || !chainId) throw new Error('Circle seller proof is not configured');
    const account = privateKeyToAccount(sellerKey);
    const bodyHash = keccak256(toBytes(args.body));
    const nonce = `0x${randomBytes(32).toString('hex')}` as `0x${string}`;
    const issuedAt = Math.floor(Date.now() / 1000);
    const expiresAt = issuedAt + 300;
    const signature = await account.signTypedData({
      domain: {
        name: 'Circle Facilitator Seller Request',
        version: '1',
        chainId,
      },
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
        purpose: args.purpose,
        method: args.method,
        bodyHash,
        network: config.network,
        payTo: args.payTo as `0x${string}`,
        nonce,
        issuedAt: BigInt(issuedAt),
        expiresAt: BigInt(expiresAt),
      },
    });
    const envelope = {
      version: 1,
      signature,
      network: config.network,
      payTo: args.payTo,
      nonce,
      issuedAt,
      expiresAt,
    };
    return Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64url');
  }

  async function verifyExactAuthorizationSignature(payload: X402PaymentPayload): Promise<boolean> {
    if (!chainId) return false;
    const authorization = payload.payload.authorization;
    try {
      return await verifyTypedData({
        address: authorization.from as `0x${string}`,
        domain: {
          name: 'USDC',
          version: '2',
          chainId,
          verifyingContract: payload.accepted.asset as `0x${string}`,
        },
        types: {
          TransferWithAuthorization: [
            { name: 'from', type: 'address' },
            { name: 'to', type: 'address' },
            { name: 'value', type: 'uint256' },
            { name: 'validAfter', type: 'uint256' },
            { name: 'validBefore', type: 'uint256' },
            { name: 'nonce', type: 'bytes32' },
          ],
        },
        primaryType: 'TransferWithAuthorization',
        message: {
          from: authorization.from as `0x${string}`,
          to: authorization.to as `0x${string}`,
          value: BigInt(authorization.value),
          validAfter: BigInt(authorization.validAfter),
          validBefore: BigInt(authorization.validBefore),
          nonce: authorization.nonce as `0x${string}`,
        },
        signature: payload.payload.signature as `0x${string}`,
      });
    } catch {
      return false;
    }
  }

  async function settleExact(args: {
    paymentId: string;
    payload: X402PaymentPayload;
    requirements: X402PaymentRequirements;
    resource: X402ResourceInfo;
  }): Promise<CircleSettleResult> {
    const current = status();
    if (!current.configured || !current.payTo) {
      return {
        ok: false,
        code: 'NOT_CONFIGURED',
        message: current.reason ?? 'Circle Facilitator is not configured',
        paymentId: args.paymentId,
      };
    }

    if (config.mock) {
      const signatureValid = await verifyExactAuthorizationSignature(args.payload);
      if (!signatureValid) {
        return {
          ok: false,
          code: 'SETTLEMENT_NOT_SUCCESSFUL',
          message: 'mock x402 payment signature is invalid',
          paymentId: args.paymentId,
          outcome: {
            success: false,
            errorReason: 'invalid_exact_evm_payload_signature',
            transaction: '',
            network: args.requirements.network,
            payer: args.payload.payload.authorization.from,
          },
        };
      }
      return {
        ok: true,
        paymentId: args.paymentId,
        outcome: {
          success: true,
          transaction: keccak256(toBytes(`mock-x402:${args.paymentId}`)),
          network: args.requirements.network,
          payer: args.payload.payload.authorization.from,
          amount: args.requirements.amount,
          extensions: { mock: { mode: true, settlement: 'simulated-no-chain-transfer' } },
        },
      };
    }

    const existingExtensions = isRecord(args.payload.extensions) ? args.payload.extensions : {};
    const paymentPayload = {
      ...args.payload,
      resource: args.resource,
      extensions: {
        ...existingExtensions,
        'payment-identifier': {
          info: { required: true, id: args.paymentId },
        },
      },
    };
    const requestBody = {
      x402Version: 2,
      paymentPayload,
      paymentRequirements: args.requirements,
    };
    const body = JSON.stringify(requestBody);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (config.circleApiKey) {
      headers.Authorization = `Bearer ${config.circleApiKey}`;
    } else {
      headers['Facilitator-Seller-Proof'] = await buildSellerProof({
        purpose: 'settle',
        method: 'POST',
        body,
        payTo: current.payTo,
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(`${facilitatorBaseUrl}/v1/facilitator/x402/settle`, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      });
    } catch (err) {
      return {
        ok: false,
        code: 'FACILITATOR_UNREACHABLE',
        message: `Circle Facilitator could not be reached: ${(err as Error).message}`,
        paymentId: args.paymentId,
      };
    } finally {
      clearTimeout(timer);
    }

    let outcome: CircleSettleOutcome | null = null;
    try {
      outcome = (await response.json()) as CircleSettleOutcome;
    } catch {
      outcome = null;
    }
    if (!response.ok) {
      const responseMessage = typeof outcome?.message === 'string' ? outcome.message : undefined;
      log.warn('circle facilitator settle rejected', {
        status: response.status,
        paymentId: args.paymentId,
        errorReason: outcome?.errorReason ?? null,
      });
      return {
        ok: false,
        code: 'FACILITATOR_HTTP_ERROR',
        message:
          outcome?.errorMessage ??
          responseMessage ??
          outcome?.errorReason ??
          `Circle Facilitator rejected settlement (${response.status})`,
        paymentId: args.paymentId,
        outcome: outcome ?? undefined,
        httpStatus: response.status,
      };
    }
    if (!outcome?.success) {
      const pending = outcome?.errorReason === 'settlement_pending';
      return {
        ok: false,
        code: 'SETTLEMENT_NOT_SUCCESSFUL',
        message:
          outcome?.errorMessage ??
          (pending
            ? 'Circle Facilitator accepted the payment but settlement is still pending; retry the same signed payment.'
            : outcome?.errorReason ?? 'Circle Facilitator did not settle the payment'),
        paymentId: args.paymentId,
        outcome: outcome ?? undefined,
      };
    }
    return { ok: true, outcome, paymentId: args.paymentId };
  }

  return {
    status,
    buildSellerProof,
    settleExact,
  };
}

export type CircleFacilitatorService = ReturnType<typeof createCircleFacilitatorService>;
