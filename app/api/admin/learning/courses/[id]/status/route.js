import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../../lib/leaveTypeService.js';
import { transitionCourseStatus } from '../../../../../../../lib/learningCourseService.js';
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
    const res = await transitionCourseStatus(
      {
        courseId: id,
        actor: guard.user,
        action: body?.action,
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ course: res.course });
  } catch (err) {
    return handleLearningError(err);
  }
}
