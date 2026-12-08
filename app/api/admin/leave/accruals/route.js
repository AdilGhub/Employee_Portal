import { NextResponse } from 'next/server';
import { executeMonthlyAccrual, listMonthlyAccrualEntries } from '../../../../../lib/leaveAccrualService';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { searchParams } = new URL(request.url);
  const periodKey = searchParams.get('periodKey');
  const year = searchParams.get('year');

  try {
    const res = await listMonthlyAccrualEntries({ periodKey, year });
    return NextResponse.json({ entries: res.entries });
  } catch (err) {
    console.error('Failed to list monthly accrual entries:', err);
    return NextResponse.json({ error: 'Failed to list monthly accruals.' }, { status: 500 });
  }
}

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
    const res = await executeMonthlyAccrual({
      actorId: auth.user.id,
      year: parsed.data.year,
      month: parsed.data.month,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ result: res.result });
  } catch (err) {
    console.error('Failed to execute monthly accrual:', err);
    return NextResponse.json({ error: 'Failed to execute monthly accrual.' }, { status: 500 });
  }
}
