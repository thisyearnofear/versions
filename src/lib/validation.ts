// MODULAR: Zod schemas for request validation. Single source of truth for
// request shape; routes and services call these instead of hand-rolled checks.

import { z } from 'zod';
import type { VersionType, Energy, Tempo } from './types';
import { LICENSE_USAGE_TYPES } from './pricing';

export const VERSION_TYPES = ['demo', 'live', 'acoustic', 'remix', 'remaster', 'studio', 'other'] as const;
export const ENERGIES = ['lower', 'same', 'higher'] as const;
export const TEMPOS = ['dragging', 'locked', 'rushing'] as const;

export const MAX_MOOD_TAGS = 10;
export const MAX_MOOD_TAG_LEN = 50;
export const MAX_NOTES_LEN = 1000;

export const ModeSchema = z.enum(['music', 'sfx']);

export const PromptTextSchema = z.string().trim().min(1).max(500);

export const SubmissionMetadataSchema = z.object({
  title: z.string().trim().min(1).max(200),
  artistName: z.string().trim().min(1).max(100),
  versionType: z.enum(VERSION_TYPES),
  genre: z.string().max(50).optional().nullable(),
  mood: z.string().max(100).optional().nullable(),
  description: z.string().max(1000).optional().nullable(),
  audiusTrackId: z.string().max(50).optional().nullable(),
  musicbrainzId: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, 'musicbrainzId must be a valid MBID')
    .optional()
    .nullable(),
  // MODULAR: Move 3 — cover_svg is an optional string. The
  // client generates it client-side (decodeAudioData → peaks
  // → SVG). We only sanity-check the shape: must be a string
  // that starts with <svg, max 16KB.
  coverSvg: z
    .string()
    .max(16384, 'coverSvg must be 16KB or less')
    .refine((s) => s.startsWith('<svg'), { message: 'coverSvg must start with <svg' })
    .optional()
    .nullable(),
});
export type SubmissionMetadataInput = z.infer<typeof SubmissionMetadataSchema>;

export const ArcTxHashSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/, 'txHash must be a 0x-prefixed 64-character hex string');

export const RatingSchema = z.object({
  solo_intensity: z.number().int().min(1).max(10),
  vocal_quality: z.number().int().min(1).max(10),
  energy_vs_studio: z.enum(ENERGIES),
  tempo_feel: z.enum(TEMPOS),
  mood_tags: z
    .array(z.string().trim().min(1).max(MAX_MOOD_TAG_LEN))
    .max(MAX_MOOD_TAGS)
    .optional(),
  notes: z.string().max(MAX_NOTES_LEN).optional().nullable(),
});
export type RatingInput = z.infer<typeof RatingSchema>;

// MODULAR: EVM signature helpers (replaces Solana bs58/tweetnacl).
// Wallet must be 0x-prefixed 20-byte hex; signature must be 0x-prefixed
// 65-byte hex (130 chars + "0x"). The signed message is the constant
// VERSIONS_LEPTON_SUBMIT.

export const EvmAddressSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/, 'wallet must be a 0x-prefixed 20-byte hex address');

export const EvmSignatureSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{130}$/, 'signature must be a 0x-prefixed 65-byte hex string');

// Legacy helpers (kept as thin wrappers for routes that still call them).
export function validateMode(value: unknown): boolean {
  return value === 'music' || value === 'sfx';
}

export function validatePromptText(value: unknown, fieldName: string): string | null {
  if (typeof value !== 'string') return `${fieldName} must be a string`;
  const trimmed = value.trim();
  if (!trimmed) return `${fieldName} is required`;
  if (trimmed.length > 500) return `${fieldName} must be 500 characters or less`;
  return null;
}

