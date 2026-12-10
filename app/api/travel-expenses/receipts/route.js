import { NextResponse } from 'next/server';
import { uploadTravelReceipt } from '../../../../lib/travelReceiptService';
import { consumeRateLimit, getClientIp, verifyCsrf } from '../../../../lib/security';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  const rate = await consumeRateLimit({
    key: `travel_receipt_upload:${auth.user.id}`,
    maxAttempts: 40,
    windowMs: 15 * 60 * 1000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Too many uploads. Try again in ${rate.retryAfterSeconds} seconds.` },
      { status: 429 }
    );
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Multipart form-data with a file is required.' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
    return NextResponse.json({ error: 'A receipt or document file is required.' }, { status: 400 });
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const res = await uploadTravelReceipt({
      actorId: auth.user.id,
      fileName: file.name || 'receipt',
      declaredMimeType: file.type || '',
      buffer,
      ipAddress: getClientIp(request),
    });

    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });
    return NextResponse.json({ asset: res.asset }, { status: 201 });
  } catch (err) {
    console.error('Failed to upload travel receipt:', err);
    return NextResponse.json({ error: 'Failed to upload receipt.' }, { status: 500 });
  }
}
