import { NextResponse } from 'next/server';
import { requireAuth } from '../../../lib/session.js';
import { getMasterProfile, ProfileError } from '../../../lib/profileService.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const employeeId = searchParams.get('employeeId') || null;
    const profile = await getMasterProfile(user, employeeId, request);
    return NextResponse.json({ profile });
  } catch (err) {
    if (err instanceof ProfileError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    console.error('GET /api/profile error:', err?.message || err);
    return NextResponse.json({ error: 'Failed to load profile.' }, { status: 500 });
  }
}
