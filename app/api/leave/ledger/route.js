import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/session.js';
import { getUnifiedLeaveLedger, LeaveEnhancementError } from '../../../../lib/leaveDelegationService.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const ledger = await getUnifiedLeaveLedger(
      user,
      searchParams.get('employeeId') || null,
      searchParams.get('year') || null
    );
    return NextResponse.json(ledger);
  } catch (err) {
    if (err instanceof LeaveEnhancementError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to load leave ledger.' }, { status: 500 });
  }
}
