// Independent machine client for the x402 placement-scoring endpoint.
//
// Required:
//   X402_BUYER_PRIVATE_KEY=0x...  (EOA funded on the endpoint's network)
// Optional:
//   X402_ENDPOINT=https://versions.persidian.com/api/v1/x402/placement-score
//   X402_QUERY="lo-fi night drive"
//   X402_MAX_PRICE_MICRO_USDC=100000  (client-side spend cap, default $0.10)
//   X402_CLIENT_OUTPUT=docs/circle-evidence/x402-placement-score-client.json
//
// The script performs the real 402 → sign → retry flow and never prints or
// writes the buyer private key or payment signature. Use testnet unless real
// mainnet spend has been explicitly approved.

import { writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { privateKeyToAccount } from 'viem/accounts';
import { createPublicClient, decodeEventLog, http, parseAbi, type Chain } from 'viem';
import { arc, arcTestnet } from 'viem/chains';
import {
  decodeX402Header,
  encodeX402Header,
  networkChainId,
  X402PaymentPayloadSchema,
  X402PaymentRequiredSchema,
  type X402PaymentPayload,
  type X402PaymentRequirements,
  type X402ResourceInfo,
  type X402SettlementResponse,
} from '../src/lib/x402-v2';

function requireKey(name: string): `0x${string}` {
  const value = process.env[name];
  if (!value || !/^0x[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(`${name} must be a 0x-prefixed 32-byte private key`);
  }
  return value as `0x${string}`;
}

function stringExtra(requirements: X402PaymentRequirements, key: string, fallback: string): string {
  const value = requirements.extra?.[key];
  return typeof value === 'string' && value ? value : fallback;
}

const TRANSFER_EVENT_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const ERC20EvidenceAbi = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
]);

function arcChainForNetwork(network: string): Chain | null {
  const chainId = networkChainId(network);
  if (chainId === arc.id) return arc;
  if (chainId === arcTestnet.id) return arcTestnet;
  return null;
}

async function balanceSnapshot(args: {
  network: string;
  asset: string;
  buyer: string;
  payTo: string;
}): Promise<Record<string, unknown>> {
  const chain = arcChainForNetwork(args.network);
  if (!chain) return { supported: false, reason: 'chain evidence currently supports Arc networks only' };
  try {
    const client = createPublicClient({ chain, transport: http() });
    const [buyerBalance, payToBalance] = await Promise.all([
      client.readContract({
        address: args.asset as `0x${string}`,
        abi: ERC20EvidenceAbi,
        functionName: 'balanceOf',
        args: [args.buyer as `0x${string}`],
      }),
      client.readContract({
        address: args.asset as `0x${string}`,
        abi: ERC20EvidenceAbi,
        functionName: 'balanceOf',
        args: [args.payTo as `0x${string}`],
      }),
    ]);
    return {
      supported: true,
      buyerBalance: buyerBalance.toString(),
      payToBalance: payToBalance.toString(),
    };
  } catch (error) {
    return { supported: true, error: error instanceof Error ? error.message : String(error) };
  }
}

