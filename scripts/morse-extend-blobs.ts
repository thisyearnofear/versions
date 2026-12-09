// Extend the storage lifetime of Walrus blob objects already written through
// Morse. Testnet epochs are one day, so hackathon artifacts written with the
// old 3-epoch default can expire before judging. This script is safe to run
// repeatedly: blobs already at or beyond the target end epoch are skipped.

import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { WalrusClient } from '@mysten/walrus';

type Network = 'testnet' | 'mainnet';

interface BlobStorageState {
  objectId: string;
  startEpoch: number | null;
  endEpoch: number | null;
  deletable: boolean | null;
}

function usage(): never {
  console.error(`Usage: npm run morse:extend -- <blob-object-id> [...ids] [--epochs-ahead 14] [--end-epoch N] [--dry-run]\n\nRequires MORSE_PUBLISHER_PRIVATE_KEY unless --dry-run is set.`);
  process.exit(1);
}

function parseArgs(argv: string[]) {
  const objectIds: string[] = [];
  let endEpoch: number | null = null;
  let epochsAhead = 14;
  let dryRun = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--end-epoch') {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value <= 0) usage();
      endEpoch = value;
    } else if (arg === '--epochs-ahead') {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value <= 0) usage();
      epochsAhead = value;
    } else if (arg.startsWith('0x') && /^0x[0-9a-fA-F]{64}$/.test(arg)) {
      objectIds.push(arg);
    } else {
      usage();
    }
  }
  if (objectIds.length === 0) usage();
  return { objectIds, endEpoch, epochsAhead, dryRun };
}

function graphqlUrl(network: Network): string {
  return network === 'mainnet'
    ? 'https://graphql.mainnet.sui.io/graphql'
    : 'https://graphql.testnet.sui.io/graphql';
}

async function readBlobState(network: Network, objectId: string): Promise<BlobStorageState> {
  const query = `query($id:SuiAddress!){ object(address:$id){ asMoveObject { contents { type { repr } json } } } }`;
  const response = await fetch(graphqlUrl(network), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { id: objectId } }),
  });
  if (!response.ok) throw new Error(`Sui GraphQL ${response.status} for ${objectId}`);
  const body = await response.json() as {
    data?: { object?: { asMoveObject?: { contents?: { json?: Record<string, unknown> } } } };
    errors?: Array<{ message?: string }>;
  };
  if (body.errors?.length) throw new Error(`Sui GraphQL error for ${objectId}: ${body.errors[0].message}`);
  const json = body.data?.object?.asMoveObject?.contents?.json;
  if (!json) throw new Error(`object not found or not a Move object: ${objectId}`);
  const storage = json.storage as { start_epoch?: unknown; end_epoch?: unknown } | undefined;
  return {
    objectId,
    startEpoch: typeof storage?.start_epoch === 'number' ? storage.start_epoch : null,
    endEpoch: typeof storage?.end_epoch === 'number' ? storage.end_epoch : null,
    deletable: typeof json.deletable === 'boolean' ? json.deletable : null,
  };
}

async function readBlobStateEventually(network: Network, objectId: string, expectedEndEpoch: number): Promise<BlobStorageState> {
  // GraphQL indexing can lag the executed transaction by a few seconds. The
  // extension is the only mutation here, so poll briefly before reporting the
  // old end epoch back to the operator.
  let latest = await readBlobState(network, objectId);
  for (let attempt = 0; attempt < 8 && (latest.endEpoch ?? 0) < expectedEndEpoch; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    latest = await readBlobState(network, objectId);
  }
  return latest;
}

async function main() {
  const { objectIds, endEpoch: explicitEndEpoch, epochsAhead, dryRun } = parseArgs(process.argv.slice(2));
  const network: Network = process.env.MORSE_NETWORK === 'mainnet' ? 'mainnet' : 'testnet';
  const suiClient = new SuiGrpcClient({
    network,
    baseUrl: network === 'mainnet' ? 'https://fullnode.mainnet.sui.io:443' : 'https://fullnode.testnet.sui.io:443',
  });
  const walrus = new WalrusClient({ network, suiClient });
  const systemState = await walrus.systemState();
  const currentEpoch = systemState.committee.epoch;
  const targetEndEpoch = explicitEndEpoch ?? currentEpoch + epochsAhead;

  const before = [] as BlobStorageState[];
  for (const objectId of objectIds) before.push(await readBlobState(network, objectId));

  const plan = before.map((state) => ({
    ...state,
    targetEndEpoch,
    action: state.endEpoch !== null && state.endEpoch >= targetEndEpoch ? 'skip' : 'extend',
  }));
  console.log(JSON.stringify({ network, currentEpoch, targetEndEpoch, dryRun, plan }, null, 2));
  if (dryRun) return;

  const privateKey = process.env.MORSE_PUBLISHER_PRIVATE_KEY;
  if (!privateKey) throw new Error('MORSE_PUBLISHER_PRIVATE_KEY is required unless --dry-run is set');
  const signer = Ed25519Keypair.fromSecretKey(privateKey);

  const results = [] as Array<Record<string, unknown>>;
  for (const item of plan) {
    if (item.action === 'skip') {
      results.push({ objectId: item.objectId, action: 'skipped', endEpoch: item.endEpoch });
      continue;
    }
    const { digest } = await walrus.executeExtendBlobTransaction({
      blobObjectId: item.objectId,
      endEpoch: targetEndEpoch,
      signer,
    });
    const after = await readBlobStateEventually(network, item.objectId, targetEndEpoch);
    results.push({ objectId: item.objectId, action: 'extended', digest, beforeEndEpoch: item.endEpoch, afterEndEpoch: after.endEpoch });
  }
  console.log(JSON.stringify({ network, currentEpoch, targetEndEpoch, results }, null, 2));
}

main().catch((err) => {
  console.error('Morse blob extension failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
