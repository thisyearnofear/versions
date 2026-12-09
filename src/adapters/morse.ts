// MODULAR: Morse/Walrus write adapter. Live mode publishes bytes through
// Morse (Walrus upload + Sui entry registration); mock mode is deterministic
// so the marketplace demo still runs with zero external dependencies. The
// service layer owns queueing/retry semantics — this adapter only writes.

import { createHash } from 'crypto';
import { SuiGrpcClient } from '@mysten/sui/grpc';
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
}

export interface MorsePublishInput {
  collectionName: string;
  name: string;
  bytes: Uint8Array;
  contentType: string;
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

function requiredLive(config: {
  privateKey: string;
  publicationId: string;
  publisherCapId: string;
  network: MorseNetwork;
}) {
  const sdkConfig = morseConfig({ network: config.network });
  const client = new SuiGrpcClient({
    network: config.network,
    baseUrl: sdkConfig.rpcUrl,
  });
  const keypair = Ed25519Keypair.fromSecretKey(config.privateKey);
  const wallet = KeypairAdapter.fromSecretKey(config.privateKey, client);
  const walrus = DefaultWalrusWriteAdapter.fromConfig(
    { network: config.network, suiClient: client },
    keypair,
  );
  return { sdkConfig, client, keypair, wallet, walrus };
}

export function createMorseAdapter(config: MorseAdapterConfig = {}): MorseAdapter {
  const network = normalizeNetwork(config.network);
  const privateKey = config.privateKey?.trim() || null;
  const publicationId = config.publicationId?.trim() || null;
  const publisherCapId = config.publisherCapId?.trim() || null;
  const epochs = Math.max(1, Math.floor(config.epochs ?? 3));
  const mock = !privateKey || !publicationId || !publisherCapId;

  let live: ReturnType<typeof requiredLive> | null = null;
  function clients() {
    if (!privateKey || !publicationId || !publisherCapId) {
      throw new Error('Morse live mode requires private key, publication id, and publisher cap id');
    }
    if (!live) {
      live = requiredLive({ privateKey, publicationId, publisherCapId, network });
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
