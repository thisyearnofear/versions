# Arc + Walrus mainnet upgrade — runbook and canonical proof

Execution plan for the mainnet resubmission (deadline: Sun 13 Dec 2026, 14:00 UTC).
This file is the runbook before the run and becomes the canonical proof record after it.

## Prerequisites (completed 2026-12-10)

- Network-aware proof verifier deployed (`524953d8`): RPC + explorer resolve per evidence
  network, so production verifies testnet and mainnet receipts side by side. Regression:
  the testnet canonical slot `708a73a1-6290-4c7e-b3a5-6383c8e8143d` still passes 10/10.
- Isolated demo keys present in VPS `.env` (`ARC_WALRUS_*`).
- Stray-row preflight: one `failed` testnet receipt row exists; the demo publishes with
  `includeFailed: false`, so it is inert. No `pending` rows.
- Listing title must differ from testnet (`uq_morse_entity_collection` is one artifact per
  entity): mainnet uses `Noir Optics Midnight Mile Sponsor Pack`.

## Funding

| Asset | Amount | Address |
|---|---|---|
| USDC on Arc mainnet | ~10 | `0x0CA85c069455b69Ba5C2CcEcb45786c7c2AeDA6D` (buyer) |
| SUI | 1 | `0xd125bd40c0090265b29828b0692b6a5e999223dc3146f19ec48eb843c6703bd1` |
| WAL | 1 | same Sui address |

Then forward 2 USDC buyer → platform treasury (`0x12318c7b5C63b7ACBD6c8083724657B5fC3B9a5a`)
for settlement-leg gas: `npx tsx scripts/arc-mainnet-preflight.ts --fund` (run locally).

## Phase 1 — Morse mainnet bootstrap (VPS)

```bash
ssh nuncio-vultr
cd /home/linuxuser/versions
set -a; source .env; set +a
MORSE_NETWORK=mainnet npx tsx scripts/morse-bootstrap.ts
```

Capture the mainnet `MORSE_PUBLICATION_ID` / `MORSE_PUBLISHER_CAP_ID` — write them into
`.env` as `MORSE_MAINNET_PUBLICATION_ID` / `MORSE_MAINNET_PUBLISHER_CAP_ID`
(do NOT overwrite the testnet values the running app uses).

## Phase 2 — lifecycle run (VPS)

```bash
set -a; source .env; set +a
export MORSE_NETWORK=mainnet
export MORSE_PUBLICATION_ID="$MORSE_MAINNET_PUBLICATION_ID"
export MORSE_PUBLISHER_CAP_ID="$MORSE_MAINNET_PUBLISHER_CAP_ID"
export ARC_RPC_URL=https://rpc.mainnet.arc.io
export ARC_WALRUS_DEMO_LISTING_TITLE="Noir Optics Midnight Mile Sponsor Pack"
# epochs: mainnet default 3 (2 weeks each = 6 weeks retention — covers judging)
# relay: leave unset; direct upload first, enable MORSE_UPLOAD_RELAY_HOST only if it fails
npx tsx scripts/demo-arc-walrus.ts 2>&1 | tee /tmp/mainnet-run.log
```

## Phase 3 — verification

1. Verifier API for the new slot: expect `overall_status=pass`, `network=mainnet`,
   explorer URLs on `explorer.arc.io`.
2. Download all three blobs from the mainnet aggregator; sha256 must match
   `content_sha256` rows.
3. Open all five transactions on `https://explorer.arc.io`.
4. Visual: proof page shows the `Arc mainnet` badge.

## Phase 4 — resubmission

1. Update this file with the canonical mainnet proof (slot id, tx hashes, blob ids).
2. Commit + push + deploy docs.
3. Resubmit the challenge form (latest entry counts) with the mainnet proof URL.

## Canonical mainnet proof (filled after the run)

_Pending execution._
