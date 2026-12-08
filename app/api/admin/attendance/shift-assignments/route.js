import { NextResponse } from 'next/server';
import {
  createShiftAssignment,
  listShiftAssignments,
} from '../../../../../lib/attendanceAdminService';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const assignments = await listShiftAssignments();
    return NextResponse.json({ assignments }, { status: 200 });
  } catch (err) {
    console.error('Failed to list shift assignments:', err);
    return NextResponse.json({ error: 'Failed to load shift assignments.' }, { status: 500 });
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

    const result = await createShiftAssignment({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: 400 === result.status ? 400 : result.status });
    }
    return NextResponse.json({ assignment: result.assignment }, { status: result.status });
  } catch (err) {
    console.error('Failed to create shift assignment:', err);
    return NextResponse.json({ error: 'Failed to create shift assignment.' }, { status: 500 });
  }
}
