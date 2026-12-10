import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../lib/leaveTypeService.js';
import { submitAssessmentAttempt } from '../../../../../../lib/learningEnrollmentService.js';
import { guardLearningPortal, handleLearningError } from '../../../../../../lib/learningRouteHelpers.js';

export async function POST(request, { params }) {
  const guard = await guardLearningPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await submitAssessmentAttempt(
      {
        enrollmentId: id,
        actor: guard.user,
        assessmentId: body?.assessmentId,
        answers: body?.answers || {},
        startedAt: body?.startedAt || null,
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ attempt: res.attempt, enrollmentStatus: res.enrollmentStatus }, { status: 201 });
  } catch (err) {
    return handleLearningError(err);
  }
}
