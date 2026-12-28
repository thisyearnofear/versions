// MODULAR: x402 v2 wire helpers for Circle-facilitated exact payments.
// CLEAN: this module is pure protocol/data validation. It does not know
//        about Next.js, the database, Circle credentials, or marketplace
//        scoring. Those boundaries live in services/routes.

import { createHash } from 'node:crypto';
import { z } from 'zod';

export const X402_VERSION = 2 as const;
export const X402_EXACT_SCHEME = 'exact' as const;
export const X402_EIP3009_METHOD = 'eip3009' as const;

const Caip2NetworkSchema = z.string().regex(/^eip155:\d+$/, 'network must be a CAIP-2 eip155 identifier');
const AtomicAmountSchema = z.string().regex(/^\d+$/, 'amount must be an atomic-unit decimal string');
const EvmAddressLooseSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/, 'address must be a 0x-prefixed 20-byte hex string');
const Hex32Schema = z.string().regex(/^0x[0-9a-fA-F]{64}$/, 'nonce must be a 0x-prefixed 32-byte hex string');
const SignatureSchema = z.string().regex(/^0x[0-9a-fA-F]+$/, 'signature must be hex');

export const X402ResourceInfoSchema = z.object({
  url: z.string().url(),
  description: z.string().optional(),
  mimeType: z.string().optional(),
  serviceName: z.string().optional(),
  tags: z.array(z.string()).optional(),
  iconUrl: z.string().url().optional(),
});
export type X402ResourceInfo = z.infer<typeof X402ResourceInfoSchema>;

export const X402PaymentRequirementsSchema = z.object({
  scheme: z.literal(X402_EXACT_SCHEME),
  network: Caip2NetworkSchema,
  amount: AtomicAmountSchema,
  asset: EvmAddressLooseSchema,
  payTo: EvmAddressLooseSchema,
  maxTimeoutSeconds: z.number().int().positive().max(3600),
  extra: z.record(z.string(), z.unknown()).optional(),
});
export type X402PaymentRequirements = z.infer<typeof X402PaymentRequirementsSchema>;

export const X402PaymentRequiredSchema = z.object({
  x402Version: z.literal(X402_VERSION),
  error: z.string().optional(),
  resource: X402ResourceInfoSchema,
  accepts: z.array(X402PaymentRequirementsSchema).min(1),
  extensions: z.record(z.string(), z.unknown()).optional(),
});
export type X402PaymentRequired = z.infer<typeof X402PaymentRequiredSchema>;

export const X402ExactAuthorizationSchema = z.object({
  from: EvmAddressLooseSchema,
  to: EvmAddressLooseSchema,
  value: AtomicAmountSchema,
  validAfter: AtomicAmountSchema,
  validBefore: AtomicAmountSchema,
  nonce: Hex32Schema,
});
export type X402ExactAuthorization = z.infer<typeof X402ExactAuthorizationSchema>;

export const X402PaymentPayloadSchema = z.object({
  x402Version: z.literal(X402_VERSION),
  resource: X402ResourceInfoSchema.optional(),
  accepted: X402PaymentRequirementsSchema,
  payload: z.object({
    signature: SignatureSchema,
    authorization: X402ExactAuthorizationSchema,
  }),
  extensions: z.record(z.string(), z.unknown()).optional(),
});
export type X402PaymentPayload = z.infer<typeof X402PaymentPayloadSchema>;

export interface X402SettlementResponse {
  success: boolean;
  transaction: string;
  network: string;
  payer?: string;
  errorReason?: string;
  errorMessage?: string;
  amount?: string;
  extensions?: Record<string, unknown>;
}

export function encodeX402Header(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64');
}

export function decodeX402Header(encoded: string | null): unknown | null {
  if (!encoded || !encoded.trim()) return null;
  try {
    return JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')) as unknown;
  } catch {
    return null;
  }
}

function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Canonical JSON for hashes: object keys are recursively sorted. */
export function stableJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableJsonStringify(item)).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableJsonStringify(record[key])}`)
    .join(',')}}`;
}

