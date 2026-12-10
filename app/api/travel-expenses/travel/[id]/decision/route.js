import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { decideTravelRequisition } from '../../../../../../lib/travelRequisitionService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['MANAGER', 'FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return NextResponse.json({ error: 'Invalid travel requisition ID.' }, { status: 400 });

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const res = await decideTravelRequisition({
      requisitionId: id,
      actor: auth.user,
      decision: parsed.data.decision,
      comment: parsed.data.comment ?? null,
      ipAddress: getClientIp(request),
    });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ requisition: res.requisition });
  } catch (err) {
    console.error('Failed to decide travel requisition:', err);
    return NextResponse.json({ error: 'Failed to process travel decision.' }, { status: 500 });
  }
}
