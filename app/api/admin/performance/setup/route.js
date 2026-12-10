import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../lib/leaveTypeService.js';
import {
  createCompetency,
  createGoalCategory,
  createRatingScale,
  createReviewTemplate,
  listPerformanceSetup,
} from '../../../../../lib/performanceCycleService.js';
import { guardPerfPortal, handlePerfError, PERF_ADMIN_ROLES } from '../../../../../lib/performanceRouteHelpers.js';

export async function GET(request) {
  const guard = await guardPerfPortal(request, { roles: PERF_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const setup = await listPerformanceSetup(prisma);
    return NextResponse.json({
      ratingScales: setup.scales || [],
      competencies: setup.competencies || [],
      goalCategories: setup.categories || [],
      templates: setup.templates || [],
    });
  } catch (err) {
    return handlePerfError(err);
  }
}

export async function POST(request) {
  const guard = await guardPerfPortal(request, { mutate: true, roles: PERF_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  const kind = String(body?.kind || '').toUpperCase();
  try {
    let res;
    if (kind === 'RATING_SCALE') {
      res = await createRatingScale({ actorId: guard.user.id, body, ipAddress: guard.ipAddress }, prisma);
      if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
      return NextResponse.json({ ratingScale: res.ratingScale }, { status: 201 });
    }
    if (kind === 'COMPETENCY') {
      res = await createCompetency({ actorId: guard.user.id, body, ipAddress: guard.ipAddress }, prisma);
      if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
      return NextResponse.json({ competency: res.competency }, { status: 201 });
    }
    if (kind === 'GOAL_CATEGORY') {
      res = await createGoalCategory({ actorId: guard.user.id, body, ipAddress: guard.ipAddress }, prisma);
      if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
      return NextResponse.json({ goalCategory: res.goalCategory }, { status: 201 });
    }
    if (kind === 'TEMPLATE') {
      res = await createReviewTemplate({ actorId: guard.user.id, body, ipAddress: guard.ipAddress }, prisma);
      if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
      return NextResponse.json({ template: res.template }, { status: 201 });
    }
    return NextResponse.json({ error: 'Unsupported setup kind.' }, { status: 400 });
  } catch (err) {
    return handlePerfError(err);
  }
}
