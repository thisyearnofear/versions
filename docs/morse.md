# Morse / Walrus publication layer

Morse is VERSIONS' public artifact layer for the Arc + Walrus challenge:
**Walrus stores the commercial artifact; Arc settles the money for it.**

This is deliberately not a generic file-hosting integration. Morse's model —
publication → collection → entry → immutable revision — fits the two artifacts
the marketplace already produces:

| Morse collection | VERSIONS artifact | Why it belongs in Walrus |
|---|---|---|
| `listings` | Canonical listing manifest | The terms of the thing being distributed: creative references, attribution, disclosure, pricing, agreement version. |
| `slot-receipts` | Paid placement receipt | The commercial proof that a specific channel bought that artifact on Arc, including payment and split-leg transaction hashes. |

The product sentence for the demo:

> A channel buys a placement in USDC on Arc; the exact creative/commercial pack
> it bought — and the receipt proving settlement — are published through Morse
> on Walrus.

## What is stored

### Listing manifest (`versions.morse.listing/v1`)

Published when a listing is created. JSON content, not just a pointer. It
includes:

- listing id, kind, title, supplier, summary, tags;
- pricing and campaign-cap fields;
- generated attribution text/url/slug;
- paid-placement disclosure;
- blanket agreement version;
- media references (`audio_path`, image URLs) and inline cover SVG when present;
- supplier wallet and creation timestamp.

Heavy media remains in the playback/object-storage path. Walrus stores the
canonical commercial pack — the artifact whose terms are being bought. Morse's
revision history is immutable, but current Morse contract policy requires the
underlying Walrus blob objects to be uploaded as deletable storage objects;
deletion affects future availability of those bytes, not the recorded revision
or content hash. Testnet is non-durable either way. This artifact is not meant
to replace the audio streaming path.

### Slot receipt (`versions.morse.slot-receipt/v1`)

Published after payment activates a slot, then revised after completion. JSON
content with:

- `receipt_type`: `activation` or `completion`;
- slot id, listing id, channel id, buyer wallet;
- pricing model, budget, charged amount, delivered impressions/clicks, spend;
- Arc payment transaction hash and mock/live flag;
- supplier/channel/platform split legs with recipient, amount, status, tx hash;
- CPM completion refund amount/hash when unused budget is returned;
- tracking code/url and exact attribution/disclosure snapshot;
- the linked listing artifact's Walrus/Morse identifiers and content hash;
- for revisions after activation, the previous revision's blob/hash/digest;
- timestamps.

Revision semantics matter: activation and completion stay on the same Morse
entry. Completion is not a disconnected second receipt.

A Morse receipt is evidence, never money state. `slots` and `slot_legs` remain
the source of truth for money; a missing or failed Morse write must never roll
back or reopen a payment.

## Runtime architecture

```text
listing created ─┐
                 ├─▶ morse_entries row (pending)
slot paid ───────┤            │
                 │            ▼
slot completed ──┘  services().morse.publishPending()
                              │
                              ▼
                  Morse SDK → Walrus bytes
                              │
                              ▼
       Sui entry registration or direct revision append
                              │
                              ▼
                    row marked published/pending
```

- `morse_entries` is a retryable publication queue. Rows are additive and
  idempotent by `(entity_type, entity_id, collection_name)`.
- `payload_json` snapshots the exact artifact at enqueue time. A delayed Walrus
  write cannot silently turn an activation receipt into a completion receipt,
  and a completion requeued during an in-flight activation write remains pending
  for the next revision append.
- `runSweep()` / `POST /api/cron/sweep` drains pending rows alongside the
  existing receipt/outbox maintenance work.
- Publication failure is recorded on the row with `status='failed'` and can be
  retried operator-side; it never mutates payment state.
- Mock-first rule still holds: without Morse env, the adapter returns
  deterministic mock ids and marks receipts `mock` rather than pretending to be
  live.


Schema note: `drizzle/20261209031500_morse_entries/migration.sql` is the
additive DDL for the queue. `20261209123000_slot_completion_refund` adds refund
evidence to slots and `20261209132000_morse_payload_snapshots` adds immutable
queued payload snapshots. Production application must go through the backup +
`db:prod:*` workflow in `docs/deploy.md`; do not apply it casually.

## Configuration

Testnet first. Mainnet spends real SUI/WAL and is a separate deliberate step.

```bash
MORSE_NETWORK=testnet
MORSE_PUBLISHER_PRIVATE_KEY=suiprivkey1...
MORSE_PUBLICATION_ID=0x...
MORSE_PUBLISHER_CAP_ID=0x...
MORSE_EPOCHS=14
# Optional, for hosts that cannot sustain direct blob fan-out:
# MORSE_UPLOAD_RELAY_HOST=https://upload-relay.testnet.walrus.space
# MORSE_UPLOAD_RELAY_TIMEOUT_MS=180000
```

Bootstrap creates one publication and both collections, then prints these env
values:

```bash
npm run morse:bootstrap
```

For the end-to-end local challenge rehearsal, keep the Arc demo keys distinct
from any existing treasury configuration:

```bash
ARC_RPC_URL=https://rpc.testnet.arc.io
ARC_USDC_CONTRACT=0x3600000000000000000000000000000000000000
ARC_WALRUS_DEMO_WALLET=0x...          # platform treasury for this demo only
ARC_WALRUS_DEMO_PRIVATE_KEY=0x...
ARC_WALRUS_BUYER_WALLET=0x...         # distinct buyer/channel wallet
ARC_WALRUS_BUYER_PRIVATE_KEY=0x...
DEMO_CHANNEL_URL=https://www.youtube.com/@NewRetroWave
npm run demo:arc-walrus
```

