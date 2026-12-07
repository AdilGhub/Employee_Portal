import { NextResponse } from 'next/server';
import { listAdminBalances } from '../../../../../lib/leaveBalanceService';
import { isValidObjectId } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const employeeId = searchParams.get('employeeId');
    const leaveTypeId = searchParams.get('leaveTypeId');
    const year = searchParams.get('year');

    if (employeeId && !isValidObjectId(employeeId)) {
      return NextResponse.json({ error: 'Invalid employeeId.' }, { status: 400 });
    }
    if (leaveTypeId && !isValidObjectId(leaveTypeId)) {
      return NextResponse.json({ error: 'Invalid leaveTypeId.' }, { status: 400 });
    }

    const result = await listAdminBalances({ employeeId, leaveTypeId, year });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ year: result.year, balances: result.balances });
  } catch (err) {
    console.error('Failed to load admin leave balances:', err);
    return NextResponse.json({ error: 'Failed to load leave balances.' }, { status: 500 });
  }
}
