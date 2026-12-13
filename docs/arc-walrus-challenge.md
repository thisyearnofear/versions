# Arc + Walrus challenge — final submission

Baseline submitted: **Thursday, 10 December 2026**. The live form copy observed during submission referenced **Sunday, 13 December 2026, 9:00 AM ET** as the final deadline.

## Final submission package — 2026-12-10

- Demo video: [`VERSIONS — Portable commercial memory on Arc + Walrus`](https://youtu.be/fF9Ke5orXtQ) (YouTube, unlisted, 101 seconds)
- Public repo: <https://github.com/thisyearnofear/versions>
- Submission form: <https://docs.google.com/forms/d/e/1FAIpQLSeaaQ_brcgjl5z5l8mYRnrxJHPayEdNOtDE0P7l6MfS1sBbKA/viewform> — team confirmed submitted
- Canonical proof: <https://versions.persidian.com/proof/slots/708a73a1-6290-4c7e-b3a5-6383c8e8143d>
- Machine verifier: <https://api.versions.persidian.com/api/v1/proof/slots/708a73a1-6290-4c7e-b3a5-6383c8e8143d/verify>

The uploaded video is the revised context-first edit: ElevenLabs v4 narration,
burned-in captions, beat-aligned scene transitions, procedural motion backdrops,
and live captured motion from the marketplace, placement, and proof surfaces.
It opens with the sponsor/creator proof problem before showing the lifecycle,
so judges understand the use case before the chain mechanics. Local source files
are under `videos/arc-walrus/v2/`; those artifacts are working materials, not
part of the application runtime.

## Follow-on opportunity map

Post-submission funding and ecosystem options are assessed in
[opportunities.md](./opportunities.md). The current recommendation is to prioritize
the rolling Circle Developer Grants application, then choose deliberately between
Colosseum Eternal and any near-term agentic-web hackathon rather than chasing every
available program.

## Submission sentence

VERSIONS lets a distribution channel buy a music or product-placement slot in
USDC on Arc, while Morse publishes the exact commercial pack and lifecycle
receipt to Walrus: **Walrus stores what was sold and how it ran; Arc settles
who got paid.**

## Why this is not chain bingo

The two networks are causally linked:

1. A supplier creates a listing. Versions publishes a canonical JSON manifest
   through Morse into the `listings` collection. That manifest carries the
   pricing, attribution, disclosure, agreement version, media references, and
   supplier wallet — the commercial object being bought.
2. A verified channel reserves and pays a CPM slot. Arc moves the buyer's USDC
   budget into the platform settlement wallet.
3. Versions publishes **revision 0**, the activation receipt. It names the exact
   listing manifest blob/hash, buyer wallet, payment transaction, pricing,
   tracking code, attribution, and disclosure.
4. Delivery accrues against the budget cap. Completion settles only actual
   spend across the 60/30/10 supplier/channel/platform split and refunds the
   unused escrowed balance on Arc.
5. Versions appends **revision 1**, the completion receipt, on the same Morse
   entry. It carries delivered impressions/clicks, actual spend, settlement-leg
   hashes, refund hash, and a pointer back to the previous revision.
6. The independent proof page downloads the Walrus bytes again, recomputes
   SHA-256, checks the listing cross-reference, and verifies claimed Arc
   transaction receipts through RPC.

This is stronger than “we stored a file”: the receipt is portable commercial
evidence for a budget-capped placement lifecycle, not a one-off payment memo.

## Implementation surfaces

- `src/adapters/morse.ts` — mock-first Morse/Walrus write adapter, including
  direct revision appends through the combined Walrus certify + Morse publish PTB.
- `src/services/morse.ts` — canonical artifact construction, immutable payload
  snapshots, retryable queue, activation/completion revision logic.
- `morse_entries` — evidence pointers and payload snapshots only, never money state.
- `src/services/listings.ts` — queues a listing manifest at creation.
- `src/services/slots.ts` — queues activation after payment and completion after
  delivery settlement/refund.
- `src/services/proof-verification.ts` — independent verification logic.
- `src/app/proof/slots/[slotId]` — public verifier page.
- `src/app/api/v1/proof/slots/[slotId]/verify` — verifier JSON API.
- `src/services/sweep.ts` — drains pending publication rows with the existing
  recovery sweep.
- `scripts/morse-bootstrap.ts` — one-time publication/collection setup.
- `scripts/morse-backfill.ts` — queues/drains artifacts for an existing DB.
- `scripts/morse-extend-blobs.ts` — extends epoch-bound Walrus storage before
  evidence expires.
- `scripts/demo-arc-walrus.ts` — real CPM lifecycle rehearsal: pay budget,
  publish activation, accrue delivery, settle spend, refund unused balance,
  publish completion.
- `src/components/marketplace/WalrusProof.tsx` — restrained UI proof panel with
  verifier links.

## Live-demo setup checklist

Do this on testnet only unless mainnet is explicitly approved.

1. Create/fund a Sui testnet publisher key with SUI for gas and WAL for storage.
2. Set `MORSE_PUBLISHER_PRIVATE_KEY` server-side only.
3. Bootstrap the publication:

   ```bash
   npm run morse:bootstrap
   ```

4. Copy the printed `MORSE_PUBLICATION_ID` and `MORSE_PUBLISHER_CAP_ID` into the
   server env. Keep `MORSE_NETWORK=testnet` and `MORSE_EPOCHS=14`.
5. Apply the additive schema changes through the documented production schema
   workflow. Do not casually run production migrations.
6. Verify readiness:

   ```bash
   curl -s http://localhost:3000/api/health/ready | jq '.data.providers.morse'
   ```

   Expect `mock: false`, `network: "testnet"`.

## Canonical public CPM lifecycle evidence — 2026-12-09 UTC

Generated through the **deployed production application** at
`api.versions.persidian.com` after the additive production schema rollout and
deployment. The application environment is production; all chain execution is
explicitly **Arc testnet + Sui/Walrus testnet**. A subsequent mainnet run on
2026-12-13 used real Arc USDC and Walrus mainnet — see "Mainnet lifecycle
evidence" below.

This is the canonical submission proof because it demonstrates the full
commercial lifecycle rather than a flat one-off payment.

### Public verification links

- Independent verifier JSON: [`GET /api/v1/proof/slots/708a73a1-6290-4c7e-b3a5-6383c8e8143d/verify`](https://api.versions.persidian.com/api/v1/proof/slots/708a73a1-6290-4c7e-b3a5-6383c8e8143d/verify)
- Human verifier UI: [`/proof/slots/708a73a1-6290-4c7e-b3a5-6383c8e8143d`](https://versions.persidian.com/proof/slots/708a73a1-6290-4c7e-b3a5-6383c8e8143d)
- Placement workspace: [`/placements/708a73a1-6290-4c7e-b3a5-6383c8e8143d`](https://versions.persidian.com/placements/708a73a1-6290-4c7e-b3a5-6383c8e8143d)
- Listing: [`/listings/250b8d40-905e-4b3c-baa2-168643211390`](https://versions.persidian.com/listings/250b8d40-905e-4b3c-baa2-168643211390)

The verifier returned `overall_status=pass` on 2026-12-09 UTC with 10/10 checks:
receipt row/hash/schema, listing row/hash, receipt→listing artifact link,
activation→completion revision lifecycle, Arc payment success, and all four
settlement/refund transaction receipts.

### Listing manifest

- Listing: `250b8d40-905e-4b3c-baa2-168643211390`
- Channel: `43db19b1-e16a-4d28-82b5-848a6fa4d737` — NPR Music, `stats_source=platform_api`
- Walrus blob: [`QFaRgTaWdDdbZnIpZRuOrtb28GP9VE0TZ_1dCJvfqRU`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/QFaRgTaWdDdbZnIpZRuOrtb28GP9VE0TZ_1dCJvfqRU)
- SHA-256: `056d9a54f219b3fc2906c0984dd526cfdd1ec5deb25386ed22ad8d22a61d9bf6`
- Morse publication: `0xebb2eb280db33967a8e1ba11452d9df44ba8796790e7a0bd1062280bcc326cda`
- Status: bytes fetched independently from the aggregator match the recorded hash.

### Slot receipt — revision 0, activation

- Slot: `708a73a1-6290-4c7e-b3a5-6383c8e8143d`
- Morse entry: `7`, revision `0`
- Walrus blob: [`lWeYOtuIWGF1zaPmO1t9SvCbkzQzWuQOb2Vxb-FaskU`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/lWeYOtuIWGF1zaPmO1t9SvCbkzQzWuQOb2Vxb-FaskU)
- SHA-256: `ada07a00278b469cbb4d4a10bec7a31f2d620c29b7aa637d5fad5d53d38fc0d3`
- Payload: `receipt_type=activation`, slot `active`, spend `0`, payment mock `false`.
- Buyer/channel wallet: `0x0CA85c069455b69Ba5C2CcEcb45786c7c2AeDA6D`
- Platform treasury: `0x12318c7b5C63b7ACBD6c8083724657B5fC3B9a5a`

### Slot receipt — revision 1, completion

- Same Morse entry: `7`, revision `1`
- Walrus blob: [`rgHJz7f_TsZ_DBf4diPav9li3xy2KGGXAcPYU1rdRv0`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/rgHJz7f_TsZ_DBf4diPav9li3xy2KGGXAcPYU1rdRv0)
- SHA-256: `58efdab316cfce10e20fc2299566719324ea5c3af29072cf891bf53ab809c1d0`
- Payload: `receipt_type=completion`, slot `completed`, 50 impressions, 2 clicks,
  spend `0.5` of the `1` USDC budget, three split legs, and a `0.5` USDC refund.
- Status: bytes fetched independently from the aggregator match the recorded hash.

### Verified Arc transactions

| Leg | Amount | ArcScan |
|-----|--------|---------|
| CPM budget payment, buyer → platform | 1.00 USDC | [`0x0fa8…0465`](https://testnet.arcscan.app/tx/0x0fa89a4705d07262a2fb4f36986d36a25dfd20767101f841796c5a3caea80465) |
| Supplier 60% of actual spend | 0.30 USDC | [`0x0da6…4aaa`](https://testnet.arcscan.app/tx/0x0da6b8853a7f4a75dcca2cd3e251a531fd70226483591a64664793036a1b4aaa) |
| Channel 30% of actual spend | 0.15 USDC | [`0x0693…c5bc`](https://testnet.arcscan.app/tx/0x0693105f75228d9c45f0c38a41a4ca8896ea82538417f6b9548c43e22ffac5bc) |
| Platform 10% of actual spend | 0.05 USDC | [`0x4a31…1585`](https://testnet.arcscan.app/tx/0x4a319bf78d855c6b4439e6a6564781940221b1ebffccf71a63b86fa97b6d1585) |
| Unused budget refund, platform → buyer | 0.50 USDC | [`0x61c6…6439`](https://testnet.arcscan.app/tx/0x61c62e0f48abf9fee9962642d4d808ff97535a4e82a9ff60e106f6c3b8df6439) |

Production readiness at verification time: `status=ready`, `morse.mock=false`,
`morse.network=testnet`, `arc.mock=false`. The public slot API also exposes the
completion refund fields (`completion_refund_tx_hash`,
`completion_refund_usdc`, `completion_refund_mock=false`) consumed by the
placement workspace. The placement page now also shows the underlying sponsored
usage row (`67902758-5f60-4565-b56a-a6148465f607`): channel-reported, 50
impressions, 2 clicks, and 0.5 USDC of accrued spend.

## Mainnet lifecycle evidence — 2026-12-13 UTC

Full commercial lifecycle executed with **real funds on both networks**:
Arc mainnet USDC settlement and Walrus **mainnet** publication through Morse.
This is the strongest evidence in the package — every artifact below resolves
on `walrus-mainnet` and every transaction is verifiable on Arc mainnet.

Run: `scripts/demo-arc-walrus.ts` against the production database with
`ARC_RPC_URL=https://rpc.mainnet.arc.io`, `MORSE_NETWORK=mainnet`,
`MORSE_EPOCHS=3`, and the mainnet publication/cap pair. All rows report
`mock=false`.

- Listing: `250b8d40-905e-4b3c-baa2-168643211390` (Noir Optics night-drive
  sponsor pack, CPM $10, campaign cap $5)
- Channel: `e7cae998-2ae5-4b3b-a436-185441aef091` — NASA, YouTube
  `stats_source=platform_api`, `verification_status=verified`
- Slot: `e7abc0a1-18a7-4348-b06b-172480ca077d` — completed
- Buyer/channel-ops wallet: `0x0CA85c069455b69Ba5C2CcEcb45786c7c2AeDA6D`
- Delivery: 50 impressions, 2 clicks, spend `0.5` of the `1` USDC budget,
  `0.5` USDC refunded.

### Walrus mainnet artifacts

- Listing manifest — Morse entry `0`, revision `0`:
  [`QFaRgTaWdDdbZnIpZRuOrtb28GP9VE0TZ_1dCJvfqRU`](https://aggregator.walrus-mainnet.walrus.space/v1/blobs/QFaRgTaWdDdbZnIpZRuOrtb28GP9VE0TZ_1dCJvfqRU),
  SHA-256 `056d9a54f219b3fc2906c0984dd526cfdd1ec5deb25386ed22ad8d22a61d9bf6`.
  (Content-addressed blob id is identical to the earlier testnet publication —
  same canonical bytes; the row now points at the mainnet aggregator copy.)
- Activation receipt — Morse entry `0`, revision `0`:
  [`CZQCTdGmUH6SRH2sCRJ0PB3lWrfmqMhVoBN60NjufeU`](https://aggregator.walrus-mainnet.walrus.space/v1/blobs/CZQCTdGmUH6SRH2sCRJ0PB3lWrfmqMhVoBN60NjufeU),
  SHA-256 `6980bb043a3c411bf4c944a5c146bf21d5025f3f2f5e3c34a021e8e368bf1fec`.
- Completion receipt — same Morse entry `0`, revision `1`:
  [`FdobddLmGeK4yjxTijEVh7KM5FkyROY47vSMVvcInjo`](https://aggregator.walrus-mainnet.walrus.space/v1/blobs/FdobddLmGeK4yjxTijEVh7KM5FkyROY47vSMVvcInjo),
  SHA-256 `5516dca90d22c5463b0d8c8a47380d3637443fd1e44ee19c3d1f9801aa8fa80d`.
  Its `revision_chain` names the activation blob/hash above; its
  `listing_artifact` cross-reference matches the listing manifest hash.

### Verified Arc mainnet transactions

| Leg | Amount | Explorer |
|-----|--------|----------|
| CPM budget payment, buyer → platform | 1.00 USDC | [`0x43e5…6dcf`](https://explorer.arc.io/tx/0x43e5386feaf322c62966140246529bda157d073f05bc70abd09b2f6d5bc76dcf) |
| Supplier 60% of actual spend | 0.30 USDC | [`0x6608…f160`](https://explorer.arc.io/tx/0x660894469b67be5296582ed95a6cd704ad53754b4909c3a4be5be76bff27f160) |
| Channel 30% of actual spend | 0.15 USDC | [`0x65f3…d905`](https://explorer.arc.io/tx/0x65f362721d89cfa5fb0fba3eb75e1df64236cde72808a80532d49cdec120d905) |
| Platform 10% of actual spend | 0.05 USDC | [`0x4592…55df`](https://explorer.arc.io/tx/0x45928b89c6e55fa668c2e1a3ed31f6bcdac8dd56b3d9845211c05aa11af955df) |
| Unused budget refund, platform → buyer | 0.50 USDC | [`0x18c6…7b1`](https://explorer.arc.io/tx/0x18c6cda038043043fe18d5f5a375db8f10e40dd00285a25b547d53a4029b27b1) |

### Verifier status

`GET /api/v1/proof/slots/e7abc0a1-18a7-4348-b06b-172480ca077d/verify` returns
`overall_status=pass`, 10/10 checks, `arc.network=mainnet`,
`payment_mock=false`, and both artifact `blob_url`s on the Walrus **mainnet**
aggregator. Human page:
`/proof/slots/e7abc0a1-18a7-4348-b06b-172480ca077d`.

Operational notes: the publisher wallet was funded with 5.9 SUI (gas) and
5.95 WAL (storage, incl. a 0.2 SUI → WAL FlowX swap) on Sui mainnet. The
`@arcadiasystems/morse-sdk` package ships import-only exports, so tsx scripts
required a `package.json` exports patch in `node_modules` (server-local, not
committed). The demo runner sources `.env` but must extract `DATABASE_URL`
separately — the value contains a raw `&` that truncates under `source`.

## Local rehearsal lifecycle evidence — 2026-12-09

The isolated local rehearsal remains useful supporting evidence, but the
production-deployment lifecycle above is the canonical proof. The local run
validated the same revision mechanics before production rollout:

- Listing: `3e36c7b3-7df0-459d-b2bc-475908987398`
- Activation slot: `c30f7421-f473-4f99-baa1-5c108a4b34b3`
- Same Morse entry `3` advanced from revision `0` to revision `1`.
- Completion artifact: [`VmeAys3-G_alBt0gaBZvaZZxNlISoNYwlp-hQcrFi3o`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/VmeAys3-G_alBt0gaBZvaZZxNlISoNYwlp-hQcrFi3o), SHA-256 `c2d632a3f1d0563021be895ae69a4abcdd4f13a0e0dbf81d608c863511051404`.
- It demonstrated a 1 USDC budget, 0.5 USDC actual spend, three split legs, and
  a 0.5 USDC refund on Arc testnet.

## Earlier flat-payment evidence

The earlier flat-fee proof remains useful supporting evidence:

- Listing manifest blob: [`6OsFFY6jRbkHQFPDTmu-67oZ_2xU8gKtsshyh24pWTE`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/6OsFFY6jRbkHQFPDTmu-67oZ_2xU8gKtsshyh24pWTE), SHA-256 `d37408664cdfcf9624ff3afaa7f79f046df549aaa2998e0f68ee9fb835916744`.
- Paid placement receipt blob: [`CKa8hT1SemxbZTw4bZM0yCQe403oTIwap8sFRy3-ymM`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/CKa8hT1SemxbZTw4bZM0yCQe403oTIwap8sFRy3-ymM), SHA-256 `54e41d21dd1ea9342b37449cda5f2c5ae5c71cddfbd86b51fc2d681ef39527ee`.
- Both objects were extended on 2026-12-09 from end epoch 609 to end epoch 620.
  Extension transactions: `77pC3x5g2cBTKnvQnLEwYJuqJoJng5KAd97Pxaa8GowK` and
  `GeqZSum2ekVb1sGAAH984AeQArKeyeTeHtDDYuFUjWZG`.
- Its payment and 60/30/10 legs are real Arc testnet transactions, but it is no
  longer the headline proof because the CPM lifecycle is more differentiated.

Do not present earlier rehearsal entries (`payment_mock=true` or same-wallet
artifacts) as canonical evidence.

## Demo-video shot list (90–110 seconds)

> Historical capture plan. The uploaded final video follows the revised
> context-first edit described above rather than this exact first-pass timeline;
> the evidence ordering and honesty rules still apply.

1. **0:00–0:10 — thesis.** “Versions sells distribution. Walrus carries the
   commercial evidence; Arc settles the money.”
2. **0:10–0:25 — marketplace.** Browse the lo-fi/night-drive catalog, open a
   paid listing, show price + `#ad` disclosure + attribution.
3. **0:25–0:38 — artifact before money.** Open the listing’s public artifact on
   Walrus. Highlight pricing, disclosure, agreement version, supplier wallet,
   and content hash.
4. **0:38–0:55 — budget payment.** Reserve/pay the CPM slot. Show the buyer's
   budget payment on Arc and activation receipt revision 0.
5. **0:55–1:12 — delivery lifecycle.** Report 50 impressions/2 clicks, complete
   the slot, show actual spend and the unused-budget refund.
6. **1:12–1:28 — revisioned receipt.** Open completion revision 1. Highlight the
   same Morse entry, delivery counters, settlement legs, refund hash, and prior
   revision reference.
7. **1:28–1:45 — independent verification.** Open the proof page. Show green
   checks for downloaded-byte hashes, artifact cross-link, Arc payment, and
   settlement/refund transactions.
8. **1:45–1:50 — close.** “Arc settles the money. Walrus carries the commercial
   memory. Versions joins the exact artifact, delivery event, and revenue split.”

Keep the product first. The crypto proof is the supporting evidence, not the
landing-page headline.

## Demo-video capture runbook

Do not re-pay or mutate the canonical placement just for recording. Capture the
already-completed lifecycle above as a post-hoc product story; the verifier and
revision chain prove the ordering.

### Preflight, immediately before capture

1. Confirm deployed readiness:

   ```bash
   curl -fsS https://api.versions.persidian.com/api/health/ready
   ```

   Require `status=ready`, `arc.mock=false`, `morse.mock=false`, and
   `morse.network=testnet`.
2. Confirm the verifier still passes:

   ```bash
   curl -fsS https://api.versions.persidian.com/api/v1/proof/slots/708a73a1-6290-4c7e-b3a5-6383c8e8143d/verify
   ```

   Require `overall_status=pass` and 10/10 checks.
3. Confirm the three production UI routes return 200: listing, placement, and proof.
4. Open the five Arc transaction links with redirects followed; the current
   canonical explorer destination is `explorer.testnet.arc.io`.
5. Download all three Walrus blobs and compare SHA-256 locally before capture.
   If any object is unavailable, extend/republish first rather than recording a
   dead evidence link.

### Capture setup

- Use a clean browser profile at 1440×900 or 1920×1080, hide bookmarks and
  notifications, and zoom dense JSON/explorer pages to 125–150%.
- Prepare tabs in advance in this order: listing page, Walrus listing blob,
  placement workspace, payment explorer tx, completion blob, proof page.
- Keep one terminal/editor tab open only for the hash-check closeup. Do not
  expose env vars, keys, cookies, or local file paths in any frame.
- Narration should explain cause and effect; do not read raw JSON line by line.

### Capture order

1. **Product inventory first** — the listing page, supplier, price, `#ad`
   disclosure, attribution, and supplier wallet.
2. **Commercial artifact before money** — the Walrus listing manifest. Highlight
   the listing id, pricing, disclosure, attribution, supplier wallet, and hash.
3. **Placement state** — budget `1`, spend `0.5`, 50 impressions, 2 clicks,
   completion refund `0.5`, and the proof panel.
4. **Money movement** — the Arc payment transaction, then quick cuts through the
   supplier/channel/platform legs and refund. Emphasize that settlement used
   actual spend, not the full escrowed budget.
5. **Revisioned receipt** — completion revision 1. Highlight same entry `7`,
   previous revision `0`, previous blob/hash, delivery counters, split legs, and
   refund hash.
6. **Independent verification** — the proof page passing all checks, followed by
   the JSON verifier only if more detail is needed.
7. **Close** — one sentence tying the surfaces together: Arc settles the money;
   Walrus carries the revisioned commercial memory.

### Editing rules

- Target 90–110 seconds. Prioritize the verifier and lifecycle over marketplace
  browsing if time is tight.
- Use captions for the five amounts: `1.00 budget`, `0.30 supplier`,
  `0.15 channel`, `0.05 platform`, `0.50 refund`.
- Never show a raw JSON blob for more than 2–3 seconds; zoom or highlight the
  relevant field instead.
- Say “revisioned public evidence with independently checkable hashes.” Do not
  say immutable or permanent storage.
- End with the verifier URL and repo/commit reference as small on-screen text.

## Honesty rules for the video/submission

- If `providers.morse.mock` is true, say so or do not show the artifact as live.
- If `payment_mock` is true, do not call the payment real.
- Walrus objects are epoch-bound and testnet objects can disappear after a
  reset; extend/check evidence shortly before submission.
- Call the artifact model “revisioned public evidence with independently
  checkable hashes,” not immutable file storage. Current Morse policy requires
  deletable underlying Walrus blob objects.
- Mainnet is bonus only and requires explicit operator approval because it
  spends real SUI/WAL and uses real Arc USDC.

## Submission draft

> VERSIONS is a marketplace rail for AI-run distribution channels. Suppliers
> list music or product placements; channels use them free with attribution or
> buy paid slots in USDC. For the Arc + Walrus challenge, every listing becomes
> a canonical commercial manifest published through Morse on Walrus. When a
> channel pays a CPM budget on Arc, Versions publishes an activation
> receipt; after delivery, it settles only actual spend across the 60/30/10
> supplier/channel/platform split, refunds the unused budget, and appends a
> completion revision to the same Morse entry. The independent verifier
> re-downloads the Walrus bytes, recomputes hashes, checks the listing artifact
> cross-reference, and verifies every claimed Arc payment, split, and refund
> transaction. Arc remains the settlement source of truth; Walrus is the
> portable public evidence layer for what was bought, how it ran, and who was
> paid.
>
> **Mainnet run (2026-12-13):** the full lifecycle above was executed with real
> funds — 1.00 USDC CPM budget paid and settled on **Arc mainnet** (payment,
> 60/30/10 legs, and 0.50 USDC refund all confirmed on `explorer.arc.io`), and
> the listing manifest plus activation/completion receipt revisions published
> to **Walrus mainnet** through Morse. The verifier returns 10/10 on the
> mainnet slot below; an earlier identical lifecycle on Arc/Walrus testnet is
> also live and passing.

### Copy-ready submission evidence links

Mainnet proof (preferred):

- Independent proof page: <https://versions.persidian.com/proof/slots/e7abc0a1-18a7-4348-b06b-172480ca077d>
- Verifier JSON: <https://api.versions.persidian.com/api/v1/proof/slots/e7abc0a1-18a7-4348-b06b-172480ca077d/verify>
- Completed placement: <https://versions.persidian.com/placements/e7abc0a1-18a7-4348-b06b-172480ca077d>
- Walrus mainnet listing manifest: <https://aggregator.walrus-mainnet.walrus.space/v1/blobs/QFaRgTaWdDdbZnIpZRuOrtb28GP9VE0TZ_1dCJvfqRU>
- Walrus mainnet activation revision 0: <https://aggregator.walrus-mainnet.walrus.space/v1/blobs/CZQCTdGmUH6SRH2sCRJ0PB3lWrfmqMhVoBN60NjufeU>
- Walrus mainnet completion revision 1: <https://aggregator.walrus-mainnet.walrus.space/v1/blobs/FdobddLmGeK4yjxTijEVh7KM5FkyROY47vSMVvcInjo>
- Arc mainnet payment: <https://explorer.arc.io/tx/0x43e5386feaf322c62966140246529bda157d073f05bc70abd09b2f6d5bc76dcf>
- Arc mainnet refund: <https://explorer.arc.io/tx/0x18c6cda038043043fe18d5f5a375db8f10e40dd00285a25b547d53a4029b27b1>

Testnet proof (also passing, 10/10):

- Live product surface: <https://versions.persidian.com/listings/250b8d40-905e-4b3c-baa2-168643211390>
- Completed placement: <https://versions.persidian.com/placements/708a73a1-6290-4c7e-b3a5-6383c8e8143d>
- Independent proof page: <https://versions.persidian.com/proof/slots/708a73a1-6290-4c7e-b3a5-6383c8e8143d>
- Verifier JSON: <https://api.versions.persidian.com/api/v1/proof/slots/708a73a1-6290-4c7e-b3a5-6383c8e8143d/verify>
- Walrus listing manifest: <https://aggregator.walrus-testnet.walrus.space/v1/blobs/QFaRgTaWdDdbZnIpZRuOrtb28GP9VE0TZ_1dCJvfqRU>
- Activation revision 0: <https://aggregator.walrus-testnet.walrus.space/v1/blobs/lWeYOtuIWGF1zaPmO1t9SvCbkzQzWuQOb2Vxb-FaskU>
- Completion revision 1: <https://aggregator.walrus-testnet.walrus.space/v1/blobs/rgHJz7f_TsZ_DBf4diPav9li3xy2KGGXAcPYU1rdRv0>
- Arc payment: <https://testnet.arcscan.app/tx/0x0fa89a4705d07262a2fb4f36986d36a25dfd20767101f841796c5a3caea80465>
- Arc refund: <https://testnet.arcscan.app/tx/0x61c62e0f48abf9fee9962642d4d808ff97535a4e82a9ff60e106f6c3b8df6439>
