import { NextResponse } from 'next/server';
import { isValidRequestStatus, listAdminLeaveRequests, REQUEST_STATUSES } from '../../../../../lib/leaveRequestService';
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
    const status = searchParams.get('status') || null;
    const employeeId = searchParams.get('employeeId') || null;
    const leaveTypeId = searchParams.get('leaveTypeId') || null;

    if (status && !isValidRequestStatus(status)) {
      return NextResponse.json(
        { error: `Invalid status filter. Must be one of: ${REQUEST_STATUSES.join(', ')}.` },
        { status: 400 }
      );
    }

    if (employeeId && !isValidObjectId(employeeId)) {
      return NextResponse.json({ error: 'Invalid employeeId.' }, { status: 400 });
    }
    if (leaveTypeId && !isValidObjectId(leaveTypeId)) {
      return NextResponse.json({ error: 'Invalid leaveTypeId.' }, { status: 400 });
    }

    const requests = await listAdminLeaveRequests({ status, employeeId, leaveTypeId });
    return NextResponse.json({ requests });
  } catch (err) {
    console.error('Failed to list admin leave requests:', err);
    return NextResponse.json({ error: 'Failed to load leave requests.' }, { status: 500 });
  }
}
