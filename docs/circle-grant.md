# Circle Developer Grants readiness

**Assessed 2026-12-27.** This is the working grant memo for VERSIONS. It is a
product/evidence plan, not a promise of funding.

## Decision

Apply for the **Circle Developer Grants** program. Do **not** treat the Arc
Builders Fund as the next application.

There is no separate Arc grant application. Circle's grant FAQ says businesses
building with Arc as the USDC settlement layer apply through the same Circle
Developer Grants process. The **Arc Builders Fund** is a separate Circle
Ventures investment path, not a non-dilutive grant.

| Program | Fit now | Decision |
|---|---|---|
| Circle Developer Grants | Credible now; strong after Circle-integration hardening | Apply through Questbook |
| Arc Builders Fund | Directionally relevant but premature | Revisit after real pilot usage/revenue and a sharper Arc-specific investment case |

## Why VERSIONS fits

Circle says it is prioritizing agentic economic activity and applications where
Arc is core to value flow or settlement. VERSIONS is strongest when framed as:

> **Agentic commercial infrastructure for media distribution: machine-readable
> inventory, policy-bound USDC payment, delivery-based settlement, and
> independently verifiable commercial memory.**

The Open Agentic Web work materially strengthens the application because the
product now has a concrete agentic architecture rather than only a human-facing
marketplace:

- live marketplace inventory exposed to browser agents;
- a separate proof-verifier network on a different origin;
- explicit consent before cross-origin verifier contact;
- no payment authority inside the assistant;
- public proof evidence recomputed independently;
- independent bridge-client evidence using only public action-bridge protocol.

The first controlled machine-payment rail is now deployed in Arc testnet
configuration: an independent machine client paid `$0.05` through Circle
Facilitator and received a production HTTP 200 scoring response. The remaining
Circle-sized gap is richer economic authority and scale: authenticated seller
operations, Agent Wallets/spending policies, Gateway Nanopayments where
sub-cent actions make sense, and a real mainnet pilot. Circle Agent Stack is
therefore a natural grant milestone rather than a sponsor bolt-on.

## Existing evidence strengths

- Live production product: <https://versions.persidian.com>
- Public repository: <https://github.com/thisyearnofear/versions>
- Open Agentic Web judge guide: [open-agentic-web.md](./open-agentic-web.md)
- Human-narrated demo: <https://youtu.be/WcHsuMX5DR0>
- Public proof page: <https://versions.persidian.com/proof/slots/e7abc0a1-18a7-4348-b06b-172480ca077d>
- Real Arc mainnet payment, settlement legs, and refund evidence
- Budget-capped delivery and unused-budget refund logic
- Flat 60/30/10 supplier/channel/platform settlement split
- Walrus/Morse revisioned commercial artifacts
- Public repo, CI, tests, deployment evidence, and independent bridge-client artifact

These are strong working-product signals. They are not a substitute for external
customer traction.


## Implementation progress — 2026-12-28

The first Circle-specific hardening baseline is now complete:

- `POST /api/v1/x402/placement-score` is deployed on the production host in
  Arc testnet configuration.
- The public unpaid probe returns HTTP 402 with canonical x402 v2 payment
  requirements; readiness evidence is committed at
  [circle-evidence/x402-production-readiness.json](./circle-evidence/x402-production-readiness.json).
- An independent machine client completed the public
  402 → signed EIP-3009 retry → Circle-settled HTTP 200 flow for `50000`
  micro-USDC (`$0.05`). Transaction:
  `0xabed95ea6493d2914e1a3d139d731ab269af233b05cdbffac257c119cccacf06`.
- The decoded Arc transfer log confirms exactly `50000` micro-USDC from buyer
  `0xA55134911CDBD9A33641AD39530B514003EeD9e3` to dedicated payout address
  `0xD54Ceb40C7C402A58CF1239580a0A831419AE79d`; buyer balance moved
  `20000000 → 19950000` and payout balance `0 → 50000` micro-USDC.
- Production HTTP client evidence is committed at
  [circle-evidence/x402-placement-score-client.json](./circle-evidence/x402-placement-score-client.json).
- A separate facilitator-level smoke is committed at
  [circle-evidence/x402-facilitator-smoke.json](./circle-evidence/x402-facilitator-smoke.json).
- The production `x402_payment_claims` ledger is present and the smoke payment
  row is `settled`, with response caching for same-input retries.
- The additive production schema rollout followed status → backup → reviewed
  SQL. Because `drizzle-kit push --explain` also exposed unrelated pre-existing
  `morse_entries` index/constraint drift, only the reviewed additive migration
  was applied manually. Details and the mainnet gate are in [arc.md](./arc.md).

This is real deployed Circle integration evidence. It is still testnet evidence
and uses Circle's keyless-trial seller authentication; it is not yet a mainnet
machine-payment launch, an authenticated Circle seller deployment, a Gateway
Nanopayments integration, or an Agent Wallet/policy demonstration.

## Main weaknesses to correct

1. **Traction is thin.** The canonical lifecycle is real technical evidence,
   but mostly self-generated. The application needs a credible pilot pipeline:
   named supplier/channel prospects, pilot commitments, target placement count,
   and measurable outcomes.
2. **Circle-product integration is credible but still shallow.** Arc/USDC
   settlement is live, and Circle Facilitator exact payment is deployed and
   independently paid on Arc testnet. However it uses keyless-trial seller
   authentication; authenticated Circle seller mode, Gateway Nanopayments,
   Agent Wallets/spending policies, mainnet x402 operation, and a
   Circle-specific technical video are still missing.
