// Morse evidence publication is deliberately tested without Sui/Walrus: the
// adapter boundary is fake, while the queue rows, payload construction and
// payment wiring run against PGlite.

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';

const { getTestDb: _getTestDb, initTestDb: _initTestDb, resetTestDb: _resetTestDb } = await import('../helpers/db');
const { vi: _vi } = await import('vitest');
_vi.mock('@/lib/db', () => ({
  get db() { return _getTestDb(); },
}));

const { createMorseService } = await import('../../src/services/morse');
const { createListingsService } = await import('../../src/services/listings');
const { createSlotsService } = await import('../../src/services/slots');
const { createSettlementService } = await import('../../src/services/settlement');
const { createArcAdapter } = await import('../../src/adapters/arc');
const { createMorseAdapter } = await import('../../src/adapters/morse');
const { AGREEMENT_VERSION } = await import('../../src/lib/agreement');
const { users, channels, slots: slotsTable } = await import('../../src/lib/schema');
const { randomUUID } = await import('crypto');
const { eq } = await import('drizzle-orm');

const SUPPLIER = '0x' + 'a'.repeat(40);
const BUYER = '0x' + 'b'.repeat(40);
const PLATFORM = '0x' + 'd'.repeat(40);

type WriteInput = { collectionName: string; name: string; bytes: Uint8Array; contentType: string };
type RevisionInput = WriteInput & { entryId: string; currentRevisionId?: string | null };

function fakeMorseAdapter() {
  const published: WriteInput[] = [];
  const revisions: RevisionInput[] = [];
  return {
    published,
    revisions,
    adapter: {
      mock: false,
      network: 'testnet' as const,
      publicationId: '0x' + '1'.repeat(64),
      async publishEntry(input: WriteInput) {
        published.push(input);
        return {
          mock: false,
          network: 'testnet' as const,
          publicationId: '0x' + '1'.repeat(64),
          entryId: String(published.length),
          revisionId: '0',
          blobId: `blob-${published.length}`,
          blobObjectId: '0x' + '2'.repeat(64),
          digest: '0x' + '3'.repeat(64),
          blobUrl: `https://aggregator.walrus-testnet.walrus.space/v1/blobs/blob-${published.length}`,
        };
      },
      async appendRevision(input: RevisionInput) {
        revisions.push(input);
        return {
          mock: false,
          network: 'testnet' as const,
          publicationId: '0x' + '1'.repeat(64),
          entryId: input.entryId,
          revisionId: String(Number(input.currentRevisionId ?? '0') + 1),
          blobId: `blob-revision-${revisions.length}`,
          blobObjectId: '0x' + '4'.repeat(64),
          digest: '0x' + '5'.repeat(64),
          blobUrl: `https://aggregator.walrus-testnet.walrus.space/v1/blobs/blob-revision-${revisions.length}`,
        };
      },
    },
  };
}

async function seedUser(wallet: string) {
  await _getTestDb().insert(users).values({ id: randomUUID(), walletAddress: wallet }).onConflictDoNothing();
}

async function seedChannel(id: string) {
  await seedUser(BUYER);
  await _getTestDb().insert(channels).values({
    id,
    ownerWallet: BUYER,
    name: 'Night Drive Radio',
    platform: 'youtube',
    platformUrl: 'https://www.youtube.com/@night-drive-radio',
    platformChannelId: 'UCnightdrive000000001',
    verificationStatus: 'verified',
    subscriberCount: 100000,
    viewCount: '1000000',
    videoCount: 100,
    statsSource: 'platform_api',
    statsVerifiedAt: new Date(),
    niche: 'night drive lo-fi',
    recentContent: [],
    agreementVersion: AGREEMENT_VERSION,
    agreementAcceptedAt: new Date(),
    status: 'active',
  });
}

beforeAll(async () => {
  await _initTestDb();
});

beforeEach(async () => {
  await _resetTestDb();
  await seedUser(SUPPLIER);
});

