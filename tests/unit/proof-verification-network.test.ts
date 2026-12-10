import { describe, expect, it } from 'vitest';
import { arcRpcForNetwork, normalizeArcNetwork } from '../../src/services/proof-verification';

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
