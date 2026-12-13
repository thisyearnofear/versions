import './load-env';
import { randomUUID } from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../src/lib/db';
import { channels as channelsTable, users as usersTable } from '../src/lib/schema';
import { AGREEMENT_VERSION } from '../src/lib/agreement';
import { createArcAdapter } from '../src/adapters/arc';
import { createChannelProbeAdapter } from '../src/adapters/youtube';
import { createMorseAdapter } from '../src/adapters/morse';
import { createMorseService } from '../src/services/morse';
import { createListingsService } from '../src/services/listings';
import { createChannelsService } from '../src/services/channels';
import { createSettlementService } from '../src/services/settlement';
import { createSlotsService } from '../src/services/slots';
import { createUsageService } from '../src/services/usage';

const supplierWallet = process.env.ARC_WALRUS_SUPPLIER_WALLET || '0x' + 'c'.repeat(40);
const fallbackDemoWallet = '0x' + 'e'.repeat(40);
const platformWallet = process.env.ARC_WALRUS_DEMO_WALLET || process.env.PLATFORM_WALLET || fallbackDemoWallet;
const buyerWallet = process.env.ARC_WALRUS_BUYER_WALLET || platformWallet;
const buyerWalletPrivateKey = process.env.ARC_WALRUS_BUYER_PRIVATE_KEY;

const demoListingTitle = process.env.ARC_WALRUS_DEMO_LISTING_TITLE || 'Noir Optics Night Drive Sponsor Pack';
const demoChannelUrl = process.env.DEMO_CHANNEL_URL || 'https://www.youtube.com/@LofiGirl';
const demoChannelNiche = process.env.DEMO_CHANNEL_NICHE || 'lo-fi night drive / study streams';
const demoChannelEthos = process.env.DEMO_CHANNEL_ETHOS || 'Lo-fi night drive streams, study beats, chillhop, midnight focus';

async function ensureUser(wallet: string, displayName: string) {
  await db
    .insert(usersTable)
    .values({ id: randomUUID(), walletAddress: wallet.toLowerCase(), displayName })
    .onConflictDoNothing({ target: usersTable.walletAddress });
}

