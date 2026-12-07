import { NextResponse } from 'next/server';
import { listEmployeeHolidays } from '../../../../lib/leaveCalendarService';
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
    const res = await listEmployeeHolidays(auth.user, { year });
    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ year: res.year, holidays: res.holidays });
  } catch (err) {
    console.error('Failed to load holidays:', err);
    return NextResponse.json({ error: 'Failed to load holidays.' }, { status: 500 });
  }
}
