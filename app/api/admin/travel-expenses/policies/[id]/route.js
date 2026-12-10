import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { toggleExpensePolicyActive } from '../../../../../../lib/travelExpensePolicyService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return NextResponse.json({ error: 'Invalid policy ID.' }, { status: 400 });

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const res = await toggleExpensePolicyActive({
      id,
      actorId: auth.user.id,
      isActive: Boolean(parsed.data.isActive),
      ipAddress: getClientIp(request),
    });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ policy: res.policy });
  } catch (err) {
    console.error('Failed to update expense policy:', err);
    return NextResponse.json({ error: 'Failed to update expense policy.' }, { status: 500 });
  }
}