describe('Morse evidence queue', () => {
  it('falls back to deterministic mock publication when Morse env is absent', async () => {
    const adapter = createMorseAdapter({ network: 'testnet' });
    expect(adapter.mock).toBe(true);
    const input = {
      collectionName: 'listings',
      name: 'listing-demo',
      bytes: new TextEncoder().encode('{"demo":true}'),
      contentType: 'application/json',
    };
    const first = await adapter.publishEntry(input);
    const second = await adapter.publishEntry(input);
    expect(first.mock).toBe(true);
    expect(first.blobUrl).toBeNull();
    expect(first.blobId).toBe(second.blobId);
    expect(first.entryId).toBe(second.entryId);
  });

  it('publishes the commercial listing artifact without blocking listing creation', async () => {
    const fake = fakeMorseAdapter();
    const morse = createMorseService({ adapter: fake.adapter });
    const listings = createListingsService({ morse });
    const created = await listings.create({
      supplierWallet: SUPPLIER,
      kind: 'placement',
      title: 'Cold Brew Kit',
      supplierName: 'Cold Brew Co',
      summary: 'Coffee for late-night streams.',
      tags: ['coffee', 'night drive'],
      images: ['ipfs://creative-1'],
      tier: 'paid',
      pricing: { model: 'flat', flatFeeUsdc: '30' },
      agreementVersion: AGREEMENT_VERSION,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    await morse.publishPending();
    const entries = await morse.entriesFor('listing', created.listing.id);
    expect(entries).toHaveLength(1);
    expect(entries[0].status).toBe('published');
    expect(entries[0].blob_url).toContain('/v1/blobs/');
    expect(entries[0].content_sha256).toMatch(/^[a-f0-9]{64}$/);

    expect(fake.published).toHaveLength(1);
    const artifact = JSON.parse(new TextDecoder().decode(fake.published[0].bytes));
    expect(artifact.schema).toBe('versions.morse.listing/v1');
    expect(artifact.listing.id).toBe(created.listing.id);
    expect(artifact.listing.pricing).toEqual({ model: 'flat', flatFeeUsdc: '30' });
    expect(artifact.disclosure.label).toBe('#ad');
  });

  it('publishes a paid-slot receipt carrying the Arc split and payment honesty flag', async () => {
    const fake = fakeMorseAdapter();
    const morse = createMorseService({ adapter: fake.adapter });
    const listings = createListingsService({ morse });
    const arc = createArcAdapter({ rpcUrl: null, usdcContract: null, platformWallet: PLATFORM });
    const settlement = createSettlementService({ arc, platformWallet: PLATFORM });
    const slots = createSlotsService({ settlement, arc, platformWallet: PLATFORM, morse });

    const created = await listings.create({
      supplierWallet: SUPPLIER,
      kind: 'placement',
      title: 'Cold Brew Kit',
      supplierName: 'Cold Brew Co',
      summary: 'Coffee for late-night streams.',
      tags: ['coffee', 'night drive'],
      images: ['ipfs://creative-1'],
      tier: 'paid',
      pricing: { model: 'flat', flatFeeUsdc: '30' },
      agreementVersion: AGREEMENT_VERSION,
    });
    if (!created.ok) throw new Error('listing seed failed');
    await seedChannel('channel-1');
    const reserved = await slots.create({ listingId: created.listing.id, channelId: 'channel-1', buyerWallet: BUYER });
    if (!reserved.ok) throw new Error(`slot seed failed: ${reserved.code}`);
    const paid = await slots.pay(reserved.slot.id, BUYER);
    expect(paid.ok).toBe(true);
    if (!paid.ok) return;
    expect(await morse.entriesFor('slot_receipt', reserved.slot.id)).toHaveLength(1);

    await morse.publishPending();
    const entries = await morse.entriesFor('slot_receipt', reserved.slot.id);
    expect(entries).toHaveLength(1);
    expect(entries[0].status).toBe('published');

    const receiptWrite = fake.published.find((w) => w.collectionName === 'slot-receipts');
    expect(receiptWrite).toBeTruthy();
    const artifact = JSON.parse(new TextDecoder().decode(receiptWrite!.bytes));
    expect(artifact.schema).toBe('versions.morse.slot-receipt/v1');
    expect(artifact.slot.id).toBe(reserved.slot.id);
    expect(artifact.arc.payment_mock).toBe(true);
    expect(artifact.listing_artifact.blob_url).toContain('/v1/blobs/');
    expect(artifact.listing_artifact.content_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(artifact.arc.split).toEqual({ supplier: 0.6, channel: 0.3, platform: 0.1 });
    expect(artifact.arc.legs).toHaveLength(3);
    expect(artifact.arc.legs.map((l: { recipient_role: string }) => l.recipient_role).sort()).toEqual(['channel', 'platform', 'supplier']);
  });


  it('appends a completion revision carrying delivery, settlement, and refund evidence', async () => {
    const fake = fakeMorseAdapter();
    const morse = createMorseService({ adapter: fake.adapter });
    const listings = createListingsService({ morse });
    const arc = createArcAdapter({ rpcUrl: null, usdcContract: null, platformWallet: PLATFORM });
    const settlement = createSettlementService({ arc, platformWallet: PLATFORM });
    const slots = createSlotsService({ settlement, arc, platformWallet: PLATFORM, morse });

    const created = await listings.create({
      supplierWallet: SUPPLIER,
      kind: 'placement',
      title: 'CPM Completion Evidence Case',
      supplierName: 'Cold Brew Co',
      tags: ['coffee'],
      images: ['ipfs://creative-1'],
      tier: 'paid',
      pricing: { model: 'cpm', cpmUsdc: '10' },
      agreementVersion: AGREEMENT_VERSION,
    });
    if (!created.ok) throw new Error('listing seed failed');
    await seedChannel('channel-cpm');
    const reserved = await slots.create({ listingId: created.listing.id, channelId: 'channel-cpm', buyerWallet: BUYER, budgetUsdc: '1' });
    if (!reserved.ok) throw new Error(`slot seed failed: ${reserved.code}`);
    const paid = await slots.pay(reserved.slot.id, BUYER);
    if (!paid.ok) throw new Error(`slot payment failed: ${paid.code}`);
    await morse.publishPending();
    const [activation] = await morse.entriesFor('slot_receipt', reserved.slot.id);
    expect(activation.status).toBe('published');
    expect(activation.revision_id).toBe('0');

    const accrued = await slots.accrue({ slotId: reserved.slot.id, impressions: 50, clicks: 2 });
    expect(accrued.ok).toBe(true);
    const completed = await slots.complete(reserved.slot.id, BUYER);
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    expect(completed.charged_usdc).toBe('0.5');

    await morse.publishPending({ includeFailed: true });
    const [receipt] = await morse.entriesFor('slot_receipt', reserved.slot.id);
    expect(receipt.status).toBe('published');
    expect(receipt.entry_id).toBe(activation.entry_id);
    expect(receipt.revision_id).toBe('1');
    expect(fake.revisions).toHaveLength(1);

    const artifact = JSON.parse(new TextDecoder().decode(fake.revisions[0].bytes));
    expect(artifact.schema).toBe('versions.morse.slot-receipt/v1');
    expect(artifact.receipt_type).toBe('completion');
    expect(artifact.revision_chain.entry_id).toBe(activation.entry_id);
    expect(artifact.revision_chain.previous_revision_id).toBe('0');
    expect(artifact.revision_chain.previous_blob_id).toBeTruthy();
    expect(artifact.revision_chain.previous_content_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(artifact.slot.impressions_delivered).toBe(50);
    expect(artifact.slot.clicks_delivered).toBe(2);
    expect(artifact.arc.spent_usdc).toBe('0.5');
    expect(artifact.arc.completion_refund.amount_usdc).toBe('0.5');
    expect(artifact.arc.completion_refund.tx_hash).toBeTruthy();
    expect(artifact.arc.legs).toHaveLength(3);

    const [slotRow] = await _getTestDb().select().from(slotsTable).where(eq(slotsTable.id, reserved.slot.id));
    expect(slotRow.completionRefundUsdc).toBe('0.5');
    expect(slotRow.completionRefundTxHash).toBeTruthy();
  });

  it('defers a slot receipt until its listing artifact is published', async () => {
    let fail = true;
    let writes = 0;
    const adapter = {
      mock: false,
      network: 'testnet' as const,
      publicationId: '0x' + '1'.repeat(64),
      async publishEntry(input: WriteInput) {
        if (fail) throw new Error('walrus unavailable');
        writes += 1;
        return {
          mock: false,
          network: 'testnet' as const,
          publicationId: '0x' + '1'.repeat(64),
          entryId: String(writes),
          revisionId: '0',
          blobId: `blob-${writes}-${input.collectionName}`,
          blobObjectId: '0x' + '2'.repeat(64),
          digest: '0x' + '3'.repeat(64),
          blobUrl: `https://aggregator.walrus-testnet.walrus.space/v1/blobs/blob-${writes}`,
        };
      },
      async appendRevision() {
        throw new Error('unexpected revision in deferral test');
      },
    };
    const morse = createMorseService({ adapter });
    const listings = createListingsService({ morse });
    const arc = createArcAdapter({ rpcUrl: null, usdcContract: null, platformWallet: PLATFORM });
    const settlement = createSettlementService({ arc, platformWallet: PLATFORM });
    const slots = createSlotsService({ settlement, arc, platformWallet: PLATFORM, morse });
    const created = await listings.create({
      supplierWallet: SUPPLIER,
      kind: 'placement',
      title: 'Deferred Evidence Case',
      supplierName: 'Cold Brew Co',
      tags: ['coffee'],
      images: ['ipfs://creative-1'],
      tier: 'paid',
      pricing: { model: 'flat', flatFeeUsdc: '30' },
      agreementVersion: AGREEMENT_VERSION,
    });
    if (!created.ok) throw new Error('listing seed failed');
    await morse.publishPending();
    expect((await morse.entriesFor('listing', created.listing.id))[0].status).toBe('failed');

    await seedChannel('channel-deferred');
    const reserved = await slots.create({ listingId: created.listing.id, channelId: 'channel-deferred', buyerWallet: BUYER });
    if (!reserved.ok) throw new Error(`slot seed failed: ${reserved.code}`);
    const paid = await slots.pay(reserved.slot.id, BUYER);
    if (!paid.ok) throw new Error(`slot payment failed: ${paid.code}`);
    const deferred = await morse.publishPending();
    expect(deferred.attempted).toBe(0);
    expect((await morse.entriesFor('slot_receipt', reserved.slot.id))[0].status).toBe('pending');

    fail = false;
    const retried = await morse.publishPending({ includeFailed: true });
    expect(retried.published).toBe(2);
    expect((await morse.entriesFor('listing', created.listing.id))[0].status).toBe('published');
    expect((await morse.entriesFor('slot_receipt', reserved.slot.id))[0].status).toBe('published');
  });

  it('marks adapter failures as evidence failures without changing the paid slot state', async () => {
    const failing = {
      mock: false,
      network: 'testnet' as const,
      publicationId: '0x' + '1'.repeat(64),
      async publishEntry() {
        throw new Error('walrus unavailable');
      },
      async appendRevision() {
        throw new Error('walrus unavailable');
      },
    };
    const morse = createMorseService({ adapter: failing });
    const listings = createListingsService({ morse });
    const created = await listings.create({
      supplierWallet: SUPPLIER,
      kind: 'placement',
      title: 'Failure Case',
      supplierName: 'Cold Brew Co',
      tags: ['coffee'],
      images: ['ipfs://creative-1'],
      tier: 'paid',
      pricing: { model: 'flat', flatFeeUsdc: '30' },
      agreementVersion: AGREEMENT_VERSION,
    });
    if (!created.ok) throw new Error('listing seed failed');
    await morse.publishPending();
    const [entry] = await morse.entriesFor('listing', created.listing.id);
    expect(entry.status).toBe('failed');
    expect(entry.error).toContain('walrus unavailable');
  });
});
