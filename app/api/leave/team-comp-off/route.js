import { NextResponse } from 'next/server';
import {
  COMP_OFF_STATUSES,
  isValidCompOffStatus,
  listTeamCompOffRequests,
} from '../../../../lib/compOffService';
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
    if (status && !isValidCompOffStatus(status)) {
      return NextResponse.json(
        { error: `Invalid status filter. Must be one of: ${COMP_OFF_STATUSES.join(', ')}.` },
        { status: 400 }
      );
    }

    const requests = await listTeamCompOffRequests({ managerId: auth.user.id, status });
    return NextResponse.json({ requests });
  } catch (err) {
    console.error('Failed to list team Comp-Off requests:', err);
    return NextResponse.json({ error: 'Failed to load team Comp-Off requests.' }, { status: 500 });
  }
}
