import { NextResponse } from 'next/server';
import { REQUEST_STATUSES } from '../../../../../lib/leaveRequestService';
import { isValidRequestStatus, listAdminWfhRequests } from '../../../../../lib/wfhService';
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

    if (status && !isValidRequestStatus(status)) {
      return NextResponse.json(
        { error: `Invalid status filter. Must be one of: ${REQUEST_STATUSES.join(', ')}.` },
        { status: 400 }
      );
    }
    if (employeeId && !isValidObjectId(employeeId)) {
      return NextResponse.json({ error: 'Invalid employeeId.' }, { status: 400 });
    }

    const requests = await listAdminWfhRequests({ status, employeeId });
    return NextResponse.json({ requests });
  } catch (err) {
    console.error('Failed to list admin WFH requests:', err);
    return NextResponse.json({ error: 'Failed to load WFH requests.' }, { status: 500 });
  }
}
