import { NextResponse } from 'next/server';
import { grantCompOffAttendanceException } from '../../../../../../lib/compOffService';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { getClientIp, verifyCsrf } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const res = await grantCompOffAttendanceException({
      actorId: auth.user.id,
      actorRole: auth.user.role,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ compOffRequest: res.compOffRequest }, { status: 201 });
  } catch (err) {
    console.error('Failed to create Comp-Off attendance exception:', err);
    return NextResponse.json({ error: 'Failed to create Comp-Off attendance exception.' }, { status: 500 });
  }
}
