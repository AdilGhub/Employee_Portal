import { NextResponse } from 'next/server';
import {
  requireSdDepartmentAdmin,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../../../lib/serviceDeskHelpers.js';
import { changeTicketPriority } from '../../../../../../../lib/serviceDeskTicketService.js';

export async function PATCH(request, context) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdDepartmentAdmin(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const params = await context.params;
    const ticket = await changeTicketPriority(user, params.id, body, request);
    return NextResponse.json({ ticket });
  } catch (error) {
    return handleSdError(error, 'Change ticket priority');
  }
}
