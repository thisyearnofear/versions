// MODULAR: Morse publication service. Owns the retryable evidence queue and
// turns marketplace rows into canonical JSON artifacts. Money state never
// depends on this service: a failed Walrus write is an evidence backlog, not
// a payment failure.

import { createHash, randomUUID } from 'crypto';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../lib/db';
import {
  listings as listingsTable,
  morseEntries as morseEntriesTable,
  slotLegs as slotLegsTable,
  slots as slotsTable,
} from '../lib/schema';
import { log } from '../lib/logger';
import type { MorseEntityType, MorseEntryStatus } from '../lib/types';
import type { MorseAdapter } from '../adapters/morse';

export interface MorseEntryRecord {
  id: string;
  entity_type: MorseEntityType;
  entity_id: string;
  collection_name: string;
  entry_name: string;
  status: MorseEntryStatus;
  network: string;
  publication_id: string | null;
  entry_id: string | null;
  revision_id: string | null;
  blob_id: string | null;
  blob_object_id: string | null;
  digest: string | null;
  blob_url: string | null;
  content_sha256: string | null;
  error: string | null;
  mock: boolean;
  attempt_count: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MorsePublishReport {
  attempted: number;
  published: number;
  failed: number;
  skipped: boolean;
  entries: MorseEntryRecord[];
}

export interface MorseService {
  mock: boolean;
  network: string;
  enqueueListingSnapshot(listingId: string): Promise<MorseEntryRecord>;
  enqueueSlotReceipt(slotId: string): Promise<MorseEntryRecord>;
  enqueueSlotReceiptRevision(slotId: string): Promise<MorseEntryRecord>;
  enqueueExistingArtifacts(): Promise<{ listings: number; slotReceipts: number }>;
  publishPending(opts?: { limit?: number; includeFailed?: boolean }): Promise<MorsePublishReport>;
  entriesFor(entityType: MorseEntityType, entityId: string): Promise<MorseEntryRecord[]>;
}

type Row = typeof morseEntriesTable.$inferSelect;

function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

function toRecord(row: Row): MorseEntryRecord {
  return {
    id: row.id,
    entity_type: row.entityType,
    entity_id: row.entityId,
    collection_name: row.collectionName,
    entry_name: row.entryName,
    status: row.status,
    network: row.network,
    publication_id: row.publicationId,
    entry_id: row.entryId,
    revision_id: row.revisionId,
    blob_id: row.blobId,
    blob_object_id: row.blobObjectId,
    digest: row.digest,
    blob_url: row.blobUrl,
    content_sha256: row.contentSha256,
    error: row.error,
    mock: row.mock,
    attempt_count: row.attemptCount,
    published_at: iso(row.publishedAt),
    created_at: iso(row.createdAt) ?? '',
    updated_at: iso(row.updatedAt) ?? '',
  };
}

function canonicalJson(value: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(value, null, 2));
}

function hashBytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function createMorseService({ adapter }: { adapter: MorseAdapter }): MorseService {
  let publishChain: Promise<unknown> = Promise.resolve();

  async function insertPending(input: {
    entityType: MorseEntityType;
    entityId: string;
    collectionName: string;
    entryName: string;
    payload?: Record<string, unknown>;
    refreshExisting?: boolean;
  }): Promise<MorseEntryRecord> {
    const now = new Date();
    await db
      .insert(morseEntriesTable)
      .values({
        id: randomUUID(),
        entityType: input.entityType,
        entityId: input.entityId,
        collectionName: input.collectionName,
        entryName: input.entryName,
        status: 'pending',
        network: adapter.network,
        publicationId: adapter.publicationId,
        mock: adapter.mock,
        payloadJson: input.payload ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({
        target: [morseEntriesTable.entityType, morseEntriesTable.entityId, morseEntriesTable.collectionName],
      });
    if (input.refreshExisting) {
      await db
        .update(morseEntriesTable)
        .set({
          status: 'pending',
          payloadJson: input.payload ?? null,
          error: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(morseEntriesTable.entityType, input.entityType),
            eq(morseEntriesTable.entityId, input.entityId),
            eq(morseEntriesTable.collectionName, input.collectionName),
            eq(morseEntriesTable.network, adapter.network),
          ),
        );
    }
    const [row] = await db
      .select()
      .from(morseEntriesTable)
      .where(
        and(
          eq(morseEntriesTable.entityType, input.entityType),
          eq(morseEntriesTable.entityId, input.entityId),
          eq(morseEntriesTable.collectionName, input.collectionName),
        ),
      )
      .limit(1);
    if (!row) throw new Error('morse entry queue insert did not produce a row');
    return toRecord(row);
  }

  async function listingPayload(listingId: string) {
    const [l] = await db.select().from(listingsTable).where(eq(listingsTable.id, listingId)).limit(1);
    if (!l) throw new Error(`listing ${listingId} not found`);
    return {
      schema: 'versions.morse.listing/v1',
      artifact: 'listing-manifest',
      listing: {
        id: l.id,
        kind: l.kind,
        title: l.title,
        supplier_name: l.supplierName,
        supplier_wallet: l.supplierWallet,
        summary: l.summary,
        tags: l.tags,
        status: l.status,
        tier: l.tier,
        pricing: l.pricing,
        budget_cap_usdc: l.budgetCapUsdc,
      },
      attribution: {
        text: l.attributionText,
        url: l.attributionUrl,
        slug: l.attributionSlug,
      },
      disclosure: l.disclosure,
      agreement: {
        version: l.agreementVersion,
        accepted_at: iso(l.agreementAcceptedAt),
      },
      media: {
        submission_id: l.submissionId,
        audio_path: l.audioPath,
        images: l.images,
        cover_svg: l.coverSvg,
        audio_features: l.audioFeatures,
      },
      created_at: iso(l.createdAt),
    };
  }

  async function slotReceiptPayload(slotId: string) {
    const [row] = await db
      .select({ slot: slotsTable, listing: listingsTable })
      .from(slotsTable)
      .innerJoin(listingsTable, eq(slotsTable.listingId, listingsTable.id))
      .where(eq(slotsTable.id, slotId))
      .limit(1);
    if (!row) throw new Error(`slot ${slotId} not found`);
    const legs = await db.select().from(slotLegsTable).where(eq(slotLegsTable.slotId, slotId));
    const [listingArtifact] = await db
      .select()
      .from(morseEntriesTable)
      .where(
        and(
          eq(morseEntriesTable.entityType, 'listing'),
          eq(morseEntriesTable.entityId, row.slot.listingId),
          eq(morseEntriesTable.collectionName, 'listings'),
        ),
      )
      .limit(1);
    const [existingReceipt] = await db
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
    const { slot, listing } = row;
    return {
      schema: 'versions.morse.slot-receipt/v1',
      artifact: 'paid-placement-receipt',
      receipt_type: slot.status === 'completed' ? 'completion' : 'activation',
      slot: {
        id: slot.id,
        listing_id: slot.listingId,
        channel_id: slot.channelId,
        buyer_wallet: slot.buyerWallet,
        pricing_model: slot.pricingModel,
        flat_fee_usdc: slot.flatFeeUsdc,
        cpm_usdc: slot.cpmUsdc,
        budget_usdc: slot.budgetUsdc,
        spent_usdc: slot.spentUsdc,
        impressions_delivered: slot.impressionsDelivered,
        clicks_delivered: slot.clicksDelivered,
        status: slot.status,
      },
      listing: {
        id: listing.id,
        kind: listing.kind,
        title: listing.title,
        supplier_name: listing.supplierName,
        supplier_wallet: listing.supplierWallet,
        attribution_slug: listing.attributionSlug,
      },
      listing_artifact: listingArtifact
        ? {
            status: listingArtifact.status,
            entry_id: listingArtifact.entryId,
            revision_id: listingArtifact.revisionId,
            blob_id: listingArtifact.blobId,
            blob_url: listingArtifact.blobUrl,
            content_sha256: listingArtifact.contentSha256,
            mock: listingArtifact.mock,
          }
        : null,
      revision_chain: existingReceipt?.entryId
        ? {
            entry_id: existingReceipt.entryId,
            previous_revision_id: existingReceipt.revisionId,
            previous_blob_id: existingReceipt.blobId,
            previous_blob_url: existingReceipt.blobUrl,
            previous_content_sha256: existingReceipt.contentSha256,
            previous_digest: existingReceipt.digest,
          }
        : null,
      arc: {
        payment_tx_hash: slot.paymentTxHash,
        payment_mock: slot.paymentMock,
        charged_usdc: slot.pricingModel === 'flat' ? slot.flatFeeUsdc : slot.budgetUsdc,
        spent_usdc: slot.spentUsdc,
        completion_refund: slot.completionRefundUsdc
          ? {
              amount_usdc: slot.completionRefundUsdc,
              tx_hash: slot.completionRefundTxHash,
              mock: slot.completionRefundMock,
            }
          : null,
        split: { supplier: 0.6, channel: 0.3, platform: 0.1 },
        legs: legs.map((leg) => ({
          recipient_role: leg.recipientRole,
          recipient_wallet: leg.recipientWallet,
          amount_usdc: leg.amountUsdc,
          status: leg.status,
          tx_hash: leg.txHash,
          settled_at: iso(leg.settledAt),
        })),
      },
      publication_material: {
        tracking_code: slot.trackingCode,
        tracking_url: slot.trackingUrl,
        attribution_text: slot.attributionText,
        disclosure: slot.disclosure,
      },
      created_at: iso(slot.createdAt),
      settled_at: iso(slot.settledAt),
    };
  }

  async function payloadFor(row: Row): Promise<Uint8Array> {
    if (row.payloadJson) return canonicalJson(row.payloadJson);
    const payload = row.entityType === 'listing'
      ? await listingPayload(row.entityId)
      : await slotReceiptPayload(row.entityId);
    return canonicalJson(payload);
  }

  async function enqueueListingSnapshot(listingId: string): Promise<MorseEntryRecord> {
    return insertPending({
      entityType: 'listing',
      entityId: listingId,
      collectionName: 'listings',
      entryName: `listing-${listingId}`,
      payload: await listingPayload(listingId),
    });
  }

  async function enqueueSlotReceipt(slotId: string): Promise<MorseEntryRecord> {
    return insertPending({
      entityType: 'slot_receipt',
      entityId: slotId,
      collectionName: 'slot-receipts',
      entryName: `slot-receipt-${slotId}`,
      payload: await slotReceiptPayload(slotId),
    });
  }

  async function enqueueSlotReceiptRevision(slotId: string): Promise<MorseEntryRecord> {
    return insertPending({
      entityType: 'slot_receipt',
      entityId: slotId,
      collectionName: 'slot-receipts',
      entryName: `slot-receipt-${slotId}`,
      payload: await slotReceiptPayload(slotId),
      refreshExisting: true,
    });
  }

  async function shouldDeferSlotReceipt(row: Row): Promise<boolean> {
    if (row.entityType !== 'slot_receipt') return false;
    const [slot] = await db
      .select({ listingId: slotsTable.listingId })
      .from(slotsTable)
      .where(eq(slotsTable.id, row.entityId))
      .limit(1);
    if (!slot) return false;
    const [listingArtifact] = await db
      .select({ status: morseEntriesTable.status })
      .from(morseEntriesTable)
      .where(
        and(
          eq(morseEntriesTable.entityType, 'listing'),
          eq(morseEntriesTable.entityId, slot.listingId),
          eq(morseEntriesTable.collectionName, 'listings'),
        ),
      )
      .limit(1);
    return listingArtifact?.status !== 'published';
  }

  return {
    mock: adapter.mock,
    network: adapter.network,

    enqueueListingSnapshot,
    enqueueSlotReceipt,
    enqueueSlotReceiptRevision,

    async enqueueExistingArtifacts() {
      const listings = await db
        .select({ id: listingsTable.id })
        .from(listingsTable)
        .where(ne(listingsTable.status, 'archived'));
      const slots = await db
        .select({ id: slotsTable.id })
        .from(slotsTable)
        .where(inArray(slotsTable.status, ['active', 'paused', 'exhausted', 'completed']));
      for (const row of listings) await enqueueListingSnapshot(row.id);
      for (const row of slots) await enqueueSlotReceipt(row.id);
      return { listings: listings.length, slotReceipts: slots.length };
    },

    async publishPending({ limit = 20, includeFailed = false } = {}) {
      const run = publishChain.then(async () => {
        const statuses: MorseEntryStatus[] = includeFailed ? ['pending', 'failed'] : ['pending'];
        const rows = await db
          .select()
          .from(morseEntriesTable)
          .where(
            and(
              inArray(morseEntriesTable.status, statuses),
              eq(morseEntriesTable.network, adapter.network),
            ),
          )
          .orderBy(asc(morseEntriesTable.createdAt))
          .limit(Math.max(1, Math.min(limit, 100)));
        rows.sort((a, b) => {
          if (a.entityType === b.entityType) return 0;
          return a.entityType === 'listing' ? -1 : 1;
        });
        const out: MorseEntryRecord[] = [];
        let attempted = 0;
        let published = 0;
        let failed = 0;
        for (const row of rows) {
          if (await shouldDeferSlotReceipt(row)) continue;
          attempted += 1;
          try {
            const bytes = await payloadFor(row);
            const contentSha256 = hashBytes(bytes);
            const write = {
              collectionName: row.collectionName,
              name: row.entryName,
              bytes,
              contentType: 'application/json',
            };
            const result = row.entityType === 'slot_receipt' && row.entryId
              ? await adapter.appendRevision({
                  ...write,
                  entryId: row.entryId,
                  currentRevisionId: row.revisionId,
                })
              : await adapter.publishEntry(write);
            const now = new Date();
            const [current] = await db
              .select({ status: morseEntriesTable.status, updatedAt: morseEntriesTable.updatedAt })
              .from(morseEntriesTable)
              .where(eq(morseEntriesTable.id, row.id))
              .limit(1);
            const requeuedDuringWrite = current?.status === 'pending' && current.updatedAt.getTime() > row.updatedAt.getTime();
            const [updated] = await db
              .update(morseEntriesTable)
              .set({
                status: requeuedDuringWrite ? 'pending' : 'published',
                network: result.network,
                publicationId: result.publicationId,
                entryId: result.entryId,
                revisionId: result.revisionId,
                blobId: result.blobId,
                blobObjectId: result.blobObjectId,
                digest: result.digest,
                blobUrl: result.blobUrl,
                contentSha256,
                error: null,
                mock: result.mock,
                attemptCount: row.attemptCount + 1,
                publishedAt: now,
                updatedAt: now,
              })
              .where(eq(morseEntriesTable.id, row.id))
              .returning();
            published += 1;
            if (updated) out.push(toRecord(updated));
          } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            const [updated] = await db
              .update(morseEntriesTable)
              .set({
                status: 'failed',
                error: message.slice(0, 1000),
                attemptCount: row.attemptCount + 1,
                updatedAt: new Date(),
              })
              .where(eq(morseEntriesTable.id, row.id))
              .returning();
            failed += 1;
            if (updated) out.push(toRecord(updated));
            log.warn('morse publication failed', {
              entityType: row.entityType,
              entityId: row.entityId,
              err: message,
            });
          }
        }
        return { attempted, published, failed, skipped: false, entries: out };
      });
      publishChain = run.catch(() => undefined);
      return run;
    },

    async entriesFor(entityType, entityId) {
      const rows = await db
        .select()
        .from(morseEntriesTable)
        .where(and(eq(morseEntriesTable.entityType, entityType), eq(morseEntriesTable.entityId, entityId)))
        .orderBy(asc(morseEntriesTable.createdAt));
      return rows.map(toRecord);
    },
  };
}
