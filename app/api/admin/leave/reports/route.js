import { NextResponse } from 'next/server';
import { generateLeaveReport } from '../../../../../lib/leaveReportService';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN', 'FINANCE_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { searchParams } = new URL(request.url);
  const reportType = searchParams.get('reportType') || 'BALANCE_REGISTER';
  const format = String(searchParams.get('format') || 'json').trim().toLowerCase();

  try {
    const res = await generateLeaveReport({
      actorRole: auth.user.role,
      reportType,
      year: searchParams.get('year'),
      startDateKey: searchParams.get('startDateKey'),
      endDateKey: searchParams.get('endDateKey'),
      department: searchParams.get('department'),
      employeeId: searchParams.get('employeeId'),
      page: searchParams.get('page'),
      pageSize: searchParams.get('pageSize'),
      forExport: format === 'csv',
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    if (format === 'csv') {
      const safeFilename = `${res.reportType.toLowerCase()}.csv`;
      return new NextResponse(res.csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${safeFilename}"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return NextResponse.json({
      reportType: res.reportType,
      columns: res.columns,
      rows: res.rows,
      pagination: res.pagination,
    });
  } catch (err) {
    console.error('Failed to generate leave report:', err);
    return NextResponse.json({ error: 'Failed to generate leave report.' }, { status: 500 });
  }
}
