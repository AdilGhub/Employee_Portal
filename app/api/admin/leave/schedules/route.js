import { NextResponse } from 'next/server';
import { createWorkSchedule, listWorkSchedules } from '../../../../../lib/leaveCalendarService';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const schedules = await listWorkSchedules();
    return NextResponse.json({ schedules });
  } catch (err) {
    console.error('Failed to list work schedules:', err);
    return NextResponse.json({ error: 'Failed to load work schedules.' }, { status: 500 });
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
    const res = await createWorkSchedule({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ schedule: res.schedule }, { status: 201 });
  } catch (err) {
    console.error('Failed to create work schedule:', err);
    return NextResponse.json({ error: 'Failed to create work schedule.' }, { status: 500 });
  }
}
