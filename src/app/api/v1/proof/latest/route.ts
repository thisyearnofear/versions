import { NextRequest } from 'next/server';
import { successResponse, errorResponse, corsPreflight, requestIdFor } from '@/lib/services';
import { findLatestPublishedSlotProof } from '@/services/proof-verification';

export const dynamic = 'force-dynamic';

export function OPTIONS(req: NextRequest) {
  return corsPreflight(requestIdFor(req));
}

export async function GET(req: NextRequest) {
  const requestId = requestIdFor(req);
  try {
    const proof = await findLatestPublishedSlotProof();
    return successResponse(200, { proof }, requestId);
  } catch (err) {
    return errorResponse(requestId, 500, 'LATEST_PROOF_FAILED', err instanceof Error ? err.message : String(err));
  }
}
