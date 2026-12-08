import { NextResponse } from 'next/server';
import { uploadLeaveAttachment } from '../../../../lib/leaveAttachmentService';
import { getClientIp, verifyCsrf } from '../../../../lib/security';
import { requireAuth } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Multipart form-data with a file is required.' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
    return NextResponse.json({ error: 'A supporting document file is required.' }, { status: 400 });
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const res = await uploadLeaveAttachment({
      actorId: auth.user.id,
      fileName: file.name || 'document',
      declaredMimeType: file.type || '',
      buffer,
      ipAddress: getClientIp(request),
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return NextResponse.json({ asset: res.asset }, { status: 201 });
  } catch (err) {
    console.error('Failed to upload leave attachment:', err);
    return NextResponse.json({ error: 'Failed to upload supporting document.' }, { status: 500 });
  }
}
