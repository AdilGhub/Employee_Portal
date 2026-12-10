import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../../lib/leaveTypeService.js';
import {
  evaluateAssessmentAttempt,
  reviewAssignment,
} from '../../../../../../../lib/learningEnrollmentService.js';
import {
  guardLearningPortal,
  handleLearningError,
  LEARNING_ADMIN_ROLES,
} from '../../../../../../../lib/learningRouteHelpers.js';

export async function POST(request, { params }) {
  const guard = await guardLearningPortal(request, { mutate: true, roles: LEARNING_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const kind = String(body?.kind || '').toUpperCase();
    if (kind === 'ASSESSMENT') {
      const res = await evaluateAssessmentAttempt(
        {
          enrollmentId: id,
          attemptId: body?.attemptId,
          actor: guard.user,
          score: body?.score,
          passed: body?.passed,
          feedback: body?.feedback,
          ipAddress: guard.ipAddress,
        },
        prisma
      );
      if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
      return NextResponse.json(res);
    }

    if (kind === 'ASSIGNMENT') {
      const res = await reviewAssignment(
        {
          enrollmentId: id,
          submissionId: body?.submissionId,
          actor: guard.user,
          decision: body?.decision,
          marks: body?.marks ?? null,
          feedback: body?.feedback,
          ipAddress: guard.ipAddress,
        },
        prisma
      );
      if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
      return NextResponse.json(res);
    }

    return NextResponse.json({ error: 'kind must be ASSESSMENT or ASSIGNMENT.' }, { status: 400 });
  } catch (err) {
    return handleLearningError(err);
  }
}
