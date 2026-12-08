import { NextResponse } from 'next/server';
import { getAttendanceDashboardState } from '../../../../lib/attendanceService';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const result = await getAttendanceDashboardState({ employeeId: auth.user.id });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ dashboard: result.dashboard }, { status: 200 });
  } catch (err) {
    console.error('Failed to load attendance dashboard:', err);
    return NextResponse.json({ error: 'Failed to load attendance dashboard.' }, { status: 500 });
  }
}
