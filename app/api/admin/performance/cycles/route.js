import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../lib/leaveTypeService.js';
import { createPerformanceCycle, listPerformanceCycles } from '../../../../../lib/performanceCycleService.js';
import { guardPerfPortal, handlePerfError, PERF_ADMIN_ROLES } from '../../../../../lib/performanceRouteHelpers.js';

export async function GET(request) {
  const guard = await guardPerfPortal(request, { roles: PERF_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const res = await listPerformanceCycles({}, prisma);
    return NextResponse.json({ cycles: res.cycles || [] });
  } catch (err) {
    return handlePerfError(err);
  }
}

export async function POST(request) {
  const guard = await guardPerfPortal(request, { mutate: true, roles: PERF_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await createPerformanceCycle({ actorId: guard.user.id, body, ipAddress: guard.ipAddress }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ cycle: res.cycle }, { status: 201 });
  } catch (err) {
    return handlePerfError(err);
  }
}
