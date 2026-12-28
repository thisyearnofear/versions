// MODULAR: Lazy-initialized service singletons.
// CLEAN: route handlers ask for `services.arc`, `services.submissions`, etc.
//        and get a memoized instance. The first call wires the adapter
//        graph (arc → submissions/settlement → curation → agents/ar,
//        feed is independent).
// PERFORMANT: instantiation is deferred until the first request. Build
//             does NOT touch the DB or the LLM API because Next.js
//             only runs the module body if a route is invoked.
// DRY: every route imports from here; no other module creates services.

import type { NextRequest } from 'next/server';
import path from 'node:path';
import { createArcAdapter, type ArcAdapter } from '../adapters/arc';
import { createErc8183Adapter, type Erc8183Adapter } from '../adapters/erc8183';
import { createErc8004Adapter, type Erc8004Adapter, type AgentLabel } from '../adapters/erc8004';
import { createTipSettlementService, type TipSettlementService } from '../services/tips';
import { createLlmAdapter } from '../adapters/llm';
import { createEmbeddingAdapter } from '../adapters/embedding';
import { resolveEmbeddingConfig, resolveLlmChain, resolveLlmConfig } from '../lib/openrouter';
import { createSubmissionsService, type SubmissionsService } from '../services/submissions';
import { createSettlementService, type SettlementService } from '../services/settlement';
import { createCurationService, type CurationService } from '../services/curation';
import { createFeedService, type FeedService } from '../services/feed';
import { createEmbeddingService, type EmbeddingService } from '../services/embeddings';
import { createAgentService, type AgentService } from '../services/agents';
import { createArService, type ArService } from '../services/ar';
import { createSweeper, type Sweeper } from '../services/settlement-sweeper';
import { createRateLimiter, type RateLimiter } from './rate-limit';
import { createIpfsFromEnv, type PinataClient } from './ipfs';
import { createListenerService, type ListenerService } from '../services/listeners';
import { createCcMixterAdapter, type CcMixterAdapter } from '../adapters/ccmixter';
import { createSupervisorDashboardService, type SupervisorDashboardService } from '../services/supervisor';
import { createCasesService, type CasesService } from '../services/cases';
import { createReleaseCasesService, type ReleaseCasesService } from '../services/release-cases';
import { createChannelsService, type ChannelsService } from '../services/channels';
import { createListingsService, type ListingsService } from '../services/listings';
import { createSlotsService, type SlotsService } from '../services/slots';
import { createUsageService, type UsageService } from '../services/usage';
import { createMarketplaceService, type MarketplaceService } from '../services/marketplace';
import { createChannelProbeAdapter } from '../adapters/youtube';
import { createMorseAdapter } from '../adapters/morse';
import { createMorseService, type MorseService } from '../services/morse';
import { createCircleFacilitatorService, X402_MOCK_PAY_TO, type CircleFacilitatorService } from '../services/circle-facilitator';
import { createPlacementScoreService, type PlacementScoreService } from '../services/placement-score';
import { createPilotApplicationsService, type PilotApplicationsService } from '../services/pilot-applications';
import { log } from './logger';

// MODULAR: deterministic agent wallets when env is missing. With
// AGENT_KEY_SEED set, each agent gets a derived address whose key
// the arc adapter can sign with; without a seed the address is a
// stable valid-format identity (no spendable key exists).
import { buildSignerMap, deterministicAddress } from './signers';

export interface ServiceRegistry {
  arc: ArcAdapter;
  erc8183: Erc8183Adapter;
  erc8004: Erc8004Adapter;
  tips: TipSettlementService;
  submissions: SubmissionsService;
  settlement: SettlementService;
  curation: CurationService;
  feed: FeedService;
  embeddings: EmbeddingService;
  agents: AgentService;
  ar: ArService;
  sweeper: Sweeper;
  listeners: ListenerService;
  ccmixter: CcMixterAdapter;
  supervisor: SupervisorDashboardService;
  cases: CasesService;
  releaseCases: ReleaseCasesService;
  channels: ChannelsService;
  listings: ListingsService;
  slots: SlotsService;
  usage: UsageService;
  marketplace: MarketplaceService;
  placementScore: PlacementScoreService;
  pilotApplications: PilotApplicationsService;
  circleFacilitator: CircleFacilitatorService;
  morse: MorseService;
  audioLimiter: RateLimiter;
  generalLimiter: RateLimiter;
  usageLimiter: RateLimiter;
  slotCreateLimiter: RateLimiter;
  slotPayLimiter: RateLimiter;
  x402Limiter: RateLimiter;
  pilotLimiter: RateLimiter;
  ipfs: PinataClient;
  config: {
    platformWallet: string | null;
    arWallet: string;
    agentWallets: string[];
    llmModel: string;
    llmProvider: string;
    llmFallbackProviders: string[];
    embeddingProvider: string;
    arcMock: boolean;
    erc8183Mock: boolean;
    erc8004Mock: boolean;
    llmMock: boolean;
    gatewayMock: boolean;
    embeddingMock: boolean;
    ccmixterMock: boolean;
    channelProbeMock: boolean;
    morseMock: boolean;
    morseNetwork: string;
    x402: {
      network: string;
      asset: string;
      payTo: string | null;
      configured: boolean;
      authMode: 'circle-api-key' | 'keyless-trial' | 'mock' | 'unconfigured';
      placementScorePriceMicroUsdc: string;
      publicBaseUrl: string | null;
    };
    uploadDir: string;
    ipfsConfigured: boolean;
  };
}

