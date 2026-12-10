import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/session.js';
import { verifyCsrf } from '../../../../lib/security.js';
import { ProfileError, addDependant, deleteDependant } from '../../../../lib/profileService.js';

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const dependant = await addDependant(user, body, request);
    return NextResponse.json({ dependant }, { status: 201 });
  } catch (err) {
    if (err instanceof ProfileError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to add dependant.' }, { status: 500 });
  }
}

export async function DELETE(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const result = await deleteDependant(user, searchParams.get('id') || '', request);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ProfileError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to delete dependant.' }, { status: 500 });
  }
}
