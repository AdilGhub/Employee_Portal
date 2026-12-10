import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/session.js';
import { verifyCsrf } from '../../../../lib/security.js';
import {
  ProfileError,
  listBankAccountsForActor,
  addOrSubmitBankAccount,
  verifyBankAccount,
} from '../../../../lib/profileService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const accounts = await listBankAccountsForActor(
      user,
      searchParams.get('employeeId') || null,
      request
    );
    return NextResponse.json({ accounts });
  } catch (err) {
    if (err instanceof ProfileError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to load bank accounts.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const account = await addOrSubmitBankAccount(user, body, request);
    return NextResponse.json({ account }, { status: 201 });
  } catch (err) {
    if (err instanceof ProfileError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to save bank account.' }, { status: 500 });
  }
}

export async function PATCH(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const account = await verifyBankAccount(user, body.bankAccountId, body, request);
    return NextResponse.json({ account });
  } catch (err) {
    if (err instanceof ProfileError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to verify bank account.' }, { status: 500 });
  }
}
