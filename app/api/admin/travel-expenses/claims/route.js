import { NextResponse } from 'next/server';
import { listFinanceExpenseClaims } from '../../../../../lib/expenseClaimService';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');

  try {
    const res = await listFinanceExpenseClaims({ status });
    return NextResponse.json({ claims: res.claims });
  } catch (err) {
    console.error('Failed to list finance expense claims:', err);
    return NextResponse.json({ error: 'Failed to load expense claims.' }, { status: 500 });
  }
}
