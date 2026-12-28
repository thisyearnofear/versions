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

The Circle-sized gap remains controlled economic authority: agents can inspect
and the verifier can verify, while the first Circle payment rail is now
implemented but still needs deployment and wallet/policy hardening. Circle Agent
Stack is therefore a natural grant milestone rather than a sponsor bolt-on.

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

The first Circle-specific hardening milestone is now materially underway:

- `POST /api/v1/x402/placement-score` is implemented as a fixed-price x402 v2
  machine endpoint for decision-ready placement recommendations.
- Circle Facilitator exact payments use EIP-3009 authorizations, seller proofs,
  payment identifiers, replay protection, and a no-fulfill-on-pending rule.
- A reproducible smoke script completed a real Arc testnet settlement:
  `0.05` USDC, transaction
  `0xf43481ea7a0a9f0a009c628aeeb392f1ce9daca65ce6e8b6b7c4e864cf3a713e`.
- Machine-readable evidence is committed at
  [circle-evidence/x402-facilitator-smoke.json](./circle-evidence/x402-facilitator-smoke.json);
  integration details, the independent-client harness, and the rollout
  checklist are in [arc.md](./arc.md).
- This is real Circle integration evidence, but not yet production deployment
  evidence. The endpoint still needs a production schema migration, deployment,
  a live HTTP 402/paid-retry demonstration, and a Circle-specific video.
- Gateway Nanopayments and Circle Agent Wallets remain planned grant-scope work;
  exact settlement was chosen first because the action is fixed-price and gives
  immediate externally verifiable settlement evidence.

## Main weaknesses to correct

1. **Traction is thin.** The canonical lifecycle is real technical evidence,
   but mostly self-generated. The application needs a credible pilot pipeline:
   named supplier/channel prospects, pilot commitments, target placement count,
   and measurable outcomes.
2. **Circle-product integration is improving but incomplete.** Arc/USDC
   settlement is live, and Circle Facilitator exact payment now has real Arc
   testnet evidence. The paid machine endpoint is not yet deployed, Gateway
   Nanopayments and Agent Wallets are not integrated, and no Circle-specific
   technical video exists yet.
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

1. **Deploy and demonstrate the real Circle x402 surface.** The placement
   scoring endpoint now exists in source and has facilitator-level testnet
   evidence; finish the production schema migration, deploy it on testnet
   configuration first, and capture the live HTTP 402 → signed retry → paid 200
   flow. Do not paywall proof verification; public proof is the trust primitive.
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

### 1. Circle-native machine payment rail

Implement Circle Facilitator Service and/or Gateway Nanopayments for one or more
useful machine-consumable actions. The exact-payment implementation is already
in progress; the milestone is complete only when it is deployed, demonstrated
through the public HTTP boundary, and reproducible by an independent machine
client.

Suggested evidence:

- an independent agent or Circle CLI pays a small USDC amount on Arc;
- the paid placement-scoring response is returned;
- transaction/payment evidence is inspectable;
- tests and public code show the integration path;
- the endpoint is deployed and reproducible.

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
- [ ] Production HTTP x402 endpoint deployed and independently paid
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
