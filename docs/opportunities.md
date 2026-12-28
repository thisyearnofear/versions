# Post-submission opportunities — Arc, Walrus, and agentic commerce

**Assessed 2026-12-10; refreshed 2026-12-28.** This is
the follow-on funding/submission map after the Arc + Walrus baseline was filed.
It is not a commitment to enter every program. The point is to choose the few
opportunities that compound the same product evidence rather than scatter the
roadmap across sponsor decals.

Canonical evidence to reuse:

- Live product: <https://versions.persidian.com>
- Public repo: <https://github.com/thisyearnofear/versions>
- Demo video: <https://youtu.be/WcHsuMX5DR0>
- Canonical proof: <https://versions.persidian.com/proof/slots/e7abc0a1-18a7-4348-b06b-172480ca077d>
- Machine verifier: <https://api.versions.persidian.com/api/v1/proof/slots/e7abc0a1-18a7-4348-b06b-172480ca077d/verify>
- Open Agentic Web judge guide: [open-agentic-web.md](./open-agentic-web.md)
- Circle grant readiness memo: [circle-grant.md](./circle-grant.md)
- Arc + Walrus evidence package: [arc-walrus-challenge.md](./arc-walrus-challenge.md)

## Executive ranking

| Priority | Opportunity | Fit | Value | Timing |
|---:|---|---|---:|---|
| 1 | Circle Developer Grants | Excellent | $10k–$100k USDC; most awards reported at $10k–$20k | Rolling; plan for a long review cycle |
| 2 | Colosseum Eternal | Strong startup fit | $25k non-dilutive award; accelerator consideration | Start sprint by 20 Mar 2027 |
| 3 | Open Agentic Web Challenge | Good, but requires spec-specific work | $10k cash plus credits | 11 Jan 2027, 16:00 UTC |
| 4 | Walrus ecosystem / infra path | Strategically strong, but no ideal open RFP right now | Variable; adjacent bounty up to $10k | Watch/relationship-driven |
| 5 | Arc Builders Fund | Later-stage funding path | Investment consideration, not a grant | Rolling, after traction |
| 6 | Coinbase/CDP/Base x402 programs | Conditional | Credits or small grants | Rolling/seasonal |

The main conclusion: **the next best submission is the Circle Developer Grants
application**, not another hackathon. It most directly monetizes the exact
Arc + Walrus work already proven.

---

## 1. Circle Developer Grants — primary next move

Official page: <https://www.circle.com/grant>  
FAQ: <https://community.arc.io/public/resources/circle-developer-grants-questions-and-answers>

### Why VERSIONS fits

Circle says it is prioritizing agentic economic activity and teams where Arc is
core to the flow of value, liquidity, or settlement. Circle products such as
USDC, Wallets, CCTP, Nanopayments and Gateway should be meaningful building
blocks, not decoration.

VERSIONS already has the core evidence:

- a working product, not an idea or deck;
- real Arc mainnet settlement in USDC;
- budget escrow, delivery-based spend, split legs and unused-budget refund;
- a deployed production HTTP x402 placement-scoring endpoint, independently
  paid through Circle Facilitator on Arc testnet with machine-readable evidence;
- public repo and public demo video;
- independent proof and machine verifier;
- revisioned Walrus/Morse commercial memory.

The honest gap is traction: the canonical lifecycle is strong technical evidence,
but it is not yet a real customer pilot. The application therefore needs a
credible path to pilots, usage and Arc mainnet deployment rather than inflated
traction claims.

### Application facts checked 2026-12-27

- Rolling application; no fixed deadline.
- Non-dilutive, milestone-based USDC funding.
- Reported range: **$10k–$100k**, with most awards **$10k–$20k**.
- Applications go through Questbook.
- Circle asks for a technical roadmap, **2–4 proposed milestones**, an investor
  deck, and a technical video up to five minutes.
- Circle advises planning for roughly **12 weeks from submission to first
  payment**.
- Payments are released as milestones are met and approved.
- The minimum bar is a working product, a technical roadmap showing Circle/Arc's
  architectural role, and at least one Circle integration demonstrable on video.
- Existing funding, closed-source code, or solo-founder status do not rule a
  team out, but this repo being public is a positive evidence signal.

### Recommended framing

Do not frame VERSIONS as a hackathon marketplace demo. Frame it as:

> **Commercial memory and delivery-based settlement for agentic media distribution.**

The clean infrastructure story is:

- **Arc/USDC** settles the money.
- **Circle Agent Stack** can make machine buyers/sellers economically active.
- **Walrus/Morse** carries portable evidence of what was sold, how it ran, and
  who was paid.
- **VERSIONS** joins those rails into a marketplace primitive suppliers and
  channels can actually use.

### Proposed grant milestones

Use three milestones rather than four. They should be measurable and reviewable.

1. **Production-grade Circle machine-payment rail**
   - Move beyond the deployed keyless-trial exact-payment baseline into
     authenticated Circle seller operation, reconciliation/runbooks, reviewed
     mainnet operation where appropriate, and Gateway Nanopayments for genuinely
     sub-cent machine actions.
   - Add one or more economically useful machine-consumable actions beyond
     placement scoring, such as delivery metering or proof enrichment.
   - Demonstrate independent machine buyers paying in USDC on Arc without
     bespoke checkout glue.

