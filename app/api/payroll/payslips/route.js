import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { listEmployeePayslips } from '../../../../lib/payrollService';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const financialYear = searchParams.get('financialYear');

    const [payslips, currentStructure, financialProfile] = await Promise.all([
      listEmployeePayslips({ employeeId: auth.user.id, financialYear }),
      prisma.salaryStructure.findFirst({
        where: { employeeId: auth.user.id, isCurrent: true },
        select: {
          id: true,
          effectiveFromDateKey: true,
          basicPaise: true,
          hraPaise: true,
          specialAllowancePaise: true,
          otherEarningsPaise: true,
          monthlyGrossPaise: true,
          annualCtcPaise: true,
        },
      }),
      prisma.employeeFinancialProfile.findUnique({
        where: { employeeId: auth.user.id },
        select: { panMasked: true, bankAccountMasked: true, bankName: true },
      }),
    ]);

    return NextResponse.json(
      { payslips, currentStructure, financialProfile },
      { status: 200 }
    );
  } catch (err) {
    console.error('Failed to load employee payslips:', err);
    return NextResponse.json({ error: 'Failed to load payslips.' }, { status: 500 });
  }
}