let registry: ServiceRegistry | null = null;

function build(): ServiceRegistry {
  const platformWallet = process.env.PLATFORM_WALLET || null;
  const arcRpcUrl = process.env.ARC_RPC_URL || '';
  const arcUsdcContract = process.env.ARC_USDC_CONTRACT || '';
  const llmChain = resolveLlmChain();
  const llmCfg = llmChain[0] ?? resolveLlmConfig();
  const embedCfg = resolveEmbeddingConfig();

  // MODULAR: seed-derived agent signers. AGENT_KEY_SEED gives each
  // agent a testnet wallet the arc adapter can sign with; explicit
  // AGENT_WALLET_* env vars still override the address (sends from an
  // overridden address without a matching key settle as mock).
  const agentKeySeed = process.env.AGENT_KEY_SEED || '';
  const agentLabels = ['production', 'performance', 'market', 'ar'];
  const { signers, addresses: derivedAddresses } = buildSignerMap({
    platformWalletPrivateKey: process.env.PLATFORM_WALLET_PRIVATE_KEY || undefined,
    agentKeySeed: agentKeySeed || undefined,
    labels: agentLabels,
  });
  const defaultWallet = (label: string) =>
    derivedAddresses[label] ?? deterministicAddress(label);

  const agentWallets: string[] = [
    process.env.AGENT_WALLET_PRODUCTION || defaultWallet('production'),
    process.env.AGENT_WALLET_PERFORMANCE || defaultWallet('performance'),
    process.env.AGENT_WALLET_MARKET || defaultWallet('market'),
  ];
  const arWallet = process.env.AR_WALLET || defaultWallet('ar');

  const arc = createArcAdapter({
    rpcUrl: arcRpcUrl || undefined,
    usdcContract: arcUsdcContract || undefined,
    platformWallet: platformWallet || undefined,
    platformWalletPrivateKey: process.env.PLATFORM_WALLET_PRIVATE_KEY || undefined,
    signers,
  });

  // MODULAR: ERC-8183 license jobs. Client = platform (brokers for
  // supervisor). Provider = Market agent when seed-derived, else
  // platform — the clearing agent that delivers the license package.
  const marketLabel = 'market';
  const marketAddress = (derivedAddresses[marketLabel] ?? agentWallets[2] ?? platformWallet ?? '').toLowerCase();
  const providerKey =
    (marketAddress && signers[marketAddress]) ||
    process.env.PLATFORM_WALLET_PRIVATE_KEY ||
    undefined;
  const erc8183 = createErc8183Adapter({
    rpcUrl: arcRpcUrl || undefined,
    usdcContract: arcUsdcContract || undefined,
    clientPrivateKey: process.env.PLATFORM_WALLET_PRIVATE_KEY || undefined,
    providerPrivateKey: providerKey,
  });

  const erc8004 = createErc8004Adapter({
    rpcUrl: arcRpcUrl || undefined,
    agentWallets: [
      { label: 'production' as AgentLabel, wallet: agentWallets[0]! },
      { label: 'performance' as AgentLabel, wallet: agentWallets[1]! },
      { label: 'market' as AgentLabel, wallet: agentWallets[2]! },
      { label: 'ar' as AgentLabel, wallet: arWallet },
    ],
  });

  // MODULAR: nanotip batch settlement. Verified x402 proofs queue in
  // the DB; the tips service aggregates them per artist and settles
  // each batch as one USDC transfer through the arc adapter. Mock
  // status follows the arc adapter (no separate credentials).
  const tips = createTipSettlementService({ arc, platformWallet });

  const submissions = createSubmissionsService({
    arc,
    platformWallet: platformWallet ?? undefined,
    usdcContract: arcUsdcContract || undefined,
  });
  const settlement = createSettlementService({ arc: arc as ArcAdapter, platformWallet: platformWallet ?? undefined });
  const curation = createCurationService({ settlement });
  const embeddingAdapter = createEmbeddingAdapter({
    provider: embedCfg.provider,
    apiUrl: embedCfg.apiUrl || undefined,
    apiKey: embedCfg.apiKey || undefined,
    model: embedCfg.model,
    audioCapable: embedCfg.audioCapable,
  });
  const feed = createFeedService({ embedding: embeddingAdapter });
  const embeddings = createEmbeddingService(embeddingAdapter);
  const llm = createLlmAdapter({
    provider: llmCfg.provider,
    apiUrl: llmCfg.apiUrl || undefined,
    apiKey: llmCfg.apiKey || undefined,
    model: llmCfg.model,
    bodyExtra: llmCfg.bodyExtra,
    // Fallback chain (Venice → HF Qwen → TokenRouter → OpenRouter) so one
    // provider's rate limit never silently degrades agent reviews to mock.
    fallbacks: llmChain.slice(1),
  });
  const agents = createAgentService({ llm, settlement, agentWallets });
  const ar = createArService({ arc, arWallet, llm });
  const listeners = createListenerService();
  const ccmixter = createCcMixterAdapter();
  const supervisor = createSupervisorDashboardService();
  const cases = createCasesService();
  const releaseCases = createReleaseCasesService();
  // MODULAR: distribution-surface verification. One adapter instance shared
  // with the registry config, so /api/health/ready reports the same mock flag
  // the channels service actually verified against — a channel can never be
  // 'verified' while this is true.
  const channelProbe = createChannelProbeAdapter();
  const channels = createChannelsService(channelProbe);
  const morseAdapter = createMorseAdapter({
    network: process.env.MORSE_NETWORK,
    privateKey: process.env.MORSE_PUBLISHER_PRIVATE_KEY,
    publicationId: process.env.MORSE_PUBLICATION_ID,
    publisherCapId: process.env.MORSE_PUBLISHER_CAP_ID,
    epochs: process.env.MORSE_EPOCHS ? Number(process.env.MORSE_EPOCHS) : undefined,
    uploadRelayHost: process.env.MORSE_UPLOAD_RELAY_HOST,
    uploadRelayMaxTipMist: process.env.MORSE_UPLOAD_RELAY_MAX_TIP_MIST ? Number(process.env.MORSE_UPLOAD_RELAY_MAX_TIP_MIST) : undefined,
    uploadRelayTimeoutMs: process.env.MORSE_UPLOAD_RELAY_TIMEOUT_MS ? Number(process.env.MORSE_UPLOAD_RELAY_TIMEOUT_MS) : undefined,
  });
  const morse = createMorseService({ adapter: morseAdapter });
  const listings = createListingsService({ morse });
  // MODULAR: the paid tier. Reuses the settlement service's slot legs (flat
  // three-way split, leg-count invariant asserted there) and the same arc
  // adapter + platform wallet the publish-fee path uses, so slot money and
  // submission money share one Arc configuration.
  const slots = createSlotsService({
    settlement,
    arc: arc as ArcAdapter,
    platformWallet: platformWallet ?? undefined,
    morse,
  });
  // MODULAR: usage instrumentation. Takes the slots service so sponsored
  // delivery accrues through the single place that enforces the budget cap —
  // a usage report can never write a spend figure of its own.
  const usage = createUsageService(slots);
  // MODULAR: marketplace search — listings + channel ethos share one vector space.
  const marketplace = createMarketplaceService({ embedding: embeddingAdapter });
  const placementScore = createPlacementScoreService({ marketplace });
  const pilotApplications = createPilotApplicationsService();
  // MODULAR: Circle Facilitator x402 seller. Production defaults to Arc
  // testnet until X402_NETWORK is set explicitly. This is a new money
  // boundary, so accidental configuration must never default into real-mainnet
  // payment acceptance. Circle owns the chain interaction, so this rail does
  // not depend on ARC_RPC_URL. With no seller key it falls back to
  // deterministic mock mode for zero-key local
  // development; X402_MOCK=false makes that fail closed instead.
  const x402SellerKey = process.env.X402_SELLER_PRIVATE_KEY || process.env.PLATFORM_WALLET_PRIVATE_KEY;
  const x402Mock = process.env.X402_MOCK
    ? process.env.X402_MOCK === 'true'
    : !x402SellerKey;
  const x402Network = process.env.X402_NETWORK || 'eip155:5042002';
  const x402Asset = (process.env.X402_USDC_CONTRACT || arcUsdcContract || '0x3600000000000000000000000000000000000000') as `0x${string}`;
  const x402PayTo =
    process.env.X402_PAY_TO ||
    (x402Mock && !x402SellerKey ? X402_MOCK_PAY_TO : platformWallet);
  const circleFacilitator = createCircleFacilitatorService({
    network: x402Network,
    asset: x402Asset,
    payTo: x402PayTo,
    sellerPrivateKey: x402SellerKey,
    circleApiKey: process.env.CIRCLE_API_KEY,
    facilitatorBaseUrl: process.env.CIRCLE_FACILITATOR_BASE_URL,
    requestTimeoutMs: Number(process.env.UPSTREAM_TIMEOUT_MS) || 12_000,
    mock: x402Mock,
  });
  const x402PlacementScorePriceMicroUsdc = process.env.X402_PLACEMENT_SCORE_PRICE_MICRO_USDC || '50000';
  const x402PublicBaseUrl = process.env.X402_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || null;
  const sweeper = createSweeper({ settlement, tips });
  const ipfs = createIpfsFromEnv();

  const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS) || 60_000;
  const audioMax = Number(process.env.RATE_LIMIT_AUDIO_MAX) || 30;
  const audioLimiter = createRateLimiter({ windowMs, max: audioMax, label: 'audio' });
  const generalLimiter = createRateLimiter({ windowMs, max: audioMax * 4, label: 'general' });

  // MODULAR: money-adjacent writes get their own limiters. These routes were
  // previously unrated, so a single caller could write usage rows or create
  // slot reservations without bound; the per-service caps bound the blast
  // radius without touching the shared `general` budget that uploads use.
  // Defaults are deliberately looser than `audio` — a channel's reporting loop
  // legitimately batches more than one upload a minute.
  const usageMax = Number(process.env.RATE_LIMIT_USAGE_MAX) || 30;
  const slotCreateMax = Number(process.env.RATE_LIMIT_SLOT_CREATE_MAX) || 20;
  const slotPayMax = Number(process.env.RATE_LIMIT_SLOT_PAY_MAX) || 10;
  const usageLimiter = createRateLimiter({ windowMs, max: usageMax, label: 'usage' });
  const slotCreateLimiter = createRateLimiter({
    windowMs,
    max: slotCreateMax,
    label: 'slot_create',
  });
  const slotPayLimiter = createRateLimiter({ windowMs, max: slotPayMax, label: 'slot_pay' });
  const x402Max = Number(process.env.RATE_LIMIT_X402_MAX) || 20;
  const x402Limiter = createRateLimiter({ windowMs, max: x402Max, label: 'x402' });
  const pilotMax = Number(process.env.RATE_LIMIT_PILOT_MAX) || 10;
  const pilotLimiter = createRateLimiter({ windowMs, max: pilotMax, label: 'pilot' });

  // MODULAR: uploads directory. Default /tmp/uploads when env is
  // missing; in production set UPLOAD_DIR to a persistent path.
  const uploadDir =
    process.env.UPLOAD_DIR ||
    (process.env.VERCEL ? '/tmp/uploads' : path.resolve(process.cwd(), 'data', 'uploads'));

  return {
    arc,
    erc8183,
    erc8004,
    tips,
    submissions,
    settlement,
    curation,
    feed,
    embeddings,
    agents,
    ar,
    listeners,
    ccmixter,
    supervisor,
    cases,
    releaseCases,
    channels,
    listings,
    slots,
    usage,
    marketplace,
    placementScore,
    pilotApplications,
    circleFacilitator,
    morse,
    sweeper,
    audioLimiter,
    generalLimiter,
    usageLimiter,
    slotCreateLimiter,
    slotPayLimiter,
    x402Limiter,
    pilotLimiter,
    ipfs,
    config: {
      platformWallet,
      arWallet,
      agentWallets,
      llmModel: llmCfg.model,
      llmProvider: llmCfg.provider,
      llmFallbackProviders: llmChain.slice(1).map((c) => c.provider),
      embeddingProvider: embedCfg.provider,
      arcMock: !arcRpcUrl,
      erc8183Mock: erc8183.mock,
      erc8004Mock: erc8004.mock,
      llmMock: llm.mock,
      // Tips settle through the arc adapter; the flag name is kept
      // for the health endpoint contract.
      gatewayMock: !arcRpcUrl,
      embeddingMock: embeddingAdapter.mock,
      ccmixterMock: ccmixter.mock,
      channelProbeMock: channelProbe.mock,
      morseMock: morse.mock,
      morseNetwork: morse.network,
      x402: {
        network: x402Network,
        asset: x402Asset,
        payTo: x402PayTo,
        configured: circleFacilitator.status().configured,
        authMode: circleFacilitator.status().authMode,
        placementScorePriceMicroUsdc: x402PlacementScorePriceMicroUsdc,
        publicBaseUrl: x402PublicBaseUrl,
      },
      uploadDir,
      ipfsConfigured: ipfs.isConfigured(),
    },
  };
}

