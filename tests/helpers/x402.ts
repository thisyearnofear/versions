// Shared x402 exact-payment signing helper for tests. Uses well-known local
// Hardhat keys only; these are never production credentials.

import { randomBytes } from 'node:crypto';
import { privateKeyToAccount } from 'viem/accounts';
import {
  networkChainId,
  type X402PaymentPayload,
  type X402PaymentRequirements,
  type X402ResourceInfo,
} from '@/lib/x402-v2';
import { TEST_KEYS } from './sig';

export const BUYER_PRIVATE_KEY = TEST_KEYS.acc1 as `0x${string}`;

export function encodePaymentHeader(payload: X402PaymentPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
}

export function decodeHeader<T>(value: string | null): T {
  if (!value) throw new Error('missing encoded x402 header');
  return JSON.parse(Buffer.from(value, 'base64').toString('utf8')) as T;
}

export async function signExactPayment(args: {
  requirements: X402PaymentRequirements;
  resource: X402ResourceInfo;
  buyerPrivateKey?: `0x${string}`;
  validForSeconds?: number;
  nonce?: `0x${string}`;
}): Promise<X402PaymentPayload> {
  const buyer = privateKeyToAccount(args.buyerPrivateKey ?? BUYER_PRIVATE_KEY);
  const chainId = networkChainId(args.requirements.network);
  if (!chainId) throw new Error(`bad test network ${args.requirements.network}`);
  const validBefore = BigInt(Math.floor(Date.now() / 1000) + (args.validForSeconds ?? 3600));
  const nonce = args.nonce ?? (`0x${randomBytes(32).toString('hex')}` as `0x${string}`);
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
      name: 'USDC',
      version: '2',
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
  return {
    x402Version: 2,
    resource: args.resource,
    accepted: {
      ...args.requirements,
      extra: {
        ...(args.requirements.extra ?? {}),
        assetTransferMethod: 'eip3009',
      },
    },
    payload: {
      signature,
      authorization: {
        from: authorization.from,
        to: authorization.to,
        value: authorization.value.toString(),
        validAfter: authorization.validAfter.toString(),
        validBefore: authorization.validBefore.toString(),
        nonce: authorization.nonce,
      },
    },
    extensions: {},
  };
}
