# VERSIONS Primitive API — v1 (+ marketplace wedge)

Two surfaces live under the same `/api/v1` base path: the **original
brief → licensed-version pipeline** (kept, surfaces still use it) and
the new **marketplace wedge** — unified listings, verified channels,
paid placements (slots), and usage tracking. External consumers should
treat the marketplace contract as the forward path; the brief pipeline
remains documented below for completeness.

Version: **`v1`** (`X-Primitive-Version: v1`, optional header).
Base path: `/api/v1`.

---

## Conventions

**Auth.** Browse + listing/channel reads are public. Creating a listing,
registering a channel, buying a slot, and logging usage require a
NextAuth wallet session. Real money moves on live Arc only.

**Response envelope.**
```json
{ "success": true, "data": { ... } }
{ "success": false, "error": { "code": "…", "message": "…", "requestId": "…" } }
```

**Error codes.** `INVALID_BODY` (400) · `INVALID_LISTING`/`INVALID_CHANNEL`/
`INVALID_SLOT`/`INVALID_USAGE` (400) · `UNAUTHORIZED` (401) ·
`LISTING_NOT_FOUND`/`CHANNEL_NOT_FOUND`/`SLOT_NOT_FOUND` (404) ·
`CHANNEL_UNVERIFIED`/`CAMPAIGN_EXHAUSTED`/`BUDGET_BELOW_FEE` (403/409) ·
`SETTLEMENT_IN_PROGRESS`/`SETTLEMENT_CLAIM_LOST` (409) ·
`RATE_LIMITED` (429) · `INTERNAL` (500).

**Rate limits.** Standard IP-based limiter (60/60s). Slot `pay`/`complete`
take a fail-closed lease (`settlement_lease_id`) — a second caller gets
409 without double-spending.

**Idempotency.** Listing creation is not deduped. Slot creation is
deduped per `(listing_id, channel_id)` for live statuses (`pending_payment
| active | paused`) via `uq_slots_active_listing_channel` — a second POST
returns the existing row (`alreadyExisted: true`). Usage logging is
append-only.

---

## Marketplace endpoints

### `GET /listings` — browse live supply

Query: `?kind=music|placement&limit&offset` (public). Or `?mine=1` for
caller-scoped (requires auth). Returns `{ listings: ListingRecord[] }`.

### `GET /marketplace/search` — ethos-personalized ranking

Query: `?q` (vibe) `&channelId` (personalize) `&kind=music|placement`
`&tier=free|paid` `&sort` `&limit&offset` — public, guest-friendly.
- `q` is free-text (e.g. `lo-fi night drive`); `channelId` pulls the
  store's ethos (niche + platform description + recent titles) so the feed
  ranks by that channel. Both together combine: `q` refines the channel vector.
- Returns `{ rows: ListingRecord[] & { fit_score, why_fits, similarity }, total, limit, offset, mode, counts, sort }`
  where `mode` is `semantic` (cosine vs `listing_embeddings`, 70/30 hybrid with tags),
  `tag` (tag-overlap only, e.g. in PGlite/mock), or `recent` (no query/channel).
  `why_fits` cites the matching tags; `similarity` is 0..1 when `mode: semantic`.
- `sort` is `fit` (default — keeps the ranking order) `| newest | price_asc |
  price_desc`, applied **before** `offset`/`limit` so paging cannot mis-order.
  Free supply prices at 0, so `price_asc` surfaces the free tier first.
- `counts: { total, music, placement, free, paid }` is computed **before** the
  `kind`/`tier` facets — a facet never collapses the other groups. The top-level
  `total` remains the post-facet count that paging uses. Clients must not
  derive either number locally.
- Invalid `channelId` is ignored (falls back to `q`-only ranking) rather than 404.
- A degraded (DB-unreachable) response returns `total: 0`, zeroed `counts`, and
  `degraded: true` — the UI renders "no matches for now", never a fake shelf.

### `POST /listings` — create supply

