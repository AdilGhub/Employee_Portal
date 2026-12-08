import { NextResponse } from 'next/server';
import { getRegularizationDetail } from '../../../../../lib/attendanceService';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const result = await getRegularizationDetail({ regularizationId: id, viewer: auth.user });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(
      { regularization: result.regularization, history: result.history },
      { status: 200 }
    );
  } catch (err) {
    console.error('Failed to load regularization detail:', err);
    return NextResponse.json({ error: 'Failed to load regularization detail.' }, { status: 500 });
  }
}
