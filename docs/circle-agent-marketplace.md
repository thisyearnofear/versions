# Circle Agent Marketplace listing package

**Status: submitted for review on 2026-12-28.** This package contains the
service metadata, public OpenAPI spec, evidence links, and honest limitations
used for the manual Circle Agent Marketplace intake at
<https://forms.gle/7YFzvdmMcn1JH5tF6>. The form confirmation was
`Your response has been recorded.` Marketing authorization was declined; the
listing itself was submitted under the owner's Google identity with a copy of
responses requested. The uploaded OpenAPI artifact was a reviewer-readable DOCX
export embedding the live JSON spec and links.

## Service profile

| Field | Value |
|---|---|
| Service name | VERSIONS Placement Scoring |
| Provider | VERSIONS |
| Website | <https://versions.persidian.com> |
| Endpoint | `POST https://versions.persidian.com/api/v1/x402/placement-score` |
| Docs | <https://versions.persidian.com/x402> |
| OpenAPI | <https://versions.persidian.com/openapi/versions-placement-score.json> |
| Category | `INFRASTRUCTURE` |
| Tags | `agentic-commerce`, `marketplace`, `placements`, `music`, `products`, `usdc`, `arc`, `x402` |
| Price | `$0.05 USDC` (`50000` micro-USDC) per scored request |
| Network | `eip155:5042002` (Arc testnet) |
| Asset | `0x3600000000000000000000000000000000000000` (USDC) |
| PayTo / payout wallet | `0xD54Ceb40C7C402A58CF1239580a0A831419AE79d` |
| Payment rail | Vanilla x402 v2 `exact` + `eip3009`, settled by Circle Facilitator |
| Health check | `GET https://versions.persidian.com/api/health/ready` |
| Example unpaid call | `curl -i -X POST https://versions.persidian.com/api/v1/x402/placement-score -H 'content-type: application/json' -d '{"query":"lo-fi night drive coffee focus","limit":3}'` |
| Example paid evidence | <https://github.com/thisyearnofear/versions/blob/master/docs/circle-evidence/x402-placement-score-client.json> |
| Buyer recipe | <https://github.com/thisyearnofear/versions/blob/master/docs/x402-buyer-recipe.md> |
| Independent verifier | <https://github.com/thisyearnofear/versions/blob/master/docs/circle-evidence/x402-evidence-verification.json> |

## Short description for intake

> VERSIONS Placement Scoring returns decision-ready recommendations from a live
> marketplace of music and product placements. Agents pay `$0.05 USDC` per
> scored request through x402 exact payments settled by Circle Facilitator on
> Arc testnet. The response includes ranked inventory, fit scores, price
> normalization, attribution text, disclosure, public listing URLs, and the
> next product action. It does not grant purchase authority.

## Draft intake answers

### What does the service do?

Given a channel/campaign query, optional channel id, inventory filters, target
impressions, and budget, the endpoint ranks live VERSIONS listings and returns
recommendations with pricing and attribution details. The first unpaid request
returns HTTP 402 and x402 v2 payment requirements in `PAYMENT-REQUIRED`; a
signed `PAYMENT-SIGNATURE` retry settles and returns HTTP 200.

### Who is it for?

Agents and developers building channel-planning, creator-economy, ad-tech,
media-marketplace, or machine-commerce workflows that need payable access to
real placement inventory and evidence links.

### What should an agent prompt look like?

- “Score placements for a lo-fi night-drive channel with a $50 budget.”
- “Find product placements that fit a true-crime YouTube channel.”
- “Compare free and paid music listings for a study-stream campaign.”
- “Return placement recommendations with attribution text and public proof URLs.”

### Failure/compliance notes

- Errors are returned as HTTP `4xx`/`5xx` before successful paid content is
  delivered; settlement must succeed before the scoring response is returned.
- `settlement_pending` and facilitator transport failures return non-200
  responses and should be retried with the same signed payment, not a new one.
- The endpoint is currently Arc **testnet** evidence, not a mainnet launch.
- This service supports vanilla x402 exact EIP-3009 payments. It does **not**
  currently advertise Circle Gateway `GatewayWalletBatched` acceptance.

## Marketplace compatibility hardening

2026-12-28: compared the live Circle Discovery API before submission. Vanilla
x402-only and single-network services are represented, but every sampled
`exact` payment requirement used `maxTimeoutSeconds >= 300`; VERSIONS used 12.
The default authorization window was therefore raised to 300 seconds and locked
in the route test. Existing paid evidence remains historically accurate: it was
produced while the endpoint advertised the shorter 12-second window.

## Submission checklist

- [x] Use the Arc-testnet payout address
  `0xD54Ceb40C7C402A58CF1239580a0A831419AE79d`; confirmed by the owner for this
  pilot marketplace listing.
- [x] Use category `Infrastructure` for the scoring API.
- [x] Re-run the unpaid production 402 probe and paid evidence verifier before
  submission; the probe returned the expected 402 payment requirements and the
  independent verifier passed 13/13 checks.
- [x] Submit through the Circle intake form after owner approval of the payout
  wallet, public service description, and submitter identity.

## Why this matters for the grant

Listing the endpoint would turn the existing Circle Facilitator evidence into a
live machine-customer channel: an external agent could discover and pay for the
service through Circle's own marketplace rather than only through our scripts.
That is stronger traction evidence than self-generated paid calls.
