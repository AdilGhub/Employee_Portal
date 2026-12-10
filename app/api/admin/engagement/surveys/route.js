import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../lib/leaveTypeService.js';
import { createSurveyOrPoll } from '../../../../../lib/engagementSurveyService.js';
import {
  ENGAGEMENT_ADMIN_ROLES,
  guardEngagementPortal,
  handleEngagementError,
} from '../../../../../lib/engagementRouteHelpers.js';

export async function POST(request) {
  const guard = await guardEngagementPortal(request, { mutate: true, roles: ENGAGEMENT_ADMIN_ROLES });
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
