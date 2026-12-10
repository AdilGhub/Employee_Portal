import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { listPerformanceCycles, listPerformanceSetup } from '../../../../lib/performanceCycleService.js';
import { guardPerfPortal, handlePerfError } from '../../../../lib/performanceRouteHelpers.js';

export async function GET(request) {
  const guard = await guardPerfPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const [cyclesRes, setup] = await Promise.all([
      listPerformanceCycles({ forEmployeeId: guard.user.id }, prisma),
      listPerformanceSetup(prisma),
    ]);
    return NextResponse.json({
      cycles: cyclesRes.cycles || [],
      goalCategories: (setup.categories || []).filter((c) => c.isActive),
      competencies: (setup.competencies || []).filter((c) => c.isActive),
    });
  } catch (err) {
    return handlePerfError(err);
  }
}
