import { NextResponse } from 'next/server';
import { requireOrgUser, handleOrgError } from '../../../../../lib/orgRouteHelpers.js';
import { getEmployeeProfile } from '../../../../../lib/orgDirectoryService.js';

export async function GET(request, context) {
  const { user, errorResponse } = await requireOrgUser(request);
  if (errorResponse) return errorResponse;

  try {
    const params = await context.params;
    const profile = await getEmployeeProfile(user, params.id);
    return NextResponse.json({ profile });
  } catch (error) {
    return handleOrgError(error, 'Employee profile lookup');
  }
}
