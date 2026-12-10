import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../lib/leaveTypeService.js';
import { isValidObjectId } from '../../../../../../lib/security.js';
import { deleteDraftCourse, updateCourse } from '../../../../../../lib/learningCourseService.js';
import {
  guardLearningPortal,
  handleLearningError,
  LEARNING_ADMIN_ROLES,
} from '../../../../../../lib/learningRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const guard = await guardLearningPortal(request, { roles: LEARNING_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  if (!isValidObjectId(id)) return NextResponse.json({ error: 'Invalid courseId.' }, { status: 400 });

  try {
    const course = await prisma.course.findUnique({
      where: { id },
      include: { _count: { select: { enrollments: true } } },
    });
    if (!course) return NextResponse.json({ error: 'Course not found.' }, { status: 404 });
    return NextResponse.json({ course });
  } catch (err) {
    return handleLearningError(err);
  }
}

export async function PATCH(request, { params }) {
  const guard = await guardLearningPortal(request, { mutate: true, roles: LEARNING_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await updateCourse({ courseId: id, actor: guard.user, body, ipAddress: guard.ipAddress }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ course: res.course });
  } catch (err) {
    return handleLearningError(err);
  }
}

export async function DELETE(request, { params }) {
  const guard = await guardLearningPortal(request, { mutate: true, roles: LEARNING_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  try {
    const res = await deleteDraftCourse({ courseId: id, actor: guard.user, ipAddress: guard.ipAddress }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleLearningError(err);
  }
}
