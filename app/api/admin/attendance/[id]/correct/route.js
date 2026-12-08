import { NextResponse } from 'next/server';
import { correctAttendanceRecord } from '../../../../../../lib/attendanceAdminService';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { getClientIp, verifyCsrf } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const result = await correctAttendanceRecord({
      recordId: id,
      actorId: auth.user.id,
      actorRole: auth.user.role,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ record: result.record }, { status: 200 });
  } catch (err) {
    if (err.message === 'CONFLICT') {
      return NextResponse.json({ error: 'Concurrent modification detected.' }, { status: 409 });
    }
    console.error('Failed to correct attendance record:', err);
    return NextResponse.json({ error: 'Failed to correct attendance record.' }, { status: 500 });
  }
}
