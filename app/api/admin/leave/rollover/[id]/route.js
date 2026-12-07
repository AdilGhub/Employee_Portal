import { NextResponse } from 'next/server';
import { getRolloverRunDetails } from '../../../../../../lib/leaveRolloverService';
import { isValidObjectId } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

const VALID_ITEM_STATUSES = new Set(['PENDING', 'APPLIED', 'FAILED']);

export async function GET(request, context) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    if (!isValidObjectId(id)) {
      return NextResponse.json({ error: 'Invalid rollover run id.' }, { status: 400 });
    }

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status');
    const status = statusParam ? statusParam.trim().toUpperCase() : null;
    if (status && !VALID_ITEM_STATUSES.has(status)) {
      return NextResponse.json(
        { error: 'Invalid status filter. Must be PENDING, APPLIED, or FAILED.' },
        { status: 400 }
      );
    }

    const takeParam = searchParams.get('take');
    const skipParam = searchParams.get('skip');
    const take = takeParam ? Math.min(Math.max(Number.parseInt(takeParam, 10) || 50, 1), 200) : 50;
    const skip = skipParam ? Math.max(Number.parseInt(skipParam, 10) || 0, 0) : 0;

    const result = await getRolloverRunDetails({ runId: id, status, take, skip });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { rolloverRun: result.rolloverRun, items: result.items },
      { status: 200 }
    );
  } catch (err) {
    console.error('Failed to get rollover run details:', err);
    return NextResponse.json(
      { error: 'Failed to load rollover run details.' },
      { status: 500 }
    );
  }
}
