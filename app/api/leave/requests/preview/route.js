import { NextResponse } from 'next/server';
import { previewLeaveRequest } from '../../../../../lib/leaveRequestService';
import { readJsonBody } from '../../../../../lib/leaveTypeService';
import { verifyCsrf } from '../../../../../lib/security';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const res = await previewLeaveRequest({
      actorId: auth.user.id,
      body: parsed.data,
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ preview: res.preview });
  } catch (err) {
    console.error('Failed to preview leave request:', err);
    return NextResponse.json({ error: 'Failed to preview leave request.' }, { status: 500 });
  }
}
