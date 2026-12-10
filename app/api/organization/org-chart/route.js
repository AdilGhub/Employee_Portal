import { NextResponse } from 'next/server';
import { requireOrgUser, handleOrgError } from '../../../../lib/orgRouteHelpers.js';
import { getOrgChart } from '../../../../lib/orgDirectoryService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireOrgUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const chart = await getOrgChart(user, {
      mode: searchParams.get('mode') || 'REPORTING',
      focusDepartmentId: searchParams.get('focusDepartmentId') || '',
      focusManagerId: searchParams.get('focusManagerId') || '',
      maxDepth: searchParams.get('maxDepth') || '',
      search: searchParams.get('search') || '',
    });
    return NextResponse.json(chart);
  } catch (error) {
    return handleOrgError(error, 'Organization chart lookup');
  }
}
