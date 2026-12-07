import { NextResponse } from 'next/server';
import { REQUEST_STATUSES } from '../../../../lib/leaveRequestService';
import { isValidRequestStatus, listTeamWfhRequests } from '../../../../lib/wfhService';
import { requireRole } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || null;
    if (status && !isValidRequestStatus(status)) {
      return NextResponse.json(
        { error: `Invalid status filter. Must be one of: ${REQUEST_STATUSES.join(', ')}.` },
        { status: 400 }
      );
    }

    const requests = await listTeamWfhRequests({ managerId: auth.user.id, status });
    return NextResponse.json({ requests });
  } catch (err) {
    console.error('Failed to list team WFH requests:', err);
    return NextResponse.json({ error: 'Failed to load team WFH requests.' }, { status: 500 });
  }
}
