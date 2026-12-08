import { NextResponse } from 'next/server';
import { generateAttendanceReport } from '../../../../../lib/attendanceAdminService';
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
    const format = (searchParams.get('format') || 'json').toLowerCase();

    const report = await generateAttendanceReport({
      startDateKey,
      endDateKey,
      department,
      format,
    });

    if (report.format === 'csv') {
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
