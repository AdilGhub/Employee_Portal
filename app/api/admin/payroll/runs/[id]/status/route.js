import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../../../lib/leaveTypeService';
import { transitionPayrollRunStatus } from '../../../../../../../lib/payrollService';
import { getClientIp, verifyCsrf } from '../../../../../../../lib/security';
import { requireRole } from '../../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const result = await transitionPayrollRunStatus({
      runId: id,
      actorId: auth.user.id,
      targetStatus: parsed.data?.status,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ payrollRun: result.payrollRun }, { status: 200 });
  } catch (err) {
    console.error('Failed to transition payroll run:', err);
    return NextResponse.json({ error: 'Failed to update payroll run status.' }, { status: 500 });
  }
}
