import { NextResponse } from 'next/server';
import { listAdminAttendanceRecords } from '../../../../lib/attendanceAdminService';
import { requireRole } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const result = await listAdminAttendanceRecords({
      startDateKey: searchParams.get('startDateKey'),
      endDateKey: searchParams.get('endDateKey'),
      employeeId: searchParams.get('employeeId'),
      department: searchParams.get('department'),
      status: searchParams.get('status'),
      geoStatus: searchParams.get('geoStatus'),
      page: searchParams.get('page'),
      pageSize: searchParams.get('pageSize'),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error('Failed to list admin attendance records:', err);
    return NextResponse.json({ error: 'Failed to load attendance records.' }, { status: 500 });
  }
}
