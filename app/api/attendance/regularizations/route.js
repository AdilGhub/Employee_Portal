import { NextResponse } from 'next/server';
import {
  listRegularizations,
  submitRegularizationRequest,
} from '../../../../lib/attendanceService';
import { readJsonBody } from '../../../../lib/leaveTypeService';
import { consumeRateLimit, getClientIp, verifyCsrf } from '../../../../lib/security';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get('scope') || 'self';
    const status = searchParams.get('status');

    const result = await listRegularizations({ viewer: auth.user, scope, status });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ regularizations: result.regularizations }, { status: 200 });
  } catch (err) {
    console.error('Failed to list regularizations:', err);
    return NextResponse.json({ error: 'Failed to load regularizations.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const rate = await consumeRateLimit({
      key: `attendance-reg:${auth.user.id}`,
      maxAttempts: 20,
      windowMs: 60_000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many regularization requests. Please wait a moment.' },
        { status: 429 }
      );
    }

    const parsed = await readJsonBody(request);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const result = await submitRegularizationRequest({
      employeeId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ regularization: result.regularization }, { status: result.status });
  } catch (err) {
    console.error('Failed to submit regularization:', err);
    return NextResponse.json({ error: 'Failed to submit regularization.' }, { status: 500 });
  }
}