async function verifyTransferOnChain(args: {
  network: string;
  asset: string;
  transaction: string;
  buyer: string;
  payTo: string;
  amount: string;
}): Promise<Record<string, unknown>> {
  const chain = arcChainForNetwork(args.network);
  if (!chain) return { supported: false, reason: 'chain evidence currently supports Arc networks only' };
  try {
    const client = createPublicClient({ chain, transport: http() });
    const [receipt, buyerBalance, payToBalance] = await Promise.all([
      client.getTransactionReceipt({ hash: args.transaction as `0x${string}` }),
      client.readContract({
        address: args.asset as `0x${string}`,
        abi: ERC20EvidenceAbi,
        functionName: 'balanceOf',
        args: [args.buyer as `0x${string}`],
      }),
      client.readContract({
        address: args.asset as `0x${string}`,
        abi: ERC20EvidenceAbi,
        functionName: 'balanceOf',
        args: [args.payTo as `0x${string}`],
      }),
    ]);
    const transfers: Array<{ from: string; to: string; value: string }> = [];
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== args.asset.toLowerCase()) continue;
      if (log.topics[0]?.toLowerCase() !== TRANSFER_EVENT_TOPIC) continue;
      const decoded = decodeEventLog({ abi: ERC20EvidenceAbi, data: log.data, topics: log.topics });
      if (decoded.eventName !== 'Transfer') continue;
      const transfer = decoded.args as { from: string; to: string; value: bigint };
      transfers.push({ from: transfer.from, to: transfer.to, value: transfer.value.toString() });
    }
    const matchingTransfer = transfers.find((transfer) =>
      transfer.from.toLowerCase() === args.buyer.toLowerCase()
      && transfer.to.toLowerCase() === args.payTo.toLowerCase()
      && transfer.value === args.amount,
    ) ?? null;
    return {
      supported: true,
      transactionStatus: receipt.status,
      blockNumber: receipt.blockNumber.toString(),
      buyerBalance: buyerBalance.toString(),
      payToBalance: payToBalance.toString(),
      transferConfirmed: Boolean(matchingTransfer),
      matchingTransfer,
    };
  } catch (error) {
    return { supported: true, error: error instanceof Error ? error.message : String(error) };
  }
}

async function signPayment(args: {
  buyerPrivateKey: `0x${string}`;
  resource: X402ResourceInfo;
  requirements: X402PaymentRequirements;
}): Promise<X402PaymentPayload> {
  const chainId = networkChainId(args.requirements.network);
  if (!chainId) throw new Error(`unsupported network: ${args.requirements.network}`);
  const buyer = privateKeyToAccount(args.buyerPrivateKey);
  const validBefore = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const nonce = `0x${randomBytes(32).toString('hex')}` as `0x${string}`;
  const authorization = {
    from: buyer.address,
    to: args.requirements.payTo as `0x${string}`,
    value: BigInt(args.requirements.amount),
    validAfter: 0n,
    validBefore,
    nonce,
  };
  const signature = await buyer.signTypedData({
    domain: {
      name: stringExtra(args.requirements, 'name', 'USDC'),
      version: stringExtra(args.requirements, 'version', '2'),
      chainId,
      verifyingContract: args.requirements.asset as `0x${string}`,
    },
    types: {
      TransferWithAuthorization: [
        { name: 'from', type: 'address' },
        { name: 'to', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'validAfter', type: 'uint256' },
        { name: 'validBefore', type: 'uint256' },
        { name: 'nonce', type: 'bytes32' },
      ],
    },
    primaryType: 'TransferWithAuthorization',
    message: authorization,
  });
  return X402PaymentPayloadSchema.parse({
    x402Version: 2,
    resource: args.resource,
    accepted: args.requirements,
    payload: {
      signature,
      authorization: {
        from: authorization.from,
        to: authorization.to,
        value: authorization.value.toString(),
        validAfter: authorization.validAfter.toString(),
        validBefore: authorization.validBefore.toString(),
        nonce,
      },
    },
    extensions: {},
  });
}

async function postJson(endpoint: string, input: unknown, paymentHeader?: string) {
  return fetch(endpoint, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(paymentHeader ? { 'PAYMENT-SIGNATURE': paymentHeader } : {}),
    },
    body: JSON.stringify(input),
  });
}

function decodeSettlement(header: string | null): X402SettlementResponse | null {
  const decoded = decodeX402Header(header);
  return decoded && typeof decoded === 'object' ? decoded as X402SettlementResponse : null;
}

