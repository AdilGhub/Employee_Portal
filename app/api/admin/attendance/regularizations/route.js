import { NextResponse } from 'next/server';
import { listRegularizations } from '../../../../../lib/attendanceService';
import { requireRole } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const status = searchParams.get('status');
    const result = await listRegularizations({ viewer: auth.user, scope: 'admin', status });
    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ regularizations: result.regularizations }, { status: 200 });
  } catch (err) {
    console.error('Failed to list admin regularizations:', err);
    return NextResponse.json({ error: 'Failed to load regularizations.' }, { status: 500 });
  }
}
