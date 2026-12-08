import { NextResponse } from 'next/server';
import {
  createAttendancePolicy,
  listAttendancePolicies,
} from '../../../../../lib/attendanceAdminService';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const policies = await listAttendancePolicies();
    return NextResponse.json({ policies }, { status: 200 });
  } catch (err) {
    console.error('Failed to list attendance policies:', err);
    return NextResponse.json({ error: 'Failed to load attendance policies.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const result = await createAttendancePolicy({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ policy: result.policy }, { status: result.status });
  } catch (err) {
    console.error('Failed to create attendance policy:', err);
    return NextResponse.json({ error: 'Failed to create attendance policy.' }, { status: 500 });
  }
}
