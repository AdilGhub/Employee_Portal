import { NextResponse } from 'next/server';
import { listExpenseCategories, resolveApplicableExpensePolicy } from '../../../../lib/travelExpensePolicyService';
import { getCompanyTodayKey } from '../../../../lib/leaveDates';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const destinationTier = searchParams.get('cityTier') || null;

  try {
    const [catRes, activePolicy] = await Promise.all([
      listExpenseCategories({ includeInactive: false }),
      resolveApplicableExpensePolicy(getCompanyTodayKey(), undefined, {
        employeeGrade: auth.user.designation || null,
        destinationTier,
      }),
    ]);
    return NextResponse.json({
      categories: catRes.categories,
      activePolicy,
    });
  } catch (err) {
    console.error('Failed to load travel-expense config:', err);
    return NextResponse.json({ error: 'Failed to load configuration.' }, { status: 500 });
  }
}
