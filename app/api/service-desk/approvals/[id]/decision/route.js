import { NextResponse } from 'next/server';
import {
  requireSdUser,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../../lib/serviceDeskHelpers.js';
import { decideTicketApproval } from '../../../../../../lib/serviceDeskTicketService.js';

export async function POST(request, context) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const params = await context.params;
    const approval = await decideTicketApproval(user, params.id, body, request);
    return NextResponse.json({ approval });
  } catch (error) {
    return handleSdError(error, 'Decide ticket approval');
  }
}
