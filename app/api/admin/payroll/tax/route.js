import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import {
  SAFE_PAYROLL_EMPLOYEE_SELECT,
  upsertTaxConfig,
} from '../../../../../lib/payrollService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [taxConfigs, declarations] = await Promise.all([
      prisma.taxConfig.findMany({ orderBy: { financialYear: 'desc' } }),
      prisma.taxDeclaration.findMany({
        orderBy: { updatedAt: 'desc' },
        take: 100,
        include: { employee: { select: SAFE_PAYROLL_EMPLOYEE_SELECT } },
      }),
    ]);
    return NextResponse.json({ taxConfigs, declarations }, { status: 200 });
  } catch (err) {
    console.error('Failed to load admin tax data:', err);
    return NextResponse.json({ error: 'Failed to load tax data.' }, { status: 500 });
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

    const result = await upsertTaxConfig({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ taxConfig: result.taxConfig }, { status: 200 });
  } catch (err) {
    console.error('Failed to save tax config:', err);
    return NextResponse.json({ error: 'Failed to save tax config.' }, { status: 500 });
  }
}
