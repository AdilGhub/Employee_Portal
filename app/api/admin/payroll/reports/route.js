import { NextResponse } from 'next/server';
import { generatePayrollReport } from '../../../../../lib/payrollService';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const periodKey = searchParams.get('periodKey');
    const financialYear = searchParams.get('financialYear');
    const format = (searchParams.get('format') || 'json').toLowerCase();
    if (format !== 'json' && format !== 'csv') {
      return NextResponse.json({ error: 'Invalid format. Must be json or csv.' }, { status: 400 });
    }

    const result = await generatePayrollReport({ periodKey, financialYear, format });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    if (result.format === 'csv') {
      return new NextResponse(result.csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="payroll-report.csv"',
          'Cache-Control': 'private, no-store',
        },
      });
    }

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error('Failed to generate payroll report:', err);
    return NextResponse.json({ error: 'Failed to generate payroll report.' }, { status: 500 });
  }
}
