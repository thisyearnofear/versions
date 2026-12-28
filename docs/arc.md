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

Status, 2026-12-28: the Circle Facilitator path is implemented and
integration-tested in source, with a real Arc testnet settlement artifact, but
it is not yet part of the currently deployed production build.

### Paid placement scoring endpoint

`POST /api/v1/x402/placement-score` is the production-shaped machine endpoint.
It charges a fixed amount of USDC for a signed placement recommendation. It is
deliberately sign-in-free: machine clients authenticate with the payment
payload, not a browser session.

The first request without `PAYMENT-SIGNATURE` returns HTTP 402 with x402 v2
`PAYMENT-REQUIRED` and `PAYMENT-RESPONSE` headers. The retry carries a base64
x402 exact payload in `PAYMENT-SIGNATURE`; the route verifies binding, claims
the payment idempotently, settles through Circle Facilitator Service, and only
then invokes `services().placementScore.score(input)`.

Request body (`PlacementScoreRequestSchema`):

```json
{
  "query": "lo-fi night drive",
  "limit": 5,
  "kind": "music",
  "tier": "free",
  "budgetMaxMicroUsdc": "3000000"
}
```

Behavioural contract:

- price defaults to `X402_PLACEMENT_SCORE_PRICE_MICRO_USDC`, currently `50000`
  micro-USDC (`$0.05`);
- default network is Arc testnet `eip155:5042002`; mainnet `eip155:5042`
  must be enabled explicitly with `X402_NETWORK` after the testnet evidence
  path has been reviewed;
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
  id and only returns content after a completed settlement transaction exists.

The implementation is split into:

- `src/lib/x402-v2.ts` — x402 v2 types, base64url header codecs, requirement
  validation, and deterministic payment identifiers;
- `src/services/circle-facilitator.ts` — Circle `/settle` client plus EIP-712
  seller proofs;
- `src/services/x402-payment-claims.ts` — replay/idempotency ledger;
- `src/services/placement-score.ts` — deterministic paid scoring over the
  marketplace catalog;
- `src/app/api/v1/x402/placement-score/route.ts` — HTTP payment boundary;
- `scripts/x402-circle-smoke.ts` — reproducible live facilitator smoke that
  writes a non-secret evidence artifact.

### Real testnet evidence

On 2026-12-28 the smoke script completed a real Circle Facilitator exact
payment on Arc testnet:

- amount: `50000` micro-USDC (`$0.05`);
- payer: `0x719c87b008Cb7FeEe154015ffd2801e898DAdF2C`;
- payee: `0x3e8485abe74e83B83CA74582225d2650b4f2DA98`;
- transaction: `0xf43481ea7a0a9f0a009c628aeeb392f1ce9daca65ce6e8b6b7c4e864cf3a713e`;
- Circle settlement status: `completed`;
- buyer balance decreased from `19950000` to `19900000` micro-USDC;
- seller balance increased from zero to `50000` micro-USDC.

Full machine-readable artifact:
[circle-evidence/x402-facilitator-smoke.json](./circle-evidence/x402-facilitator-smoke.json).
This proves the Circle payment integration. It is not yet evidence that the
production HTTP endpoint is deployed.

Reproduce on Arc testnet with a funded test buyer (never commit the key):

```bash
X402_SMOKE_BUYER_PRIVATE_KEY=0x... \
X402_SMOKE_OUTPUT=docs/circle-evidence/x402-facilitator-smoke.json \
npx tsx scripts/x402-circle-smoke.ts
```

### Production rollout checklist for the x402 endpoint

The endpoint is a new money boundary. Roll it out on Arc testnet first, even
though the marketplace settlement rail already uses Arc mainnet:

1. Commit and push the application. Do not deploy it until the additive schema
   and env are ready.
2. Apply the additive `x402_payment_claims` schema change through the
   documented production workflow: `npm run db:prod:status` →
   `npm run db:prod:backup` → `VERSIONS_DB_APPLY=1 npm run db:prod:push` →
   post-change readiness checks. Do not run `npm run db:migrate` against
   production.
3. Generate a dedicated testnet payout key off-repo. Do not commit it and do
   not reuse the main treasury key for this new boundary.
4. Set server env explicitly:

   ```bash
   X402_NETWORK=eip155:5042002
   X402_USDC_CONTRACT=0x3600000000000000000000000000000000000000
   X402_PAY_TO=<dedicated-testnet-payout-address>
   X402_SELLER_PRIVATE_KEY=<dedicated-testnet-payout-key>
   X402_MOCK=false
   X402_PUBLIC_BASE_URL=https://versions.persidian.com
   X402_PLACEMENT_SCORE_PRICE_MICRO_USDC=50000
   ```

5. Deploy through the normal git-only path and verify
   `GET /api/health/ready` reports `providers.x402.configured=true`,
   `authMode=keyless-trial` or `circle-api-key`, and
   `network=eip155:5042002`.
6. Run the independent client with a faucet-funded test buyer:

   ```bash
   X402_BUYER_PRIVATE_KEY=0x... \
   X402_ENDPOINT=https://versions.persidian.com/api/v1/x402/placement-score \
   X402_CLIENT_OUTPUT=docs/circle-evidence/x402-placement-score-client.json \
   npx tsx scripts/x402-placement-score-client.ts
   ```

7. Preserve the resulting artifact, transaction hash, payment id and readiness
   output as grant evidence. Only consider `X402_NETWORK=eip155:5042` after
   testnet HTTP evidence, operational review, and explicit mainnet approval.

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