export function hashStableJson(value: unknown): string {
  return sha256Hex(stableJsonStringify(value));
}

export function buildPaymentRequired(args: {
  resource: X402ResourceInfo;
  requirements: X402PaymentRequirements;
  error?: string;
}): X402PaymentRequired {
  return {
    x402Version: X402_VERSION,
    error: args.error ?? 'PAYMENT-SIGNATURE header is required',
    resource: args.resource,
    accepts: [args.requirements],
    extensions: {},
  };
}

function sameAddress(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function acceptedMatchesRequirements(
  accepted: X402PaymentRequirements,
  requirements: X402PaymentRequirements,
): string | null {
  if (accepted.scheme !== requirements.scheme) return 'scheme does not match the payment requirements';
  if (accepted.network !== requirements.network) return 'network does not match the payment requirements';
  if (accepted.amount !== requirements.amount) return 'amount does not match the payment requirements';
  if (!sameAddress(accepted.asset, requirements.asset)) return 'asset does not match the payment requirements';
  if (!sameAddress(accepted.payTo, requirements.payTo)) return 'payTo does not match the payment requirements';
  if (accepted.maxTimeoutSeconds !== requirements.maxTimeoutSeconds) {
    return 'maxTimeoutSeconds does not match the payment requirements';
  }
  for (const key of ['name', 'version', 'assetTransferMethod'] as const) {
    if (accepted.extra?.[key] !== requirements.extra?.[key]) {
      return `${key} does not match the payment requirements`;
    }
  }
  if (accepted.extra?.assetTransferMethod !== X402_EIP3009_METHOD) {
    return 'only eip3009 exact payments are accepted';
  }
  return null;
}

export function validateExactPaymentPayload(args: {
  input: unknown;
  requirements: X402PaymentRequirements;
  resourceUrl: string;
}): { ok: true; payload: X402PaymentPayload } | { ok: false; message: string } {
  const parsed = X402PaymentPayloadSchema.safeParse(args.input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues.map((issue) => `${issue.path.join('.') || 'field'}: ${issue.message}`).join('; '),
    };
  }
  const payload = parsed.data;
  if (payload.resource && payload.resource.url !== args.resourceUrl) {
    return { ok: false, message: 'resource url does not match this endpoint' };
  }
  const mismatch = acceptedMatchesRequirements(payload.accepted, args.requirements);
  if (mismatch) return { ok: false, message: mismatch };
  const auth = payload.payload.authorization;
  if (!sameAddress(auth.to, args.requirements.payTo)) return { ok: false, message: 'authorization recipient is not payTo' };
  if (auth.value !== args.requirements.amount) return { ok: false, message: 'authorization value is not the required amount' };
  const now = BigInt(Math.floor(Date.now() / 1000));
  const validAfter = BigInt(auth.validAfter);
  const validBefore = BigInt(auth.validBefore);
  if (validAfter > now + 30n) {
    return { ok: false, message: 'authorization is not valid yet' };
  }
  if (validBefore <= now) {
    return { ok: false, message: 'authorization has expired' };
  }
  return { ok: true, payload };
}

/**
 * Deterministic facilitator idempotency key. It is safe to retry the same
 * signed authorization with this id; a fresh authorization deliberately gets a
 * fresh id. Charset/length satisfy Circle's payment-identifier rules.
 */
export function paymentIdentifierFor(payload: X402PaymentPayload): string {
  const auth = payload.payload.authorization;
  return `x402ps_${sha256Hex([
    payload.accepted.network,
    payload.accepted.asset.toLowerCase(),
    payload.accepted.payTo.toLowerCase(),
    payload.accepted.amount,
    auth.from.toLowerCase(),
    auth.nonce.toLowerCase(),
  ].join(':'))}`;
}

export function networkChainId(network: string): number | null {
  const match = /^eip155:(\d+)$/.exec(network);
  return match ? Number(match[1]) : null;
}
