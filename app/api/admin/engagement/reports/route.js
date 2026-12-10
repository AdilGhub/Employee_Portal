import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { getClientIp } from '../../../../../lib/security.js';
import { generateEngagementReport } from '../../../../../lib/engagementReportService.js';
import {
  ENGAGEMENT_ADMIN_ROLES,
  guardEngagementPortal,
  handleEngagementError,
} from '../../../../../lib/engagementRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardEngagementPortal(request, { roles: ENGAGEMENT_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format') || 'json';
    const res = await generateEngagementReport(
      {
        actor: guard.user,
        reportType: searchParams.get('reportType') || 'RECOGNITION_SUMMARY',
        department: searchParams.get('department') || null,
        page: Number(searchParams.get('page') || 1),
        pageSize: Number(searchParams.get('pageSize') || 25),
        format,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });

    if (format === 'csv') {
      await prisma.auditLog.create({
        data: {
          actorId: guard.user.id,
          action: 'ENGAGEMENT_REPORT_EXPORTED',
          module: 'engagement',
          targetType: 'EngagementReport',
          targetId: null,
          metadata: {
            reportType: searchParams.get('reportType') || 'RECOGNITION_SUMMARY',
            department: searchParams.get('department') || null,
          },
          ipAddress: getClientIp(request),
        },
      });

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
    return handleEngagementError(err);
  }
}
