import { NextResponse } from 'next/server';
import { prisma } from '../../../lib/prisma';
import { requireAuth } from '../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const notifications = await prisma.notification.findMany({
      where: { employeeId: auth.user.id },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return NextResponse.json({ notifications, unreadCount });
  } catch (err) {
    console.error('Failed to load notifications:', err);
    return NextResponse.json({ error: 'Failed to load notifications.' }, { status: 500 });
  }
}
