import { NextResponse } from 'next/server';
import { adjustLeaveBalance } from '../../../../../../lib/leaveBalanceService';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../lib/security';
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

  const employeeId = String(parsed.data.employeeId || '').trim();
  const leaveTypeId = String(parsed.data.leaveTypeId || '').trim();

  if (!isValidObjectId(employeeId)) {
    return NextResponse.json({ error: 'Valid employeeId is required.' }, { status: 400 });
  }
  if (!isValidObjectId(leaveTypeId)) {
    return NextResponse.json({ error: 'Valid leaveTypeId is required.' }, { status: 400 });
  }

  try {
    const res = await adjustLeaveBalance({
      employeeId,
      leaveTypeId,
      year: parsed.data.year,
      deltaDays: parsed.data.deltaDays,
      reason: parsed.data.reason,
      actorId: auth.user.id,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json(
      { balance: res.balance, adjustment: res.adjustment },
      { status: 200 }
    );
  } catch (err) {
    console.error('Failed to adjust leave balance:', err);
    return NextResponse.json({ error: 'Failed to adjust leave balance.' }, { status: 500 });
  }
}