3. **Documentation must not outrun the product.** Do not claim live x402 or
   App Kit integration unless the deployed product exposes and demonstrates it.
4. **The “why Arc?” answer must be sharper.** For grants, Arc must be core to
   settlement. For the later Builders Fund, the bar is higher: the product
   should credibly depend on stablecoin-native fees, deterministic finality,
   machine-payment cost, Circle Agent Stack/Gateway, and potentially opt-in
   privacy for commercially sensitive placement terms.
5. **Claim discipline matters.** A passed proof means the named machine evidence
   is internally consistent and the Arc transactions validate. It does not prove
   real-world audience quality.

## Readiness plan before submission

The review cycle is long, but quality gates matter more than rushing a weak
first screen. Complete these in order, then submit without waiting for a perfect
product:

1. ~~Deploy and demonstrate the real Circle x402 surface.~~ Done: the public
   production HTTP 402 → signed retry → paid 200 flow is evidenced on Arc
   testnet. Do not paywall proof verification; public proof is the trust primitive.
2. ~~Document integration status honestly.~~ Done in [arc.md](./arc.md):
   live, testnet/demo, legacy, and planned Circle functionality are separated.
3. **Record a Circle-specific technical video.** This should show working
   product, relevant code, x402 payment flow, Arc payment/settlement, and proof
   verification. It is separate from the polished Open Agentic Web film and can
   use the full five minutes.
4. **Prepare the investor deck.** Problem, product, why now, why Arc/Circle,
   business model, traction/evidence, pilot pipeline, milestones, team.
5. **Build the pilot pipeline.** Even soft written commitments are better than
   a generic statement that users will be recruited later.
6. **Submit through Questbook.** Do not wait indefinitely for perfect traction;
   a small real integration plus a credible pilot plan is enough to apply.

## Proposed milestone shape

Circle asks for 2–4 proposed milestones. Three is enough. Make each externally
verifiable.

### 1. Production-grade Circle-native machine payment rail

The testnet exact-payment baseline already exists, so the grant milestone should
not merely restate it. Harden and expand it into a reusable machine-payment
rail: authenticated Circle seller mode, settlement reconciliation/runbook,
independent client examples, reviewed mainnet operation where appropriate, and
Gateway Nanopayments for genuinely sub-cent or high-frequency machine actions.

Suggested evidence:

- Circle API-key authenticated seller operation replaces keyless-trial mode;
- a payment-status/reconciliation path handles delayed settlement without
  double-charging or fulfilling early;
- an independent agent or Circle CLI pays a small USDC amount on Arc;
- the paid placement-scoring response is returned;
- transaction/payment evidence is inspectable;
- tests and public code show the integration path;
- at least one additional machine action uses exact or nanopayment pricing
  because it is economically useful, not because it adds a sponsor decal.

### 2. Agent wallet and spending-policy boundary

Integrate Circle Agent Wallets or Circle wallet controls into the buyer flow.

Suggested evidence:

- an agent wallet can fund or purchase within a strict cap;
- transactions outside the cap or allowlist are rejected;
- a placement can be reserved/paid inside policy;
- the resulting 60/30/10 settlement and unused-budget refund verify publicly.

This milestone should preserve the existing authority design: agents may act
inside explicit limits, but evidence, consent, and payment authority remain
distinct.

### 3. Real pilot cohort

Run a small external pilot rather than scaling internal demo evidence.

Suggested shape:

- 3 suppliers;
- 3 channel operators;
- 5 paid placements;
- measured delivered impressions/clicks;
- USDC spent/refunded;
- verification pass rate;
- participant feedback and repeat-intent notes;
- public proof pages and machine verifier output.

Small real numbers are more valuable than large projection claims.

## Application inputs checklist

- [ ] Technical roadmap focused on Circle/Arc's architectural role
- [ ] 2–4 externally verifiable milestones, with amounts initially at 0 USDC
- [ ] Investor deck
- [ ] Technical video up to 5 minutes showing working product and code
- [ ] Circle integration demonstrated on video
- [x] Production HTTP x402 endpoint deployed and independently paid
- [ ] Pilot pipeline and growth plan
- [ ] Consistent mainnet/testnet language
- [ ] Team/entity details
- [ ] Clear answer to “why does this need Arc and USDC?”

## Realistic funding scope

Published awards range from **$10k–$100k USDC**, but most awards are reported in
the **$10k–$20k** range. Without external traction, scope this application for
the normal $10k–$20k band rather than an exceptional request. Larger awards
become plausible only with external pilot commitments, real usage/revenue, live
Circle Agent Stack integration, and a credible repeat-usage model.

## Sources checked

- Circle Developer Grants: <https://www.circle.com/grant>
- Circle Developer Grants FAQ: <https://community.arc.io/public/resources/circle-developer-grants-questions-and-answers>
- Questbook portal: <https://circle.questbook.app/>
- Circle Agent Stack: <https://developers.circle.com/agent-stack>
- Facilitator Service: <https://developers.circle.com/facilitator-service>
- Agent Nanopayments: <https://developers.circle.com/agent-stack/agent-nanopayments>
- Agent Wallets: <https://developers.circle.com/agent-stack/agent-wallets>
- Arc Builders Fund: <https://www.arc.io/builders-fund>
