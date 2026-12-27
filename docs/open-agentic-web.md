# Open Agentic Web judge guide

**One-sentence claim:** VERSIONS lets a browser agent inspect real music and product-placement inventory without payment authority, then ask a separate proof-verifier network — after explicit visitor consent — to recompute Walrus and Arc evidence instead of trusting the marketplace.

## Fastest no-key judging path

The core evidence path does not require a model key, wallet, sign-in, install, or local database:

1. Open the independent proof verifier: <https://api.versions.persidian.com/agentic-verifier/>
2. Verify slot `e7abc0a1-18a7-4348-b06b-172480ca077d`.
3. Expected result: **overall PASS**, including `arc-payment` and `arc-settlement`.
4. Open the public product proof page: <https://versions.persidian.com/proof/slots/e7abc0a1-18a7-4348-b06b-172480ca077d>
5. Inspect the committed machine evidence:
   - [proof-slot-verify-pass.json](./devpost-evidence/proof-slot-verify-pass.json)
   - [conformance-marketplace-production.json](./devpost-evidence/conformance-marketplace-production.json)
   - [conformance-verifier-production.json](./devpost-evidence/conformance-verifier-production.json)
   - [independent-bridge-client.json](./devpost-evidence/independent-bridge-client.json)

The demo video is publicly embedded on Devpost and hosted at <https://youtu.be/WcHsuMX5DR0> (1:56 as detected by YouTube).

## Live agentic surfaces

| Surface | URL | Role |
|---|---|---|
| Marketplace assistant | <https://versions.persidian.com/agentic-marketplace/> | Standalone browser assistant over live inventory |
| Embedded product assistant | <https://versions.persidian.com/> | Same marketplace network mounted in the production React storefront |
| Proof verifier | <https://api.versions.persidian.com/agentic-verifier/> | Separate-origin evidence verifier |
| Marketplace manifest | <https://versions.persidian.com/agentic-marketplace/agent-manifest.json> | Agent discovery metadata |
| Verifier manifest | <https://api.versions.persidian.com/agentic-verifier/agent-manifest.json> | Agent discovery metadata |
| Marketplace action bridge | <https://versions.persidian.com/agentic-marketplace/bridge/action-bridge.html> | Cross-origin public read actions |
| Verifier action bridge | <https://api.versions.persidian.com/agentic-verifier/bridge/action-bridge.html> | Cross-origin public read-only evidence actions |

The assistant is visitor-controlled/BYOK. A judge without a model key can still verify the proof, manifests, public bridges, CORS behavior, action catalogs, and independent bridge-client evidence. Model calls are made from the visitor's browser to the visitor-selected provider; VERSIONS does not proxy, pay for, or receive those calls.

## Public action exposure

The marketplace assistant running inside VERSIONS can use seven page actions:

- `get_site_state`
- `search_marketplace`
- `get_listing`
- `get_usage_summary`
- `get_kit`
- `add_to_kit`
- `remove_from_kit`

The cross-origin marketplace bridge intentionally exposes only the four public read actions: `get_site_state`, `search_marketplace`, `get_listing`, and `get_usage_summary`. Kit state belongs to one visitor's browser, so kit mutation is not shared with other origins.

The verifier bridge exposes five read-only actions to every caller origin:

- `get_verifier_state`
- `get_latest_proof`
- `verify_slot_proof`
- `get_listing_evidence`
- `get_usage_summary`

This separation is deliberate: public evidence is interoperable, while visitor-local state and payment authority are not leaked into the shared agentic surface.

## Independent bridge-client evidence

`docs/devpost-evidence/independent-bridge-client.json` was produced by a caller running on a non-VERSIONS localhost origin. It used only the public `nsdeploy-actions-v1` postMessage protocol — not the VERSIONS product UI and not a first-party server proxy — to:

1. connect to both production action bridges;
2. read both action catalogs;
3. search live marketplace inventory;
4. read the latest proof pointer;
5. verify the demo slot proof; and
6. assert six machine-checkable facts.

Current artifact result: **PASS, 6/6 assertions**.

To reproduce from a source checkout with Node 22+ and Chrome/Chromium installed:

```bash
node scripts/agentic-web/independent-client/run.mjs docs/devpost-evidence/independent-bridge-client.json
```