export function validateSubmissionMetadata(input: unknown): { ok: true } | { ok: false; errors: string[] } {
  const r = SubmissionMetadataSchema.safeParse(input);
  if (r.success) return { ok: true };
  return { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`) };
}

export function validateArcTxHash(hash: unknown): string | null {
  const r = ArcTxHashSchema.safeParse(hash);
  if (r.success) return null;
  return r.error.issues[0]?.message ?? 'invalid txHash';
}

export function validateRating(input: unknown): { ok: true; data: RatingInput } | { ok: false; errors: string[] } {
  const r = RatingSchema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  return { ok: false, errors: r.error.issues.map((i) => `${i.path.join('.') || 'field'}: ${i.message}`) };
}

export function parsePositiveInt(value: unknown, fallback: number | null): number | null {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number.parseInt(String(value), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

// ── Supervisor dashboard validation ─────────────────────

export const SUPERVISOR_ROLES = ['supervisor', 'sync_house', 'aandr'] as const;
export const LICENSING_STATUSES = ['interested', 'contacted', 'licensed', 'passed'] as const;

export const SupervisorProfileUpdateSchema = z.object({
  email: z.string().trim().email().max(254).optional().nullable(),
  name: z.string().trim().max(100).optional().nullable(),
  company: z.string().trim().max(100).optional().nullable(),
  role: z.enum(SUPERVISOR_ROLES).optional().nullable(),
});
export type SupervisorProfileUpdateInput = z.infer<typeof SupervisorProfileUpdateSchema>;

export const BriefTextInputSchema = z.object({
  briefText: z.string().trim().min(3).max(500),
  filters: z.record(z.string(), z.unknown()).optional(),
});
export type BriefTextInputValidated = z.infer<typeof BriefTextInputSchema>;

export const LicensingInterestSchema = z.object({
  submissionId: z.string().trim().min(1),
  status: z.enum(LICENSING_STATUSES).optional(),
  notes: z.string().max(MAX_NOTES_LEN).optional().nullable(),
});
export type LicensingInterestValidated = z.infer<typeof LicensingInterestSchema>;

export const LicensingInterestUpdateSchema = z.object({
  id: z.string().trim().min(1),
  status: z.enum(LICENSING_STATUSES).optional(),
  notes: z.string().max(MAX_NOTES_LEN).optional().nullable(),
});
export type LicensingInterestUpdateValidated = z.infer<typeof LicensingInterestUpdateSchema>;

// ── Match feedback (ground truth) validation ────────────

export const MATCH_FEEDBACK_VERDICTS = ['good_fit', 'wrong_fit'] as const;

export const MatchFeedbackSchema = z.object({
  briefHash: z.string().trim().min(8).max(32),
  briefText: z.string().trim().min(3).max(500),
  submissionId: z.string().trim().min(1),
  fitScoreShown: z.number().finite(),
  rankShown: z.number().int().min(1).optional().nullable(),
  verdict: z.enum(MATCH_FEEDBACK_VERDICTS),
});
export type MatchFeedbackValidated = z.infer<typeof MatchFeedbackSchema>;

// ── License creation validation ─────────────────────────

export const LicenseCreateSchema = z.object({
  submissionId: z.string().trim().min(1),
  briefHash: z.string().trim().min(8).max(32),
  briefText: z.string().trim().min(3).max(500),
  usageType: z.enum(LICENSE_USAGE_TYPES),
});
export type LicenseCreateValidated = z.infer<typeof LicenseCreateSchema>;

// ── Usage reporting validation ────────────────────────

// SAFE: `.strict()`, and two fields are conspicuously absent.
//
// There is no `reportedBy`. Provenance is decided by how a report arrived
// (a channel calling the self-serve API is always 'channel'; only the
// platform probe path may write 'platform_api') — never by what the reporter
// says about itself. Letting a body assert its own provenance is how a
// self-reported number ends up wearing a verified label.
//
// There is no `spendUsdc`. Spend is written only from what the slots service
// actually moved against a slot's capped budget, so a reporter cannot claim
// money that was never collected.
export const UsageReportSchema = z
  .object({
    listingId: z.string().trim().min(1),
    channelId: z.string().trim().min(1),
    /** Omit to resolve the channel's live slot for this listing. */
    slotId: z.string().trim().min(1).optional().nullable(),
    attributionCode: z.string().trim().max(200).optional().nullable(),
    videoUrl: z.string().trim().max(2000).optional().nullable(),
    externalContentId: z.string().trim().max(200).optional().nullable(),
    impressions: z.number().int().min(0).max(100_000_000).optional(),
    clicks: z.number().int().min(0).max(100_000_000).optional(),
    occurredAt: z.string().trim().datetime({ offset: true }).optional().nullable(),
  })
  .strict();
export type UsageReportValidated = z.infer<typeof UsageReportSchema>;

// ── Channel registration validation ───────────────────

export const CHANNEL_PLATFORMS = ['youtube'] as const;

// SAFE: `.strict()` is deliberate, and the absence of a stats field is the
// point. There is no subscriberCount / viewCount / videoCount here — those
// columns are written only by the platform probe in src/adapters/youtube.ts.
// An attempt to self-report reach is rejected loudly rather than silently
// dropped, because invented distribution numbers are the fraud that
// undermines an ad marketplace.
//
// `platformUrl` is a bounded string, not `z.string().url()`: the adapter also
// accepts a bare `@handle` or `UC…` id and does the real host validation.
export const ChannelRegisterSchema = z
  .object({
    platformUrl: z.string().trim().min(1).max(500),
    platform: z.enum(CHANNEL_PLATFORMS).optional(),
    niche: z.string().trim().max(120).optional().nullable(),
    ethosSummary: z.string().trim().max(1000).optional().nullable(),
    agreementVersion: z.string().trim().min(1).max(64),
  })
  .strict();
export type ChannelRegisterValidated = z.infer<typeof ChannelRegisterSchema>;

// ── Listing validation (unified marketplace supply) ─────

export const LISTING_KINDS = ['music', 'placement'] as const;
export const LISTING_TIERS = ['free', 'paid'] as const;
export const PRICING_MODELS = ['flat', 'cpm'] as const;
export const LISTING_STATUSES = ['draft', 'active', 'paused', 'exhausted', 'archived'] as const;

export const ListingPricingSchema = z
  .object({
    model: z.enum(PRICING_MODELS),
    flatFeeUsdc: z.string().trim().min(1).max(32).optional().nullable(),
    cpmUsdc: z.string().trim().min(1).max(32).optional().nullable(),
  })
  .strict();

export const ListingCreateSchema = z
  .object({
    kind: z.enum(LISTING_KINDS),
    title: z.string().trim().min(1).max(200),
    supplierName: z.string().trim().min(1).max(120),
    summary: z.string().trim().max(1000).optional().nullable(),
    tags: z.array(z.string().trim().min(1).max(40)).min(1).max(12),
    images: z.array(z.string().trim().min(1).max(2000)).max(8).optional().nullable(),
    submissionId: z.string().trim().min(1).max(200).optional().nullable(),
    tier: z.enum(LISTING_TIERS),
    pricing: ListingPricingSchema.optional().nullable(),
    budgetCapUsdc: z.string().trim().min(1).max(32).optional().nullable(),
    agreementVersion: z.string().trim().min(1).max(64),
  })
  .strict();
export type ListingCreateValidated = z.infer<typeof ListingCreateSchema>;

export const ListingStatusUpdateSchema = z
  .object({
    status: z.enum(LISTING_STATUSES),
  })
  .strict();
export type ListingStatusUpdateValidated = z.infer<typeof ListingStatusUpdateSchema>;

// ── Slot validation (paid tier — ad infra) ────────────

export const SlotCreateSchema = z
  .object({
    listingId: z.string().trim().min(1),
    channelId: z.string().trim().min(1),
    budgetUsdc: z.string().trim().min(1).max(32).optional().nullable(),
  })
  .strict();
export type SlotCreateValidated = z.infer<typeof SlotCreateSchema>;

export type { VersionType, Energy, Tempo };
// ── x402 placement scoring validation ─────────────────
// Machine buyers pay for decision-ready placement recommendations. Query is
// required even when channelId is present so the paid response is bound to a
// concrete campaign/context rather than becoming an unbounded inventory dump.
export const PlacementScoreRequestSchema = z
  .object({
    query: z.string().trim().min(3).max(500),
    channelId: z.string().trim().min(1).max(100).optional().nullable(),
    kind: z.enum(['music', 'placement']).optional().nullable(),
    tier: z.enum(['free', 'paid']).optional().nullable(),
    limit: z.number().int().min(1).max(10).default(5),
    targetImpressions: z.number().int().min(1).max(100_000_000).optional().nullable(),
    budgetUsdc: z
      .string()
      .trim()
      .max(20)
      .regex(/^\d+(\.\d{1,6})?$/, 'budgetUsdc must be a decimal USDC amount with at most 6 decimals')
      .optional()
      .nullable(),
  })
  .strict();
export type PlacementScoreRequestValidated = z.infer<typeof PlacementScoreRequestSchema>;

// ── Founding pilot intake validation ──────────────────
// Public CRM capture for the pilot cohort. `.strict()` keeps this from
// becoming a generic contact-form sink; every field is bounded because it is
// stored and later shown to the operator reviewing applicants.
export const PILOT_APPLICATION_ROLES = ['supplier', 'channel', 'agent'] as const;

export const PilotApplicationSchema = z
  .object({
    role: z.enum(PILOT_APPLICATION_ROLES),
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().email().max(254),
    organization: z.string().trim().max(160).optional().nullable(),
    link: z.string().trim().max(500).optional().nullable(),
    niche: z.string().trim().max(200).optional().nullable(),
    message: z.string().trim().max(2000).optional().nullable(),
    consent: z.literal(true),
    // Honeypot: hidden from humans, tempting to bots. The service suppresses
    // any non-empty value instead of storing it.
    website: z.string().trim().max(200).optional().nullable(),
  })
  .strict();
export type PilotApplicationValidated = z.infer<typeof PilotApplicationSchema>;
