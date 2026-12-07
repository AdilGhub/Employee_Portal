import { NextResponse } from 'next/server';
import { isValidRequestStatus, listEmployeeOwnRequests, REQUEST_STATUSES, submitLeaveRequest } from '../../../../lib/leaveRequestService';
import { readJsonBody } from '../../../../lib/leaveTypeService';
import { getClientIp, verifyCsrf } from '../../../../lib/security';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || null;
    if (status && !isValidRequestStatus(status)) {
      return NextResponse.json(
        { error: `Invalid status filter. Must be one of: ${REQUEST_STATUSES.join(', ')}.` },
        { status: 400 }
      );
    }
    const requests = await listEmployeeOwnRequests({ employeeId: auth.user.id, status });
    return NextResponse.json({ requests });
  } catch (err) {
    console.error('Failed to list employee leave requests:', err);
    return NextResponse.json({ error: 'Failed to load leave requests.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const result = await submitLeaveRequest({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ leaveRequest: result.leaveRequest }, { status: 201 });
  } catch (err) {
    console.error('Failed to submit leave request:', err);
    return NextResponse.json({ error: 'Failed to submit leave request.' }, { status: 500 });
  }
}
