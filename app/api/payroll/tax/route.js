import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { readJsonBody } from '../../../../lib/leaveTypeService';
import { submitEmployeeTaxDeclaration } from '../../../../lib/payrollService';
import { getClientIp, verifyCsrf } from '../../../../lib/security';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const [taxConfigs, declarations] = await Promise.all([
      prisma.taxConfig.findMany({ where: { isActive: true }, orderBy: { financialYear: 'desc' } }),
      prisma.taxDeclaration.findMany({
        where: { employeeId: auth.user.id },
        orderBy: { financialYear: 'desc' },
      }),
    ]);
    return NextResponse.json({ taxConfigs, declarations }, { status: 200 });
  } catch (err) {
    console.error('Failed to load tax declarations:', err);
    return NextResponse.json({ error: 'Failed to load tax data.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const result = await submitEmployeeTaxDeclaration({
      employeeId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ declaration: result.declaration }, { status: 200 });
  } catch (err) {
    console.error('Failed to submit tax declaration:', err);
    return NextResponse.json({ error: 'Failed to submit tax declaration.' }, { status: 500 });
  }
}
