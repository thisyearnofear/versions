// MODULAR: Morse/Walrus write adapter. Live mode publishes bytes through
// Morse (Walrus upload + Sui entry registration); mock mode is deterministic
// so the marketplace demo still runs with zero external dependencies. The
// service layer owns queueing/retry semantics — this adapter only writes.

import { createHash } from 'crypto';
import { bcs } from '@mysten/sui/bcs';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import type { Transaction } from '@mysten/sui/transactions';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import {
  addEntryFromBytes,
  createCollection,
  createPublication,
  DefaultWalrusWriteAdapter,
  KeypairAdapter,
  morseConfig,
  toPublicationId,
  toPublisherCapId,
} from '@arcadiasystems/morse-sdk';

export type MorseNetwork = 'testnet' | 'mainnet';

export interface MorseAdapterConfig {
  network?: string | null;
  privateKey?: string | null;
  publicationId?: string | null;
  publisherCapId?: string | null;
  epochs?: number | null;
  uploadRelayHost?: string | null;
  uploadRelayMaxTipMist?: number | null;
  uploadRelayTimeoutMs?: number | null;
}

export interface MorsePublishInput {
  collectionName: string;
  name: string;
  bytes: Uint8Array;
  contentType: string;
}

export interface MorseAppendRevisionInput extends MorsePublishInput {
  entryId: string;
  currentRevisionId?: string | null;
}

export interface MorsePublishResult {
  mock: boolean;
  network: MorseNetwork;
  publicationId: string;
  entryId: string;
  revisionId: string;
  blobId: string;
  blobObjectId: string | null;
  digest: string | null;
  blobUrl: string | null;
}

export interface MorseAdapter {
  mock: boolean;
  network: MorseNetwork;
  publicationId: string | null;
  publishEntry(input: MorsePublishInput): Promise<MorsePublishResult>;
  appendRevision(input: MorseAppendRevisionInput): Promise<MorsePublishResult>;
}

