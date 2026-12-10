import { NextResponse } from 'next/server';
import { requireOrgUser, handleOrgError } from '../../../../lib/orgRouteHelpers.js';
import { listEmployeeDirectory } from '../../../../lib/orgDirectoryService.js';
import {
  listDepartments,
  listTeams,
  listDesignations,
  listJobGrades,
  listOfficeLocations,
} from '../../../../lib/orgStructureService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireOrgUser(request);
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
      managerId: searchParams.get('managerId') || '',
      employmentType: searchParams.get('employmentType') || '',
      employmentStatus: searchParams.get('employmentStatus') || '',
      includeInactive: searchParams.get('includeInactive') || '',
      sortBy: searchParams.get('sortBy') || 'name',
      sortOrder: searchParams.get('sortOrder') || 'asc',
      page: searchParams.get('page') || '1',
      pageSize: searchParams.get('pageSize') || '20',
    };

    const includeFilters = searchParams.get('includeFilters') === 'true';
    const directory = await listEmployeeDirectory(user, query);

    if (!includeFilters) {
      return NextResponse.json(directory);
    }

    const [departments, teams, designations, grades, locations] = await Promise.all([
      listDepartments({ includeArchived: false }),
      listTeams({ includeArchived: false }),
      listDesignations({ includeArchived: false }),
      listJobGrades({ includeArchived: false }),
      listOfficeLocations({ includeArchived: false }),
    ]);

    return NextResponse.json({
      ...directory,
      filters: { departments, teams, designations, grades, locations },
    });
  } catch (error) {
    return handleOrgError(error, 'Directory lookup');
  }
}
