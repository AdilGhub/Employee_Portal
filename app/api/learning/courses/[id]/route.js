import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { isValidObjectId } from '../../../../../lib/security.js';
import {
  isEmployeeEligibleForCourse,
  isHrLearningAdmin,
  sanitizeCourseForLearner,
} from '../../../../../lib/learningCourseService.js';
import { guardLearningPortal, handleLearningError } from '../../../../../lib/learningRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const guard = await guardLearningPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid courseId.' }, { status: 400 });
  }

  try {
    const course = await prisma.course.findUnique({
      where: { id },
      include: {
        enrollments: {
          where: { employeeId: guard.user.id },
          take: 1,
        },
        _count: { select: { enrollments: true } },
      },
    });
    if (!course) return NextResponse.json({ error: 'Course not found.' }, { status: 404 });

    const isHr = isHrLearningAdmin(guard.user.role);
    const hasEnrollment = course.enrollments && course.enrollments.length > 0;
    if (!isHr && course.status !== 'PUBLISHED' && !hasEnrollment) {
      return NextResponse.json({ error: 'Course is unavailable.' }, { status: 404 });
    }
    if (!isHr && !hasEnrollment && !isEmployeeEligibleForCourse(course, guard.user)) {
      return NextResponse.json({ error: 'Forbidden: you are not eligible for this course.' }, { status: 403 });
    }

    return NextResponse.json({
      course: sanitizeCourseForLearner(course, { includeAnswers: isHr }),
      enrollment: course.enrollments?.[0] || null,
    });
  } catch (err) {
    return handleLearningError(err);
  }
}
