import { NextResponse } from 'next/server';
import { decideRegularizationRequest } from '../../../../../../lib/attendanceService';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { getClientIp, verifyCsrf } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const body = parsed.data && typeof parsed.data === 'object' ? parsed.data : {};
    const result = await decideRegularizationRequest({
      regularizationId: id,
      actorId: auth.user.id,
      actorRole: auth.user.role,
      action: body.action,
      comment: body.comment,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ regularization: result.regularization }, { status: 200 });
  } catch (err) {
    console.error('Failed to decide regularization:', err);
    return NextResponse.json({ error: 'Failed to decide regularization.' }, { status: 500 });
  }
}
