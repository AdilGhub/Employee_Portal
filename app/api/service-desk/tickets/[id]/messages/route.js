import { NextResponse } from 'next/server';
import {
  requireSdUser,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../../lib/serviceDeskHelpers.js';
import { addTicketMessage } from '../../../../../../lib/serviceDeskTicketService.js';

export async function POST(request, context) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const params = await context.params;
    const message = await addTicketMessage(user, params.id, body, request);
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    return handleSdError(error, 'Add ticket message');
  }
}