Set `CHROME_PATH` if Chrome/Chromium is not in a standard location. The command writes the JSON artifact and exits nonzero unless all six assertions pass. It uses the production bridges, so it verifies the deployed public system rather than a fixture.

## Mainnet proof evidence

The demo proof slot is real production evidence:

- slot: `e7abc0a1-18a7-4348-b06b-172480ca077d`
- listing: `250b8d40-905e-4b3c-baa2-168643211390`
- Arc mainnet payment transaction: `0x43e5386feaf322c62966140246529bda157d073f05bc70abd09b2f6d5bc76dcf`
- settlement/refund transactions: four claimed transactions, all validated in the current pass
- receipt SHA-256: `5516dca90d22c5463b0d8c8a47380d3637443fd1e44ee19c3d1f9801aa8fa80d`
- listing SHA-256: `056d9a54f219b3fc2906c0984dd526cfdd1ec5deb25386ed22ad8d22a61d9bf6`

The verifier recomputes artifact/receipt/listing hashes, checks cross-linkage and lifecycle state, validates the payment receipt, and validates every claimed settlement/refund transaction.

## Trust and consent boundary

The browser is the execution and consent boundary:

- the assistant cannot sign in or connect a wallet;
- it cannot purchase, sign, or reserve a paid placement;
- it cannot report where a use ran;
- it can add a listing only to the reversible browser-local kit;
- payment remains in the normal authenticated product flow;
- marketplace-to-verifier contact is cross-origin and consent-gated;
- the visitor sees the verifier origin and exact request before allowing contact;
- verifier actions are read-only.

This is not presented as a limitation workaround. It is the intended authority design for a marketplace agent.

## What was added during the submission window

VERSIONS existed before the challenge as a marketplace and settlement product. The challenge-period work added the agentic web layer:

- marketplace and verifier manifests, network definitions, bridge HTML/JavaScript, and linking metadata;
- the embedded marketplace assistant in the production React storefront;
- marketplace action registry and browser-local kit synchronization;
- the separate-origin verifier network and public proof-evidence reads;
- consent-mediated marketplace-to-verifier collaboration;
- same-origin marketplace reads split from verifier evidence reads so partner consent is meaningful;
- Arc transaction verification hardened against load-balanced RPC indexing lag;
- unit/integration coverage for actions, kit synchronization, verifier behavior, CORS/deployment headers, and Arc receipt fallback behavior;
- production deployment and repeated verification of both networks; and
- the independent cross-origin bridge-client evidence harness in `scripts/agentic-web/independent-client/`.

## Visual evidence

The same evidence package includes captured production screens:

- [Marketplace assistant](./devpost-evidence/01-marketplace-assistant.png)
- [Proof verifier PASS](./devpost-evidence/02-proof-verifier-pass.png)
- [Arc settlement evidence](./devpost-evidence/03-proof-arc-settlement.png)
- [Live marketplace inventory](./devpost-evidence/04-marketplace-inventory.png)
- [Cross-origin consent card](./devpost-evidence/05-cross-origin-consent-live.png)

## Conformance status and known caveats

Production Stage 1 checker artifacts are committed in `docs/devpost-evidence/`:

- marketplace: **PASS** — 26 passing checks, 1 informational check, 1 warning;
- verifier: **PASS** — 26 passing checks and 2 informational checks.

The marketplace warning is a conservative name heuristic: `website_remove_from_kit` contains “remove”. The action only edits the visitor's reversible browser-local kit and is not exposed through the public cross-origin bridge.

The real-model checker step is informational/skipped in the committed offline artifacts because no conformance model key was present. That is not evidence that a real model failed. The live assistant is BYOK by design; model authority and cost remain with the visitor.

## Claim discipline

A passed proof means the named machine evidence is internally consistent and the referenced Arc transactions validated. It does **not** prove real-world audience quality. Channel-reported delivery remains channel-reported; it is not relabeled as platform-verified reach or delivery.

## Source verification

The final pre-submit implementation state was checked with:

- 663/663 tests passing;
- TypeScript typecheck passing;
- lint passing with zero errors;
- production build passing;
- CI and Docker image workflows green for deployed commit `73b8e0df07b30be73af71da2e17e0908984b0f54`;
- repeated production API verification returning pass for both Arc checks in 9/9 samples.

For a full local source review:

```bash
npm install
npm run verify
```

The independent bridge-client command above does not require `npm install`; it is the fastest machine-checkable third-party-caller proof.
