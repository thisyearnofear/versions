# x402 buyer-agent test recipe

**Audience:** developers building x402 buyers, agent wallets, creator-economy
agents, ad-tech planners, or evidence-aware machine-commerce workflows.

**Scope:** Arc **testnet** only. The endpoint charges `50000` micro-USDC
(`$0.05`) per successfully scored request. Do not treat this as a mainnet
service or as placement purchase authority.

## What the buyer is testing

`POST https://versions.persidian.com/api/v1/x402/placement-score`

Given a channel/campaign query, the endpoint returns ranked music and product
placement recommendations from the live VERSIONS catalog. The first unpaid
request must return HTTP `402` plus a `PAYMENT-REQUIRED` header. A correctly
signed x402 v2 `exact` / EIP-3009 retry must settle through Circle Facilitator
before HTTP `200` returns the paid scoring response.

Useful public references:

- Human docs: <https://versions.persidian.com/x402>
- OpenAPI 3.1: <https://versions.persidian.com/openapi/versions-placement-score.json>
- Existing paid-call evidence: [circle-evidence/x402-placement-score-client.json](./circle-evidence/x402-placement-score-client.json)
- Independent verification output: [circle-evidence/x402-evidence-verification.json](./circle-evidence/x402-evidence-verification.json)

## 1. Probe without payment

```bash
curl -i -X POST https://versions.persidian.com/api/v1/x402/placement-score \
  -H 'content-type: application/json' \
  -d '{"query":"lo-fi night drive coffee focus","limit":3,"targetImpressions":10000,"budgetUsdc":"50"}'
```

Expected:

- HTTP `402`;
- `PAYMENT-REQUIRED` response header;
- x402 v2 payment requirements with:
  - `scheme: exact`
  - `network: eip155:5042002`
  - `amount: 50000`
  - `maxTimeoutSeconds: 300`
  - EIP-3009 metadata in `extra`.

The response body is an ordinary JSON error envelope. The payment requirements
are in the header, not merely the body.

## 2. Use a dedicated test buyer key

Use a new Arc-testnet EOA, fund it from Circle's faucet, and never commit the
key. The reference client supports a client-side spend cap; keep it at or below
`50000` micro-USDC for a one-call test.

## 3. Run the reference TypeScript buyer

From a clone of this repository:

```bash
npm install

X402_BUYER_PRIVATE_KEY=0x... \
X402_ENDPOINT=https://versions.persidian.com/api/v1/x402/placement-score \
X402_CLIENT_OUTPUT=/tmp/versions-x402-client-evidence.json \
X402_MAX_PRICE_MICRO_USDC=50000 \
npx tsx scripts/x402-placement-score-client.ts
```

The script performs the full flow:

1. sends the unpaid POST and validates HTTP `402` plus the x402 schema;
2. refuses the payment if the required amount exceeds the client cap;
3. signs a fresh EIP-3009 `TransferWithAuthorization`;
4. retries with `PAYMENT-SIGNATURE`;
5. retries the **same signed payment** only for `settlement_pending`, avoiding
   accidental double-spend;
6. writes a redacted evidence artifact without the buyer key or payment
   signature;
7. independently reads the Arc transfer receipt and balances when settlement
   succeeds.

The implementation is in
[scripts/x402-placement-score-client.ts](../scripts/x402-placement-score-client.ts).
It uses the same public x402 v2 shapes as the endpoint but is intentionally an
independent HTTP client rather than a server-internal test.

## 4. Verify existing evidence without spending

The repository already contains a completed production evidence artifact. It
can be checked read-only, without a buyer key or additional spend:

```bash
npx tsx scripts/x402-verify-evidence.ts docs/circle-evidence/x402-placement-score-client.json
```

At the time this recipe was written, the artifact passed 13/13 checks,
including live Arc transaction status, block consistency, transfer-log match,
buyer/payee amounts, and artifact arithmetic.

## 5. Response contract to evaluate

A successful response includes:

- ranked `recommendations[]`;
- fit score, reasons, and match mode;
- pricing normalization against `targetImpressions` and `budgetUsdc`;
- attribution text and public listing URLs;
- disclosure labels for sponsored placements;
- the next authenticated product action where applicable;
- settlement metadata in `PAYMENT-RESPONSE`.

Important boundary: the endpoint sells **scoring only**. It does not reserve a
slot, buy a placement, report delivery, or grant authority over settlement. A
verified channel owner still has to use the authenticated product flow for a
real placement.

## Feedback wanted

The most useful pilot feedback is concrete:

1. Can an existing x402 buyer consume the payment requirements without custom
   patching?
2. Is the 300-second payment authorization window interoperable with wallet
   policy/signing flows?
3. Are `settlement_pending` semantics clear enough for safe retries?
4. Does the response provide enough provenance for an agent to justify action?
5. Are price, attribution, disclosure, and next-action fields machine-useful?
6. What evidence should be added before an autonomous buyer trusts the result?

Founding developer-pilot applications:
<https://versions.persidian.com/pilot>
