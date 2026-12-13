import './load-env';
// One-shot operational script: swap SUI -> WAL on Sui mainnet via the 7k
// meta-aggregator, using the Morse publisher key. Exists because Walrus
// storage must be paid in WAL and exchanges don't always list it.
//
// Usage (on the VPS, repo root):
//   set -a; source .env; set +a
//   SWAP_SUI_AMOUNT=1 npx tsx scripts/sui-wal-swap.ts
//
// Safety properties:
//   - amount is small and explicit (default 1 SUI, override via env)
//   - quotes are printed before execution; aborts if best output < MIN_WAL
//   - cetus provider disabled: its SDK still depends on deprecated JSON-RPC
//     fullnode methods, which public mainnet nodes no longer serve

import { MetaAg } from '@7kprotocol/sdk-ts';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { fromBase64 } from '@mysten/sui/utils';

const SUI_TYPE = '0x2::sui::SUI';
const WAL_TYPE =
  '0x356a26eb9e012a68958082340d4c4116e7f55615cf27affcff209cf0ae544f59::wal::WAL';
const MIN_WAL_OUT = Number(process.env.MIN_WAL_OUT || '1');

async function main() {
  const privateKey = process.env.MORSE_PUBLISHER_PRIVATE_KEY;
  if (!privateKey) {
    console.error('MORSE_PUBLISHER_PRIVATE_KEY is required.');
    process.exit(1);
  }
  const amountSui = Number(process.env.SWAP_SUI_AMOUNT || '1');
  if (!(amountSui > 0 && amountSui <= 2)) {
    console.error(`refusing amount ${amountSui}: cap is 2 SUI per run by design`);
    process.exit(1);
  }
  const amountIn = BigInt(Math.round(amountSui * 1e9)).toString();

  // same endpoint the morse adapter resolves for mainnet
  const client = new SuiGrpcClient({ network: 'mainnet', baseUrl: 'https://fullnode.mainnet.sui.io' });
  const keypair = Ed25519Keypair.fromSecretKey(privateKey);
  const sender = keypair.getPublicKey().toSuiAddress();
  console.log(`sender=${sender}`);
  console.log(`swapping ${amountSui} SUI -> WAL`);

  const metaAg = new MetaAg({
    client,
    slippageBps: 100,
    providers: { cetus: { disabled: true }, bluefin7k: { disabled: true }, okx: { disabled: true } },
  });

  const quotes = await metaAg.quote({
    amountIn,
    coinTypeIn: SUI_TYPE,
    coinTypeOut: WAL_TYPE,
  });
  if (!quotes.length) {
    console.error('no quotes returned by any provider');
    process.exit(1);
  }
  const best = quotes.sort(
    (a, b) => Number(b.simulatedAmountOut || b.amountOut) - Number(a.simulatedAmountOut || a.amountOut),
  )[0];
  for (const q of quotes) {
    console.log(`quote ${q.provider}: ${Number(q.amountOut) / 1e9} WAL`);
  }
  const bestWal = Number(best.simulatedAmountOut || best.amountOut) / 1e9;
  console.log(`best: ${best.provider} -> ~${bestWal} WAL`);
  if (bestWal < MIN_WAL_OUT) {
    console.error(`best output ${bestWal} WAL below floor ${MIN_WAL_OUT} — aborting before execution`);
    process.exit(1);
  }

  const result = await metaAg.fastSwap({
    quote: best,
    signer: sender,
    // fastSwap hands base64 tx bytes; the v2 keypair wants raw bytes and
    // returns { bytes, signature }, which is exactly the shape it expects back.
    signTransaction: async (txBytes: string) => keypair.signTransaction(fromBase64(txBytes)),
  } as never);
  console.log('swap executed, digest:', typeof result === 'string' ? result : (result as { digest?: string }).digest);
}

main().catch((err) => {
  console.error('swap failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
