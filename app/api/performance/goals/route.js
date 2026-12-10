import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { readJsonBody } from '../../../../lib/leaveTypeService.js';
import {
  createPerformanceGoal,
  listEmployeeGoals,
  listTeamGoals,
} from '../../../../lib/performanceGoalService.js';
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
      const res = await listTeamGoals({ managerId: guard.user.id, cycleId }, prisma);
      return NextResponse.json({ goals: res.goals || [] });
    }

    const res = await listEmployeeGoals({ employeeId: guard.user.id, cycleId }, prisma);
    return NextResponse.json({ goals: res.goals || [] });
  } catch (err) {
    return handlePerfError(err);
  }
}

export async function POST(request) {
  const guard = await guardPerfPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await createPerformanceGoal(
      {
        actor: guard.user,
        body,
        submit: Boolean(body?.submit),
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ goal: res.goal }, { status: 201 });
  } catch (err) {
    return handlePerfError(err);
  }
}
