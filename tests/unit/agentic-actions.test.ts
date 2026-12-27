import { afterEach, describe, expect, it, vi } from 'vitest';
import { sharedReadActions as marketplaceReadActions } from '../../public/agentic-marketplace/shared-actions.js';
import { registerActions as registerMarketplaceBridgeActions } from '../../public/agentic-marketplace/bridge/bridge-actions.js';
import { apiBase, kitItemFromListing, verifierPageUrl } from '../../public/agentic-marketplace/marketplace-api.js';
import { sharedReadActions as verifierReadActions } from '../../public/agentic-verifier/shared-actions.js';
import { registerActions as registerVerifierBridgeActions } from '../../public/agentic-verifier/bridge/bridge-actions.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

type ActionDefinition = {
  name: string;
  effect: string;
  availability?: string;
  callerOrigins?: string[];
};

function registered(register: (actions: { register: (definition: ActionDefinition) => void }) => void): ActionDefinition[] {
  const definitions: ActionDefinition[] = [];
  register({ register: (definition) => definitions.push(definition) });
  return definitions;
}

describe('Open Agentic Web action exposure', () => {
  it('offers public reads directly on the marketplace page without sharing visitor kit state', () => {
    const actions = marketplaceReadActions() as ActionDefinition[];
    expect(actions.map((action) => action.name)).toEqual([
      'get_site_state',
      'search_marketplace',
      'get_listing',
      'get_usage_summary',
    ]);
    expect(actions.every((action) => action.effect === 'read')).toBe(true);
    expect(actions.every((action) => action.availability === 'local-only')).toBe(true);
    expect(actions.every((action) => action.callerOrigins?.length === 0)).toBe(true);
  });

  it('shares only public read actions through the marketplace bridge', () => {
    const actions = registered(registerMarketplaceBridgeActions);
    expect(actions.map((action) => action.name)).not.toContain('get_kit');
    expect(actions.map((action) => action.name)).not.toContain('add_to_kit');
    expect(actions.map((action) => action.name)).not.toContain('remove_from_kit');
    expect(actions.every((action) => action.effect === 'read')).toBe(true);
    expect(actions.every((action) => action.availability === 'bridge')).toBe(true);
    expect(actions.every((action) => action.callerOrigins?.includes('*'))).toBe(true);
  });

  it('shares only read-only proof evidence through the verifier bridge', () => {
    const pageActions = verifierReadActions() as ActionDefinition[];
    const bridgeActions = registered(registerVerifierBridgeActions);
    expect(pageActions.every((action) => action.availability === 'local-only')).toBe(true);
    expect(bridgeActions).toHaveLength(5);
    expect(bridgeActions.every((action) => action.effect === 'read')).toBe(true);
    expect(bridgeActions.every((action) => action.availability === 'bridge')).toBe(true);
    expect(bridgeActions.every((action) => action.callerOrigins?.includes('*'))).toBe(true);
  });

  it('keeps production catalog reads same-origin while linking the verifier on the API origin', () => {
    vi.stubGlobal('location', {
      hostname: 'versions.persidian.com',
      origin: 'https://versions.persidian.com',
      search: '',
    });
    expect(apiBase()).toBe('https://versions.persidian.com');
    expect(verifierPageUrl()).toBe('https://api.versions.persidian.com/agentic-verifier/index.html');
  });

  it('never puts usable creative or credit into a paid kit item', () => {
    const item = kitItemFromListing({
      id: 'listing-paid',
      kind: 'placement',
      tier: 'paid',
      title: 'Paid placement',
      supplier_name: 'Supplier',
      attribution_text: 'must not ship',
      attribution_url: 'https://versions.persidian.com/listings/listing-paid',
      audio_path: 'data/uploads/audio.mp3',
      images: ['https://cdn.example.com/image.png'],
      pricing: { model: 'flat', flatFeeUsdc: '25.00' },
      disclosure: { label: '#ad', statement: 'Sponsored placement arranged through VERSIONS.' },
    });
    expect(item.tier).toBe('paid');
    expect(item.attributionText).toBe('');
    expect(item.media).toEqual([]);
    expect(item.disclosure?.label).toBe('#ad');
  });
});
