import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import { upsertEmployeeFinancialProfile } from '../../../../../lib/payrollService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const result = await upsertEmployeeFinancialProfile({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ profile: result.profile }, { status: 200 });
  } catch (err) {
    console.error('Failed to update financial profile:', err);
    return NextResponse.json({ error: 'Failed to update financial profile.' }, { status: 500 });
  }
}
