// Independent proof verification for paid-placement evidence. This service
// treats the Walrus artifact as the claim and verifies hashes, cross-links,
// and Arc transaction success without trusting the marketplace UI copy.

import { createHash } from 'crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../lib/db';
import { morseEntries as morseEntriesTable, slotLegs as slotLegsTable, slots as slotsTable } from '../lib/schema';
import { requestJson } from '../lib/http';
import { fromMicroUsdc, toMicroUsdc } from './settlement';

export type ProofCheckStatus = 'pass' | 'fail' | 'pending' | 'skipped';

export interface ProofCheck {
  id: string;
  label: string;
  status: ProofCheckStatus;
  detail: string;
}

export interface ProofArtifactSummary {
  status: string;
  entry_id: string | null;
  revision_id: string | null;
  blob_id: string | null;
  blob_url: string | null;
  content_sha256: string | null;
  mock: boolean;
  network: string | null;
}

export interface SlotProofVerification {
  slot_id: string;
  listing_id: string;
  generated_at: string;
  overall_status: ProofCheckStatus;
  slot_status: string;
  receipt_type: string | null;
  checks: ProofCheck[];
  artifacts: {
    receipt: ProofArtifactSummary | null;
    listing: ProofArtifactSummary | null;
  };
  arc: {
    network: ArcEvidenceNetwork;
    payment_tx_hash: string | null;
    payment_mock: boolean;
    explorer_urls: string[];
  };
  facts?: {
    pricing_model: string;
    budget_usdc: string | null;
    flat_fee_usdc: string | null;
    cpm_usdc: string | null;
    spent_usdc: string;
    budget_remaining_usdc: string | null;
    completion_refund_usdc: string | null;
    completion_refund_tx_hash: string | null;
    impressions_delivered: number;
    clicks_delivered: number;
    settlement_legs: Array<{ recipient_role: string; amount_usdc: string; tx_hash: string | null }>;
  };
}


