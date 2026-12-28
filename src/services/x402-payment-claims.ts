// MODULAR: x402 resource-payment replay boundary.
// CLEAN: Circle Facilitator owns settlement idempotency; this service owns
//        resource-level replay semantics. A buyer may retry the same paid
//        request with the same authorization, but cannot reuse that payment
//        as a blanket key for different inputs.

import { eq } from 'drizzle-orm';
import { db } from '../lib/db';
import { x402PaymentClaims } from '../lib/schema';
import type { X402PaymentPayload } from '../lib/x402-v2';

export interface X402PaymentClaimInsert {
  paymentId: string;
  payload: X402PaymentPayload;
  resourceUrl: string;
  requestHash: string;
  payloadHash: string;
}

export type X402PaymentClaim =
  | { kind: 'new' }
  | {
      kind: 'retry';
      status: string;
      facilitatorTransaction: string | null;
      responseBody: unknown;
    }
  | { kind: 'conflict'; message: string };

export async function claimX402Payment(input: X402PaymentClaimInsert): Promise<X402PaymentClaim> {
  const auth = input.payload.payload.authorization;
  const values = {
    paymentId: input.paymentId,
    payerWallet: auth.from.toLowerCase(),
    resourceUrl: input.resourceUrl,
    requestHash: input.requestHash,
    payloadHash: input.payloadHash,
    authorizationNonce: auth.nonce.toLowerCase(),
    scheme: input.payload.accepted.scheme,
    network: input.payload.accepted.network,
    asset: input.payload.accepted.asset.toLowerCase(),
    payTo: input.payload.accepted.payTo.toLowerCase(),
    amountMicroUsdc: input.payload.accepted.amount,
    status: 'processing',
  };
  const inserted = await db
    .insert(x402PaymentClaims)
    .values(values)
    .onConflictDoNothing({ target: x402PaymentClaims.paymentId })
    .returning({ paymentId: x402PaymentClaims.paymentId });
  if (inserted.length > 0) return { kind: 'new' };

  const [existing] = await db
    .select()
    .from(x402PaymentClaims)
    .where(eq(x402PaymentClaims.paymentId, input.paymentId))
    .limit(1);
  if (!existing) {
    // Extremely unlikely, but treat it as a conflict rather than failing open:
    // the insert lost a race and the winner has not become visible yet.
    return { kind: 'conflict', message: 'payment claim is still being recorded; retry the same signed payload' };
  }
  if (
    existing.resourceUrl !== input.resourceUrl ||
    existing.requestHash !== input.requestHash ||
    existing.payloadHash !== input.payloadHash
  ) {
    return {
      kind: 'conflict',
      message: 'payment authorization was already claimed for a different request',
    };
  }
  return {
    kind: 'retry',
    status: existing.status,
    facilitatorTransaction: existing.facilitatorTransaction,
    responseBody: existing.responseBody,
  };
}

export async function markX402PaymentSettled(args: {
  paymentId: string;
  transaction: string | null;
  payer: string | null;
  statusUrl?: string | null;
  facilitatorPaymentId?: string | null;
  responseBody?: unknown;
}): Promise<void> {
  await db
    .update(x402PaymentClaims)
    .set({
      status: 'settled',
      facilitatorTransaction: args.transaction,
      payerWallet: args.payer?.toLowerCase() ?? undefined,
      facilitatorPaymentId: args.facilitatorPaymentId ?? null,
      facilitatorStatusUrl: args.statusUrl ?? null,
      responseBody: args.responseBody ?? null,
      errorReason: null,
      settledAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(x402PaymentClaims.paymentId, args.paymentId));
}

export async function markX402PaymentFailed(args: {
  paymentId: string;
  errorReason: string;
  statusUrl?: string | null;
  facilitatorPaymentId?: string | null;
}): Promise<void> {
  await db
    .update(x402PaymentClaims)
    .set({
      status: 'failed',
      facilitatorPaymentId: args.facilitatorPaymentId ?? null,
      facilitatorStatusUrl: args.statusUrl ?? null,
      errorReason: args.errorReason.slice(0, 500),
      updatedAt: new Date(),
    })
    .where(eq(x402PaymentClaims.paymentId, args.paymentId));
}

/** Store Circle's asynchronous reconciliation pointers without implying a
 * terminal outcome. Used when /settle returns settlement_pending. */
export async function recordX402PaymentReconciliation(args: {
  paymentId: string;
  facilitatorPaymentId?: string | null;
  statusUrl?: string | null;
}): Promise<void> {
  await db
    .update(x402PaymentClaims)
    .set({
      facilitatorPaymentId: args.facilitatorPaymentId ?? null,
      facilitatorStatusUrl: args.statusUrl ?? null,
      updatedAt: new Date(),
    })
    .where(eq(x402PaymentClaims.paymentId, args.paymentId));
}
