import { NextResponse } from 'next/server';
import { getEmployeeCompOffCredits } from '../../../../../lib/compOffService';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { credits, summary } = await getEmployeeCompOffCredits(auth.user.id);
    return NextResponse.json({ summary, credits });
  } catch (err) {
    console.error('Failed to load Comp-Off credits:', err);
    return NextResponse.json({ error: 'Failed to load Comp-Off credits.' }, { status: 500 });
  }
}
