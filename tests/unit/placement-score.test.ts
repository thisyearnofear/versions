// MODULAR: paid placement scoring tests. The key contract is that the paid
// endpoint adds decision value beyond raw browse: normalized scores, explicit
// price arithmetic, attribution/disclosure evidence, and the next safe action.

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

const { getTestDb: _getTestDb, initTestDb: _initTestDb, resetTestDb: _resetTestDb } = await import('../helpers/db');
const { vi: _vi } = await import('vitest');
_vi.mock('@/lib/db', () => ({
  get db() { return _getTestDb(); },
}));

const { createPlacementScoreService } = await import('../../src/services/placement-score');
const { createMarketplaceService } = await import('../../src/services/marketplace');
const { createListingsService } = await import('../../src/services/listings');
const { AGREEMENT_VERSION } = await import('../../src/lib/agreement');

const SUPPLIER = `0x${'a'.repeat(40)}`;

beforeAll(async () => {
  await _initTestDb();
});

beforeEach(async () => {
  await _resetTestDb();
});

async function seedListing(input: {
  title: string;
  tier: 'free' | 'paid';
  model?: 'flat' | 'cpm';
  flatFeeUsdc?: string;
  cpmUsdc?: string;
}) {
  const res = await createListingsService().create({
    supplierWallet: SUPPLIER,
    kind: 'placement',
    title: input.title,
    supplierName: 'Cold Brew Co',
    summary: 'Coffee objects for lo-fi night-drive videos.',
    tags: ['coffee', 'focus', 'night-drive'],
    images: ['ipfs://creative-1'],
    tier: input.tier,
    pricing:
      input.tier === 'paid'
        ? input.model === 'cpm'
          ? { model: 'cpm', cpmUsdc: input.cpmUsdc ?? '4.5' }
          : { model: 'flat', flatFeeUsdc: input.flatFeeUsdc ?? '30' }
        : null,
    agreementVersion: AGREEMENT_VERSION,
  });
  if (!res.ok) throw new Error(`listing seed failed: ${res.code}`);
  return res.listing.id;
}

function service() {
  return createPlacementScoreService({ marketplace: createMarketplaceService() });
}

describe('placement scoring', () => {
  it('normalizes CPM cost, budget fit and affordable impressions for machine buyers', async () => {
    await seedListing({ title: 'CPM Cold Brew Kit', tier: 'paid', model: 'cpm', cpmUsdc: '4.5' });
    const result = await service().score({
      query: 'coffee focus night-drive',
      limit: 5,
      targetImpressions: 10_000,
      budgetUsdc: '30',
    });
    const rec = result.recommendations.find((row) => row.title === 'CPM Cold Brew Kit');
    expect(rec).toBeDefined();
    expect(rec?.price).toMatchObject({
      model: 'cpm',
      cpm_usdc: '4.5',
      estimated_cost_usdc: '45',
      budget_usdc: '30',
      within_budget: false,
      target_impressions: 10_000,
      affordable_impressions: 6666,
    });
    expect(rec?.action).toMatchObject({ type: 'reserve_paid_slot', method: 'POST', endpoint: '/api/v1/slots' });
    expect(rec?.disclosure).toBeTruthy();
    expect(result.scoring.version).toBe('placement-score-v1');
  });

  it('marks a flat-fee placement within budget and preserves attribution evidence', async () => {
    await seedListing({ title: 'Flat Cold Brew Kit', tier: 'paid', model: 'flat', flatFeeUsdc: '25' });
    const result = await service().score({
      query: 'coffee focus flat-case',
      limit: 5,
      budgetUsdc: '30',
    });
    const rec = result.recommendations.find((row) => row.title === 'Flat Cold Brew Kit');
    expect(rec?.price).toMatchObject({
      model: 'flat',
      flat_fee_usdc: '25',
      estimated_cost_usdc: '25',
      within_budget: true,
    });
    expect(rec?.attribution.text).toContain('#ad');
    expect(rec?.evidence.public_attribution_path).toBe(`/listings/${rec?.listing_id}`);
  });

  it('keeps free inventory actionably free without pretending it is a paid reservation', async () => {
    await seedListing({ title: 'Free Cold Brew Kit', tier: 'free' });
    const result = await service().score({ query: 'coffee focus free-case', limit: 5 });
    const rec = result.recommendations.find((row) => row.title === 'Free Cold Brew Kit');
    expect(rec?.price).toMatchObject({ model: 'free', estimated_cost_usdc: '0' });
    expect(rec?.action).toMatchObject({ type: 'copy_credit', method: null, endpoint: null });
    expect(rec?.disclosure).toBeNull();
  });

  it('normalizes the marketplace fit score onto a bounded 0-100 decision scale', async () => {
    await seedListing({ title: 'Free Cold Brew Kit', tier: 'free' });
    const result = await service().score({ query: 'coffee focus night-drive score-case', limit: 5 });
    const rec = result.recommendations[0];
    expect(rec.fit_score).toBeGreaterThanOrEqual(0);
    expect(rec.fit_score).toBeLessThanOrEqual(100);
    expect(rec.fit_score_raw).toBeLessThanOrEqual(10);
    expect(['high', 'medium', 'low']).toContain(rec.fit_band);
  });
});