The demo script falls back to `PLATFORM_WALLET*` only when these unique
`ARC_WALRUS_*` names are absent. The buyer key is optional, but using it makes
the payment evidence economically meaningful: buyer → platform first, then
supplier/channel/platform settlement legs.

Operational requirements:

- the publisher wallet needs testnet SUI for gas;
- it also needs WAL for storage;
- Walrus/Sui testnets reset periodically, so testnet content can disappear;
- Walrus storage is epoch-bound. Testnet epochs last about one day, so use the
  14-epoch testnet default for challenge evidence and run `morse:extend` before
  important demos if objects approach expiry;
- private keys stay server-side only. Never expose `MORSE_PUBLISHER_PRIVATE_KEY`
  through `NEXT_PUBLIC_*` or client payloads.


Next.js deployment note: `@mysten/walrus` and `@mysten/walrus-wasm` are listed
in `serverExternalPackages` because bundling rewrites the Node WASM path and
breaks `next build` page-data collection. Do not remove that config entry.

## Operator commands

```bash
npm run morse:bootstrap   # one-time publication + listings/slot-receipts collections
npm run morse:backfill    # queue existing artifacts and drain pending rows
npm run morse:backfill -- --retry-failed
npm run morse:extend -- <blob-object-id> --epochs-ahead 14 --dry-run
npm run morse:extend -- <blob-object-id> --epochs-ahead 14
```

`npm run seed:marketplace` is also Morse-aware: it wires the same adapter into
listing/slot creation and waits for the evidence queue at the end, so a fresh
beachhead seed finishes with artifact rows rather than a hidden backlog.

## Read/verification model

Each published row stores:

- `publication_id`
- `collection_name`
- `entry_id`
- `blob_id`
- `blob_object_id`
- Sui transaction digest
- Walrus aggregator URL for the bytes

The public proof link is the Walrus aggregator blob URL. Sui/Morse object ids
are retained for audit and later indexer/explorer links.

The independent verifier is exposed at:

- `GET /api/v1/proof/slots/:slotId/verify` — machine-readable checks;
- `/proof/slots/:slotId` — public verification page.

It downloads receipt/listing bytes again, recomputes SHA-256, validates schema
and slot id, checks that the receipt references the exact listing artifact,
verifies claimed Arc transaction receipts through `ARC_RPC_URL`, and reports the
Morse revision lifecycle state. It does not trust marketplace UI copy.

## Non-goals for the challenge build

- No Seal encryption. Marketplace artifacts are public commercial evidence.
- No private listener/consumer data.
- No migration of the full media catalog to Walrus.
- No treating Walrus availability as payment truth.
- No mainnet write without explicit operator approval: mainnet consumes real
  SUI/WAL.

## Demo path

1. Create or reuse a paid CPM listing.
2. Show its Morse listing manifest on Walrus.
3. Reserve and pay a budgeted slot on Arc testnet.
4. Let activation revision 0 publish before delivery.
5. Accrue delivery, complete the placement, settle actual spend, and refund the
   unused budget.
6. Let completion revision 1 publish on the same Morse entry.
7. Open `/proof/slots/:slotId` and show independent hash/cross-link/transaction
   checks passing.
8. Narrate the causal link: the receipt names the exact listing manifest, the
   delivery outcome, and the Arc transactions that settled it.

`npm run demo:arc-walrus` performs this lifecycle against the configured DB and
testnet wallets.

## Validated challenge artifact

On 2026-12-09 the local isolated demo database produced a real Arc testnet CPM
lifecycle: budget payment, activation revision 0, delivery accrual, three
settlement legs, unused-budget refund, and completion revision 1 on the same
Morse entry. The canonical proof is documented in
[arc-walrus-challenge.md](./arc-walrus-challenge.md#verified-cpm-lifecycle-evidence--2026-12-09).
Earlier rehearsal receipts in the same collection must not be presented as the
canonical evidence.

## Operational notes (2026-12-13 incident)

- `morse_entries` rows are owned by the network that published them. Both
  `publishPending` and the `refreshExisting` requeue path filter on
  `adapter.network` — a process configured for one network can no longer pick
  up or reset rows owned by another. Commit `ec22056d`.
- The VPS (nuncio-vultr) cannot sustain Walrus direct-upload fan-out (~100
  storage nodes): publishes fail with "Too many failures while writing blob
  to nodes" or time out. Success is per-blob luck (~25% observed); identical
  payloads map to identical blob ids and identical node sets, so retrying an
  unchanged payload usually fails the same way.
- Fix (2026-12-13): `MORSE_UPLOAD_RELAY_HOST` + `MORSE_UPLOAD_RELAY_TIMEOUT_MS`
  (180000) in the VPS `.env`. The hosted relay's default 30s client timeout
  was the failure — its server-side fan-out needs longer from this host.
  With both set, publishes complete in ~11s reliably.
- Testnet publisher WAL/SUI drain fast (each blob costs WAL per epoch;
  `MORSE_EPOCHS=1` was used to clear the queue cheaply — those blobs expire
  after ~1 epoch and can be extended later). Top up via faucet.sui.io +
  `exchange_all_for_wal` (see git history for the one-off script pattern).
- Never run `enqueueExistingArtifacts`/`publishPending` from a script
  configured for a different `MORSE_NETWORK` against the production DB — the
  queue is shared and rows are not namespaced by run.
