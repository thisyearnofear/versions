**A browser agent can inspect real creative placements without payment authority — and an independent verifier can recompute the receipt instead of asking anyone to trust the marketplace.**

## Try it

- **Live marketplace:** https://versions.persidian.com/
- **Independent proof verifier:** https://api.versions.persidian.com/agentic-verifier/
- **Public proof example:** https://versions.persidian.com/proof/slots/e7abc0a1-18a7-4348-b06b-172480ca077d
- **Source:** https://github.com/thisyearnofear/versions
- **Judge guide:** https://github.com/thisyearnofear/versions/blob/master/docs/open-agentic-web.md

## Inspiration

Placement marketplaces still ask buyers and channels to trust opaque intermediaries: opaque inventory, unclear attribution terms, unverifiable delivery claims, and settlement records that are hard to connect back to the original offer. The agentic web creates a better possibility: an agent should be able to inspect the marketplace through ordinary public web infrastructure, act only within clear consent boundaries, and ask a separate peer to verify evidence rather than trusting the seller's own interface.

VERSIONS already had live marketplace inventory, placement receipts, Walrus-stored artifacts, and Arc settlement rails. The challenge was to expose that real system as open agentic infrastructure without giving a browser model payment authority or turning the demo into a publisher-controlled chatbot.

## What it does

VERSIONS now includes two cooperating agentic networks:

1. **Marketplace assistant on `versions.persidian.com`**
   - searches live music and product-placement inventory;
   - compares exact prices, attribution requirements, usage evidence, and listing details;
   - maintains a visitor-local publishing kit;
   - explains what it can and cannot do before acting; and
   - never signs in, connects a wallet, purchases a placement, or reports usage on the visitor's behalf.

2. **Proof verifier on `api.versions.persidian.com`**
   - reads public proof records and listing evidence;
   - recomputes SHA-256 hashes for Walrus artifacts;
   - checks artifact/receipt/listing linkage and revision lifecycle;
   - validates the Arc payment receipt; and
   - validates every claimed settlement and refund transaction.

When the marketplace assistant needs evidence, it does not silently call the verifier. The visitor sees a consent card naming the verifier origin and the exact request, then chooses **Allow**, **Always allow**, or **Decline**. The verifier network is fetched and executed in the visitor's browser under that consent boundary.

A passed proof means the named machine evidence is consistent. It does **not** claim to prove real-world audience quality; channel-reported delivery remains labeled as channel-reported.

## How it works

The browser is the execution and consent boundary. Each page publishes an `agent-manifest.json`, `.well-known/nsdeploy.json`, network definition, and action bridge. Marketplace and verifier read actions are available through CORS-enabled bridge endpoints so other agentic websites can inspect them. The embedded React product UI mounts the same marketplace network used by the bare control page.

The marketplace assistant inside VERSIONS can use seven page actions:

- `get_site_state`
- `search_marketplace`
- `get_listing`
- `get_usage_summary`
- `get_kit`
- `add_to_kit`
- `remove_from_kit`

Its cross-origin public bridge intentionally exposes only the four read-only inventory/evidence actions (`get_site_state`, `search_marketplace`, `get_listing`, and `get_usage_summary`). Kit state belongs to one visitor's browser, so kit mutation is not shared with other origins.

The verifier exposes five read-only website actions:

- `get_verifier_state`
- `get_latest_proof`
- `verify_slot_proof`
- `get_listing_evidence`
- `get_usage_summary`

Public read actions use open caller origins. Visitor-local kit actions are confined to the marketplace origin and are not leaked into the shared verifier surface. All verifier actions are read-only.

Visitors bring their own model key or choose a supported provider route. Model calls are made from the visitor's browser to the provider the visitor selected; VERSIONS does not proxy, pay for, or receive those model calls. A peer network does not receive the visitor's key either: the peer network code runs locally in the browser, while its website actions execute only against its own public evidence origin.

Payment authority deliberately stays outside the browser assistant. The agent can add a paid listing to the visitor's local kit and link the visitor to the normal authenticated placement flow, but it cannot purchase or sign anything itself.

## What was added during the submission window

VERSIONS existed before the challenge as a marketplace and settlement product. The challenge-period work added the agentic web layer rather than merely rebranding the existing product:

