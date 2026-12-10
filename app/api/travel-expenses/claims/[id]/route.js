import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import {
  createOrUpdateExpenseClaim,
  getExpenseClaimDetails,
} from '../../../../../lib/expenseClaimService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../lib/security';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return NextResponse.json({ error: 'Invalid expense claim ID.' }, { status: 400 });

  try {
    const res = await getExpenseClaimDetails({ claimId: id, actor: auth.user });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ claim: res.claim, history: res.history });
  } catch (err) {
    console.error('Failed to get expense claim:', err);
    return NextResponse.json({ error: 'Failed to load expense claim.' }, { status: 500 });
  }
}

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidObjectId(id)) return NextResponse.json({ error: 'Invalid expense claim ID.' }, { status: 400 });

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const res = await createOrUpdateExpenseClaim({
      claimId: id,
      actorId: auth.user.id,
      body: parsed.data,
      submit: Boolean(parsed.data.submit),
      ipAddress: getClientIp(request),
    });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ claim: res.claim });
  } catch (err) {
    console.error('Failed to update expense claim:', err);
    return NextResponse.json({ error: 'Failed to update expense claim.' }, { status: 500 });
  }
}