Body (strict):
```json
{
  "kind": "music | placement",
  "title": "string (1–200)",
  "supplierName": "string (1–120)",
  "summary": "string? (≤1000)",
  "tags": ["string (1–40, 1–12 items)"],
  "images": ["string (≤2000, ≤8)"] ,
  "submissionId": "string? (music requires an owned submission)",
  "tier": "free | paid",
  "pricing": { "model": "flat", "flatFeeUsdc": "25" } | { "model": "cpm", "cpmUsdc": "4.50" } | null,
  "budgetCapUsdc": "string? (paid only; null = uncapped)",
  "agreementVersion": "marketplace-1.0.0"
}
```
- `tier: paid` requires `pricing` and mints `disclosure` (`sponsored`, `#ad`).
- `tier: free` must have no `pricing`/`disclosure`.
- Response `201 { listing }` — `status: 'active'`, `attribution_text`/`attribution_url`/`attribution_slug` generated (NCS-style), `pricing`/`disclosure` baked in.

### `GET /listings/:id` / `PATCH /listings/:id`

- `GET` public. `PATCH { status }` owner-only (`paused|archived|active`).

### Public pages

- `GET /listings/:id` (HTML) — attribution page.
- `GET /t/:code` — `302` tracking redirect → `attribution_url`.

### `POST /channels` / `GET /channels` / `GET /channels/:id`

- `POST { platformUrl, niche?, ethosSummary?, agreementVersion }` (strict, **no stats field** — a 400 for `subscriberCount` is by design). Probes YouTube; without `YOUTUBE_API_KEY` returns `pending` + `stats_source: 'mock'` (cannot buy). With live probe → `verified` + `stats_source: 'platform_api'` and `can_buy_slots: true` only when `verified && active`.
- `GET /channels/:id/verify` re-probes a pending channel (owner-only).

### `POST /slots` — buy a placement

```json
{ "listingId": "string", "channelId": "string (owned, verified)", "budgetUsdc": "string? (CPM requires; flat optional as cap)" }
```
Guards: listing must be `active` + `paid`, channel must be `verified`, CPM budget clamped to campaign headroom. Returns `201 { slot }` (or `200` if the live slot already exists). Rate-limited by `RATE_LIMIT_SLOT_CREATE_MAX`.

### `POST /slots/:id/pay` / `POST /slots/:id/complete`

- `/pay` collects the gross (flat fee or CPM escrow), reserves campaign spend atomically, settles flat `60/30/10` `slot_legs` via `insertSlotLegsAtomic` → `settleSlotLegsAsync`, emits the durable receipt (`slot` source). Locks `settlement_lease_id`. Rate-limited by `RATE_LIMIT_SLOT_PAY_MAX`.
- **`Idempotency-Key` header (optional, ≤255 chars).** A repeat of a key that already activated this slot replays the original receipt with `200 { …, replayed: true }` instead of `409 SLOT_NOT_PAYABLE`. The key is stored **only on success**, so a key whose payment failed stays reusable. Complementary to `settlement_lease_id`: the lease protects concurrent callers, the key makes a legitimate retry idempotent.
- `/complete` settles CPM accrued spend (`spend_usdc` only from `slots.accrue`) and refunds unspent escrow; flat is idempotent.

### `POST /usage` / `GET /usage`

```json
{ "listingId": "string", "channelId": "string (owned)", "slotId": "string? (paid requires; omitted resolves the channel's latest slot)", "videoUrl": "string?", "impressions": 0, "clicks": 0, "attributionCode": "string?", "externalContentId": "string?", "occurredAt": "ISO?" }
```
- No `reportedBy` or `spendUsdc` in the body — `reported_by` is recorded (default `channel`; only the platform probe may write `platform_api`) and spend comes from `slots.accrue`'s capped atomic increment.
- **Repeat reports cannot double-spend.** `uq_usage_dedup` (partial, on `listing_id, channel_id, external_content_id, occurred_at` where `external_content_id IS NOT NULL`) makes one use of a listing on one piece of content exactly one row. An exact repeat returns `200 { usage: <original>, deduped: true }` and draws no budget; a new row returns `201 { usage, deduped: false }`. The check runs **before** `slots.accrue`, so a retry cannot move a supplier's campaign budget twice.
- `USAGE_REPORT_COOLDOWN_HOURS` (unset by default) adds an optional per-`(listing, channel)` ceiling measured as the gap between the incoming report and the newest row on file → `429 REPORT_COOLDOWN`. Off by default because batched delivery reports and `manual`/`platform_api` provenance corrections are legitimate; the dedup index is the real guard.
- Rate-limited by `RATE_LIMIT_USAGE_MAX`.
- `GET /usage[?listingId|channelId|slotId|since]` → scoped rows or `{ summary: { total_events, by_reporter, spend_usdc, … } }` and `attributionCompliance(listingId)`. Aggregates must quote the `by_reporter` split alongside any total.

