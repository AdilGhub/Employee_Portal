import { NextResponse } from 'next/server';
import { previewMonthlyAccrual } from '../../../../../../lib/leaveAccrualService';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { searchParams } = new URL(request.url);
  const year = searchParams.get('year');
  const month = searchParams.get('month');

  try {
    const res = await previewMonthlyAccrual({ year, month });
    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ preview: res.preview });
  } catch (err) {
    console.error('Failed to preview monthly accrual:', err);
    return NextResponse.json({ error: 'Failed to preview monthly accrual.' }, { status: 500 });
  }
}
