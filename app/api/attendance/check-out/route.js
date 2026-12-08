import { NextResponse } from 'next/server';
import { checkOutEmployee } from '../../../../lib/attendanceService';
import { readJsonBody } from '../../../../lib/leaveTypeService';
import { consumeRateLimit, getClientIp, verifyCsrf } from '../../../../lib/security';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const rate = await consumeRateLimit({
      key: `attendance-checkout:${auth.user.id}`,
      maxAttempts: 15,
      windowMs: 60_000,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many check-out attempts. Please wait a moment.' },
        { status: 429 }
      );
    }

    const parsed = await readJsonBody(request);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

    const result = await checkOutEmployee({
      employeeId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });

    if (result.error) {
      return NextResponse.json(
        { error: result.error, geoStatus: result.geoStatus || undefined },
        { status: result.status }
      );
    }
    return NextResponse.json({ record: result.record }, { status: result.status });
  } catch (err) {
    console.error('Check-out failed:', err);
    return NextResponse.json({ error: 'Failed to process check-out.' }, { status: 500 });
  }
}
