import { NextResponse } from 'next/server';
import { requireOrgAdmin, handleOrgError } from '../../../../../../lib/orgRouteHelpers.js';
import { exportDirectoryCsv } from '../../../../../../lib/orgDirectoryService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const query = {
      q: searchParams.get('q') || '',
      departmentId: searchParams.get('departmentId') || '',
      teamId: searchParams.get('teamId') || '',
      designationId: searchParams.get('designationId') || '',
      jobGradeId: searchParams.get('jobGradeId') || '',
      officeLocationId: searchParams.get('officeLocationId') || '',
      employmentType: searchParams.get('employmentType') || '',
      employmentStatus: searchParams.get('employmentStatus') || '',
      includeInactive: searchParams.get('includeInactive') || '',
    };

    const { csv } = await exportDirectoryCsv(user, query, request);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="organization-directory.csv"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    return handleOrgError(error, 'Export directory CSV');
  }
}
