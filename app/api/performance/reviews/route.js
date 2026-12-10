import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { listEmployeeReviews, listTeamReviews } from '../../../../lib/performanceReviewService.js';
import { guardPerfPortal, handlePerfError } from '../../../../lib/performanceRouteHelpers.js';

export async function GET(request) {
  const guard = await guardPerfPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get('scope') || 'own';
    const cycleId = searchParams.get('cycleId') || undefined;

    if (scope === 'team') {
      if (!['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'].includes(guard.user.role)) {
        return NextResponse.json({ error: 'Forbidden: manager access required.' }, { status: 403 });
      }
      const reviews = await listTeamReviews({ managerId: guard.user.id, cycleId }, prisma);
      return NextResponse.json({ reviews });
    }

    const reviews = await listEmployeeReviews({ employeeId: guard.user.id, cycleId }, prisma);
    return NextResponse.json({ reviews });
  } catch (err) {
    return handlePerfError(err);
  }
}
