// MODULAR: founding-pilot intake. Public, unauthenticated CRM capture for the
// first supplier/channel/agent cohort. It does not create marketplace state —
// accepted applicants still onboard through the normal listing/channel flows.

import { NextRequest } from 'next/server';
import {
  services,
  successResponse,
  errorResponse,
  corsPreflight,
  rateLimitedResponse,
  requestIdFor,
  clientIpFor,
  headerBag,
} from '@/lib/services';
import { PilotApplicationSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export function OPTIONS(req: NextRequest) {
  return corsPreflight(requestIdFor(req));
}

export async function POST(req: NextRequest) {
  const requestId = requestIdFor(req);
  const svc = services();
  if (!(await svc.pilotLimiter.allow({ headers: headerBag(req) }, clientIpFor(req)))) {
    return rateLimitedResponse(requestId);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse(requestId, 400, 'INVALID_BODY', 'Request body must be valid JSON.');
  }

  const parsed = PilotApplicationSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      requestId,
      400,
      'INVALID_PILOT_APPLICATION',
      parsed.error.issues.map((issue) => `${issue.path.join('.') || 'field'}: ${issue.message}`).join('; '),
    );
  }

  const result = await svc.pilotApplications.create({
    ...parsed.data,
    source: 'pilot_page',
  });

  return successResponse(
    result.alreadySubmitted || result.suppressed ? 200 : 201,
    {
      received: true,
      applicationId: result.application?.id ?? null,
      alreadySubmitted: result.alreadySubmitted,
      suppressed: result.suppressed,
    },
    requestId,
  );
}
