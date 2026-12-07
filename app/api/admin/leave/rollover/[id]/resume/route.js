import { NextResponse } from 'next/server';
import { resumeAnnualRollover } from '../../../../../../../lib/leaveRolloverService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../../lib/security';
import { requireRole } from '../../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    if (!isValidObjectId(id)) {
      return NextResponse.json({ error: 'Invalid rollover run id.' }, { status: 400 });
    }

    const result = await resumeAnnualRollover({
      runId: id,
      actorId: auth.user.id,
      ipAddress: getClientIp(request),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ rolloverRun: result.rolloverRun }, { status: 200 });
  } catch (err) {
    console.error('Failed to resume annual leave rollover:', err);
    return NextResponse.json(
      { error: 'Failed to resume annual leave rollover.' },
      { status: 500 }
    );
  }
}
