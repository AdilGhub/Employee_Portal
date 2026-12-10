import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma';
import { generateAttendanceReport } from '../../../../../lib/attendanceAdminService';
import { getClientIp } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const startDateKey = searchParams.get('startDateKey');
    const endDateKey = searchParams.get('endDateKey');
    const department = searchParams.get('department');
    const workLocation = searchParams.get('workLocation');
    const reportType = searchParams.get('reportType');
    const page = searchParams.get('page') || '1';
    const pageSize = searchParams.get('pageSize') || '500';
    const format = (searchParams.get('format') || 'json').toLowerCase();

    const report = await generateAttendanceReport({
      startDateKey,
      endDateKey,
      department,
      workLocation,
      reportType,
      page,
      pageSize,
      format,
    });

    if (report.format === 'csv') {
      try {
        await prisma.auditLog.create({
          data: {
            actorId: auth.user.id,
            action: 'ATTENDANCE_REPORT_EXPORTED',
            module: 'attendance',
            targetType: 'AttendanceRecord',
            metadata: { summary: `Exported attendance CSV (${report.summary?.totalRecords ?? 0} records)` },
            ipAddress: getClientIp(request),
          },
        });
      } catch {
        // non-blocking audit
      }
      return new NextResponse(report.csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="attendance-report.csv"',
          'Cache-Control': 'private, no-store',
        },
      });
    }

    return NextResponse.json(report, { status: 200 });
  } catch (err) {
    console.error('Failed to generate attendance report:', err);
    return NextResponse.json({ error: 'Failed to generate attendance report.' }, { status: 500 });
  }
}
