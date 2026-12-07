import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma';
import { isValidObjectId, verifyCsrf } from '../../../../../lib/security';
import { requireAuth } from '../../../../../lib/session';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid notification ID.' }, { status: 400 });
  }

  try {
    const updated = await prisma.notification.updateMany({
      where: { id, employeeId: auth.user.id },
      data: { isRead: true },
    });

    if (updated.count === 0) {
      return NextResponse.json({ error: 'Notification not found.' }, { status: 404 });
    }

    return NextResponse.json({ message: 'Notification marked as read.' });
  } catch (err) {
    console.error('Failed to mark notification read:', err);
    return NextResponse.json({ error: 'Failed to update notification.' }, { status: 500 });
  }
}
