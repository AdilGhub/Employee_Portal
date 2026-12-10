import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { listMyLearning } from '../../../../lib/learningEnrollmentService.js';
import { guardLearningPortal, handleLearningError } from '../../../../lib/learningRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardLearningPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const [enrollments, developmentActions] = await Promise.all([
      listMyLearning({ employeeId: guard.user.id }, prisma),
      prisma.performanceDevelopmentAction.findMany({
        where: { employeeId: guard.user.id, status: { notIn: ['CANCELLED'] } },
        select: { id: true, objective: true, competencyName: true, status: true, targetDateKey: true },
        orderBy: { targetDateKey: 'asc' },
      }),
    ]);
    return NextResponse.json({ enrollments, developmentActions });
  } catch (err) {
    return handleLearningError(err);
  }
}
