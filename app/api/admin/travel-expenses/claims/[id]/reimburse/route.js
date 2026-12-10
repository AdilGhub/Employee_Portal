import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../../../lib/leaveTypeService';
import {
  adjustPaidReimbursement,
  processReimbursement,
} from '../../../../../../../lib/expenseClaimService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../../lib/security';
import { requireRole } from '../../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return NextResponse.json({ error: 'Invalid expense claim ID.' }, { status: 400 });

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const res = await processReimbursement({
      claimId: id,
      actor: auth.user,
      action: parsed.data.action,
      paymentReference: parsed.data.paymentReference ?? null,
      paymentDateKey: parsed.data.paymentDateKey ?? null,
      paymentMethod: parsed.data.paymentMethod ?? null,
      comment: parsed.data.comment ?? null,
      ipAddress: getClientIp(request),
    });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ claim: res.claim });
  } catch (err) {
    console.error('Failed to process reimbursement:', err);
    return NextResponse.json({ error: 'Failed to process reimbursement.' }, { status: 500 });
  }
}

export async function POST(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return NextResponse.json({ error: 'Invalid expense claim ID.' }, { status: 400 });

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const res = await adjustPaidReimbursement({
      claimId: id,
      actor: auth.user,
      type: parsed.data.type,
      deltaPaise: parsed.data.deltaPaise,
      reason: parsed.data.reason,
      ipAddress: getClientIp(request),
    });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ adjustment: res.adjustment, claim: res.claim }, { status: 201 });
  } catch (err) {
    console.error('Failed to record post-payment adjustment:', err);
    return NextResponse.json({ error: 'Failed to record adjustment.' }, { status: 500 });
  }
}
