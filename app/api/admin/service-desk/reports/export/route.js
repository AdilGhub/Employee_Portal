import { NextResponse } from 'next/server';
import { requireSdDepartmentAdmin, handleSdError } from '../../../../../../lib/serviceDeskHelpers.js';
import { exportServiceDeskReportCsv } from '../../../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const { csv } = await exportServiceDeskReportCsv(
      user,
      { department: searchParams.get('department') || '' },
      request
    );
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="service-desk-report.csv"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleSdError(error, 'Export Service Desk report');
  }
}
