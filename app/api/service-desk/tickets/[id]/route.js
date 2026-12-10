import { NextResponse } from 'next/server';
import {
  requireSdUser,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../lib/serviceDeskHelpers.js';
import {
  getAuthorizedTicketDetail,
  transitionTicketStatus,
} from '../../../../../lib/serviceDeskTicketService.js';

export async function GET(request, context) {
  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  try {
    const params = await context.params;
    const ticket = await getAuthorizedTicketDetail(user, params.id);
    return NextResponse.json({ ticket });
  } catch (error) {
    return handleSdError(error, 'Get ticket detail');
  }
}

export async function PATCH(request, context) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const params = await context.params;
    const ticket = await transitionTicketStatus(user, params.id, body, request);
    return NextResponse.json({ ticket });
  } catch (error) {
    return handleSdError(error, 'Update ticket status');
  }
}
