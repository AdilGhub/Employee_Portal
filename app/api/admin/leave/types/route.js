import { NextResponse } from 'next/server';
import { createLeaveType, listAdminLeaveTypes, readJsonBody } from '../../../../../lib/leaveTypeService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const includeInactive = searchParams.get('includeInactive') !== 'false';
    const leaveTypes = await listAdminLeaveTypes({ includeInactive });
    return NextResponse.json({ leaveTypes });
  } catch (err) {
    console.error('Failed to list admin leave types:', err);
    return NextResponse.json({ error: 'Failed to load leave types.' }, { status: 500 });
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

  try {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const result = await createLeaveType({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ leaveType: result.leaveType }, { status: 201 });
  } catch (err) {
    console.error('Failed to create leave type:', err);
    return NextResponse.json({ error: 'Failed to create leave type.' }, { status: 500 });
  }
}
