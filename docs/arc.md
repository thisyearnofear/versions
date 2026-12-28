# Arc & agentic rails

Every money movement is USDC on Arc. Production uses Arc mainnet
(`eip155:5042`) when live env is configured; Arc testnet (`eip155:5042002`) and
deterministic mock mode remain the rehearsal/CI paths. Omit `ARC_RPC_URL` → deterministic mock hashes. Health:
`GET /api/health/ready` reports `arc.mock` plus `channelProbe.mock`.

## Settlement — two rails, same Arc

### Submission-fee legs (legacy, kept)

Submission fee splits into curator / platform / MusicBrainz / agent legs
via `src/adapters/arc.ts` → `settlement_legs` (`uq_legs_submission_wallet_role`).
`PLATFORM_WALLET_PRIVATE_KEY` signs live transfers. Sweeper retries stuck
`pending` legs.

### Slot legs — marketplace (the new wedge)

A paid placement is a **flat 60/30/10 supplier / channel / platform** split
in `slot_legs` (separate table so `settlement_legs` invariants stay intact).
Created by `insertSlotLegsAtomic` (`slot_legs: supplier/channel/platform`
leg-count assertion), driven by `settleSlotLegsAsync`.

- `POST /api/v1/slots` → `pending_payment` (budget clamped to campaign headroom).
- `POST /api/v1/slots/:id/pay` → `active` (flat settles its 3 legs here; CPM escrows budget).
- `POST /api/v1/usage` → `slots.accrue` moves CPM spend with a guarded atomic `UPDATE … WHERE spent+delta <= cap`; cannot spend via the request body.
- `POST /api/v1/slots/:id/complete` → CPM settles accrued spend and refunds unspent escrow.

Campaign cap: `listings.budget_spent_usdc` is committed spend (moved once when a slot is paid, released on CPM completion). Delivery is bounded by each slot's own cap, which is itself clamped to the campaign's remaining headroom at creation — so delivery can never exceed commitment. Caps are enforced in the `WHERE` clause of the same statement that increments, so concurrent delivers cannot both read "under budget" and both write.

Both rails emit the durable receipt stream (`settlement-event`) via `emitDurable`
→ `outbox_events` → `drainOutbox` (cron + SSE reconnect).

## Morse / Walrus proof layer

Paid placement settlement has a public artifact counterpart: listing manifests
and slot receipts are published through Morse onto Walrus. Arc remains the money
rail and source of truth for settlement; Morse stores the revisioned commercial
artifact and receipt evidence. See [morse.md](./morse.md) for the publication
schema, queue semantics, env, and demo path.

Go mainnet: swap `ARC_RPC_URL` / `ARC_USDC_CONTRACT` and the
`NEXT_PUBLIC_ARC_*` build args, rebuild, fund the treasury, `npm run check:arc`.

## x402 / Circle machine payments

Status, 2026-12-28: `POST /api/v1/x402/placement-score` is deployed on the
production host in **Arc testnet** configuration and has been independently
paid through the public HTTP boundary. This is separate from the marketplace
settlement rail, which already uses Arc mainnet. Do not describe the x402
endpoint as mainnet-enabled: `X402_NETWORK=eip155:5042` requires explicit
operational approval after the testnet evidence path has been reviewed.

### Paid placement scoring endpoint

`POST /api/v1/x402/placement-score` charges a fixed amount of USDC for a
signed placement recommendation. It is deliberately sign-in-free: machine
clients authenticate with the payment payload, not a browser session.

The first request without `PAYMENT-SIGNATURE` returns HTTP 402 with x402 v2
`PAYMENT-REQUIRED`; paid responses expose `PAYMENT-RESPONSE`. The retry carries
a base64 x402 exact payload in `PAYMENT-SIGNATURE`. The route validates binding,
claims the payment idempotently, computes the score before first settlement so
unscorable input is not charged, settles through Circle Facilitator Service,
and fulfills only after completed settlement.

Request body (`PlacementScoreRequestSchema`):

```json
{
  "query": "lo-fi night drive",
  "channelId": "optional",
  "kind": "music",
  "tier": "paid",
  "limit": 5,
  "targetImpressions": 10000,
  "budgetUsdc": "50"
}
```

Behavioural contract:

- price defaults to `X402_PLACEMENT_SCORE_PRICE_MICRO_USDC`, currently `50000`
  micro-USDC (`$0.05`);
