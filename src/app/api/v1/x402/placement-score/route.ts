// MODULAR: x402-paid placement scoring — Circle Facilitator exact payment →
// decision-ready machine recommendations. Public browse remains free; this is
// the first production-shaped Circle machine-commerce surface.

import { NextRequest } from 'next/server';
import {
  services,
  successResponse,
  errorResponse,
  jsonResponse,
  corsPreflight,
  rateLimitedResponse,
  requestIdFor,
  clientIpFor,
  headerBag,
} from '@/lib/services';
import { PlacementScoreRequestSchema } from '@/lib/validation';
import { formatMicroUsdc } from '@/lib/x402';
import {
  buildPaymentRequired,
  decodeX402Header,
  encodeX402Header,
  hashStableJson,
  paymentIdentifierFor,
  validateExactPaymentPayload,
  type X402PaymentRequirements,
  type X402ResourceInfo,
  type X402SettlementResponse,
} from '@/lib/x402-v2';
import {
  claimX402Payment,
  markX402PaymentFailed,
  markX402PaymentSettled,
  recordX402PaymentReconciliation,
} from '@/services/x402-payment-claims';

export const dynamic = 'force-dynamic';

const X402_EXPOSE_HEADERS = 'x-request-id, PAYMENT-REQUIRED, PAYMENT-RESPONSE';

function x402Headers(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Access-Control-Expose-Headers': X402_EXPOSE_HEADERS,
    'Cache-Control': 'no-store',
    ...extra,
  };
}

function firstForwardedValue(value: string | null): string | null {
  const first = value?.split(',')[0]?.trim();
  return first || null;
}

function canonicalOrigin(req: NextRequest): string {
  const configured = services().config.x402.publicBaseUrl;
  if (configured) return new URL(configured).origin;

  const host = firstForwardedValue(req.headers.get('x-forwarded-host')) ?? firstForwardedValue(req.headers.get('host'));
  if (host && /^[a-z0-9.-]+(?::\d+)?$/i.test(host)) {
    const forwardedProto = firstForwardedValue(req.headers.get('x-forwarded-proto'))?.toLowerCase();
    const localHost = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?$/i.test(host);
    const proto = forwardedProto === 'http' || forwardedProto === 'https'
      ? forwardedProto
      : localHost
        ? 'http'
        : 'https';
    return `${proto}://${host}`;
  }

  return new URL(req.url).origin;
}

function resourceFor(req: NextRequest): X402ResourceInfo {
  const url = new URL(req.url);
  return {
    url: `${canonicalOrigin(req)}${url.pathname}`,
    description: 'Decision-ready placement scoring and price normalization for a channel or campaign query',
    mimeType: 'application/json',
    serviceName: 'VERSIONS placement scoring',
    tags: ['agentic-commerce', 'placement-marketplace', 'arc', 'usdc'],
  };
}

function requirementsFor(payTo: string): X402PaymentRequirements {
  const cfg = services().config.x402;
  return {
    scheme: 'exact',
    network: cfg.network,
    amount: cfg.placementScorePriceMicroUsdc,
    asset: cfg.asset as `0x${string}`,
    payTo: payTo as `0x${string}`,
    maxTimeoutSeconds: Number(process.env.X402_MAX_TIMEOUT_SECONDS) || 300,
    extra: {
      name: 'USDC',
      version: '2',
      assetTransferMethod: 'eip3009',
    },
  };
}

function paymentRequiredResponse(args: {
  requestId: string;
  resource: X402ResourceInfo;
  requirements: X402PaymentRequirements;
  code?: string;
  message?: string;
}): Response {
  const required = buildPaymentRequired({
    resource: args.resource,
    requirements: args.requirements,
    error: args.message ?? 'PAYMENT-SIGNATURE header is required',
  });
  return jsonResponse(
    402,
    {
      success: false,
      error: {
        code: args.code ?? 'PAYMENT_REQUIRED',
        message: args.message ?? 'Payment is required for placement scoring.',
        details: null,
        requestId: args.requestId,
      },
    },
    args.requestId,
    x402Headers({ 'PAYMENT-REQUIRED': encodeX402Header(required) }),
  );
}

