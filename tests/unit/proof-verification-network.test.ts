import { afterEach, describe, expect, it, vi } from 'vitest';
import { arcRpcCandidatesForNetwork, arcRpcForNetwork, arcTxSucceeded, normalizeArcNetwork } from '../../src/services/proof-verification';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('normalizeArcNetwork', () => {
  it('treats explicit mainnet as mainnet', () => {
    expect(normalizeArcNetwork('mainnet')).toBe('mainnet');
  });

  it('defaults testnet, missing, and unknown values to testnet', () => {
    expect(normalizeArcNetwork('testnet')).toBe('testnet');
    expect(normalizeArcNetwork(null)).toBe('testnet');
    expect(normalizeArcNetwork(undefined)).toBe('testnet');
    expect(normalizeArcNetwork('devnet')).toBe('testnet');
  });
});

describe('arcRpcForNetwork', () => {
  it('uses the configured RPC when it matches the evidence network', () => {
    expect(arcRpcForNetwork('testnet', 'https://rpc.testnet.arc.io')).toBe('https://rpc.testnet.arc.io');
    expect(arcRpcForNetwork('mainnet', 'https://rpc.mainnet.arc.io')).toBe('https://rpc.mainnet.arc.io');
  });

  it('falls back to the canonical RPC when the configured RPC is for the other network', () => {
    // The critical mixed-evidence case: production configured for testnet must
    // still verify mainnet receipts against mainnet.
    expect(arcRpcForNetwork('mainnet', 'https://rpc.testnet.arc.io')).toBe('https://rpc.mainnet.arc.io');
    expect(arcRpcForNetwork('testnet', 'https://rpc.mainnet.arc.io')).toBe('https://rpc.testnet.arc.io');
  });

  it('uses canonical endpoints when nothing is configured', () => {
    expect(arcRpcForNetwork('mainnet', undefined)).toBe('https://rpc.mainnet.arc.io');
    expect(arcRpcForNetwork('testnet', undefined)).toBe('https://rpc.testnet.arc.io');
  });

  it('treats third-party endpoints without testnet in the host as mainnet-compatible', () => {
    expect(arcRpcForNetwork('mainnet', 'https://arc-mainnet.g.alchemy.com/v2/key')).toBe('https://arc-mainnet.g.alchemy.com/v2/key');
  });
});

describe('arcRpcCandidatesForNetwork', () => {
  it('keeps the configured network-matching RPC first and adds public fallbacks', () => {
    const urls = arcRpcCandidatesForNetwork('mainnet', 'https://arc-mainnet.g.alchemy.com/v2/key');
    expect(urls[0]).toBe('https://arc-mainnet.g.alchemy.com/v2/key');
    expect(urls).toContain('https://rpc.mainnet.arc.io');
    expect(urls).toContain('https://rpc.drpc.mainnet.arc.io');
    expect(urls).toContain('https://rpc.quicknode.mainnet.arc.io');
  });
});

describe('arcTxSucceeded', () => {
  const hash = '0x43e5386feaf322c62966140246529bda157d073f05bc70abd09b2f6d5bc76dcf';

  function rpcJson(id: number, result: unknown): Response {
    return new Response(JSON.stringify({ jsonrpc: '2.0', id, result }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }

  it('falls back to another Arc RPC endpoint when the first index is missing the receipt', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: unknown, init?: { body?: unknown }) => {
      const url = String(input);
      const request = JSON.parse(String(init?.body ?? '{}')) as { id: number; method: string };
      const result = url.includes('rpc.drpc.mainnet.arc.io') && request.method === 'eth_getTransactionReceipt'
        ? { status: '0x1', transactionHash: hash }
        : null;
      return rpcJson(request.id, result);
    }));

    expect(await arcTxSucceeded([
      'https://rpc.mainnet.arc.io',
      'https://rpc.drpc.mainnet.arc.io',
    ], hash)).toBe(true);
  });

  it('uses block receipts when the direct receipt index is missing', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: unknown, init?: { body?: unknown }) => {
      const request = JSON.parse(String(init?.body ?? '{}')) as { id: number; method: string };
      let result: unknown = null;
      if (request.method === 'eth_getTransactionByHash') result = { blockNumber: '0x227b6e2' };
      if (request.method === 'eth_getBlockReceipts') result = [{ status: '0x1', transactionHash: hash }];
      return rpcJson(request.id, result);
    }));

    expect(await arcTxSucceeded(['https://rpc.mainnet.arc.io'], hash)).toBe(true);
  });
});
