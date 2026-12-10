import { NextResponse } from 'next/server';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import {
  createExpenseCategory,
  listExpenseCategories,
} from '../../../../../lib/travelExpensePolicyService';
import { getClientIp, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const res = await listExpenseCategories({ includeInactive: true });
    return NextResponse.json({ categories: res.categories });
  } catch (err) {
    console.error('Failed to list expense categories:', err);
    return NextResponse.json({ error: 'Failed to load expense categories.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireRole(request, ['FINANCE_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = await readJsonBody(request);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  try {
    const res = await createExpenseCategory({
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ category: res.category }, { status: 201 });
  } catch (err) {
    console.error('Failed to create expense category:', err);
    return NextResponse.json({ error: 'Failed to create expense category.' }, { status: 500 });
  }
}
