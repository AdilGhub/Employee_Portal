import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../lib/leaveTypeService.js';
import { getEnrollmentDetails, withdrawEnrollment } from '../../../../../lib/learningEnrollmentService.js';
import { guardLearningPortal, handleLearningError } from '../../../../../lib/learningRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const guard = await guardLearningPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  try {
    const res = await getEnrollmentDetails({ enrollmentId: id, viewer: guard.user }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ enrollment: res.enrollment });
  } catch (err) {
    return handleLearningError(err);
  }
}

export async function DELETE(request, { params }) {
  const guard = await guardLearningPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body } = await readJsonBody(request);
  try {
    const res = await withdrawEnrollment(
      { enrollmentId: id, actor: guard.user, reason: body?.reason, ipAddress: guard.ipAddress },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ withdrawn: true });
  } catch (err) {
    return handleLearningError(err);
  }
}
