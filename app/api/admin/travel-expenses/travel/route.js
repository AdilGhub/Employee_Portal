import { NextResponse } from 'next/server';
import { listFinanceTravelRequisitions } from '../../../../../lib/travelRequisitionService';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');

  try {
    const res = await listFinanceTravelRequisitions({ status });
    return NextResponse.json({ requisitions: res.requisitions });
  } catch (err) {
    console.error('Failed to list finance travel requisitions:', err);
    return NextResponse.json({ error: 'Failed to load travel requisitions.' }, { status: 500 });
  }
}
