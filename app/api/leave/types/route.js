import { NextResponse } from 'next/server';
import { listEligibleLeaveTypesForEmployee } from '../../../../lib/leaveTypeService';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const leaveTypes = await listEligibleLeaveTypesForEmployee(auth.user);
    return NextResponse.json({ leaveTypes });
  } catch (err) {
    console.error('Failed to list eligible leave types:', err);
    return NextResponse.json({ error: 'Failed to load eligible leave types.' }, { status: 500 });
  }
}
