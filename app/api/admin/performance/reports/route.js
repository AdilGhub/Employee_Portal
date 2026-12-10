import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { generatePerformanceReport } from '../../../../../lib/performanceReportService.js';
import { guardPerfPortal, handlePerfError, PERF_ADMIN_ROLES } from '../../../../../lib/performanceRouteHelpers.js';
import { getClientIp } from '../../../../../lib/security.js';

export async function GET(request) {
  const guard = await guardPerfPortal(request, { roles: PERF_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const reportType = searchParams.get('reportType') || 'CYCLE_COMPLETION';
    const cycleId = searchParams.get('cycleId') || null;
    const department = searchParams.get('department') || null;
    const page = Number(searchParams.get('page') || 1);
    const pageSize = Number(searchParams.get('pageSize') || 25);
    const format = searchParams.get('format') || 'json';

    const res = await generatePerformanceReport(
      {
        actor: guard.user,
        reportType,
        cycleId,
        department,
        page,
        pageSize,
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
            action: 'PERFORMANCE_REPORT_EXPORTED',
            module: 'performance',
            targetType: 'PerformanceCycle',
            metadata: { summary: `Exported performance CSV report (${reportType})` },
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
    return handlePerfError(err);
  }
}
