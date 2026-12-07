import { NextResponse } from 'next/server';
import {
  executeAnnualRollover,
  listRolloverRuns,
} from '../../../../../lib/leaveRolloverService';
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
    const rolloverRuns = await listRolloverRuns();
    return NextResponse.json({ rolloverRuns }, { status: 200 });
  } catch (err) {
    console.error('Failed to list annual leave rollover runs:', err);
    return NextResponse.json(
      { error: 'Failed to load rollover runs.' },
      { status: 500 }
    );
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

    const body = parsed.data && typeof parsed.data === 'object' ? parsed.data : {};
    const result = await executeAnnualRollover({
      sourceYear: body.sourceYear,
      targetYear: body.targetYear,
      confirm: body.confirm,
      actorId: auth.user.id,
      ipAddress: getClientIp(request),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ rolloverRun: result.rolloverRun }, { status: 200 });
  } catch (err) {
    console.error('Failed to execute annual leave rollover:', err);
    return NextResponse.json(
      { error: 'Failed to execute annual leave rollover.' },
      { status: 500 }
    );
  }
}
