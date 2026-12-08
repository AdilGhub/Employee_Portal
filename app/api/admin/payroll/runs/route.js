import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import {
  createOrPreviewPayrollRun,
  SAFE_PAYROLL_EMPLOYEE_SELECT,
} from '../../../../../lib/payrollService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const runs = await prisma.payrollRun.findMany({
      orderBy: { periodKey: 'desc' },
      take: 24,
      include: {
        items: {
          include: { employee: { select: SAFE_PAYROLL_EMPLOYEE_SELECT } },
        },
        adjustments: true,
        payslips: { select: { id: true, employeeId: true, periodKey: true, netPayPaise: true } },
      },
    });
    return NextResponse.json({ runs }, { status: 200 });
  } catch (err) {
    console.error('Failed to list payroll runs:', err);
    return NextResponse.json({ error: 'Failed to load payroll runs.' }, { status: 500 });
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

    const body = parsed.data && typeof parsed.data === 'object' ? parsed.data : {};
    const result = await createOrPreviewPayrollRun({
      periodKey: body.periodKey,
      actorId: auth.user.id,
      previewOnly: Boolean(body.previewOnly),
      ipAddress: getClientIp(request),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(
      result.preview ? { preview: result.preview } : { payrollRun: result.payrollRun },
      { status: result.status }
    );
  } catch (err) {
    console.error('Failed to process payroll run:', err);
    return NextResponse.json({ error: 'Failed to process payroll run.' }, { status: 500 });
  }
}