2. **Wallet and spending-policy controls**
   - Integrate Circle Agent Wallets or Circle Wallets for sponsor/channel
     operator flows.
   - Demonstrate spend caps, payout destinations, and explicit policy boundaries.
   - Keep the current safety rule intact: agents can prepare and transact within
     limits, but evidence and authorization remain distinct.

3. **Production pilot**
   - Deploy the relevant flow on Arc mainnet.
   - Run a small consented pilot, for example 3 suppliers, 3 channels and 5 paid
     placements.
   - Measure delivered impressions/clicks, settled USDC, refunded unused budget,
     verification pass rate, and pilot participant feedback.
   - Publish the resulting proof pages and Walrus/Morse evidence.

### Immediate operational recommendation

Start the application draft now. The previous blocker — no demonstrable Circle
integration — is substantially cleared: as of 2026-12-28 the production HTTP
402 → paid 200 flow is deployed and evidenced on Arc testnet. The remaining
high-leverage submission gaps are a Circle-specific technical video, investor
deck, pilot pipeline, and an honest explanation that seller authentication is
still keyless-trial. Agent Wallets/Gateway Nanopayments can be milestone scope
rather than prerequisites.

---

## 2. Colosseum Eternal — best competitive submission

Official page: <https://colosseum.com/eternal>

Eternal is open in the November–March window. A four-week sprint can be started
until **20 March 2027**. The Eternal Award is **$25k non-dilutive** for the most
innovative eligible submission in the semi-annual round. Projects on any chain
are award-eligible; accelerator funding requires Solana. Prior hackathon projects
can continue if the sprint produces meaningful new progress.

### Two possible sprint shapes

#### A. Arc-first, award-optimized

Use the sprint to deepen the existing product rather than adding a chain:

- Circle Agent Stack integration;
- real pilot recruitment and usage;
- better supplier/channel onboarding;
- machine-consumable verification APIs;
- marketplace liquidity and repeat usage evidence;
- availability/renewal hardening for Walrus proof artifacts.

This is the most coherent product story. It is strong for the Eternal Award but
not naturally accelerator-aligned because Arc remains the settlement center.

#### B. Solana-compatible, accelerator-optimized

Use the sprint to add a genuinely useful Solana rail:

- Solana x402 payment support;
- placement purchase/settlement on Solana;
- the same listing/receipt revision model;
- a cross-chain proof explorer showing Arc and Solana receipts as equivalent
  commercial memory.

This is legitimate only if framed as **chain-portable commercial evidence**,
not as a superficial Solana bolt-on. It is the best path if accelerator fit is
the objective. If only the Eternal Award matters, do not dilute the Arc-first
story.

### Recommendation

Choose Eternal only after deciding whether the goal is:

- **award probability and product coherence** — choose Arc-first;
- **accelerator/Solana fit** — choose the Solana-rail sprint.

Do not start the sprint until the weekly video cadence can be sustained.

---

## 3. Open Agentic Web Challenge — optional near-term hackathon

Official announcement: <https://www.cognizant.com/us/en/ai-lab/blog/open-agentic-web-challenge>  
Deadline: **11 Jan 2027, 16:00 UTC**  
Prize: **$10k cash** plus additional credits.

This challenge is conceptually aligned: it asks for open, interoperable agentic
websites where agents can discover and use services across the web. VERSIONS is
exactly the kind of commercial service an agent should eventually discover,
price, buy and verify.

### Required shape

A conforming submission needs more than a normal web app:

- public agentic website;
- `agent-manifest.json`;
- a conforming machine-readable network definition;
- in-browser runtime;
- usable human interface;
- public demo video under two minutes;
- significant in-window updates for an existing project.

### VERSIONS-shaped entry

A bounded entry could expose machine-executable actions for:

- discovering sponsorship inventory;
- estimating placement cost;
- inspecting supplier/channel evidence;
- pricing or initiating a placement;
- verifying a completed placement proof.

### Caveats

- The required video must include the entrant explaining the project; it should
  not be AI-generated narration. Product footage can be edited, but the entrant
  explanation should be a real human voice.
- The Neuro SAN/open-agentic-web format is specific. Do not treat it as a
  zero-cost repackaging of the existing marketplace.
- This is secondary to Circle + Eternal unless the team deliberately wants
  another January sprint.

---

## 4. Walrus ecosystem — strategic relationship, no ideal open program right now

Current state checked 2026-12-10:

- Walrus Sessions lists completed events but no active session.
- Walrus x Tatum Total Recall closed on 10 Nov 2026.
- Public Walrus RFP/grant discovery currently shows closed or paused rounds.
- Walrus Foundation grants often develop through ecosystem relationships rather
  than simple open applications.

### Strong ecosystem angle

VERSIONS is already evidence for a valuable Walrus thesis:

> **Cross-chain commercial memory for EVM financial applications.**

Arc settles the money; Walrus carries the public commercial artifact and receipt
history. That is a concrete example of Walrus supporting AI, finance and
high-stakes verifiable data outside a pure Sui app.