function normalizeNetwork(raw: string | null | undefined): MorseNetwork {
  return raw === 'mainnet' ? 'mainnet' : 'testnet';
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function mockResult(input: MorsePublishInput, network: MorseNetwork, publicationId: string | null): MorsePublishResult {
  const digest = sha256(new TextEncoder().encode(`${input.collectionName}:${input.name}:${sha256(input.bytes)}`));
  return {
    mock: true,
    network,
    publicationId: publicationId ?? `mock-publication-${network}`,
    entryId: String(Number.parseInt(digest.slice(0, 8), 16) % 1_000_000),
    revisionId: '0',
    blobId: `mock-${digest.slice(0, 43)}`,
    blobObjectId: null,
    digest: null,
    blobUrl: null,
  };
}

function mockRevisionResult(input: MorseAppendRevisionInput, network: MorseNetwork, publicationId: string | null): MorsePublishResult {
  const digest = sha256(new TextEncoder().encode(`${input.collectionName}:${input.entryId}:${sha256(input.bytes)}`));
  const current = Number.parseInt(input.currentRevisionId ?? '0', 10);
  return {
    mock: true,
    network,
    publicationId: publicationId ?? `mock-publication-${network}`,
    entryId: input.entryId,
    revisionId: String((Number.isFinite(current) ? current : 0) + 1),
    blobId: `mock-${digest.slice(0, 43)}`,
    blobObjectId: null,
    digest: null,
    blobUrl: null,
  };
}

function noPatchIdArg(tx: Transaction) {
  return tx.pure(bcs.option(bcs.vector(bcs.u8())).serialize(null));
}

function appendPublishDirectCall(tx: Transaction, args: {
  packageId: string;
  publicationId: string;
  publisherCapId: string;
  collectionName: string;
  entryId: number;
  blobObjectId: string;
  contentType: string;
}) {
  return tx.moveCall({
    target: `${args.packageId}::publication::publish_collection_entry_direct`,
    arguments: [
      tx.object(args.publicationId),
      tx.object(args.publisherCapId),
      tx.pure.string(args.collectionName),
      tx.pure.u64(args.entryId),
      tx.object(args.blobObjectId),
      noPatchIdArg(tx),
      tx.pure.string(args.contentType),
    ],
  });
}

function decodeU64ReturnValue(values: ReadonlyArray<readonly Uint8Array[]>, commandIndex: number, returnIndex: number): number {
  const bytes = values[commandIndex]?.[returnIndex];
  if (!bytes) throw new Error(`simulation missing u64 return value at ${commandIndex}/${returnIndex}`);
  const decoded = bcs.u64().parse(bytes);
  const value = Number(decoded);
  if (!Number.isSafeInteger(value)) throw new Error(`simulated u64 return value ${decoded} is not a safe integer`);
  return value;
}

function requiredLive(config: {
  privateKey: string;
  publicationId: string;
  publisherCapId: string;
  network: MorseNetwork;
  uploadRelayHost?: string | null;
  uploadRelayMaxTipMist?: number | null;
  uploadRelayTimeoutMs?: number | null;
}) {
  const sdkConfig = morseConfig({ network: config.network });
  const client = new SuiGrpcClient({
    network: config.network,
    baseUrl: sdkConfig.rpcUrl,
  });
  const keypair = Ed25519Keypair.fromSecretKey(config.privateKey);
  const wallet = KeypairAdapter.fromSecretKey(config.privateKey, client);
  // Direct upload fans slivers out to ~100 storage nodes at once. When the
  // host network cannot sustain that burst, the upload relay takes one
  // connection instead — opt-in because it charges a small capped tip.
  const uploadRelay = config.uploadRelayHost
    ? {
        host: config.uploadRelayHost,
        sendTip: { max: config.uploadRelayMaxTipMist ?? 10_000_000 },
        ...(config.uploadRelayTimeoutMs ? { timeout: config.uploadRelayTimeoutMs } : {}),
      }
    : undefined;
  const walrus = DefaultWalrusWriteAdapter.fromConfig(
    { network: config.network, suiClient: client, ...(uploadRelay ? { uploadRelay } : {}) },
    keypair,
  );
  return { sdkConfig, client, keypair, wallet, walrus };
}

export function createMorseAdapter(config: MorseAdapterConfig = {}): MorseAdapter {
  const network = normalizeNetwork(config.network);
  const privateKey = config.privateKey?.trim() || null;
  const publicationId = config.publicationId?.trim() || null;
  const publisherCapId = config.publisherCapId?.trim() || null;
  const defaultEpochs = network === 'testnet' ? 14 : 3;
  const epochs = Math.max(1, Math.floor(config.epochs ?? defaultEpochs));
  const mock = !privateKey || !publicationId || !publisherCapId;

  let live: ReturnType<typeof requiredLive> | null = null;
  function clients() {
    if (!privateKey || !publicationId || !publisherCapId) {
      throw new Error('Morse live mode requires private key, publication id, and publisher cap id');
    }
    if (!live) {
      live = requiredLive({
        privateKey,
        publicationId,
        publisherCapId,
        network,
        uploadRelayHost: config.uploadRelayHost?.trim() || null,
        uploadRelayMaxTipMist: config.uploadRelayMaxTipMist ?? null,
        uploadRelayTimeoutMs: config.uploadRelayTimeoutMs ?? null,
      });
    }
    return live;
  }

  return {
    mock,
    network,
    publicationId,
    async publishEntry(input) {
      if (mock) return mockResult(input, network, publicationId);
      const env = clients();
      const result = await addEntryFromBytes(env.wallet, env.sdkConfig, {
        walrus: env.walrus,
        publicationId: toPublicationId(publicationId!),
        publisherCapId: toPublisherCapId(publisherCapId!),
        collectionName: input.collectionName,
        name: input.name,
        bytes: input.bytes,
        contentType: input.contentType,
        upload: { epochs, deletable: true },
      });
      const aggregator = env.sdkConfig.walrusEndpoints.aggregator.replace(/\/+$/, '');
      return {
        mock: false,
        network,
        publicationId: publicationId!,
        entryId: String(result.entryId),
        revisionId: String(result.revisionId),
        blobId: result.blobId,
        blobObjectId: result.blobObjectId,
        digest: result.digest,
        blobUrl: aggregator ? `${aggregator}/v1/blobs/${encodeURIComponent(result.blobId)}` : null,
      };
    },
    async appendRevision(input) {
      if (mock) return mockRevisionResult(input, network, publicationId);
      const entryId = Number(input.entryId);
      if (!Number.isSafeInteger(entryId) || entryId < 0) throw new Error(`invalid Morse entry id for revision: ${input.entryId}`);
      const env = clients();
      const upload = await env.walrus.startBlobUpload(input.bytes, { epochs, deletable: true });
      const tx = upload.certifyTransaction;
      appendPublishDirectCall(tx, {
        packageId: env.sdkConfig.packageId,
        publicationId: publicationId!,
        publisherCapId: publisherCapId!,
        collectionName: input.collectionName,
        entryId,
        blobObjectId: upload.blobObjectId,
        contentType: input.contentType,
      });
      const simulated = await env.wallet.simulateTransaction(tx);
      // certify_blob is command 0 and publish_collection_entry_direct is
      // command 1 in the combined PTB, mirroring addEntryFromBytes.
      const revisionId = decodeU64ReturnValue(simulated, 1, 0);
      const receipt = await env.wallet.signAndExecuteTransaction(tx);
      const aggregator = env.sdkConfig.walrusEndpoints.aggregator.replace(/\/+$/, '');
      return {
        mock: false,
        network,
        publicationId: publicationId!,
        entryId: input.entryId,
        revisionId: String(revisionId),
        blobId: upload.blobId,
        blobObjectId: upload.blobObjectId,
        digest: receipt.digest,
        blobUrl: aggregator ? `${aggregator}/v1/blobs/${encodeURIComponent(upload.blobId)}` : null,
      };
    },
  };
}

export interface MorseBootstrapResult {
  network: MorseNetwork;
  publicationId: string;
  publisherCapId: string;
  ownerCapId: string | null;
  publicationDigest: string;
  collections: string[];
}

/** One-shot publication/collection bootstrap used by scripts/morse-bootstrap.ts. */
export async function bootstrapMorsePublication({
  privateKey,
  network = 'testnet',
  name,
  slug,
  collections = ['listings', 'slot-receipts'],
}: {
  privateKey: string;
  network?: MorseNetwork;
  name: string;
  slug: string;
  collections?: string[];
}): Promise<MorseBootstrapResult> {
  const env = requiredLive({
    privateKey,
    publicationId: 'bootstrap',
    publisherCapId: 'bootstrap',
    network,
  });
  const pub = await createPublication(env.wallet, env.sdkConfig, {
    name,
    slug,
  });
  for (const collectionName of collections) {
    await createCollection(env.wallet, env.sdkConfig, {
      publicationId: toPublicationId(String(pub.publicationId)),
      publisherCapId: toPublisherCapId(String(pub.publisherCapId)),
      name: collectionName,
      storageMode: 'blob',
    });
  }
  return {
    network,
    publicationId: pub.publicationId,
    publisherCapId: pub.publisherCapId,
    ownerCapId: pub.ownerCapId ?? null,
    publicationDigest: pub.digest,
    collections,
  };
}
