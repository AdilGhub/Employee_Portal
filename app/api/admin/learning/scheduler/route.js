import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { getCompanyTodayKey } from '../../../../../lib/leaveDates.js';
import { verifyCsrf } from '../../../../../lib/security.js';
import { requireRole } from '../../../../../lib/session.js';

export async function POST(request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');

  if (!(cronSecret && authHeader === `Bearer ${cronSecret}`)) {
    const csrf = verifyCsrf(request);
    if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

    const { errorResponse } = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
    if (errorResponse) return errorResponse;
  }

  try {
    const now = new Date();
    const todayKey = getCompanyTodayKey(now);

    const [overdueRes, expiredCertsRes] = await Promise.all([
      prisma.courseEnrollment.updateMany({
        where: {
          status: { in: ['ASSIGNED', 'ENROLLED', 'IN_PROGRESS'] },
          dueDateKey: { lt: todayKey, not: null },
        },
        data: { status: 'OVERDUE' },
      }),
      prisma.courseEnrollment.updateMany({
        where: {
          certificateStatus: 'ACTIVE',
          certificateExpiresAt: { lt: now },
        },
        data: { certificateStatus: 'EXPIRED' },
      }),
    ]);

    return NextResponse.json({
      overdueEnrollmentsMarked: overdueRes.count,
      expiredCertificatesMarked: expiredCertsRes.count,
      executedAt: now.toISOString(),
    });
  } catch (err) {
    console.error('Learning scheduler error:', err?.message || err);
    return NextResponse.json({ error: 'Learning scheduler failed.' }, { status: 500 });
  }
}
