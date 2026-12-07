import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { createWfhPolicy, listAdminWfhPolicies } from '../../../../../../lib/wfhService';
import { getClientIp, verifyCsrf } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const policies = await listAdminWfhPolicies();
    return NextResponse.json({ policies });
  } catch (err) {
    console.error('Failed to list WFH policies:', err);
    return NextResponse.json({ error: 'Failed to load WFH policies.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const res = await createWfhPolicy({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ policy: res.policy }, { status: 201 });
  } catch (err) {
    console.error('Failed to create WFH policy:', err);
    return NextResponse.json({ error: 'Failed to create WFH policy.' }, { status: 500 });
  }
}
