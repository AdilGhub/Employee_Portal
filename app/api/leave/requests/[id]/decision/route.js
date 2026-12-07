import { NextResponse } from 'next/server';
import { decideLeaveRequest } from '../../../../../../lib/leaveRequestService';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid leave request ID.' }, { status: 400 });
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const res = await decideLeaveRequest({
      requestId: id,
      actor: auth.user,
      decision: parsed.data.decision,
      comment: parsed.data.comment ?? null,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ leaveRequest: res.leaveRequest });
  } catch (err) {
    console.error('Failed to decide leave request:', err);
    return NextResponse.json({ error: 'Failed to process leave decision.' }, { status: 500 });
  }
}
