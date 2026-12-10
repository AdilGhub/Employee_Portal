import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma.js';
import { renewExpiredEnrollment } from '../../../../../../lib/learningEnrollmentService.js';
import { guardLearningPortal, handleLearningError } from '../../../../../../lib/learningRouteHelpers.js';

export async function POST(request, { params }) {
  const guard = await guardLearningPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  try {
    const res = await renewExpiredEnrollment(
      { enrollmentId: id, actor: guard.user, ipAddress: guard.ipAddress },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json(res);
  } catch (err) {
    return handleLearningError(err);
  }
}
