import { NextResponse } from 'next/server';
import {
  requireSdUser,
  checkSdCsrf,
  readSdJsonBody,
  handleSdError,
} from '../../../../lib/serviceDeskHelpers.js';
import { listMyTickets, createServiceTicket } from '../../../../lib/serviceDeskTicketService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const data = await listMyTickets(user, {
      department: searchParams.get('department') || '',
      status: searchParams.get('status') || '',
      priority: searchParams.get('priority') || '',
      q: searchParams.get('q') || '',
      sortBy: searchParams.get('sortBy') || 'updatedAt',
      sortOrder: searchParams.get('sortOrder') || 'desc',
      page: searchParams.get('page') || '1',
      pageSize: searchParams.get('pageSize') || '15',
    });
    return NextResponse.json(data);
  } catch (error) {
    return handleSdError(error, 'List my tickets');
  }
}

export async function POST(request) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  const { body, errorResponse: bodyError } = await readSdJsonBody(request);
  if (bodyError) return bodyError;

  try {
    const ticket = await createServiceTicket(user, body, request);
    return NextResponse.json({ ticket }, { status: 201 });
  } catch (error) {
    return handleSdError(error, 'Create ticket');
  }
}