- published marketplace and verifier manifests, network definitions, bridge HTML/JavaScript, and linking metadata;
- embedded the marketplace assistant into the production React storefront;
- implemented the marketplace action registry and browser-local kit synchronization;
- implemented the separate-origin verifier network and public proof-evidence reads;
- added consent-mediated marketplace-to-verifier collaboration;
- split same-origin marketplace reads from verifier evidence reads so partner consent is meaningful;
- hardened Arc transaction verification against load-balanced RPC indexing lag by trying ordered public endpoints and recovering receipts through `eth_getTransactionByHash` plus `eth_getBlockReceipts` when direct receipt lookup lags;
- added unit and integration coverage for the agent actions, kit synchronization, verifier behavior, CORS/deployment headers, and Arc receipt fallback behavior;
- deployed and checked both production networks; and
- added an independent cross-origin bridge-client harness that connects from a non-VERSIONS browser origin, reads both public action catalogs, searches live inventory, verifies the demo proof, and exits nonzero unless six assertions pass.

## Live evidence

The production proof example is real mainnet evidence, not a screenshot-only mock:

- placement slot `e7abc0a1-18a7-4348-b06b-172480ca077d`;
- listing `250b8d40-905e-4b3c-baa2-168643211390`;
- Arc mainnet payment transaction `0x43e5386feaf322c62966140246529bda157d073f05bc70abd09b2f6d5bc76dcf`; and
- four claimed settlement/refund transactions.

The verifier recomputes receipt and listing artifact hashes, checks schema and cross-linkage, confirms the payment transaction, confirms all four settlement/refund transactions, and reports the proof lifecycle. The current production result is **overall PASS** across the ten published checks.

A separate bridge-client artifact in the repository shows the same proof being reached from a non-VERSIONS browser origin through the public action-bridge protocol: both catalogs were discovered cross-origin, live inventory search returned production listings, proof verification returned pass, and 6/6 assertions passed.

## Conformance and verification

The production marketplace page reports **PASS** in the Open Agentic Web Stage 1 checker: 26 passing checks, 1 informational check, and 1 warning. The warning is a conservative name heuristic: `website_remove_from_kit` contains “remove,” but the action only edits the visitor's browser-local kit and can be undone by re-adding the listing.

The production verifier page also reports **PASS**: 26 passing checks and 2 informational checks. The real-model check is informational because the checker was run without a conformance Otari key; it was skipped rather than failed.

Local verification for the final proof fix passed 663 of 663 tests, typechecking, and lint with zero errors. Production CI and Docker-image workflows are green for deployed commit `73b8e0df`. After deployment, repeated production API verification of the demo slot returned `pass` for both Arc checks in 9 of 9 samples. The independent bridge-client command is documented in the repository judge guide and can be rerun without `npm install` on a machine with Node and Chrome/Chromium.

## Challenges

The hardest production issue was not the agent runtime; it was evidence verification against Arc's load-balanced public RPC. `eth_getTransactionReceipt` sometimes returned `null` for a transaction that another backend or block-receipt query could already see. A naive verifier would intermittently mark valid evidence as failed. The verifier now keeps the configured network-matching endpoint first, tries ordered public fallback endpoints, and can recover the receipt from the containing block when direct receipt lookup lags.

A second design challenge was preserving consent boundaries. Marketplace product data is same-origin public data, while verifier evidence reads intentionally use the separate verifier origin. That separation keeps the partner-contact prompt meaningful instead of silently collapsing both services into one trust domain.

## Why this matters

Most marketplace agents either operate inside a walled garden or are trusted with too much power. VERSIONS demonstrates a narrower but more durable pattern:

- open machine-readable inventory;
- explicit visitor control of model choice and cost;
- reversible local actions separated from payment authority;
- consent-mediated collaboration across origins; and
- evidence that a third-party agent can recompute instead of trust.

That pattern is useful beyond music and product placements. Any marketplace with inventory, terms, usage claims, and settlement evidence needs a way for agents to inspect the offer and independently check the receipt.

## What is next

- richer verifier comparisons across multiple placements and revisions;
- public signed verifier attestations once the evidence format stabilizes;
- more complete real-model conformance evidence using a visitor-approved provider key;
- additional marketplace write actions only where they can remain reversible, explicit, and scoped;
- broader third-party agent-client testing beyond the reference runtime; and
- publisher-funded inference only as an explicit future product decision. The current implementation intentionally keeps visitor-controlled BYOK.