- default network is Arc testnet `eip155:5042002`; mainnet `eip155:5042`
  must be enabled explicitly with `X402_NETWORK`;
- USDC asset defaults to Arc USDC `0x3600000000000000000000000000000000000000`
  and can be overridden with `X402_USDC_CONTRACT`;
- payout is `X402_PAY_TO`, falling back to `PLATFORM_WALLET` (or a deterministic
  mock payout address in mock mode);
- seller authentication uses `X402_SELLER_PRIVATE_KEY`, falling back to
  `PLATFORM_WALLET_PRIVATE_KEY` when that key controls the payout wallet;
- `CIRCLE_API_KEY` upgrades the seller to authenticated mode; without it the
  keyless Circle Facilitator trial path is used;
- exact payments use EIP-3009 `TransferWithAuthorization`;
- payment reuse is rejected through a durable `x402_payment_claims` table keyed
  by payment id plus endpoint/input and payload hashes;
- `settlement_pending` is never fulfilled; the retry path reconciles by payment
  id and only returns content after a completed settlement transaction exists;
- `X402_PUBLIC_BASE_URL` canonicalizes resource metadata so reverse-proxy or
  container bind addresses never appear in payment requirements.

The implementation is split into:

- `src/lib/x402-v2.ts` — x402 v2 types, base64 header codecs, requirement
  validation, and deterministic payment identifiers;
- `src/services/circle-facilitator.ts` — Circle `/settle` client plus EIP-712
  seller proofs;
- `src/services/x402-payment-claims.ts` — replay/idempotency ledger;
- `src/services/placement-score.ts` — deterministic paid scoring over the
  marketplace catalog;
- `src/app/api/v1/x402/placement-score/route.ts` — HTTP payment boundary;
- `scripts/x402-circle-smoke.ts` — facilitator-level smoke evidence;
- `scripts/x402-placement-score-client.ts` — independent HTTP client evidence,
  including post-settlement Arc receipt/balance verification.

### Facilitator-level testnet evidence

On 2026-12-28 the facilitator smoke script completed a real Circle Facilitator
exact payment on Arc testnet:

- amount: `50000` micro-USDC (`$0.05`);
- payer: `0x719c87b008Cb7FeEe154015ffd2801e898DAdF2C`;
- payee: `0x3e8485abe74e83B83CA74582225d2650b4f2DA98`;
- transaction: `0xf43481ea7a0a9f0a009c628aeeb392f1ce9daca65ce6e8b6b7c4e864cf3a713e`;
- Circle settlement status: `completed`;
- buyer balance decreased from `19950000` to `19900000` micro-USDC;
- seller balance increased from zero to `50000` micro-USDC.

Artifact:
[circle-evidence/x402-facilitator-smoke.json](./circle-evidence/x402-facilitator-smoke.json).

Reproduce on Arc testnet with a funded test buyer (never commit the key):

```bash
X402_SMOKE_BUYER_PRIVATE_KEY=0x... \
X402_SMOKE_OUTPUT=docs/circle-evidence/x402-facilitator-smoke.json \
npx tsx scripts/x402-circle-smoke.ts
```

### Production HTTP evidence

On 2026-12-28 the production host was deployed at commit `33407568` with:

- `X402_NETWORK=eip155:5042002`;
- keyless-trial Circle Facilitator seller authentication;
- dedicated payout address `0xD54Ceb40C7C402A58CF1239580a0A831419AE79d`;
- canonical resource URL
  `https://versions.persidian.com/api/v1/x402/placement-score`;
- additive `x402_payment_claims` production schema present.

The public unpaid probe returns HTTP 402 and well-formed x402 requirements:
[circle-evidence/x402-production-readiness.json](./circle-evidence/x402-production-readiness.json).

An independent machine client then completed the public
402 → signed EIP-3009 retry → paid HTTP 200 flow:

- amount: `50000` micro-USDC (`$0.05`);
- buyer: `0xA55134911CDBD9A33641AD39530B514003EeD9e3`;
- payee: `0xD54Ceb40C7C402A58CF1239580a0A831419AE79d`;
- payment id:
  `x402ps_ebe6e65fe1c1f1523b912313e6c8f9f23094a7b7b089c6de825835b798113d23`;
