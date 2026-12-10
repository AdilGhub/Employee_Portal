import { NextResponse } from 'next/server';
import { requireSdDepartmentAdmin, handleSdError } from '../../../../../lib/serviceDeskHelpers.js';
import { getServiceDeskDashboard } from '../../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const department = searchParams.get('department') || null;
    const overview = await getServiceDeskDashboard(user, department);
    return NextResponse.json(overview);
  } catch (error) {
    return handleSdError(error, 'Service Desk overview');
  }
}
