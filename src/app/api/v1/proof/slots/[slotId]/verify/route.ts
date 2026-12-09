import { NextRequest } from 'next/server';
import { successResponse, errorResponse, corsPreflight, requestIdFor } from '@/lib/services';
import { verifySlotProof } from '@/services/proof-verification';

export const dynamic = 'force-dynamic';

export function OPTIONS(req: NextRequest) {
  return corsPreflight(requestIdFor(req));
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ slotId: string }> }) {
  const requestId = requestIdFor(req);
  const { slotId } = await ctx.params;
  try {
    const proof = await verifySlotProof(slotId);
    if (!proof) return errorResponse(requestId, 404, 'SLOT_NOT_FOUND', 'No placement with that id.');
    return successResponse(200, { proof }, requestId);
  } catch (err) {
    return errorResponse(requestId, 500, 'PROOF_VERIFICATION_FAILED', err instanceof Error ? err.message : String(err));
  }
}
