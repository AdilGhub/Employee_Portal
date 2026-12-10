import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../lib/leaveTypeService.js';
import {
  getSurveyResultsAnalytics,
  transitionSurveyStatus,
} from '../../../../../../lib/engagementSurveyService.js';
import {
  ENGAGEMENT_ADMIN_ROLES,
  guardEngagementPortal,
  handleEngagementError,
} from '../../../../../../lib/engagementRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const guard = await guardEngagementPortal(request, { roles: ENGAGEMENT_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  try {
    const res = await getSurveyResultsAnalytics({ surveyId: id, viewer: guard.user }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json(res);
  } catch (err) {
    return handleEngagementError(err);
  }
}

export async function PATCH(request, { params }) {
  const guard = await guardEngagementPortal(request, { mutate: true, roles: ENGAGEMENT_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await transitionSurveyStatus(
      { surveyId: id, actor: guard.user, status: body?.status, ipAddress: guard.ipAddress },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ survey: res.survey });
  } catch (err) {
    return handleEngagementError(err);
  }
}
