// Live Circle Facilitator x402 smoke evidence for Arc testnet.
//
// Required:
//   X402_SMOKE_BUYER_PRIVATE_KEY=0x...  (Arc testnet EOA funded with test USDC)
// Optional:
//   X402_SMOKE_SELLER_PRIVATE_KEY=0x... (ephemeral seller; generated when absent)
//   X402_SMOKE_AMOUNT_MICRO_USDC=50000
//   X402_SMOKE_OUTPUT=docs/circle-evidence/x402-facilitator-smoke.json
//
// The script never prints or writes private keys. It uses testnet by default;
// do not point it at mainnet without explicit operational approval.

import { writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { createPublicClient, http, parseAbi } from 'viem';
import { arcTestnet } from 'viem/chains';
import { createCircleFacilitatorService } from '../src/services/circle-facilitator';
import { paymentIdentifierFor, type X402PaymentPayload } from '../src/lib/x402-v2';

const ARC_TESTNET_USDC = '0x3600000000000000000000000000000000000000' as const;
const NETWORK = 'eip155:5042002' as const;

function requireKey(name: string): `0x${string}` {
  const value = process.env[name];
  if (!value || !/^0x[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(`${name} must be a 0x-prefixed 32-byte private key`);
  }
  return value as `0x${string}`;
}

async function signExactPayment(args: {
  buyerPrivateKey: `0x${string}`;
  payTo: `0x${string}`;
  amount: string;
  resource: { url: string; description: string; mimeType: string };
  requirements: {
    scheme: 'exact';
    network: string;
    amount: string;
    asset: string;
    payTo: string;
    maxTimeoutSeconds: number;
    extra: Record<string, unknown>;
  };
}): Promise<X402PaymentPayload> {
  const buyer = privateKeyToAccount(args.buyerPrivateKey);
  const validBefore = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const nonce = `0x${randomBytes(32).toString('hex')}` as `0x${string}`;
  const authorization = {
    from: buyer.address,
    to: args.payTo,
    value: BigInt(args.amount),
    validAfter: 0n,
    validBefore,
    nonce,
  };
  const signature = await buyer.signTypedData({
    domain: {
      name: 'USDC',
      version: '2',
      chainId: 5042002,
      verifyingContract: ARC_TESTNET_USDC,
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
  return {
    x402Version: 2,
    resource: args.resource,
    accepted: args.requirements as X402PaymentPayload['accepted'],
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
  };
}

async function main() {
  const buyerPrivateKey = requireKey('X402_SMOKE_BUYER_PRIVATE_KEY');
  const buyer = privateKeyToAccount(buyerPrivateKey);
  const sellerPrivateKey = (process.env.X402_SMOKE_SELLER_PRIVATE_KEY || generatePrivateKey()) as `0x${string}`;
  const seller = privateKeyToAccount(sellerPrivateKey);
  const amount = process.env.X402_SMOKE_AMOUNT_MICRO_USDC || '50000';
  if (!/^\d+$/.test(amount) || BigInt(amount) <= 0n) {
    throw new Error('X402_SMOKE_AMOUNT_MICRO_USDC must be a positive integer');
  }

  const publicClient = createPublicClient({
    chain: arcTestnet,
    transport: http(process.env.ARC_TESTNET_RPC_URL || 'https://rpc.testnet.arc.io'),
  });
  const erc20 = parseAbi(['function balanceOf(address) view returns (uint256)']);
  const buyerBalanceBefore = await publicClient.readContract({
    address: ARC_TESTNET_USDC,
    abi: erc20,
    functionName: 'balanceOf',
    args: [buyer.address],
  });

  const requirements = {
    scheme: 'exact' as const,
    network: NETWORK,
    amount,
    asset: ARC_TESTNET_USDC,
    payTo: seller.address,
    maxTimeoutSeconds: 12,
    extra: { name: 'USDC', version: '2', assetTransferMethod: 'eip3009' },
  };
  const resource = {
    url: process.env.X402_SMOKE_RESOURCE_URL || 'https://versions.persidian.com/api/v1/x402/placement-score',
    description: 'VERSIONS placement scoring smoke test',
    mimeType: 'application/json',
  };
  const payload = await signExactPayment({
    buyerPrivateKey,
    payTo: seller.address,
    amount,
    resource,
    requirements,
  });
  const paymentId = paymentIdentifierFor(payload);
  const service = createCircleFacilitatorService({
    network: NETWORK,
    asset: ARC_TESTNET_USDC,
    payTo: seller.address,
    sellerPrivateKey,
    mock: false,
  });
  const result = await service.settleExact({ paymentId, payload, requirements, resource });
  const [buyerBalanceAfter, sellerBalanceAfter] = await Promise.all([
    publicClient.readContract({ address: ARC_TESTNET_USDC, abi: erc20, functionName: 'balanceOf', args: [buyer.address] }),
    publicClient.readContract({ address: ARC_TESTNET_USDC, abi: erc20, functionName: 'balanceOf', args: [seller.address] }),
  ]);

  const artifact = {
    generatedAt: new Date().toISOString(),
    network: NETWORK,
    asset: ARC_TESTNET_USDC,
    amountMicroUsdc: amount,
    buyer: buyer.address,
    buyerBalanceBefore: buyerBalanceBefore.toString(),
    buyerBalanceAfter: buyerBalanceAfter.toString(),
    payTo: seller.address,
    sellerBalanceAfter: sellerBalanceAfter.toString(),
    paymentId,
    result,
  };
  const output = process.env.X402_SMOKE_OUTPUT;
  if (output) writeFileSync(output, `${JSON.stringify(artifact, null, 2)}\n`);
  console.log(JSON.stringify(artifact, null, 2));
  if (!result.ok) process.exitCode = 1;
}

void main();
