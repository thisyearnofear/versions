# Arc + Walrus challenge — submission plan

Deadline: **Sunday, 13 December 2026, 14:00 UTC / 9:00 AM ET**.

## Submission sentence

VERSIONS lets a distribution channel buy a music or product-placement slot in
USDC on Arc, while Morse publishes the exact commercial pack and settlement
receipt to Walrus: **Walrus stores what was sold; Arc settles who got paid.**

## Why this is not chain bingo

The two networks are causally linked:

1. A supplier creates a listing. Versions publishes a canonical JSON manifest
   through Morse into the `listings` collection. That manifest carries the
   pricing, attribution, disclosure, agreement version, media references, and
   supplier wallet — the commercial object being bought.
2. A channel reserves and pays a slot. Arc moves USDC and settles the flat
   60/30/10 supplier/channel/platform split.
3. Versions publishes the paid-placement receipt through Morse into
   `slot-receipts`. The receipt embeds the Arc payment hash, the settlement
   legs, and the content hash / blob reference of the listing manifest it
   settles against.
4. The UI links the commercial flow to both proofs without making crypto the
   headline: listing and placement pages carry a small **Public artifact**
   panel; payout rows continue to link to ArcScan.

This is stronger than “we stored a file”: the receipt is a portable audit object
that ties a revisioned commercial artifact to a real payment distribution.

## Implementation surfaces

- `src/adapters/morse.ts` — mock-first Morse/Walrus write adapter.
- `src/services/morse.ts` — canonical artifact construction + retryable queue.
- `morse_entries` — evidence pointers only, never money state.
- `src/services/listings.ts` — queues a listing manifest at creation.
- `src/services/slots.ts` — queues a slot receipt after successful payment.
- `src/services/sweep.ts` — drains pending publication rows with the existing
  recovery sweep.
- `scripts/morse-bootstrap.ts` — one-time publication/collection setup.
- `scripts/morse-backfill.ts` — queues/drains artifacts for an existing DB.
- `src/components/marketplace/WalrusProof.tsx` — restrained UI proof panel.

## Live-demo setup checklist

Do this on testnet only unless mainnet is explicitly approved.

1. Create/fund a Sui testnet publisher key with SUI for gas and WAL for storage.
2. Set `MORSE_PUBLISHER_PRIVATE_KEY` server-side only.
3. Bootstrap the publication:

   ```bash
   npm run morse:bootstrap
   ```

4. Copy the printed `MORSE_PUBLICATION_ID` and `MORSE_PUBLISHER_CAP_ID` into the
   server env. Keep `MORSE_NETWORK=testnet`.
5. Apply the additive `morse_entries` schema change through the documented
   production schema workflow. Do not casually run production migrations.
6. Seed or backfill:

   ```bash
   npm run seed:marketplace
   # or, against an existing catalog:
   npm run morse:backfill
   ```

7. Verify readiness:

   ```bash
   curl -s http://localhost:3000/api/health/ready | jq '.data.providers.morse'
   ```

   Expect `mock: false`, `network: "testnet"`.


## Verified testnet evidence — 2026-12-09

Validated end-to-end against an isolated local demo database (`versions_morse_demo`);
production Neon was not touched. Morse publication:
`0xebb2eb280db33967a8e1ba11452d9df44ba8796790e7a0bd1062280bcc326cda`.

### Listing manifest

- Listing: `fb9d2544-c0e2-42fa-a4e1-05cee5883c5c`
- Walrus blob: [`6OsFFY6jRbkHQFPDTmu-67oZ_2xU8gKtsshyh24pWTE`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/6OsFFY6jRbkHQFPDTmu-67oZ_2xU8gKtsshyh24pWTE)
- Blob object: `0xeba4ea5c74f5b17027b07bfcf4018827fd78c2ff4b7fa57ee99da988944f44cc`
- SHA-256: `d37408664cdfcf9624ff3afaa7f79f046df549aaa2998e0f68ee9fb835916744`
- Status: `mock=false`, bytes fetched from the aggregator match the recorded hash.

### Canonical real paid placement receipt