export function services(): ServiceRegistry {
  if (!registry) {
    registry = build();
    log.info('services initialized', {
      arcMock: registry.config.arcMock,
      llmMock: registry.config.llmMock,
      uploadDir: registry.config.uploadDir,
    });
  }
  return registry;
}

// ── response envelope helpers ───────────────────────────
//
// CORS: when ALLOWED_ORIGINS is unset, keep legacy `*` (same-origin
// clients + open simple cross-origin reads). When set (comma-separated),
// reflect a matching Origin and allow credentials so a Netlify UI can
// call the box API with session cookies. Origin is stashed in
// requestIdFor so existing successResponse(requestId) call sites work.

const originByRequestId = new Map<string, string | null>();

function parseAllowedOrigins(): string[] {
  return (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function corsHeadersFor(origin: string | null): Record<string, string> {
  const allowed = parseAllowedOrigins();
  if (allowed.length === 0) {
    return { 'Access-Control-Allow-Origin': '*', Vary: 'Origin' };
  }
  if (origin && allowed.includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      Vary: 'Origin',
    };
  }
  return { Vary: 'Origin' };
}

function takeCorsHeaders(requestId: string): Record<string, string> {
  const origin = originByRequestId.get(requestId) ?? null;
  originByRequestId.delete(requestId);
  return corsHeadersFor(origin);
}

const CORS_ALLOW_HEADERS =
  'Content-Type, x-request-id, x-supervisor-guest, Authorization, PAYMENT-SIGNATURE';

export function jsonResponse(
  status: number,
  body: unknown,
  requestId: string,
  extraHeaders: Record<string, string> = {},
): Response {
  const payload = JSON.stringify(body);
  return new Response(payload, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': String(Buffer.byteLength(payload)),
      'x-request-id': requestId,
      ...takeCorsHeaders(requestId),
      ...extraHeaders,
    },
  });
}

