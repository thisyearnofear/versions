// One-shot preflight + treasury funding for the Arc mainnet demo run.
// Checks buyer/platform/supplier balances on Arc mainnet, optionally forwards
// gas money from buyer to platform treasury, and reports Sui-side state.
//
// Usage:
//   npx tsx scripts/arc-mainnet-preflight.ts            # report only
//   npx tsx scripts/arc-mainnet-preflight.ts --fund     # forward 2 USDC buyer -> platform
//
// Reads keys from .env.local (or process env).

import { config as dotenvConfig } from 'dotenv';
dotenvConfig({ path: '.env.local' });
dotenvConfig();

const RPC = 'https://rpc.mainnet.arc.io';
const buyer = process.env.ARC_WALRUS_BUYER_WALLET || '';
const platform = process.env.ARC_WALRUS_DEMO_WALLET || '';
const supplier = process.env.ARC_WALRUS_SUPPLIER_WALLET || '';

async function rpc(method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: unknown; error?: { message?: string } };
  if (body.error) throw new Error(body.error.message || 'rpc error');
  return body.result;
}

async function usdcBalance(addr: string): Promise<number> {
  const hex = (await rpc('eth_getBalance', [addr, 'latest'])) as string;
  return Number(BigInt(hex)) / 1e18;
}

async function main() {
  console.log('Arc mainnet balances:');
  for (const [label, addr] of [['buyer', buyer], ['platform', platform], ['supplier', supplier]] as const) {
    if (!addr) { console.log(`  ${label}: (no address configured)`); continue; }
    console.log(`  ${label} ${addr}: ${await usdcBalance(addr)} USDC`);
  }

  if (process.argv.includes('--fund')) {
    const buyerKey = process.env.ARC_WALRUS_BUYER_PRIVATE_KEY;
    if (!buyerKey) throw new Error('ARC_WALRUS_BUYER_PRIVATE_KEY missing');
    const { createWalletClient, createPublicClient, http, parseUnits, defineChain } = await import('viem');
    const { privateKeyToAccount } = await import('viem/accounts');
    const arc = defineChain({
      id: 5042,
      name: 'Arc',
      nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
      rpcUrls: { default: { http: [RPC] } },
    });
    const account = privateKeyToAccount(buyerKey as `0x${string}`);
    const wallet = createWalletClient({ account, chain: arc, transport: http(RPC) });
    const publicClient = createPublicClient({ chain: arc, transport: http(RPC) });
    const amount = parseUnits('2', 6);
    console.log(`forwarding 2 USDC buyer -> platform ${platform} …`);
    const { encodeFunctionData, erc20Abi } = await import('viem');
    const hash = await wallet.sendTransaction({
      to: '0x3600000000000000000000000000000000000000' as `0x${string}`,
      data: encodeFunctionData({
        abi: erc20Abi,
        functionName: 'transfer',
        args: [platform as `0x${string}`, amount],
      }),
    });
    console.log(`tx submitted: ${hash}`);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    console.log(`status: ${receipt.status} (block ${receipt.blockNumber})`);
    console.log(`platform balance now: ${await usdcBalance(platform)} USDC`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
