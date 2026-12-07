import { NextResponse } from 'next/server';
import { previewAnnualRollover } from '../../../../../../lib/leaveRolloverService';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { searchParams } = new URL(request.url);
    const sourceYear = searchParams.get('sourceYear');
    const targetYear = searchParams.get('targetYear');

    const result = await previewAnnualRollover({ sourceYear, targetYear });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ preview: result.preview }, { status: 200 });
  } catch (err) {
    console.error('Failed to preview annual leave rollover:', err);
    return NextResponse.json(
      { error: 'Failed to preview annual leave rollover.' },
      { status: 500 }
    );
  }
}
