import { NextResponse } from 'next/server';
import { updateWorkSchedule } from '../../../../../../lib/leaveCalendarService';
import { readJsonBody } from '../../../../../../lib/leaveTypeService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid work schedule ID.' }, { status: 400 });
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const res = await updateWorkSchedule({
      id,
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ schedule: res.schedule });
  } catch (err) {
    console.error('Failed to update work schedule:', err);
    return NextResponse.json({ error: 'Failed to update work schedule.' }, { status: 500 });
  }
}
