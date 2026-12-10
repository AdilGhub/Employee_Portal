import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { readJsonBody } from '../../../../lib/leaveTypeService.js';
import { assignOrRecommendCourse } from '../../../../lib/learningEnrollmentService.js';
import {
  guardLearningPortal,
  handleLearningError,
  LEARNING_MANAGER_ROLES,
} from '../../../../lib/learningRouteHelpers.js';

export async function POST(request) {
  const guard = await guardLearningPortal(request, { mutate: true, roles: LEARNING_MANAGER_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await assignOrRecommendCourse(
      {
        actor: guard.user,
        courseId: body?.courseId,
        employeeIds: body?.employeeIds || [],
        isMandatory: Boolean(body?.isMandatory),
        enrollmentSource: body?.enrollmentSource || 'MANAGER_RECOMMENDED',
        dueDateKey: body?.dueDateKey || null,
        recommendationReason: body?.recommendationReason || null,
        developmentActionId: body?.developmentActionId || null,
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleLearningError(err);
  }
}
