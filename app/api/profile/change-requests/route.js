import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/session.js';
import { verifyCsrf } from '../../../../lib/security.js';
import {
  ProfileError,
  createProfileChangeRequest,
  listProfileChangeRequestsForAdmin,
  resubmitProfileChangeRequest,
} from '../../../../lib/profileService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const requests = await listProfileChangeRequestsForAdmin(user, {
      status: searchParams.get('status') || 'PENDING_APPROVAL',
    });
    return NextResponse.json({ requests });
  } catch (err) {
    if (err instanceof ProfileError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to list profile change requests.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const changeRequest = await createProfileChangeRequest(user, body, request);
    return NextResponse.json({ changeRequest }, { status: 201 });
  } catch (err) {
    if (err instanceof ProfileError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to submit profile change request.' }, { status: 500 });
  }
}

export async function PATCH(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const changeRequest = await resubmitProfileChangeRequest(user, body.id, body, request);
    return NextResponse.json({ changeRequest });
  } catch (err) {
    if (err instanceof ProfileError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to resubmit profile change request.' }, { status: 500 });
  }
}
