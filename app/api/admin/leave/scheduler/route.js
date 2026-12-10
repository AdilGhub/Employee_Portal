import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { requireRole } from '../../../../../lib/session.js';
import { verifyCsrf } from '../../../../../lib/security.js';
import { executeMonthlyAccrual } from '../../../../../lib/leaveAccrualService.js';

export async function POST(request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');

  let actor = null;
  if (!(cronSecret && authHeader === `Bearer ${cronSecret}`)) {
    const csrf = verifyCsrf(request);
    if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

    const { user, errorResponse } = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
    if (errorResponse) return errorResponse;
    actor = user;
  }

  try {
    const now = new Date();
    const accrualResult = await executeMonthlyAccrual({ actorId: actor?.id || null });

    const expiredCredits = await prisma.compOffCredit.updateMany({
      where: {
        status: 'ACTIVE',
        expiresAt: { lt: now },
      },
      data: { status: 'EXPIRED' },
    });

    return NextResponse.json({
      accrualResult,
      expiredCompOffCredits: expiredCredits.count,
      executedAt: now.toISOString(),
    });
  } catch (err) {
    console.error('Leave scheduler error:', err?.message || err);
    return NextResponse.json({ error: 'Leave scheduler execution failed.' }, { status: 500 });
  }
}
