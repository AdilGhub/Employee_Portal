import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { decideWfhRequest } from '../../../../../../lib/wfhService';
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
    return NextResponse.json({ error: 'Invalid WFH request ID.' }, { status: 400 });
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const res = await decideWfhRequest({
      requestId: id,
      actor: auth.user,
      decision: parsed.data.decision,
      comment: parsed.data.comment ?? null,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ wfhRequest: res.wfhRequest });
  } catch (err) {
    console.error('Failed to decide WFH request:', err);
    return NextResponse.json({ error: 'Failed to process WFH decision.' }, { status: 500 });
  }
}
