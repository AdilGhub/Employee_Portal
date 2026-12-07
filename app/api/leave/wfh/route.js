import { NextResponse } from 'next/server';
import { REQUEST_STATUSES } from '../../../../lib/leaveRequestService';
import { readJsonBody } from '../../../../lib/leaveTypeService';
import {
  isValidRequestStatus,
  listEmployeeOwnWfhRequests,
  submitWfhRequest,
} from '../../../../lib/wfhService';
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

    const requests = await listEmployeeOwnWfhRequests({ employeeId: auth.user.id, status });
    return NextResponse.json({ requests });
  } catch (err) {
    console.error('Failed to list WFH requests:', err);
    return NextResponse.json({ error: 'Failed to load WFH requests.' }, { status: 500 });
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
    const res = await submitWfhRequest({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ wfhRequest: res.wfhRequest }, { status: 201 });
  } catch (err) {
    console.error('Failed to submit WFH request:', err);
    return NextResponse.json({ error: 'Failed to submit WFH request.' }, { status: 500 });
  }
}
