import { NextResponse } from 'next/server';
import { withdrawCompOffRequest } from '../../../../../../lib/compOffService';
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
    return NextResponse.json({ error: 'Invalid Comp-Off request ID.' }, { status: 400 });
  }

  try {
    const res = await withdrawCompOffRequest({
      requestId: id,
      actorId: auth.user.id,
      actorRole: auth.user.role,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ compOffRequest: res.compOffRequest });
  } catch (err) {
    console.error('Failed to withdraw Comp-Off request:', err);
    return NextResponse.json({ error: 'Failed to withdraw Comp-Off request.' }, { status: 500 });
  }
}
