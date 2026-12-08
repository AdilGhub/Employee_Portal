import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request, { allowDemoViewer: true });
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  return NextResponse.json({ user: auth.user });
}
