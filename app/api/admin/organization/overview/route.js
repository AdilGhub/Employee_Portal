import { NextResponse } from 'next/server';
import { requireOrgAdmin, handleOrgError } from '../../../../../lib/orgRouteHelpers.js';
import { getOrgDashboardOverview } from '../../../../../lib/orgDirectoryService.js';

export async function GET(request) {
  const { errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const overview = await getOrgDashboardOverview();
    return NextResponse.json(overview);
  } catch (error) {
    return handleOrgError(error, 'Organization overview');
  }
}
