import { NextResponse } from 'next/server';
import { getEmployeeOwnBalances } from '../../../../lib/leaveBalanceService';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const year = searchParams.get('year');
    const result = await getEmployeeOwnBalances(auth.user, { year });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ year: result.year, balances: result.balances });
  } catch (err) {
    console.error('Failed to load employee leave balances:', err);
    return NextResponse.json({ error: 'Failed to load leave balances.' }, { status: 500 });
  }
}
