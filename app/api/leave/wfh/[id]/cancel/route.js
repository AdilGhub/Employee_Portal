import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { requestWfhCancellation } from '../../../../../../lib/wfhService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../lib/security';
import { requireAuth } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid WFH request ID.' }, { status: 400 });
  }

  let comment = null;
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    comment = parsed.data.comment ?? parsed.data.reason ?? null;
  }

  try {
    const res = await requestWfhCancellation({
      requestId: id,
      actorId: auth.user.id,
      actorRole: auth.user.role,
      comment,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ wfhRequest: res.wfhRequest });
  } catch (err) {
    console.error('Failed to request WFH cancellation:', err);
    return NextResponse.json({ error: 'Failed to request WFH cancellation.' }, { status: 500 });
  }
}
