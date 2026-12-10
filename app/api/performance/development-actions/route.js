import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { readJsonBody } from '../../../../lib/leaveTypeService.js';
import { createDevelopmentAction, listDevelopmentActions } from '../../../../lib/performanceReviewService.js';
import { guardPerfPortal, handlePerfError } from '../../../../lib/performanceRouteHelpers.js';

export async function GET(request) {
  const guard = await guardPerfPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get('scope') || 'own';
    const cycleId = searchParams.get('cycleId') || undefined;
    const employeeId = searchParams.get('employeeId') || undefined;
    const actions = await listDevelopmentActions({ viewer: guard.user, scope, employeeId, cycleId }, prisma);
    return NextResponse.json({ actions });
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
    const res = await createDevelopmentAction({ actor: guard.user, body, ipAddress: guard.ipAddress }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ action: res.action }, { status: 201 });
  } catch (err) {
    return handlePerfError(err);
  }
}
