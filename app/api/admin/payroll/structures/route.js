import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import {
  listSalaryStructures,
  upsertSalaryStructure,
} from '../../../../../lib/payrollService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const employeeId = searchParams.get('employeeId');
    const currentOnly = searchParams.get('currentOnly') !== 'false';

    const result = await listSalaryStructures({ employeeId, currentOnly });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ structures: result.structures }, { status: 200 });
  } catch (err) {
    console.error('Failed to list salary structures:', err);
    return NextResponse.json({ error: 'Failed to load salary structures.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const result = await upsertSalaryStructure({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ structure: result.structure }, { status: result.status });
  } catch (err) {
    console.error('Failed to save salary structure:', err);
    return NextResponse.json({ error: 'Failed to save salary structure.' }, { status: 500 });
  }
}
