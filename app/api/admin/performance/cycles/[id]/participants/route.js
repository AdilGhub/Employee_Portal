import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../../lib/leaveTypeService.js';
import { previewCycleParticipants, updateCycleParticipant } from '../../../../../../../lib/performanceCycleService.js';
import { guardPerfPortal, handlePerfError, PERF_ADMIN_ROLES } from '../../../../../../../lib/performanceRouteHelpers.js';

export async function GET(request, { params }) {
  const guard = await guardPerfPortal(request, { roles: PERF_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  try {
    const savedParticipants = await prisma.performanceCycleParticipant.findMany({
      where: { cycleId: id },
      include: {
        employee: {
          select: { id: true, employeeId: true, name: true, department: true, workLocation: true, managerId: true },
        },
      },
      orderBy: [{ createdAt: 'asc' }],
    });
    if (savedParticipants.length > 0) {
      return NextResponse.json({ participants: savedParticipants, persisted: true });
    }
    const res = await previewCycleParticipants(id, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({
      ...res,
      persisted: false,
      participants: (res.employees || []).map((e) => ({
        employeeId: e.id,
        employee: e,
        reviewerId: e.managerId || null,
        status: 'INCLUDED',
        reviewerAssignmentBasis: e.managerId ? 'REPORTING_MANAGER' : 'NO_MANAGER',
      })),
    });
  } catch (err) {
    return handlePerfError(err);
  }
}

export async function PATCH(request, { params }) {
  const guard = await guardPerfPortal(request, { mutate: true, roles: PERF_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await updateCycleParticipant(
      {
        cycleId: id,
        employeeId: body?.employeeId,
        actorId: guard.user.id,
        status: body?.status,
        exclusionReason: body?.exclusionReason,
        reviewerId: body?.reviewerId,
        basis: body?.basis,
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ participant: res.participant });
  } catch (err) {
    return handlePerfError(err);
  }
}
