import { NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/session.js';
import { verifyCsrf } from '../../../../lib/security.js';
import {
  LeaveEnhancementError,
  listMyDelegations,
  createLeaveDelegation,
  deactivateLeaveDelegation,
} from '../../../../lib/leaveDelegationService.js';

export async function GET(request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const delegations = await listMyDelegations(user);
    return NextResponse.json({ delegations });
  } catch (err) {
    if (err instanceof LeaveEnhancementError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to list delegations.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json();
    const delegation = await createLeaveDelegation(user, body);
    return NextResponse.json({ delegation }, { status: 201 });
  } catch (err) {
    if (err instanceof LeaveEnhancementError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to create delegation.' }, { status: 500 });
  }
}

export async function DELETE(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const delegation = await deactivateLeaveDelegation(user, searchParams.get('id') || '');
    return NextResponse.json({ delegation });
  } catch (err) {
    if (err instanceof LeaveEnhancementError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to deactivate delegation.' }, { status: 500 });
  }
}
