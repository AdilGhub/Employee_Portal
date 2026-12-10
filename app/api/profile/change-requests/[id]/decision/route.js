import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../../../lib/session.js';
import { verifyCsrf } from '../../../../../../lib/security.js';
import { ProfileError, decideProfileChangeRequest } from '../../../../../../lib/profileService.js';

export async function POST(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const params = await context.params;
    const body = await request.json();
    const changeRequest = await decideProfileChangeRequest(user, params.id, body, request);
    return NextResponse.json({ changeRequest });
  } catch (err) {
    if (err instanceof ProfileError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to decide profile change request.' }, { status: 500 });
  }
}
