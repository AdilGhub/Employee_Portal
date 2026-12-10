import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma.js';
import { finalizeReview } from '../../../../../../lib/performanceReviewService.js';
import { guardPerfPortal, handlePerfError } from '../../../../../../lib/performanceRouteHelpers.js';

export async function POST(request, { params }) {
  const guard = await guardPerfPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  try {
    const res = await finalizeReview(
      {
        reviewId: id,
        actor: guard.user,
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ review: res.review });
  } catch (err) {
    return handlePerfError(err);
  }
}
