import { NextResponse } from 'next/server';
import { getAuthorizedLeaveAttachment } from '../../../../../lib/leaveAttachmentService';
import { isValidObjectId } from '../../../../../lib/security';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid attachment ID.' }, { status: 400 });
  }

  try {
    const res = await getAuthorizedLeaveAttachment({
      assetId: id,
      actor: auth.user,
    });

    if (res.error) {
      return NextResponse.json({ error: res.error }, { status: res.status });
    }

    return new NextResponse(res.buffer, {
      status: 200,
      headers: {
        'Content-Type': res.asset.mimeType,
        'Content-Disposition': `inline; filename="${res.asset.originalName}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('Failed to serve leave attachment:', err);
    return NextResponse.json({ error: 'Failed to load supporting document.' }, { status: 500 });
  }
}