async function main() {
  const morse = createMorseService({
    adapter: createMorseAdapter({
      network: process.env.MORSE_NETWORK,
      privateKey: process.env.MORSE_PUBLISHER_PRIVATE_KEY,
      publicationId: process.env.MORSE_PUBLICATION_ID,
      publisherCapId: process.env.MORSE_PUBLISHER_CAP_ID,
      epochs: process.env.MORSE_EPOCHS ? Number(process.env.MORSE_EPOCHS) : undefined,
      uploadRelayHost: process.env.MORSE_UPLOAD_RELAY_HOST,
      uploadRelayMaxTipMist: process.env.MORSE_UPLOAD_RELAY_MAX_TIP_MIST ? Number(process.env.MORSE_UPLOAD_RELAY_MAX_TIP_MIST) : undefined,
    }),
  });
  const listings = createListingsService({ morse });
  const channels = createChannelsService(createChannelProbeAdapter());
  const arc = createArcAdapter({
    rpcUrl: process.env.ARC_RPC_URL,
    usdcContract: process.env.ARC_USDC_CONTRACT,
    platformWallet,
    platformWalletPrivateKey: process.env.ARC_WALRUS_DEMO_PRIVATE_KEY || process.env.PLATFORM_WALLET_PRIVATE_KEY,
    signers: buyerWalletPrivateKey
      ? { [buyerWallet.toLowerCase()]: buyerWalletPrivateKey as `0x${string}` }
      : undefined,
  });
  const settlement = createSettlementService({ arc: arc as never, platformWallet });
  const slots = createSlotsService({ settlement, arc: arc as never, platformWallet, morse });
  const usage = createUsageService(slots);

  await ensureUser(supplierWallet, 'Demo Supplier');
  await ensureUser(platformWallet, 'Demo Platform Treasury');
  await ensureUser(buyerWallet, 'Demo Channel Ops');

  const existingListing = (await listings.listForSupplier(supplierWallet, { limit: 100 }))
    .find((listing) => listing.title === demoListingTitle);
  let listingId = existingListing?.id ?? null;
  if (!listingId) {
    const created = await listings.create({
      supplierWallet,
      kind: 'placement',
      title: demoListingTitle,
      supplierName: 'Noir Optics',
      summary: 'A cinematic night-drive sponsorship pack: product placement creative, attribution terms, price, and settlement metadata carried as one portable commercial artifact.',
      tags: ['night drive', 'lo-fi', 'sponsor', 'optics', 'cinematic'],
      images: ['https://api.versions.persidian.com/demo/noir-optics-night-drive.svg'],
      tier: 'paid',
      pricing: { model: 'cpm', cpmUsdc: '10' },
      budgetCapUsdc: '5',
      agreementVersion: AGREEMENT_VERSION,
    });
    if (!created.ok) throw new Error(`listing create failed: ${created.code} ${created.message}`);
    listingId = created.listing.id;
    console.log(`listing created: ${created.listing.id}`);
  } else {
    console.log(`listing reused: ${listingId}`);
  }

  const firstPublish = await morse.publishPending({ limit: 20, includeFailed: false });
  console.log(`listing artifact publish: ${firstPublish.published} published, ${firstPublish.failed} failed, mock=${morse.mock}`);

  const channelResult = await channels.register({
    ownerWallet: buyerWallet,
    platformUrl: demoChannelUrl,
    niche: demoChannelNiche,
    ethosSummary: demoChannelEthos,
    agreementVersion: AGREEMENT_VERSION,
  });
  if (!channelResult.ok) throw new Error(`channel register failed: ${channelResult.code} ${channelResult.message}`);
  const channelId = channelResult.channel.id;
  if (!channelResult.channel.can_buy_slots) {
    if (process.env.ARC_WALRUS_ALLOW_MOCK_CHANNEL !== '1') {
      throw new Error('channel was not platform-verified; refusing to patch verification outside an explicit local mock demo');
    }
    await db
      .update(channelsTable)
      .set({ verificationStatus: 'verified', status: 'active' })
      .where(eq(channelsTable.id, channelId));
    console.log('channel was not platform-verified; patched verification_status because ARC_WALRUS_ALLOW_MOCK_CHANNEL=1');
  } else {
    console.log(`channel verified: ${channelResult.channel.name}`);
  }

  const slotResult = await slots.create({
    listingId,
    channelId,
    buyerWallet,
    budgetUsdc: '1',
  });
  if (!slotResult.ok) throw new Error(`slot create failed: ${slotResult.code} ${slotResult.message}`);
  const slotId = slotResult.slot.id;
  console.log(`slot ${slotResult.alreadyExisted ? 'reused' : 'created'}: ${slotId}`);

  const payment = await slots.pay(slotId, buyerWallet, `arc-walrus-demo-payment-${slotId}`);
  if (!payment.ok) {
    if (payment.code !== 'SLOT_NOT_PAYABLE') throw new Error(`slot pay failed: ${payment.code} ${payment.message}`);
    console.log('slot was already paid; using existing receipt');
  } else {
    console.log(`slot paid: charged=${payment.charged_usdc} tx=${payment.tx_hash ?? '(none)'} mock=${payment.mock} legs=${payment.legs.length}`);
  }

  const activationPublish = await morse.publishPending({ limit: 20, includeFailed: false });
  console.log(`activation artifact publish: ${activationPublish.published} published, ${activationPublish.failed} failed, mock=${morse.mock}`);

  const delivery = await usage.log({
    listingId,
    channelId,
    slotId,
    reporterWallet: buyerWallet,
    externalContentId: `arc-walrus-demo-${slotId}`,
    impressions: 50,
    clicks: 2,
    reportedBy: 'channel',
  });
  if (!delivery.ok) throw new Error(`usage delivery failed: ${delivery.code} ${delivery.message}`);
  console.log(`slot delivery logged: 50 impressions, 2 clicks, spend=${delivery.usage.spend_usdc}, usage=${delivery.usage.id}`);

  const completion = await slots.complete(slotId, buyerWallet);
  if (!completion.ok) throw new Error(`slot completion failed: ${completion.code} ${completion.message}`);
  console.log(`slot completed: charged=${completion.charged_usdc} refund_or_payment_tx=${completion.tx_hash ?? '(none)'} mock=${completion.mock} legs=${completion.legs.length}`);

  const finalPublish = await morse.publishPending({ limit: 20, includeFailed: false });
  console.log(`completion artifact publish: ${finalPublish.published} published, ${finalPublish.failed} failed, mock=${morse.mock}`);

  const artifacts = [
    ...(await morse.entriesFor('listing', listingId)),
    ...(await morse.entriesFor('slot_receipt', slotId)),
  ];
  console.log(JSON.stringify({
    listingId,
    slotId,
    channelId,
    artifacts: artifacts.map((entry) => ({
      entityType: entry.entity_type,
      entityId: entry.entity_id,
      status: entry.status,
      mock: entry.mock,
      entryId: entry.entry_id,
      revisionId: entry.revision_id,
      blobId: entry.blob_id,
      blobUrl: entry.blob_url,
      contentSha256: entry.content_sha256,
      error: entry.error,
    })),
  }, null, 2));

  if (artifacts.some((entry) => entry.status !== 'published')) process.exitCode = 1;
}

main().catch((err) => {
  console.error('Arc + Walrus demo failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