async function main() {
  const buyerPrivateKey = requireKey('X402_BUYER_PRIVATE_KEY');
  const buyer = privateKeyToAccount(buyerPrivateKey);
  const endpoint = process.env.X402_ENDPOINT || 'http://localhost:3000/api/v1/x402/placement-score';
  const maxPrice = BigInt(process.env.X402_MAX_PRICE_MICRO_USDC || '100000');
  const input = {
    query: process.env.X402_QUERY || 'lo-fi night drive coffee focus',
    limit: Number(process.env.X402_LIMIT || '3') || 3,
    targetImpressions: Number(process.env.X402_TARGET_IMPRESSIONS || '10000') || 10_000,
    budgetUsdc: process.env.X402_BUDGET_USDC || '50',
  };

  const unpaid = await postJson(endpoint, input);
  const unpaidBody = await unpaid.json().catch(() => null) as unknown;
  const requiredRaw = decodeX402Header(unpaid.headers.get('payment-required'));
  const requiredParse = X402PaymentRequiredSchema.safeParse(requiredRaw);
  if (unpaid.status !== 402 || !requiredParse.success) {
    throw new Error(`expected HTTP 402 with a valid PAYMENT-REQUIRED header; got ${unpaid.status}: ${JSON.stringify(unpaidBody)}`);
  }
  const required = requiredParse.data;
  const requirements = required.accepts[0];
  if (BigInt(requirements.amount) > maxPrice) {
    throw new Error(`refusing to pay ${requirements.amount} micro-USDC; client cap is ${maxPrice.toString()}`);
  }

  const chainBalanceBefore = await balanceSnapshot({
    network: requirements.network,
    asset: requirements.asset,
    buyer: buyer.address,
    payTo: requirements.payTo,
  });

  const payment = await signPayment({
    buyerPrivateKey,
    resource: required.resource,
    requirements,
  });
  const paymentHeader = encodeX402Header(payment);

  const attempts: Array<Record<string, unknown>> = [];
  let paidBody: unknown = null;
  let settlement: X402SettlementResponse | null = null;
  let finalStatus = 0;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const paid = await postJson(endpoint, input, paymentHeader);
    finalStatus = paid.status;
    paidBody = await paid.json().catch(() => null) as unknown;
    settlement = decodeSettlement(paid.headers.get('payment-response'));
    attempts.push({
      attempt,
      status: paid.status,
      settlementSuccess: settlement?.success ?? null,
      errorReason: settlement?.errorReason ?? null,
      transaction: settlement?.transaction ?? null,
    });
    if (paid.status === 200 && settlement?.success) break;
    if (settlement?.errorReason !== 'settlement_pending') break;
    await new Promise((resolve) => setTimeout(resolve, 2500));
  }

  const chainVerification = finalStatus === 200 && settlement?.success && settlement.transaction
    ? await verifyTransferOnChain({
      network: settlement.network || requirements.network,
      asset: requirements.asset,
      transaction: settlement.transaction,
      buyer: buyer.address,
      payTo: requirements.payTo,
      amount: requirements.amount,
    })
    : null;

  const artifact = {
    generatedAt: new Date().toISOString(),
    endpoint,
    buyer: buyer.address,
    input,
    clientSpendCapMicroUsdc: maxPrice.toString(),
    discovery: {
      status: unpaid.status,
      resource: required.resource,
      requirements,
    },
    chainBalanceBefore,
    attempts,
    finalStatus,
    chainVerification,
    settlement: settlement ? {
      success: settlement.success,
      transaction: settlement.transaction,
      network: settlement.network,
      payer: settlement.payer,
      amount: settlement.amount,
      errorReason: settlement.errorReason,
      extensions: settlement.extensions,
    } : null,
    responseBody: paidBody,
  };
  const output = process.env.X402_CLIENT_OUTPUT;
  if (output) writeFileSync(output, `${JSON.stringify(artifact, null, 2)}\n`);
  console.log(JSON.stringify(artifact, null, 2));
  if (!(finalStatus === 200 && settlement?.success)) process.exitCode = 1;
}

void main();
