// One-shot operational script: sweep leftover USDC from the isolated demo
// wallets (buyer + platform treasury) back to the operator wallet after the
// Arc mainnet demo run. Leaves a small gas buffer on each wallet.
//
// Usage (on the VPS):
//   SWEEP_TARGET=0x… npx tsx scripts/arc-sweep.ts

import { config as dotenvConfig } from 'dotenv';
dotenvConfig({ path: '.env.local' });
dotenvConfig();

const RPC = 'https://rpc.mainnet.arc.io';
const USDC = '0x3600000000000000000000000000000000000000' as const;
const GAS_BUFFER = 20_000n; // 0.02 USDC at 6 decimals, left for gas

async function usdcBalance(addr: string): Promise<bigint> {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: [addr, 'latest'] }),
  });
  const body = (await res.json()) as { result?: string };
  return BigInt(body.result || '0x0');
}

async function sweep(label: string, keyEnv: string, from: string, to: string) {
  const key = process.env[keyEnv];
  if (!key || !from) { console.log(`${label}: skipped (no key/address)`); return; }
  const { createWalletClient, createPublicClient, http, defineChain, encodeFunctionData, erc20Abi } = await import('viem');
  const { privateKeyToAccount } = await import('viem/accounts');
  const arc = defineChain({
    id: 5042,
    name: 'Arc',
    nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
    rpcUrls: { default: { http: [RPC] } },
  });
  const account = privateKeyToAccount(key as `0x${string}`);
  const wallet = createWalletClient({ account, chain: arc, transport: http(RPC) });
  const publicClient = createPublicClient({ chain: arc, transport: http(RPC) });

  // balance is reported at 18dp by eth_getBalance but the USDC contract
  // settles at 6dp — the runbook's forward used parseUnits(x, 6) and worked,
  // so convert: on-chain units = balance18 / 1e12
  const bal18 = await usdcBalance(from);
  const bal6 = bal18 / 10n ** 12n;
  const send = bal6 > GAS_BUFFER ? bal6 - GAS_BUFFER : 0n;
  console.log(`${label}: balance ${(Number(bal6) / 1e6).toFixed(4)} USDC, sending ${(Number(send) / 1e6).toFixed(4)} -> ${to}`);
  if (send <= 0n) { console.log(`${label}: nothing to send`); return; }
  const hash = await wallet.sendTransaction({
    to: USDC,
    data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to as `0x${string}`, send] }),
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log(`${label}: ${receipt.status} tx ${hash}`);
}

async function main() {
  const to = process.env.SWEEP_TARGET;
  if (!to) throw new Error('SWEEP_TARGET env required (destination 0x address)');
  await sweep('buyer', 'ARC_WALRUS_BUYER_PRIVATE_KEY', process.env.ARC_WALRUS_BUYER_WALLET || '', to);
  await sweep('platform', 'ARC_WALRUS_DEMO_PRIVATE_KEY', process.env.ARC_WALRUS_DEMO_WALLET || '', to);
  await sweep('supplier', 'ARC_WALRUS_SUPPLIER_PRIVATE_KEY', process.env.ARC_WALRUS_SUPPLIER_WALLET || '', to);
}

main().catch((err) => { console.error(err instanceof Error ? err.message : err); process.exit(1); });
