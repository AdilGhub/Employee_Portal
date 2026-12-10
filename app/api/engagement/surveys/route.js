import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { readJsonBody } from '../../../../lib/leaveTypeService.js';
import {
  createSurveyOrPoll,
  listEligibleSurveysForEmployee,
} from '../../../../lib/engagementSurveyService.js';
import { guardEngagementPortal, handleEngagementError } from '../../../../lib/engagementRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardEngagementPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const surveys = await listEligibleSurveysForEmployee({ employee: guard.user }, prisma);
    return NextResponse.json({ surveys });
  } catch (err) {
    return handleEngagementError(err);
  }
}

export async function POST(request) {
  const guard = await guardEngagementPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await createSurveyOrPoll({ actor: guard.user, body, ipAddress: guard.ipAddress }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ survey: res.survey }, { status: 201 });
  } catch (err) {
    return handleEngagementError(err);
  }
}
