import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { getReviewDetails } from '../../../../../lib/performanceReviewService.js';
import { guardPerfPortal, handlePerfError } from '../../../../../lib/performanceRouteHelpers.js';

export async function GET(request, { params }) {
  const guard = await guardPerfPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  try {
    const res = await getReviewDetails({ reviewId: id, viewer: guard.user }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json(res);
  } catch (err) {
    return handlePerfError(err);
  }
}
