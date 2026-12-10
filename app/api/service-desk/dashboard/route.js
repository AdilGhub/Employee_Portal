import { NextResponse } from 'next/server';
import { requireSdUser, handleSdError } from '../../../../lib/serviceDeskHelpers.js';
import { getEmployeeServiceDeskDashboard } from '../../../../lib/serviceDeskTicketService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  try {
    const dashboard = await getEmployeeServiceDeskDashboard(user);
    return NextResponse.json(dashboard);
  } catch (error) {
    return handleSdError(error, 'Service Desk dashboard');
  }
}
