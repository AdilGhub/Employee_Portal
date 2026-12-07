import { NextResponse } from 'next/server';
import { getWfhRequestDetails } from '../../../../../lib/wfhService';
import { isValidObjectId } from '../../../../../lib/security';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid WFH request ID.' }, { status: 400 });
  }

  try {
    const res = await getWfhRequestDetails({ requestId: id, actor: auth.user });
    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }
    return NextResponse.json({ wfhRequest: res.wfhRequest, history: res.history });
  } catch (err) {
    console.error('Failed to load WFH request details:', err);
    return NextResponse.json({ error: 'Failed to load WFH request details.' }, { status: 500 });
  }
}
