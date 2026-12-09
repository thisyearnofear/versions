# Arc + Walrus challenge — submission plan

Deadline: **Sunday, 13 December 2026, 14:00 UTC / 9:00 AM ET**.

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

## Verified CPM lifecycle evidence — 2026-12-09

Validated end-to-end against the isolated local demo database
(`versions_morse_demo`); production Neon was not touched. Morse publication:
`0xebb2eb280db33967a8e1ba11452d9df44ba8796790e7a0bd1062280bcc326cda`.

This is the strongest canonical proof because it demonstrates the full
commercial lifecycle rather than a flat one-off payment.

### Listing manifest

- Listing: `3e36c7b3-7df0-459d-b2bc-475908987398`
- Morse entry: `1`, revision `0`
- Walrus blob: [`u6NgroPjvWwjk_6b7iyySl8AlLSQgFPL5r7N-nEHg2U`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/u6NgroPjvWwjk_6b7iyySl8AlLSQgFPL5r7N-nEHg2U)
- Blob object: `0xadbeb9b3e749b864066c9f969f7bed5ec28e8eb14864052b89da7c52cf93142e`
- SHA-256: `30cd114eca36e2d01bd69ef3956d9c158add80455ddda604757269b082497f47`
- Status: `mock=false`; bytes fetched from the aggregator match the recorded hash.

### Slot receipt — revision 0, activation

- Slot: `c30f7421-f473-4f99-baa1-5c108a4b34b3`
- Morse entry: `3`, revision `0`
- Walrus blob: [`E7TB5SkpX-84zqKy8vhlR3UJkV5iGo34FOwxRzTzdbk`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/E7TB5SkpX-84zqKy8vhlR3UJkV5iGo34FOwxRzTzdbk)
- SHA-256: `c21a4ac7e72ad529e5e8754fc279f587e67d27db560fe16b5f974e6e948f3189`
- Payload: `receipt_type=activation`, slot `active`, spend `0`, payment mock `false`.
- Buyer/channel wallet: `0x0CA85c069455b69Ba5C2CcEcb45786c7c2AeDA6D`
- Platform treasury: `0x12318c7b5C63b7ACBD6c8083724657B5fC3B9a5a`

### Slot receipt — revision 1, completion

- Same Morse entry: `3`, revision `1`
- Walrus blob: [`VmeAys3-G_alBt0gaBZvaZZxNlISoNYwlp-hQcrFi3o`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/VmeAys3-G_alBt0gaBZvaZZxNlISoNYwlp-hQcrFi3o)
- Blob object: `0x5f7af18c58f564fb1bc4add0c6dcca12808202e302566cad8cb4f5018556aafc`
- SHA-256: `c2d632a3f1d0563021be895ae69a4abcdd4f13a0e0dbf81d608c863511051404`
- Payload: `receipt_type=completion`, slot `completed`, 50 impressions, 2 clicks,
  spend `0.5` of the `1` USDC budget, three split legs, and a `0.5` USDC refund.
- Status: bytes fetched from the aggregator match the recorded hash.

### Verified Arc transactions

| Leg | Amount | ArcScan |
|-----|--------|---------|
| CPM budget payment, buyer → platform | 1.00 USDC | [`0x0523…e9a7d`](https://testnet.arcscan.app/tx/0x05230417cfae6b9a4b4564b0b11535993fce9b671f273cfd3fcbc020defe9a7d) |
| Supplier 60% of actual spend | 0.30 USDC | [`0x0f64…e6b91`](https://testnet.arcscan.app/tx/0x0f647797da7a2ce0871f3024875c0f32dcc9dd15adead1e0abc0045b439e6b91) |
| Channel 30% of actual spend | 0.15 USDC | [`0xfe25…7ac9e`](https://testnet.arcscan.app/tx/0xfe25f2f5816499364c926ebf7a59ac797429b5db32ea4b958a93c5925657ac9e) |
| Platform 10% of actual spend | 0.05 USDC | [`0x508c…774bf`](https://testnet.arcscan.app/tx/0x508c780529c8c8322cc6ca87e648e66e0580237d595a598c16ce00fc752774bf) |
| Unused budget refund, platform → buyer | 0.50 USDC | [`0xa4b3…2eb55`](https://testnet.arcscan.app/tx/0xa4b33e82810d277c81eec3df8fd693d9f12201e5fa0bc8713f9b08736612eb55) |

The verifier was run against this evidence after completion. All checks passed:
receipt row/hash/schema, listing row/hash, receipt→listing artifact link, Arc
payment success, 4/4 settlement/refund transaction success, and completion
revision lifecycle.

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
> channel pays a CPM budget on Arc testnet, Versions publishes an activation
> receipt; after delivery, it settles only actual spend across the 60/30/10
> supplier/channel/platform split, refunds the unused budget, and appends a
> completion revision to the same Morse entry. The independent verifier
> re-downloads the Walrus bytes, recomputes hashes, checks the listing artifact
> cross-reference, and verifies every claimed Arc payment, split, and refund
> transaction. Arc remains the settlement source of truth; Walrus is the
> portable public evidence layer for what was bought, how it ran, and who was
> paid.
