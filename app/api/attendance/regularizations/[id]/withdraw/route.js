import { NextResponse } from 'next/server';
import { withdrawRegularizationRequest } from '../../../../../../lib/attendanceService';
import { getClientIp, verifyCsrf } from '../../../../../../lib/security';
import { requireAuth } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const result = await withdrawRegularizationRequest({
      regularizationId: id,
      employeeId: auth.user.id,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ regularization: result.regularization }, { status: 200 });
  } catch (err) {
    console.error('Failed to withdraw regularization:', err);
    return NextResponse.json({ error: 'Failed to withdraw regularization.' }, { status: 500 });
  }
}