- Slot: `f70a985c-991c-41a9-8a35-d2577d621d6d`
- Channel: `adf29dbf-861e-4c35-830e-d25be7714ed1` — NewRetroWave, live YouTube verification
- Buyer/channel wallet: `0x0CA85c069455b69Ba5C2CcEcb45786c7c2AeDA6D`
- Platform treasury: `0x12318c7b5C63b7ACBD6c8083724657B5fC3B9a5a`
- Walrus receipt: [`CKa8hT1SemxbZTw4bZM0yCQe403oTIwap8sFRy3-ymM`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/CKa8hT1SemxbZTw4bZM0yCQe403oTIwap8sFRy3-ymM)
- Blob object: `0x98c93f92502c41e70489e5ca443de76d91eba3dd516414c3f7aaa7eab8ba6377`
- SHA-256: `54e41d21dd1ea9342b37449cda5f2c5ae5c71cddfbd86b51fc2d681ef39527ee`
- Receipt status: `payment_mock=false`; it links back to the listing blob above.
- Verified Arc transactions:

  | Leg | Amount | ArcScan |
  |-----|--------|---------|
  | Slot payment, buyer → platform | 1.00 USDC | [`0x034b…bd4f`](https://testnet.arcscan.app/tx/0x034b8731de3d25c6b4733c8db9f16a0b980802bf1d1a07b0260e7fa566debd4f) |
  | Supplier 60% | 0.60 USDC | [`0x3f0e…7ca5`](https://testnet.arcscan.app/tx/0x3f0e13d62bf8e7c6eaf3115d12c77e7c9579908121667365388c449935607ca5) |
  | Channel 30% | 0.30 USDC | [`0x4b06…bd5c`](https://testnet.arcscan.app/tx/0x4b067a4c981a5fe6020e55f2013a702c4bb24255e21f7f714e7fc192817abd5c) |
  | Platform 10% | 0.10 USDC | [`0xefc6…91bd`](https://testnet.arcscan.app/tx/0xefc6a10d08b1f41773deb57ab0dfecbae974daf4a9d7abad066d679782c091bd) |

The first two receipt entries in the local rehearsal collection are earlier
iterations. One is explicitly `payment_mock=true`; the other used the same
wallet for buyer and platform. Use entry `2` / slot `f70a985c…` as the
challenge evidence because its buyer, channel, supplier, and platform roles are
distinct and its bytes/hash were independently re-fetched from Walrus.

## Demo-video shot list (90–120 seconds)

1. **0:00–0:10 — thesis.** “Versions sells distribution. Walrus stores the
   commercial artifact; Arc settles the money.”
2. **0:10–0:25 — marketplace.** Browse the lo-fi/night-drive catalog, open a
   paid listing, show price + `#ad` disclosure + attribution.
3. **0:25–0:40 — artifact before money.** Open the listing’s public artifact on
   Walrus. Highlight pricing, disclosure, agreement version, supplier wallet,
   and content hash.
4. **0:40–1:05 — payment.** Reserve/pay the slot. Show the payment becoming
   active and the 60/30/10 payout rows.
5. **1:05–1:25 — receipt.** Open the placement’s Walrus artifact. Highlight:
   Arc payment hash, leg transaction hashes, exact attribution snapshot, and
   `listing_artifact` link/content hash.
6. **1:25–1:40 — close the loop.** Open one or two hashes on ArcScan. Say:
   “The receipt is not payment truth — it is portable evidence pointing back to
   the object that was bought and the Arc transactions that settled it.”

Keep the product first. The crypto proof is the supporting evidence, not the
landing-page headline.

## Honesty rules for the video/submission

- If `providers.morse.mock` is true, say so or do not show the artifact as live.
- If `payment_mock` is true, do not call the payment real.
- Testnet objects can disappear after a Sui/Walrus reset; capture the demo close
  to submission time.
- Mainnet is bonus only and requires explicit operator approval because it
  spends real SUI/WAL and uses real Arc USDC.

## Submission draft

> VERSIONS is a marketplace rail for AI-run distribution channels. Suppliers
> list music or product placements; channels use them free with attribution or
> buy paid slots in USDC. For the Arc + Walrus challenge, every listing becomes
> a canonical commercial manifest published through Morse on Walrus. When a
> channel pays on Arc testnet, Versions publishes a matching Walrus receipt
> containing the Arc payment hash, the 60/30/10 supplier/channel/platform legs,
> the exact attribution/disclosure snapshot, and the content hash of the listing
> manifest being settled. Arc remains the settlement source of truth; Walrus is
> the portable public evidence layer for what was bought and how it was paid.
