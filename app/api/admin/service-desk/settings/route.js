import { NextResponse } from 'next/server';
import {
  requireSdDepartmentAdmin,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../lib/serviceDeskHelpers.js';
import { getServiceDeskSettings } from '../../../../../lib/serviceDeskTicketService.js';
import { updateServiceDeskSettings } from '../../../../../lib/serviceDeskAdminService.js';

export async function GET(request) {
  const { errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const settings = await getServiceDeskSettings();
    return NextResponse.json({ settings });
  } catch (error) {
    return handleSdError(error, 'Get Service Desk settings');
  }
}

export async function PATCH(request) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const settings = await updateServiceDeskSettings(user, body, request);
    return NextResponse.json({ settings });
  } catch (error) {
    return handleSdError(error, 'Update Service Desk settings');
  }
}