function remainingBudget(spent: string, budget: string | null): string | null {
  if (!budget) return null;
  const cap = toMicroUsdc(budget);
  const used = toMicroUsdc(spent);
  return fromMicroUsdc(cap > used ? cap - used : 0n);
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function check(id: string, label: string, status: ProofCheckStatus, detail: string): ProofCheck {
  return { id, label, status, detail };
}

function artifactSummary(row: typeof morseEntriesTable.$inferSelect | undefined): ProofArtifactSummary | null {
  if (!row) return null;
  return {
    status: row.status,
    entry_id: row.entryId,
    revision_id: row.revisionId,
    blob_id: row.blobId,
    blob_url: row.blobUrl,
    content_sha256: row.contentSha256,
    mock: row.mock,
    network: row.network,
  };
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

export type ArcEvidenceNetwork = 'mainnet' | 'testnet';

export function normalizeArcNetwork(raw: string | null | undefined): ArcEvidenceNetwork {
  return raw === 'mainnet' ? 'mainnet' : 'testnet';
}

const CANONICAL_ARC_RPC: Record<ArcEvidenceNetwork, string> = {
  mainnet: 'https://rpc.mainnet.arc.io',
  testnet: 'https://rpc.testnet.arc.io',
};

const FALLBACK_ARC_RPC: Record<ArcEvidenceNetwork, string[]> = {
  mainnet: [
    CANONICAL_ARC_RPC.mainnet,
    'https://rpc.drpc.mainnet.arc.io',
    'https://rpc.quicknode.mainnet.arc.io',
    'https://rpc.blockdaemon.mainnet.arc.io',
  ],
  testnet: [
    CANONICAL_ARC_RPC.testnet,
    'https://rpc.drpc.testnet.arc.io',
    'https://rpc.quicknode.testnet.arc.io',
    'https://rpc.blockdaemon.testnet.arc.io',
  ],
};

const ARC_EXPLORER: Record<ArcEvidenceNetwork, string> = {
  mainnet: 'https://explorer.arc.io',
  testnet: 'https://explorer.testnet.arc.io',
};

// Evidence rows carry their own network: a production environment configured
// for testnet must still verify mainnet receipts against mainnet RPC, and vice
// versa. Prefer the operator-configured RPC when it matches the evidence
// network (it may be a keyed third-party endpoint), then fall back across the
// public endpoints because Arc's load-balanced backends can index differently.
export function arcRpcForNetwork(network: ArcEvidenceNetwork, configuredRpcUrl: string | undefined): string {
  return arcRpcCandidatesForNetwork(network, configuredRpcUrl)[0];
}

export function arcRpcCandidatesForNetwork(network: ArcEvidenceNetwork, configuredRpcUrl: string | undefined): string[] {
  const urls: string[] = [];
  if (configuredRpcUrl) {
    const isTestnetRpc = configuredRpcUrl.includes('testnet');
    if ((network === 'testnet') === isTestnetRpc) urls.push(configuredRpcUrl);
  }
  urls.push(...FALLBACK_ARC_RPC[network]);
  return Array.from(new Set(urls));
}

function explorerUrl(txHash: string, network: ArcEvidenceNetwork): string {
  return `${ARC_EXPLORER[network]}/tx/${txHash}`;
}

type ArcRpcReceipt = { status?: string; transactionHash?: string } | null;
type ArcRpcTransaction = { blockNumber?: string } | null;

async function arcRpcCall<T>(rpcUrl: string, method: string, params: unknown[]): Promise<T | null> {
  const body = await requestJson<{ result?: T | null; error?: { message?: string } }>(
    rpcUrl,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      timeoutMs: 8000,
    },
    'Arc transaction receipt lookup',
  );
  if (body.error) throw new Error(body.error.message ?? 'Arc JSON-RPC error');
  return body.result ?? null;
}

async function arcTxStatusOnRpc(rpcUrl: string, hash: string): Promise<'success' | 'failed' | 'missing'> {
  const receipt = await arcRpcCall<ArcRpcReceipt>(rpcUrl, 'eth_getTransactionReceipt', [hash]);
  if (receipt?.status === '0x1') return 'success';
  if (receipt?.status) return 'failed';

  const transaction = await arcRpcCall<ArcRpcTransaction>(rpcUrl, 'eth_getTransactionByHash', [hash]);
  if (!transaction?.blockNumber) return 'missing';
  const blockReceipts = await arcRpcCall<ArcRpcReceipt[]>(rpcUrl, 'eth_getBlockReceipts', [transaction.blockNumber]);
  const blockReceipt = Array.isArray(blockReceipts)
    ? blockReceipts.find((item) => item?.transactionHash?.toLowerCase() === hash.toLowerCase())
    : null;
  if (blockReceipt?.status === '0x1') return 'success';
  if (blockReceipt?.status) return 'failed';
  return 'missing';
}

export async function arcTxSucceeded(rpcUrls: string[], hash: string): Promise<boolean> {
  let sawAnswer = false;
  let firstError: unknown = null;
  for (const rpcUrl of rpcUrls) {
    try {
      const status = await arcTxStatusOnRpc(rpcUrl, hash);
      sawAnswer = true;
      if (status === 'success') return true;
    } catch (err) {
      firstError ??= err;
    }
  }
  if (!sawAnswer && firstError) throw firstError;
  return false;
}

function overall(checks: ProofCheck[]): ProofCheckStatus {
  if (checks.some((item) => item.status === 'fail')) return 'fail';
  if (checks.some((item) => item.status === 'pending')) return 'pending';
  if (checks.every((item) => item.status === 'skipped')) return 'skipped';
  return 'pass';
}


export interface LatestPublishedSlotProof {
  slot_id: string;
  entry_id: string | null;
  revision_id: string | null;
  network: string;
  updated_at: string;
}

export async function findLatestPublishedSlotProof(): Promise<LatestPublishedSlotProof | null> {
  const rows = await db
    .select({
      entityId: morseEntriesTable.entityId,
      entryId: morseEntriesTable.entryId,
      revisionId: morseEntriesTable.revisionId,
      network: morseEntriesTable.network,
      updatedAt: morseEntriesTable.updatedAt,
    })
    .from(morseEntriesTable)
    .where(
      and(
        eq(morseEntriesTable.entityType, 'slot_receipt'),
        eq(morseEntriesTable.collectionName, 'slot-receipts'),
        eq(morseEntriesTable.status, 'published'),
        eq(morseEntriesTable.mock, false),
      ),
    )
    .orderBy(desc(morseEntriesTable.updatedAt))
    .limit(10);
  // Prefer mainnet evidence when present: the testnet row's updatedAt gets
  // bumped by epoch-renewal sweeps, so pure recency can mask a newer-network
  // proof. Fall back to the most recent row of any network.
  const row = rows.find((r) => r.network === 'mainnet') ?? rows[0];
  if (!row) return null;
  return {
    slot_id: row.entityId,
    entry_id: row.entryId,
    revision_id: row.revisionId,
    network: row.network,
    updated_at: row.updatedAt.toISOString(),
  };
}

export async function verifySlotProof(slotId: string): Promise<SlotProofVerification | null> {
  const [slot] = await db.select().from(slotsTable).where(eq(slotsTable.id, slotId)).limit(1);
  if (!slot) return null;
  const [receiptRow] = await db
    .select()
    .from(morseEntriesTable)
    .where(
      and(
        eq(morseEntriesTable.entityType, 'slot_receipt'),
        eq(morseEntriesTable.entityId, slotId),
        eq(morseEntriesTable.collectionName, 'slot-receipts'),
      ),
    )
    .limit(1);
  const [listingRow] = await db
    .select()
    .from(morseEntriesTable)
    .where(
      and(
        eq(morseEntriesTable.entityType, 'listing'),
        eq(morseEntriesTable.entityId, slot.listingId),
        eq(morseEntriesTable.collectionName, 'listings'),
      ),
    )
    .limit(1);
  const dbLegs = await db.select().from(slotLegsTable).where(eq(slotLegsTable.slotId, slotId));

  const checks: ProofCheck[] = [];
  let receiptJson: Record<string, unknown> | null = null;
  let listingJson: Record<string, unknown> | null = null;
  const explorerUrls: string[] = [];
  const evidenceNetwork = normalizeArcNetwork(receiptRow?.network ?? listingRow?.network);
  const configuredRpcUrl = process.env.ARC_RPC_URL ?? process.env.NEXT_PUBLIC_ARC_RPC_URL;
  const rpcUrls = arcRpcCandidatesForNetwork(evidenceNetwork, configuredRpcUrl);
  const networkLabel = evidenceNetwork === 'mainnet' ? 'Arc mainnet' : 'Arc testnet';

  if (!receiptRow) {
    checks.push(check('receipt-row', 'Receipt evidence row exists', 'fail', 'No slot receipt evidence row is recorded.'));
  } else if (receiptRow.status !== 'published') {
    checks.push(check('receipt-row', 'Receipt evidence row exists', 'pending', `Receipt evidence is ${receiptRow.status}, not published.`));
  } else {
    checks.push(check('receipt-row', 'Receipt evidence row exists', 'pass', `Receipt entry ${receiptRow.entryId ?? 'unknown'}, revision ${receiptRow.revisionId ?? 'unknown'}.`));
  }

  if (receiptRow?.status === 'published') {
    if (receiptRow.mock || !receiptRow.blobUrl) {
      checks.push(check('receipt-hash', 'Receipt bytes match recorded SHA-256', 'skipped', 'This receipt is a deterministic demo artifact, not a Walrus write.'));
    } else {
      try {
        const bytes = await fetchBytes(receiptRow.blobUrl);
        const digest = sha256(bytes);
        const matches = digest === receiptRow.contentSha256;
        checks.push(check(
          'receipt-hash',
          'Receipt bytes match recorded SHA-256',
          matches ? 'pass' : 'fail',
          matches ? `SHA-256 ${digest} matches.` : `Downloaded ${digest}, expected ${receiptRow.contentSha256}.`,
        ));
        try {
          receiptJson = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
          const schemaOk = receiptJson.schema === 'versions.morse.slot-receipt/v1';
          const slotOk = (receiptJson.slot as { id?: string } | undefined)?.id === slotId;
          checks.push(check(
            'receipt-schema',
            'Receipt schema and slot id match',
            schemaOk && slotOk ? 'pass' : 'fail',
            schemaOk && slotOk ? 'Receipt is a versions.morse.slot-receipt/v1 for this placement.' : 'Receipt JSON schema or slot id did not match.',
          ));
        } catch {
          checks.push(check('receipt-schema', 'Receipt schema and slot id match', 'fail', 'Receipt bytes are not valid JSON.'));
        }
      } catch (err) {
        checks.push(check('receipt-hash', 'Receipt bytes match recorded SHA-256', 'fail', `Could not fetch Walrus receipt bytes: ${err instanceof Error ? err.message : String(err)}`));
      }
    }
  }

  if (!listingRow) {
    checks.push(check('listing-row', 'Listing artifact exists', 'fail', 'No listing manifest evidence row is recorded.'));
  } else if (listingRow.status !== 'published') {
    checks.push(check('listing-row', 'Listing artifact exists', 'pending', `Listing artifact is ${listingRow.status}, not published.`));
  } else {
    checks.push(check('listing-row', 'Listing artifact exists', 'pass', `Listing entry ${listingRow.entryId ?? 'unknown'}, revision ${listingRow.revisionId ?? 'unknown'}.`));
  }

  const linked = receiptJson?.listing_artifact as { blob_id?: string; content_sha256?: string } | undefined;
  if (receiptJson && listingRow?.status === 'published') {
    const linkOk = Boolean(
      linked?.blob_id && linked.blob_id === listingRow.blobId &&
      linked?.content_sha256 && linked.content_sha256 === listingRow.contentSha256,
    );
    checks.push(check(
      'artifact-link',
      'Receipt references the exact listing artifact',
      linkOk ? 'pass' : 'fail',
      linkOk ? 'Blob id and content hash match the listing evidence row.' : 'Receipt listing_artifact does not match the listing evidence row.',
    ));
  }

  if (listingRow?.status === 'published') {
    if (listingRow.mock || !listingRow.blobUrl) {
      checks.push(check('listing-hash', 'Listing bytes match recorded SHA-256', 'skipped', 'This listing artifact is a deterministic demo artifact, not a Walrus write.'));
    } else {
      try {
        const bytes = await fetchBytes(listingRow.blobUrl);
        const digest = sha256(bytes);
        const matches = digest === listingRow.contentSha256;
        checks.push(check(
          'listing-hash',
          'Listing bytes match recorded SHA-256',
          matches ? 'pass' : 'fail',
          matches ? `SHA-256 ${digest} matches.` : `Downloaded ${digest}, expected ${listingRow.contentSha256}.`,
        ));
        try {
          listingJson = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
          const schemaOk = listingJson.schema === 'versions.morse.listing/v1';
          const listingId = (listingJson.listing as { id?: string } | undefined)?.id;
          const idOk = listingId === slot.listingId;
          checks.push(check(
            'listing-schema',
            'Listing schema and listing id match',
            schemaOk && idOk ? 'pass' : 'fail',
            schemaOk && idOk ? 'Listing artifact is a versions.morse.listing/v1 for this listing.' : 'Listing JSON schema or listing id did not match.',
          ));
        } catch {
          listingJson = null;
          checks.push(check('listing-schema', 'Listing schema and listing id match', 'fail', 'Listing bytes are not valid JSON.'));
        }
      } catch (err) {
        checks.push(check('listing-hash', 'Listing bytes match recorded SHA-256', 'fail', `Could not fetch Walrus listing bytes: ${err instanceof Error ? err.message : String(err)}`));
      }
    }
  }

  const arcClaim = receiptJson?.arc as {
    payment_tx_hash?: string | null;
    payment_mock?: boolean;
    legs?: Array<{ tx_hash?: string | null }>;
    completion_refund?: { tx_hash?: string | null } | null;
  } | undefined;
  const claimedPayment = arcClaim?.payment_tx_hash ?? slot.paymentTxHash;
  const claimedHashes = new Set<string>();
  if (claimedPayment) claimedHashes.add(claimedPayment);
  for (const leg of arcClaim?.legs ?? []) {
    if (leg.tx_hash) claimedHashes.add(leg.tx_hash);
  }
  if (arcClaim?.completion_refund?.tx_hash) claimedHashes.add(arcClaim.completion_refund.tx_hash);

  if (!claimedPayment) {
    checks.push(check('arc-payment', 'Arc payment transaction succeeds on-chain', 'fail', 'No Arc payment transaction hash is recorded.'));
  } else if (slot.paymentMock || arcClaim?.payment_mock) {
    checks.push(check('arc-payment', 'Arc payment transaction succeeds on-chain', 'skipped', 'Payment is explicitly marked as a demo/mock payment.'));
  } else if (rpcUrls.length === 0) {
    checks.push(check('arc-payment', 'Arc payment transaction succeeds on-chain', 'pending', 'No Arc RPC URL is configured in this environment.'));
  } else {
    try {
      const hashes = Array.from(claimedHashes);
      const results = await Promise.all(hashes.map(async (hash) => ({ hash, ok: await arcTxSucceeded(rpcUrls, hash) })));
      for (const item of results) explorerUrls.push(explorerUrl(item.hash, evidenceNetwork));
      const paymentOk = results.find((item) => item.hash === claimedPayment)?.ok === true;
      checks.push(check(
        'arc-payment',
        `Arc payment transaction succeeds on-chain (${networkLabel})`,
        paymentOk ? 'pass' : 'fail',
        paymentOk ? `Payment receipt ${claimedPayment} is successful on ${networkLabel}.` : `Payment receipt ${claimedPayment} was not found successful on ${networkLabel}.`,
      ));
      const claimedLegCount = (arcClaim?.legs ?? []).filter((leg) => leg.tx_hash).length;
      const successfulClaims = results.filter((item) => item.ok && item.hash !== claimedPayment).length;
      const refundCount = arcClaim?.completion_refund?.tx_hash ? 1 : 0;
      const expectedAuxiliary = claimedLegCount + refundCount;
      const auxiliaryOk = expectedAuxiliary === 0 ? dbLegs.length === 0 : successfulClaims >= expectedAuxiliary;
      checks.push(check(
        'arc-settlement',
        'Arc settlement and refund transactions succeed on-chain',
        auxiliaryOk ? 'pass' : 'fail',
        expectedAuxiliary === 0
          ? 'No settlement or refund transactions are claimed yet.'
          : `${successfulClaims} of ${expectedAuxiliary} claimed settlement/refund transactions are successful.`,
      ));
    } catch (err) {
      checks.push(check('arc-payment', 'Arc payment transaction succeeds on-chain', 'fail', `Arc RPC verification failed: ${err instanceof Error ? err.message : String(err)}`));
    }
  }

  const revisionNumber = Number(receiptRow?.revisionId ?? '0');
  const receiptType = typeof receiptJson?.receipt_type === 'string' ? receiptJson.receipt_type : null;
  if (receiptRow?.status === 'published') {
    const lifecyclePass = revisionNumber > 0 || receiptType === 'completion';
    checks.push(check(
      'revision-lifecycle',
      'Receipt uses Morse revision history',
      lifecyclePass ? 'pass' : 'pending',
      lifecyclePass
        ? `Revision ${receiptRow?.revisionId ?? '0'} is published${receiptType ? ` as ${receiptType}` : ''}.`
        : 'Only the activation revision exists so far; completion appends the lifecycle revision.',
    ));
  }

  return {
    slot_id: slotId,
    listing_id: slot.listingId,
    generated_at: new Date().toISOString(),
    overall_status: overall(checks),
    slot_status: slot.status,
    receipt_type: receiptType,
    checks,
    artifacts: {
      receipt: artifactSummary(receiptRow),
      listing: artifactSummary(listingRow),
    },
    arc: {
      network: evidenceNetwork,
      payment_tx_hash: claimedPayment ?? null,
      payment_mock: slot.paymentMock,
      explorer_urls: explorerUrls,
    },
    facts: {
      pricing_model: slot.pricingModel,
      budget_usdc: slot.budgetUsdc,
      flat_fee_usdc: slot.flatFeeUsdc,
      cpm_usdc: slot.cpmUsdc,
      spent_usdc: slot.spentUsdc,
      budget_remaining_usdc: remainingBudget(slot.spentUsdc, slot.budgetUsdc),
      completion_refund_usdc: slot.completionRefundUsdc,
      completion_refund_tx_hash: slot.completionRefundTxHash,
      impressions_delivered: slot.impressionsDelivered,
      clicks_delivered: slot.clicksDelivered,
      settlement_legs: dbLegs.map((leg) => ({
        recipient_role: leg.recipientRole,
        amount_usdc: leg.amountUsdc,
        tx_hash: leg.txHash,
      })),
    },
  };
}
