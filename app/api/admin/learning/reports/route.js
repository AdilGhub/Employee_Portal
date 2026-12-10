import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { generateLearningReport } from '../../../../../lib/learningReportService.js';
import {
  guardLearningPortal,
  handleLearningError,
  LEARNING_ADMIN_ROLES,
} from '../../../../../lib/learningRouteHelpers.js';
import { getClientIp } from '../../../../../lib/security.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardLearningPortal(request, { roles: LEARNING_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format') || 'json';
    const res = await generateLearningReport(
      {
        actor: guard.user,
        reportType: searchParams.get('reportType') || 'COURSE_ENROLLMENT',
        courseId: searchParams.get('courseId') || null,
        category: searchParams.get('category') || null,
        department: searchParams.get('department') || null,
        designation: searchParams.get('designation') || null,
        status: searchParams.get('status') || null,
        mandatory: searchParams.get('mandatory') || null,
        page: Number(searchParams.get('page') || 1),
        pageSize: Number(searchParams.get('pageSize') || 25),
        format,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });

    if (format === 'csv') {
      try {
        await prisma.auditLog.create({
          data: {
            actorId: guard.user.id,
            action: 'LEARNING_REPORT_EXPORTED',
            module: 'learning',
            targetType: 'CourseEnrollment',
            metadata: { summary: `Exported learning CSV report (${searchParams.get('reportType') || 'COURSE_ENROLLMENT'})` },
            ipAddress: getClientIp(request),
          },
        });
      } catch {
        // non-blocking audit
      }
      return new NextResponse(res.csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${res.filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    return NextResponse.json(res);
  } catch (err) {
    return handleLearningError(err);
  }
}
