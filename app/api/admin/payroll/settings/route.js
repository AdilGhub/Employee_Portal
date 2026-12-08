import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import {
  getActivePayrollSettings,
  listSalaryComponents,
  upsertPayrollSettings,
} from '../../../../../lib/payrollService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [settings, components] = await Promise.all([
      getActivePayrollSettings(),
      listSalaryComponents(),
    ]);
    return NextResponse.json({ settings, components }, { status: 200 });
  } catch (err) {
    console.error('Failed to load payroll settings:', err);
    return NextResponse.json({ error: 'Failed to load payroll settings.' }, { status: 500 });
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

    const result = await upsertPayrollSettings({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ settings: result.settings }, { status: 200 });
  } catch (err) {
    console.error('Failed to save payroll settings:', err);
    return NextResponse.json({ error: 'Failed to save payroll settings.' }, { status: 500 });
  }
}
