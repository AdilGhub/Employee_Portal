import { NextResponse } from 'next/server';
import {
  requireSdUser,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../../../lib/serviceDeskHelpers.js';
import { submitTicketFeedback } from '../../../../../../lib/serviceDeskTicketService.js';

export async function POST(request, context) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const params = await context.params;
    const feedback = await submitTicketFeedback(user, params.id, body, request);
    return NextResponse.json({ feedback }, { status: 201 });
  } catch (error) {
    return handleSdError(error, 'Submit ticket feedback');
  }
}
