import { NextResponse } from 'next/server';
import { createHoliday, listAdminHolidays } from '../../../../../lib/leaveCalendarService';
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
    const { searchParams } = new URL(request.url);
    const year = searchParams.get('year');
    const location = searchParams.get('location');
    const res = await listAdminHolidays({ year, location });
    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ year: res.year, holidays: res.holidays });
  } catch (err) {
    console.error('Failed to list admin holidays:', err);
    return NextResponse.json({ error: 'Failed to load holidays.' }, { status: 500 });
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
    const res = await createHoliday({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ holiday: res.holiday }, { status: 201 });
  } catch (err) {
    console.error('Failed to create holiday:', err);
    return NextResponse.json({ error: 'Failed to create holiday.' }, { status: 500 });
  }
}