### Productized infrastructure opportunity: proof continuity

The submission work exposed a real infrastructure pain: Walrus objects are
epoch-bound, while commercial proofs need continuity. A separate infrastructure
service could provide:

- blob expiry monitoring;
- renewal/extension workflows;
- availability checks;
- hash verification;
- optional pinning/mirroring;
- recovery alerts before public evidence disappears;
- a small API other Arc + Walrus apps can use.

This is a credible Walrus-native opportunity because it comes from observed
operational need, not a contrived bounty chase.

### Adjacent open bounty

Crucible currently lists a **Walrus Pinning Service** bounty posted by Walrus
Protocol at **$10k USDC**, asking for a pinning service integrated with IPFS
gateways. It is adjacent to the proof-continuity problem but not identical to
VERSIONS. Treat it as a separate infrastructure build only if the team wants to
compete for infra bounties; do not confuse it with the core marketplace roadmap.

Crucible bounties page: <https://crucible-polkadot.vercel.app/bounties>

### Recommended posture

- Keep VERSIONS' Walrus evidence fresh and available.
- Document the epoch/availability operational lessons.
- Use the completed proof as evidence in ecosystem conversations.
- Watch for cross-chain support, data availability, commercial memory, or
  emergency-backup RFPs.
- Do not pause product work waiting for a Walrus program to reopen.

---

## 5. Arc Builders Fund — later, after traction

Official page: <https://www.arc.io/builders-fund>

The Arc Builders Fund is a Circle Ventures-aligned funding path for teams
building real-world financial apps and services on Arc. It is not a non-dilutive
grant and should not be treated as the next application merely because VERSIONS
uses Arc.

Recommended sequencing:

1. Circle Developer Grant application.
2. Circle Agent Stack integration.
3. Mainnet or production pilot evidence.
4. Real usage/revenue/partner pipeline.
5. Then an investor-deck submission to the Builders Fund.

Submitting before those proof points would likely undersell the project.

---

## 6. Coinbase / CDP / Base — conditional, not primary

Relevant programs include:

- **CDP Founders Fuel** — product support, GTM help and up to $15k in CDP-related
  credits for teams integrating CDP tools such as wallets, onramp and x402.
- **Base Builder Grants** — small grants, commonly up to $5k, with x402 and
  agentic commerce among stated focus areas.

These are real opportunities but weaker for VERSIONS while Arc is the primary
settlement rail. They become relevant only if VERSIONS deliberately becomes
multichain and Base is a real supported rail. Do not add Base merely to chase a
small grant. If a second chain is strategically useful, Solana currently matters
more because of Colosseum accelerator eligibility.

---

## 7. Lower-priority side quests

### Chroma Awards

Submissions close **1 Jan 2027**. ElevenLabs-backed creative awards are available
within a larger AI creative competition. A polished advertising/creative piece
could be cut around VERSIONS or the Noir Optics sponsor object, but this is a
distribution/creative side quest, not a startup funding path.

### FurlPay x402/Arbitrum challenge

Rolling submissions, x402-aligned, but unclear prize value and weaker strategic
fit. Not worth adding Arbitrum solely for this.

### Arc House microgrants/community

Arc House regional chapters and community programs can provide visibility and
small grants, but they are not the main funding path. Participation in technical
office hours, builder posts and ecosystem conversations is still useful because
it supports the Circle grant and future Arc opportunities.

### Sui Overflow 2027

Not announced. If it returns, VERSIONS could fit a Walrus, payments, or agentic
web track only if the Sui/Walrus side becomes more product-native. Do not plan
the roadmap around it now.

---

## Recommended sequence

1. **Draft the Circle Developer Grants application first.** Use the existing
   proof, repo and video as evidence; do not wait for perfect traction.
2. **Implement one Circle Agent Stack milestone** so the integration story moves
   from “Arc/USDC is live” to “Circle infrastructure is core to machine commerce.”
3. **Recruit a small pilot cohort** rather than adding more protocol surface area.
4. **Choose one competitive track only:**
   - Colosseum Eternal for startup/venture trajectory;
   - Open Agentic Web only if a January hackathon sprint is deliberately wanted.
5. **Keep Walrus proof availability healthy** and use the continuity pain point
   as ecosystem evidence or a later infrastructure/RFP wedge.
6. **Revisit Arc Builders Fund after pilot evidence exists.**

## Deliberately not recommended right now

- Base-only grants that require weakening the Arc-first story.
- Random small x402 bounties that do not compound product evidence.
- A standalone Walrus pinning service unless the team intentionally wants an
  infrastructure business line.
- Arc Builders Fund before real usage evidence.
- Any chain integration added only for sponsor eligibility rather than user value.

## Open decisions for the owner

1. Is the primary objective non-dilutive funding, accelerator access, or customer
   traction?
2. Should the first external pilot use testnet with consented demo counterparties,
   or should it be a small real-money Arc mainnet pilot?
3. Is Solana strategically interesting enough to justify a real rail for
   Colosseum accelerator fit?
4. Should proof continuity remain an internal VERSIONS reliability feature, or
   become a separate Walrus infrastructure product?
