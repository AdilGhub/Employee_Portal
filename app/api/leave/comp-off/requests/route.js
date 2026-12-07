import { NextResponse } from 'next/server';
import {
  COMP_OFF_STATUSES,
  isValidCompOffStatus,
  listEmployeeCompOffRequests,
} from '../../../../../lib/compOffService';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status') || null;
    if (status && !isValidCompOffStatus(status)) {
      return NextResponse.json(
        { error: `Invalid status filter. Must be one of: ${COMP_OFF_STATUSES.join(', ')}.` },
        { status: 400 }
      );
    }

    const requests = await listEmployeeCompOffRequests({ employeeId: auth.user.id, status });
    return NextResponse.json({ requests });
  } catch (err) {
    console.error('Failed to list Comp-Off requests:', err);
    return NextResponse.json({ error: 'Failed to load Comp-Off requests.' }, { status: 500 });
  }
}
