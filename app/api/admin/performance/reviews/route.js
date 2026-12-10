import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { listAdminReviews } from '../../../../../lib/performanceReviewService.js';
import { guardPerfPortal, handlePerfError, PERF_ADMIN_ROLES } from '../../../../../lib/performanceRouteHelpers.js';

export async function GET(request) {
  const guard = await guardPerfPortal(request, { roles: PERF_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const cycleId = searchParams.get('cycleId') || undefined;
    const status = searchParams.get('status') || undefined;
    const department = searchParams.get('department') || undefined;
    const reviews = await listAdminReviews({ cycleId, status, department }, prisma);
    return NextResponse.json({ reviews });
  } catch (err) {
    return handlePerfError(err);
  }
}
