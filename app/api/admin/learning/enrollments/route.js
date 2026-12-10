import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../lib/leaveTypeService.js';
import { assignOrRecommendCourse } from '../../../../../lib/learningEnrollmentService.js';
import {
  guardLearningPortal,
  handleLearningError,
  LEARNING_ADMIN_ROLES,
} from '../../../../../lib/learningRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardLearningPortal(request, { roles: LEARNING_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const courseId = searchParams.get('courseId') || undefined;
    const status = searchParams.get('status') || undefined;
    const department = searchParams.get('department') || undefined;
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get('pageSize') || 25)));

    const where = {};
    if (courseId) where.courseId = courseId;
    if (status) where.status = status;
    if (department) where.employee = { department };

    const [total, enrollments] = await Promise.all([
      prisma.courseEnrollment.count({ where }),
      prisma.courseEnrollment.findMany({
        where,
        include: {
          course: { select: { id: true, courseCode: true, title: true, category: true, isMandatory: true } },
          employee: { select: { id: true, employeeId: true, name: true, department: true, designation: true } },
        },
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return NextResponse.json({
      enrollments,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (err) {
    return handleLearningError(err);
  }
}

export async function POST(request) {
  const guard = await guardLearningPortal(request, { mutate: true, roles: LEARNING_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await assignOrRecommendCourse(
      {
        actor: guard.user,
        courseId: body?.courseId,
        employeeIds: body?.employeeIds || [],
        department: body?.department || null,
        designation: body?.designation || null,
        isMandatory: Boolean(body?.isMandatory),
        enrollmentSource: body?.enrollmentSource || 'HR_ASSIGNED',
        dueDateKey: body?.dueDateKey || null,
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
