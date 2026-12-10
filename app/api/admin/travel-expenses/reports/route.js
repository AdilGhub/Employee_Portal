import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma';
import { generateTravelExpenseReport } from '../../../../../lib/travelExpenseReportService';
import { getClientIp } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const reportType = searchParams.get('reportType') || 'TRAVEL_BY_STATUS';
  const format = String(searchParams.get('format') || 'json').trim().toLowerCase();

  try {
    const res = await generateTravelExpenseReport({
      actorRole: auth.user.role,
      reportType,
      year: searchParams.get('year'),
      startDateKey: searchParams.get('startDateKey'),
      endDateKey: searchParams.get('endDateKey'),
      department: searchParams.get('department'),
      page: searchParams.get('page'),
      pageSize: searchParams.get('pageSize'),
      forExport: format === 'csv',
    });

    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });

    if (format === 'csv') {
      try {
        await prisma.auditLog.create({
          data: {
            actorId: auth.user.id,
            action: 'TRAVEL_EXPENSE_REPORT_EXPORTED',
            module: 'travel_expenses',
            targetType: 'ExpenseClaim',
            metadata: { summary: `Exported travel & expense CSV (${res.reportType})` },
            ipAddress: getClientIp(request),
          },
        });
      } catch {
        // non-blocking audit
      }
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
    console.error('Failed to generate travel-expense report:', err);
    return NextResponse.json({ error: 'Failed to generate report.' }, { status: 500 });
  }
}
