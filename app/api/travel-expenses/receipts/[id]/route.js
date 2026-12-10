import { NextResponse } from 'next/server';
import { getAuthorizedTravelReceipt } from '../../../../../lib/travelReceiptService';
import { getClientIp, isValidObjectId } from '../../../../../lib/security';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid receipt ID.' }, { status: 400 });
  }

  try {
    const res = await getAuthorizedTravelReceipt({
      assetId: id,
      actor: auth.user,
      ipAddress: getClientIp(request),
    });

    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status });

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
    console.error('Failed to serve travel receipt:', err);
    return NextResponse.json({ error: 'Failed to load receipt.' }, { status: 500 });
  }
}
