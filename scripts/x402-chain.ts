import { createPublicClient, fallback, http, parseAbi, type Chain } from 'viem';
import { arc, arcTestnet } from 'viem/chains';
import { networkChainId } from '../src/lib/x402-v2';

export const TRANSFER_EVENT_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

export const ERC20EvidenceAbi = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'event Transfer(address indexed from, address indexed to, uint256 value)',
]);

export function arcChainForNetwork(network: string): Chain | null {
  const chainId = networkChainId(network);
  if (chainId === arc.id) return arc;
  if (chainId === arcTestnet.id) return arcTestnet;
  return null;
}

export function createX402EvidenceClient(chain: Chain) {
  const urls = chain.id === arcTestnet.id
    ? [
      process.env.ARC_TESTNET_RPC_URL,
      'https://rpc.testnet.arc.io',
      'https://rpc.drpc.testnet.arc.io',
      'https://rpc.quicknode.testnet.arc.io',
      'https://rpc.blockdaemon.testnet.arc.io',
    ]
    : [
      process.env.ARC_MAINNET_RPC_URL,
      process.env.ARC_RPC_URL,
      'https://rpc.mainnet.arc.io',
      'https://rpc.drpc.mainnet.arc.io',
      'https://rpc.quicknode.mainnet.arc.io',
      'https://rpc.blockdaemon.mainnet.arc.io',
    ];
  const uniqueUrls = [...new Set(urls.filter((url): url is string => Boolean(url)))];
  return createPublicClient({
    chain,
    transport: fallback(uniqueUrls.map((url) => http(url))),
  });
}
