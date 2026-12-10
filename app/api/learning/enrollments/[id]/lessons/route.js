import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../lib/leaveTypeService.js';
import { startOrCompleteLesson } from '../../../../../../lib/learningEnrollmentService.js';
import { guardLearningPortal, handleLearningError } from '../../../../../../lib/learningRouteHelpers.js';

export async function POST(request, { params }) {
  const guard = await guardLearningPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await startOrCompleteLesson(
      {
        enrollmentId: id,
        actor: guard.user,
        moduleId: body?.moduleId || null,
        lessonId: body?.lessonId || null,
        complete: Boolean(body?.complete),
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ enrollment: res.enrollment });
  } catch (err) {
    return handleLearningError(err);
  }
}
