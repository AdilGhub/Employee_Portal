import { NextResponse } from 'next/server';
import { getLeaveRequestDetails } from '../../../../../lib/leaveRequestService';
import { isValidObjectId } from '../../../../../lib/security';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid leave request ID.' }, { status: 400 });
  }

  try {
    const res = await getLeaveRequestDetails({ requestId: id, actor: auth.user });
    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ leaveRequest: res.leaveRequest, history: res.history });
  } catch (err) {
    console.error('Failed to fetch leave request details:', err);
    return NextResponse.json({ error: 'Failed to load leave request details.' }, { status: 500 });
  }
}