- transaction: `0xabed95ea6493d2914e1a3d139d731ab269af233b05cdbffac257c119cccacf06`;
- Arc testnet block: `79647671`;
- buyer balance: `20000000 → 19950000` micro-USDC;
- payout balance: `0 → 50000` micro-USDC;
- decoded transfer log confirms exactly `50000` micro-USDC from buyer to payee;
- the production `x402_payment_claims` row is `settled` with a cached scored
  response, making same-input retries idempotent.

Artifact:
[circle-evidence/x402-placement-score-client.json](./circle-evidence/x402-placement-score-client.json).

A read-only live-chain verification of that artifact passes 13/13 checks:
[circle-evidence/x402-evidence-verification.json](./circle-evidence/x402-evidence-verification.json).
Re-run it without a buyer key or spend:

```bash
npx tsx scripts/x402-verify-evidence.ts docs/circle-evidence/x402-placement-score-client.json
```

Reproduce the paid flow with a faucet-funded test buyer (never commit the key):

```bash
X402_BUYER_PRIVATE_KEY=0x... \
X402_ENDPOINT=https://versions.persidian.com/api/v1/x402/placement-score \
X402_CLIENT_OUTPUT=docs/circle-evidence/x402-placement-score-client.json \
X402_MAX_PRICE_MICRO_USDC=50000 \
npx tsx scripts/x402-placement-score-client.ts
```

### Production rollout record and mainnet gate

The additive schema rollout used the documented status → backup → reviewed SQL
path. `drizzle-kit push --explain` showed the desired `x402_payment_claims`
DDL plus unrelated pre-existing `morse_entries` index/constraint drift, so only
the reviewed additive migration file was applied manually inside the guarded
workflow. Backup:
`versions-before-schema-20261228T041958Z.dump` on the production host.

Mainnet is deliberately not enabled. Before any `eip155:5042` change:

1. review the testnet HTTP artifact and operational error behaviour;
2. generate/configure a dedicated mainnet payout key off-repo;
3. set `X402_NETWORK=eip155:5042` explicitly;
4. recreate the app container and verify readiness;
5. run a small, explicitly approved real-money smoke;
6. preserve the evidence and rollback plan.

### Legacy x402 code — do not present as live

The older routes `POST /api/x402/tip` and `POST /api/x402/score` are **not
deployed** and should not be cited as current integrations. `src/lib/x402.ts`,
`src/services/tips.ts`, and the `x402_proofs` table are legacy nanotip batch
code retained for reference and possible reuse. They predate Circle's current
x402 v2 Facilitator API and are not Circle Facilitator integration evidence.

Gateway Nanopayments remain the natural next Circle-native rail for sub-cent
or high-frequency machine actions. The current endpoint intentionally uses
exact settlement first because it is a simple fixed-price action and produces
immediate, externally verifiable Circle settlement evidence.

## ERC-8183 (brief→license, kept)

A sync license is an Agentic Commerce job: open → fund → submit → complete.
Deliverable hash = brief + take + usage. Job IDs and tx hashes on the
dashboard. Live open/settle falls back to mock if RPC/funds fail (response
flagged `mock`). This rail now coexists with the slot rail; unify later if
the product converges on one checkout.

## ERC-8004

Production / Performance / Market / A&R expose stable agent IDs at
`GET /api/v1/agents/identities`. Live `registerAgent` is not the default
path yet — health reports `erc8004.mock`.

## App Kit

`src/lib/app-kit-client.ts` contains browser helper code for Circle App Kit
Send and Unified Balance flows, but there is currently no mounted production UI
route exercising it. Treat it as orphaned/partial code rather than a live Circle
integration until a wallet funding surface is wired and demonstrated.

## Honest flags

UI and APIs badge `mock` when a leg or stat did not hit the platform. Do not claim
mainnet, live 8004 registration, or verified reach unless health says
`*.mock = false` / `verification_status = 'verified'` + `stats_source = 'platform_api'`.

## Channel verification (new)

Supply-side money is gated by **verified distribution**:

- `POST /api/v1/channels` probes YouTube (`GET channels.list` + `playlistItems`) with 5 s timeout. No `YOUTUBE_API_KEY` → deterministic mock channel with `verification_status: 'pending'` and `stats_source: 'mock'` — can browse, cannot buy.
- `POST /api/v1/channels/:id/verify` re-probes a pending channel (only after the key is configured).
- `can_buy_slots` is `verified && active` — the single predicate every buy path checks (UI + service).
- `ChannelRegisterSchema` is `.strict()` and has **no stats field** — a 400 for `subscriberCount` is structural proof that self-reported reach is never accepted.
