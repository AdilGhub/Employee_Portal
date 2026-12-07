import { NextResponse } from 'next/server';
import {
  getEmployeeCompOffCredits,
  listEmployeeCompOffRequests,
  submitCompOffRequest,
} from '../../../../lib/compOffService';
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
    const [{ credits, summary }, requests] = await Promise.all([
      getEmployeeCompOffCredits(auth.user.id),
      listEmployeeCompOffRequests({ employeeId: auth.user.id }),
    ]);
    return NextResponse.json({ summary, credits, requests });
  } catch (err) {
    console.error('Failed to load Comp-Off overview:', err);
    return NextResponse.json({ error: 'Failed to load Comp-Off data.' }, { status: 500 });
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
    const res = await submitCompOffRequest({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ compOffRequest: res.compOffRequest }, { status: 201 });
  } catch (err) {
    console.error('Failed to submit Comp-Off request:', err);
    return NextResponse.json({ error: 'Failed to submit Comp-Off request.' }, { status: 500 });
  }
}