function settlementResponseHeaders(outcome: X402SettlementResponse): Record<string, string> {
  return x402Headers({ 'PAYMENT-RESPONSE': encodeX402Header(outcome) });
}

function facilitatorFailureSettlement(args: {
  network: string;
  payer?: string;
  reason: string;
  transaction?: string;
  extensions?: Record<string, unknown>;
}): X402SettlementResponse {
  return {
    success: false,
    errorReason: args.reason,
    transaction: args.transaction ?? '',
    network: args.network,
    payer: args.payer,
    extensions: args.extensions,
  };
}

function reconciliationFor(outcome: { extensions?: Record<string, unknown> } | undefined): {
  facilitatorPaymentId?: string;
  statusUrl?: string;
} {
  const status = outcome?.extensions?.['settlement-status'];
  if (!status || typeof status !== 'object') return {};
  const record = status as Record<string, unknown>;
  return {
    facilitatorPaymentId: typeof record.paymentId === 'string' ? record.paymentId : undefined,
    statusUrl: typeof record.statusUrl === 'string' ? record.statusUrl : undefined,
  };
}

export function OPTIONS(req: NextRequest) {
  return corsPreflight(requestIdFor(req));
}

export async function POST(req: NextRequest) {
  const requestId = requestIdFor(req);
  const svc = services();
  if (!(await svc.x402Limiter.allow({ headers: headerBag(req) }, clientIpFor(req)))) {
    return rateLimitedResponse(requestId);
  }

  if (!svc.config.x402.payTo || !svc.config.x402.configured) {
    return errorResponse(requestId, 503, 'X402_NOT_CONFIGURED', 'x402 placement scoring is not configured for Circle settlement.');
  }
  const resource = resourceFor(req);
  const requirements = requirementsFor(svc.config.x402.payTo);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse(requestId, 400, 'INVALID_BODY', 'Request body must be valid JSON.');
  }
  const parsed = PlacementScoreRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      requestId,
      400,
      'INVALID_PLACEMENT_SCORE_REQUEST',
      parsed.error.issues.map((issue) => `${issue.path.join('.') || 'field'}: ${issue.message}`).join('; '),
    );
  }
  const input = parsed.data;

  const decodedPayment = decodeX402Header(req.headers.get('PAYMENT-SIGNATURE'));
  if (!decodedPayment) {
    return paymentRequiredResponse({ requestId, resource, requirements });
  }

  const validated = validateExactPaymentPayload({
    input: decodedPayment,
    requirements,
    resourceUrl: resource.url,
  });
  if (!validated.ok) {
    return paymentRequiredResponse({
      requestId,
      resource,
      requirements,
      code: 'X402_INVALID_PAYMENT_PAYLOAD',
      message: validated.message,
    });
  }
  const payment = validated.payload;
  const paymentId = paymentIdentifierFor(payment);
  const requestHash = hashStableJson({ endpoint: resource.url, input });
  const payloadHash = hashStableJson(payment);

  const claim = await claimX402Payment({
    paymentId,
    payload: payment,
    resourceUrl: resource.url,
    requestHash,
    payloadHash,
  });
  if (claim.kind === 'conflict') {
    return paymentRequiredResponse({
      requestId,
      resource,
      requirements,
      code: 'X402_PAYMENT_REUSED',
      message: claim.message,
    });
  }

  const payer = payment.payload.authorization.from;
  const settledRetry = claim.kind === 'retry' && claim.status === 'settled' && claim.facilitatorTransaction;
  type ScoreResult = Awaited<ReturnType<typeof svc.placementScore.score>>;
  const cachedScore = settledRetry && claim.kind === 'retry'
    ? (claim.responseBody as ScoreResult | null)
    : null;
  // Compute before settlement on a first attempt. A paid endpoint should never
  // charge for input it cannot score; on an already-settled retry, the cached
  // response makes the payment identifier genuinely idempotent.
  const scored = cachedScore ?? await svc.placementScore.score(input);
  let settlement: X402SettlementResponse;

  if (settledRetry) {
    settlement = {
      success: true,
      transaction: claim.kind === 'retry' ? claim.facilitatorTransaction! : '',
      network: requirements.network,
      payer,
    };
    if (!cachedScore) {
      await markX402PaymentSettled({
        paymentId,
        transaction: settlement.transaction || null,
        payer,
        responseBody: scored,
      });
    }
  } else {
    const settle = await svc.circleFacilitator.settleExact({
      paymentId,
      payload: payment,
      requirements,
      resource,
    });
    if (!settle.ok) {
      if (settle.code === 'NOT_CONFIGURED') {
        return errorResponse(requestId, 503, 'X402_NOT_CONFIGURED', settle.message);
      }
      const reason = settle.outcome?.errorReason ?? settle.code.toLowerCase();
      const reconciliation = reconciliationFor(settle.outcome);
      const facilitatorUnavailable = settle.code === 'FACILITATOR_UNREACHABLE' || settle.code === 'FACILITATOR_HTTP_ERROR';
      if (reason === 'settlement_pending') {
        await recordX402PaymentReconciliation({
          paymentId,
          facilitatorPaymentId: reconciliation.facilitatorPaymentId,
          statusUrl: reconciliation.statusUrl,
        });
      } else if (!facilitatorUnavailable) {
        await markX402PaymentFailed({
          paymentId,
          errorReason: reason,
          facilitatorPaymentId: reconciliation.facilitatorPaymentId,
          statusUrl: reconciliation.statusUrl,
        });
      }
      // Transport, authentication, and facilitator 4xx/5xx failures are not
      // buyer-payment outcomes. Leave the claim processing and answer 502 so
      // the client does not interpret them as a signal to create a new payment.
      settlement = facilitatorFailureSettlement({
        network: requirements.network,
        payer,
        reason,
        transaction: settle.outcome?.transaction ?? '',
        extensions: settle.outcome?.extensions,
      });
      return jsonResponse(
        facilitatorUnavailable ? 502 : 402,
        {
          success: false,
          error: {
            code: reason === 'settlement_pending'
              ? 'X402_SETTLEMENT_PENDING'
              : facilitatorUnavailable
                ? 'X402_FACILITATOR_UNAVAILABLE'
                : 'X402_SETTLEMENT_FAILED',
            message: settle.message,
            details: { paymentId, circlePaymentId: reconciliation.facilitatorPaymentId ?? null },
            requestId,
          },
        },
        requestId,
        settlementResponseHeaders(settlement),
      );
    }

    settlement = {
      success: true,
      transaction: settle.outcome.transaction ?? '',
      network: settle.outcome.network ?? requirements.network,
      payer: settle.outcome.payer ?? payer,
      amount: settle.outcome.amount ?? requirements.amount,
    };
    const reconciliation = reconciliationFor(settle.outcome);
    await markX402PaymentSettled({
      paymentId,
      transaction: settlement.transaction || null,
      payer: settlement.payer ?? null,
      facilitatorPaymentId: reconciliation.facilitatorPaymentId,
      statusUrl: reconciliation.statusUrl,
      responseBody: scored,
    });
  }

  return successResponse(
    200,
    {
      ...scored,
      payment: {
        id: paymentId,
        scheme: requirements.scheme,
        network: requirements.network,
        asset: requirements.asset,
        amount_micro_usdc: requirements.amount,
        amount_usdc: formatMicroUsdc(BigInt(requirements.amount)),
        payer,
        transaction: settlement.transaction,
      },
    },
    requestId,
    settlementResponseHeaders(settlement),
  );

}
