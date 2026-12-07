import { NextResponse } from 'next/server';
import { initializeAnnualBalances } from '../../../../../../lib/leaveBalanceService';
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

  const employeeId = parsed.data.employeeId ? String(parsed.data.employeeId).trim() : null;
  const leaveTypeId = parsed.data.leaveTypeId ? String(parsed.data.leaveTypeId).trim() : null;

  if (employeeId && !isValidObjectId(employeeId)) {
    return NextResponse.json({ error: 'Invalid employeeId.' }, { status: 400 });
  }
  if (leaveTypeId && !isValidObjectId(leaveTypeId)) {
    return NextResponse.json({ error: 'Invalid leaveTypeId.' }, { status: 400 });
  }

  try {
    const res = await initializeAnnualBalances({
      year: parsed.data.year,
      employeeId,
      leaveTypeId,
      actorId: auth.user.id,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json(res.result, { status: 200 });
  } catch (err) {
    console.error('Failed to initialize leave balances:', err);
    return NextResponse.json({ error: 'Failed to initialize leave balances.' }, { status: 500 });
  }
}
