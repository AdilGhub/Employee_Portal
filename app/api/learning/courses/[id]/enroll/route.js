import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../lib/leaveTypeService.js';
import { enrollSelfInCourse } from '../../../../../../lib/learningEnrollmentService.js';
import { guardLearningPortal, handleLearningError } from '../../../../../../lib/learningRouteHelpers.js';

export async function POST(request, { params }) {
  const guard = await guardLearningPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body } = await readJsonBody(request);

  try {
    const res = await enrollSelfInCourse(
      {
        courseId: id,
        employee: guard.user,
        developmentActionId: body?.developmentActionId || null,
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) {
      return NextResponse.json({ error: res.error, waitlisted: Boolean(res.waitlisted) }, { status: res.status || 400 });
    }
    return NextResponse.json({ enrollment: res.enrollment }, { status: 201 });
  } catch (err) {
    return handleLearningError(err);
  }
}
