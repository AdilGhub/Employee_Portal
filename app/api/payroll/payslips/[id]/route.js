import { NextResponse } from 'next/server';
import { generatePayslipPdfBuffer } from '../../../../../lib/payrollCalc';
import { getAuthorizedPayslip } from '../../../../../lib/payrollService';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const result = await getAuthorizedPayslip({ payslipId: id, viewer: auth.user });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const { searchParams } = new URL(request.url);
    const format = (searchParams.get('format') || 'json').toLowerCase();
    if (format !== 'json' && format !== 'pdf') {
      return NextResponse.json({ error: 'Invalid format. Must be json or pdf.' }, { status: 400 });
    }
    if (format === 'pdf') {
      const pdfBuffer = generatePayslipPdfBuffer(result.payslip);
      return new NextResponse(pdfBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="payslip-${result.payslip.periodKey}.pdf"`,
          'Cache-Control': 'private, no-store',
        },
      });
    }

    return NextResponse.json({ payslip: result.payslip }, { status: 200 });
  } catch (err) {
    console.error('Failed to load payslip:', err);
    return NextResponse.json({ error: 'Failed to load payslip.' }, { status: 500 });
  }
}
