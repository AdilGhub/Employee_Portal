import { NextResponse } from 'next/server';
import { getActiveWfhPolicyForEmployee } from '../../../../../lib/wfhService';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const policy = await getActiveWfhPolicyForEmployee();
    if (!policy) {
      return NextResponse.json({ error: 'No active WFH policy is configured.' }, { status: 404 });
    }
    return NextResponse.json({ policy });
  } catch (err) {
    console.error('Failed to load WFH policy:', err);
    return NextResponse.json({ error: 'Failed to load WFH policy.' }, { status: 500 });
  }
}
