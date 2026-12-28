// MODULAR: paid placement scoring — the machine-consumable decision layer
// above public browse. Public search remains free discovery; this service
// turns a campaign query into ranked, price-normalized, action-ready
// recommendations after an x402 payment.

import type { MarketplaceRow, MarketplaceService } from './marketplace';
import type { PlacementScoreRequestValidated } from '../lib/validation';
import { formatMicroUsdc, parseAmountToMicroUsdc } from '../lib/x402';
import type { Disclosure, ListingPricing } from '../lib/types';

export interface PlacementScorePrice {
  model: 'free' | 'flat' | 'cpm' | 'unknown';
  flat_fee_usdc?: string;
  cpm_usdc?: string;
  estimated_cost_usdc: string | null;
  budget_usdc: string | null;
  within_budget: boolean | null;
  target_impressions: number | null;
  affordable_impressions: number | null;
}

export interface PlacementScoreRecommendation {
  listing_id: string;
  kind: MarketplaceRow['kind'];
  tier: MarketplaceRow['tier'];
  title: string;
  supplier_name: string;
  summary: string | null;
  tags: string[];
  fit_score: number;
  fit_score_raw: number;
  fit_band: 'high' | 'medium' | 'low';
  match_mode: 'semantic' | 'tag' | 'recent';
  reasons: string[];
  price: PlacementScorePrice;
  attribution: {
    text: string;
    url: string;
    slug: string;
  };
  disclosure: Disclosure | null;
  action: {
    type: 'copy_credit' | 'reserve_paid_slot';
    method: 'POST' | null;
    endpoint: string | null;
    note: string;
  };
  evidence: {
    listing_url: string;
    public_attribution_path: string;
  };
}

export interface PlacementScoreResult {
  query: string;
  channel_id: string | null;
  generated_at: string;
  match_mode: 'semantic' | 'tag' | 'recent';
  total_matches: number;
  recommendations: PlacementScoreRecommendation[];
  scoring: {
    version: 'placement-score-v1';
    fit_score: '0-100 heuristic normalized from the marketplace fit score; it is a ranking aid, not verified reach or predicted performance';
    delivery: 'CPM estimates are arithmetic only. Actual spend accrues only from logged delivery inside the slot budget cap.';
  };
}

function decimalMicroOrNull(raw: string | null | undefined): bigint | null {
  if (!raw) return null;
  try {
    return parseAmountToMicroUsdc(raw);
  } catch {
    return null;
  }
}

function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  if (numerator === 0n) return 0n;
  return (numerator + denominator - 1n) / denominator;
}

function fitScore100(row: MarketplaceRow): number {
  const normalized = Math.max(0, Math.min(100, Math.round((row.fit_score / 10) * 100)));
  return normalized;
}

function fitBand(score: number): 'high' | 'medium' | 'low' {
  if (score >= 70) return 'high';
  if (score >= 40) return 'medium';
  return 'low';
}

function priceFor(row: MarketplaceRow, input: PlacementScoreRequestValidated): PlacementScorePrice {
  const targetImpressions = input.targetImpressions ?? null;
  const budgetMicro = decimalMicroOrNull(input.budgetUsdc ?? null);
  const base: PlacementScorePrice = {
    model: 'unknown',
    estimated_cost_usdc: null,
    budget_usdc: input.budgetUsdc ?? null,
    within_budget: null,
    target_impressions: targetImpressions,
    affordable_impressions: null,
  };
  if (row.tier === 'free') {
    return {
      ...base,
      model: 'free',
      estimated_cost_usdc: '0',
      within_budget: budgetMicro == null ? null : budgetMicro >= 0n,
      affordable_impressions: null,
    };
  }
  const pricing = row.pricing as ListingPricing | null;
  if (!pricing) return base;
  if (pricing.model === 'flat') {
    const feeMicro = decimalMicroOrNull(pricing.flatFeeUsdc);
    return {
      ...base,
      model: 'flat',
      flat_fee_usdc: pricing.flatFeeUsdc,
      estimated_cost_usdc: feeMicro == null ? null : formatMicroUsdc(feeMicro),
      within_budget: feeMicro == null || budgetMicro == null ? null : feeMicro <= budgetMicro,
      affordable_impressions: null,
    };
  }
  if (pricing.model === 'cpm') {
    const cpmMicro = decimalMicroOrNull(pricing.cpmUsdc);
    const estimateMicro = cpmMicro != null && targetImpressions != null
      ? ceilDiv(cpmMicro * BigInt(targetImpressions), 1000n)
      : null;
    const affordable = cpmMicro != null && cpmMicro > 0n && budgetMicro != null
      ? Number((budgetMicro * 1000n) / cpmMicro)
      : null;
    return {
      ...base,
      model: 'cpm',
      cpm_usdc: pricing.cpmUsdc,
      estimated_cost_usdc: estimateMicro == null ? null : formatMicroUsdc(estimateMicro),
      within_budget: estimateMicro == null || budgetMicro == null ? null : estimateMicro <= budgetMicro,
      affordable_impressions: affordable,
    };
  }
  return base;
}

function recommendationFor(
  row: MarketplaceRow,
  input: PlacementScoreRequestValidated,
  matchMode: PlacementScoreResult['match_mode'],
): PlacementScoreRecommendation {
  const score = fitScore100(row);
  const paid = row.tier === 'paid';
  return {
    listing_id: row.id,
    kind: row.kind,
    tier: row.tier,
    title: row.title,
    supplier_name: row.supplier_name,
    summary: row.summary,
    tags: row.tags,
    fit_score: score,
    fit_score_raw: row.fit_score,
    fit_band: fitBand(score),
    match_mode: matchMode,
    reasons: row.why_fits.length > 0 ? row.why_fits : ['inventory currently active; inspect listing evidence before purchase'],
    price: priceFor(row, input),
    attribution: {
      text: row.attribution_text,
      url: row.attribution_url,
      slug: row.attribution_slug,
    },
    disclosure: (row.disclosure as Disclosure | null) ?? null,
    action: {
      type: paid ? 'reserve_paid_slot' : 'copy_credit',
      method: paid ? 'POST' : null,
      endpoint: paid ? '/api/v1/slots' : null,
      note: paid
        ? 'A verified channel owner must reserve and pay the slot through the authenticated product flow; this score does not grant purchase authority.'
        : 'Free use requires rendering the attribution text unmodified; sign-in is optional unless the user wants the use logged.',
    },
    evidence: {
      listing_url: row.attribution_url,
      public_attribution_path: `/listings/${row.id}`,
    },
  };
}

export function createPlacementScoreService(opts: { marketplace: MarketplaceService }) {
  return {
    async score(input: PlacementScoreRequestValidated): Promise<PlacementScoreResult> {
      const search = await opts.marketplace.search({
        query: input.query,
        channelId: input.channelId ?? null,
        kind: input.kind ?? null,
        tier: input.tier ?? null,
        sort: 'fit',
        limit: input.limit,
        offset: 0,
      });
      return {
        query: input.query,
        channel_id: input.channelId ?? null,
        generated_at: new Date().toISOString(),
        match_mode: search.mode,
        total_matches: search.total,
        recommendations: search.rows.map((row) => recommendationFor(row, input, search.mode)),
        scoring: {
          version: 'placement-score-v1',
          fit_score:
            '0-100 heuristic normalized from the marketplace fit score; it is a ranking aid, not verified reach or predicted performance',
          delivery:
            'CPM estimates are arithmetic only. Actual spend accrues only from logged delivery inside the slot budget cap.',
        },
      };
    },
  };
}

export type PlacementScoreService = ReturnType<typeof createPlacementScoreService>;