### `POST /x402/placement-score` — paid machine placement scoring

Status: deployed on the production host in Arc testnet configuration and
independently paid through the public HTTP boundary; evidence is in
[arc.md](./arc.md). Do not treat older `/api/x402/tip` or `/api/x402/score`
references as live.

This endpoint is for machine buyers, not browser sessions. No NextAuth session
is required because the x402 payment payload is the authority boundary.

Request body (strict):

```json
{
  "query": "lo-fi night drive",
  "channelId": "optional",
  "kind": "music | placement | null",
  "tier": "free | paid | null",
  "limit": 5,
  "targetImpressions": 10000,
  "budgetUsdc": "50"
}
```

Payment flow:

1. A request without `PAYMENT-SIGNATURE` returns HTTP 402 plus x402 v2
   `PAYMENT-REQUIRED`; the exact requirements default to `50000` micro-USDC
   (`$0.05`) on Arc testnet unless env overrides them.
2. The buyer signs an EIP-3009 `TransferWithAuthorization` and retries the
   **same input** with the base64 x402 payload in `PAYMENT-SIGNATURE`.
3. The server validates endpoint/resource binding, amount, network, asset,
   recipient, authorization window, and deterministic payment identifier.
4. Circle Facilitator Service settles the exact payment. A durable
   `x402_payment_claims` row makes same-input retries idempotent and rejects
   cross-input payment reuse.
5. Only completed settlement returns HTTP 200 with recommendations plus a
   payment receipt. `settlement_pending` returns HTTP 402 and never fulfills;
   facilitator transport/auth failures return HTTP 502 without marking the
   payment terminally failed.

The score response includes normalized `fit_score` (0–100), price arithmetic
(`free`/`flat`/`cpm`), budget fit, attribution/disclosure evidence, and the
safe next action. It does **not** grant purchase authority: paid placement
reservation still requires the authenticated verified-channel product flow.

### `POST /pilot-applications` — founding-pilot intake

Public, unauthenticated CRM capture for the first supplier/channel/agent
cohort. It does not create listings, channels, usage, or payments.

Request body (strict):

```json
{
  "role": "supplier | channel | agent",
  "name": "string",
  "email": "email",
  "organization": "string?",
  "link": "string?",
  "niche": "string?",
  "message": "string?",
  "consent": true,
  "website": "honeypot — leave empty"
}
```

Success returns `{ received: true, applicationId, alreadySubmitted,
suppressed }`. Same role + email inside 24h returns the existing
application with `alreadySubmitted: true`; a filled honeypot returns
`suppressed: true` without a database write. Rate-limited by
`RATE_LIMIT_PILOT_MAX` (default 10/min/IP).

---

## Legacy: brief → licensed take (kept)

These endpoints remain for `/discover` supervisor workflows and share settlement rails with the slot path.

### 1. `GET /discover/brief` — brief → ranked takes

`?brief` (3–500 chars, required) · `?limit` (≤50) · `?offset` · filters `sceneTags`, `instruments`, `energy`, `tempo` → `{ rows: BriefSearchRow[], total, catalog: { mode, demo_result_count, live_result_count } }`. Rows carry `fit_score`/`why_fits`/`catalog`/`license_availability`/`license_quote`/`licensing_evidence`.

### 2. `POST /discover/brief/feedback` — label a shown match

`{ briefText, briefHash, submissionId, fitScoreShown, rankShown?, verdict }`.

### 3. `POST /licenses` — open a license

`{ submissionId, briefHash, briefText, usageType }` → `{ license }` `pending_payment` (+ ERC-8183 job).

### 4. `POST /licenses/:id` — settle / `GET /licenses/:id` — receipt · `GET /discover/benchmark`

Unchanged. See the prior spec revision for shapes.

## Why this marketplace wedge

Supply (music + products) and distribution (verified channels) are two
sides of the same feed. One blanket agreement, one attribution format,
one tracking code, one flat split — instead of bespoke, per-track legal
surface that the founder explicitly asked to drop. Money rails reuse
`settlement.ts` patterns with fewer, simpler legs; the durability
machinery (`outbox`, `settlement-sweeper`) is unchanged, just with
simpler inputs.
