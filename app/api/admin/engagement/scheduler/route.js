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

    const [activatedSurveys, completedSurveys, publishedAnnouncements, expiredAnnouncements] =
      await Promise.all([
        prisma.engagementSurvey.updateMany({
          where: {
            status: 'SCHEDULED',
            startDateKey: { lte: todayKey },
            endDateKey: { gte: todayKey },
          },
          data: { status: 'ACTIVE' },
        }),
        prisma.engagementSurvey.updateMany({
          where: {
            status: 'ACTIVE',
            endDateKey: { lt: todayKey },
          },
          data: { status: 'COMPLETED' },
        }),
        prisma.engagementAnnouncement.updateMany({
          where: {
            status: 'SCHEDULED',
            publishDateKey: { lte: todayKey, not: null },
          },
          data: { status: 'PUBLISHED' },
        }),
        prisma.engagementAnnouncement.updateMany({
          where: {
            status: 'PUBLISHED',
            expiryDateKey: { lt: todayKey, not: null },
          },
          data: { status: 'EXPIRED' },
        }),
      ]);

    return NextResponse.json({
      activatedSurveys: activatedSurveys.count,
      completedSurveys: completedSurveys.count,
      publishedAnnouncements: publishedAnnouncements.count,
      expiredAnnouncements: expiredAnnouncements.count,
      executedAt: now.toISOString(),
    });
  } catch (err) {
    console.error('Engagement scheduler error:', err?.message || err);
    return NextResponse.json({ error: 'Engagement scheduler failed.' }, { status: 500 });
  }
}
