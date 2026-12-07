import { NextResponse } from 'next/server';
import { listAdminCompOffCredits } from '../../../../../../lib/compOffService';
import { isValidObjectId } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

const CREDIT_STATUSES = ['ACTIVE', 'CONSUMED', 'EXPIRED'];

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const employeeId = searchParams.get('employeeId') || null;
    const status = searchParams.get('status') || null;

    if (employeeId && !isValidObjectId(employeeId)) {
      return NextResponse.json({ error: 'Invalid employeeId.' }, { status: 400 });
    }
    if (status && !CREDIT_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: `Invalid credit status. Must be one of: ${CREDIT_STATUSES.join(', ')}.` },
        { status: 400 }
      );
    }

    const credits = await listAdminCompOffCredits({ employeeId, status });
    return NextResponse.json({ credits });
  } catch (err) {
    console.error('Failed to list admin Comp-Off credits:', err);
    return NextResponse.json({ error: 'Failed to load Comp-Off credits.' }, { status: 500 });
  }
}
