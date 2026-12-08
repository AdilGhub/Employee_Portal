import { NextResponse } from 'next/server';
import { getDemoDashboardData } from '../../../lib/demoService';
import { requireDemoViewer } from '../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireDemoViewer(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const data = await getDemoDashboardData();
    return NextResponse.json({
      viewer: {
        name: auth.user.name,
        role: auth.user.role,
        readOnly: true,
      },
      ...data,
    });
  } catch (err) {
    console.error('Failed to load demo dashboard data:', err);
    return NextResponse.json({ error: 'Failed to load demo data.' }, { status: 500 });
  }
}
