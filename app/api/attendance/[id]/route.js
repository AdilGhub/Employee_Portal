import { NextResponse } from 'next/server';
import { getAttendanceRecordDetail } from '../../../../lib/attendanceService';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const result = await getAttendanceRecordDetail({ recordId: id, viewer: auth.user });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ record: result.record }, { status: 200 });
  } catch (err) {
    console.error('Failed to load attendance record:', err);
    return NextResponse.json({ error: 'Failed to load attendance record.' }, { status: 500 });
  }
}
