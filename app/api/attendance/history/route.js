import { NextResponse } from 'next/server';
import { listEmployeeAttendance } from '../../../../lib/attendanceService';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const startDateKey = searchParams.get('startDateKey');
    const endDateKey = searchParams.get('endDateKey');
    const page = searchParams.get('page');
    const pageSize = searchParams.get('pageSize');

    const result = await listEmployeeAttendance({
      employeeId: auth.user.id,
      startDateKey,
      endDateKey,
      page,
      pageSize,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error('Failed to load attendance history:', err);
    return NextResponse.json({ error: 'Failed to load attendance history.' }, { status: 500 });
  }
}
