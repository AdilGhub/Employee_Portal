import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../lib/leaveTypeService.js';
import { submitSurveyOrPollResponse } from '../../../../../../lib/engagementSurveyService.js';
import { guardEngagementPortal, handleEngagementError } from '../../../../../../lib/engagementRouteHelpers.js';

export async function POST(request, { params }) {
  const guard = await guardEngagementPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await submitSurveyOrPollResponse(
      { surveyId: id, employee: guard.user, body, ipAddress: guard.ipAddress },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleEngagementError(err);
  }
}