export function successResponse(
  status: number,
  data: unknown,
  requestId: string,
  extraHeaders: Record<string, string> = {},
): Response {
  return jsonResponse(status, { success: true, data }, requestId, extraHeaders);
}

export function errorResponse(
  requestId: string,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): Response {
  return jsonResponse(
    status,
    { success: false, error: { code, message, details: details ?? null, requestId } },
    requestId,
  );
}

export function corsPreflight(requestId: string): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...takeCorsHeaders(requestId),
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
      'Access-Control-Max-Age': '600',
      'x-request-id': requestId,
    },
  });
}

export function rateLimitedResponse(requestId: string): Response {
  return errorResponse(requestId, 429, 'RATE_LIMITED', 'Too many requests — try again in 60s');
}

// ── request helpers ────────────────────────────────────

import { randomUUID } from 'crypto';

export function requestIdFor(req: NextRequest): string {
  const incoming = req.headers.get('x-request-id');
  const id = incoming && incoming.trim() ? incoming.trim() : randomUUID();
  originByRequestId.set(id, req.headers.get('origin'));
  // Bound the map if a buggy caller never builds a response.
  if (originByRequestId.size > 10_000) originByRequestId.clear();
  return id;
}

export function clientIpFor(req: NextRequest): string | null {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return null;
}

// MODULAR: extract headers from a NextRequest as a plain object for
// adapters that expect Node-style headers (rate limiter, etc).
export function headerBag(req: NextRequest): Record<string, string | string[] | undefined> {
  const out: Record<string, string | string[] | undefined> = {};
  req.headers.forEach((v, k) => {
    out[k.toLowerCase()] = v;
  });
  return out;
}

// MODULAR: parse a small integer from a query string value with a
// default + cap. Used by paginated GET routes.
export function parsePositiveIntParam(
  raw: string | null,
  fallback: number,
  max?: number,
): number {
  if (raw == null) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isInteger(n) || n < 0) return fallback;
  if (max != null && n > max) return max;
  return n;
}

// MODULAR: shared audio mime map. Mirrors the legacy server.
export const AUDIO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.mpeg': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.webm': 'audio/webm',
};
