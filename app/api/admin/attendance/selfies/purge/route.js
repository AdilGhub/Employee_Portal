import { NextResponse } from 'next/server';
import { purgeExpiredSelfies } from '../../../../../../lib/attendanceAdminService';
import { getClientIp, verifyCsrf } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const result = await purgeExpiredSelfies({
      actorId: auth.user.id,
      ipAddress: getClientIp(request),
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error('Failed to purge expired selfies:', err);
    return NextResponse.json({ error: 'Failed to purge expired selfies.' }, { status: 500 });
  }
}
