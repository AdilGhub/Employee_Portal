import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../lib/leaveTypeService';
import {
  createOrUpdateExpenseClaim,
  listEmployeeExpenseClaims,
  listManagerTeamExpenseClaims,
} from '../../../../lib/expenseClaimService';
import { getClientIp, verifyCsrf } from '../../../../lib/security';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const scope = searchParams.get('scope');
  const status = searchParams.get('status');

  try {
    if (scope === 'team') {
      if (!['MANAGER', 'SUPER_ADMIN'].includes(auth.user.role)) {
        return NextResponse.json({ error: 'Manager access required for team expense queue.' }, { status: 403 });
      }
      const res = await listManagerTeamExpenseClaims({ managerId: auth.user.id });
      return NextResponse.json({ claims: res.claims });
    }

    const res = await listEmployeeExpenseClaims({ employeeId: auth.user.id, status });
    return NextResponse.json({ claims: res.claims });
  } catch (err) {
    console.error('Failed to list expense claims:', err);
    return NextResponse.json({ error: 'Failed to load expense claims.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const res = await createOrUpdateExpenseClaim({
      actorId: auth.user.id,
      body: parsed.data,
      submit: Boolean(parsed.data.submit),
      ipAddress: getClientIp(request),
    });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ claim: res.claim }, { status: 201 });
  } catch (err) {
    console.error('Failed to create expense claim:', err);
    return NextResponse.json({ error: 'Failed to create expense claim.' }, { status: 500 });
  }
}
