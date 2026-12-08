import { NextResponse } from 'next/server';
import { listRegularizations, listTeamAttendance } from '../../../../lib/attendanceService';
import { requireRole } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireRole(request, ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const dateKey = searchParams.get('dateKey');
    const startDateKey = searchParams.get('startDateKey');
    const endDateKey = searchParams.get('endDateKey');
    const page = searchParams.get('page');
    const pageSize = searchParams.get('pageSize');

    const [team, regs] = await Promise.all([
      listTeamAttendance({
        managerId: auth.user.id,
        dateKey,
        startDateKey,
        endDateKey,
        page,
        pageSize,
      }),
      listRegularizations({ viewer: auth.user, scope: 'team' }),
    ]);

    return NextResponse.json(
      {
        ...team,
        regularizations: regs.regularizations || [],
      },
      { status: 200 }
    );
  } catch (err) {
    console.error('Failed to load team attendance:', err);
    return NextResponse.json({ error: 'Failed to load team attendance.' }, { status: 500 });
  }
}
