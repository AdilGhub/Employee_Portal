import { prisma } from './prisma.js';

export async function createNotification({
  employeeId,
  title,
  message,
  type = 'info',
  link = null,
}) {
  try {
    return await prisma.notification.create({
      data: {
        employeeId,
        title,
        message,
        type,
        link,
      },
    });
  } catch (err) {
    console.error('Failed to create notification:', err?.message || err);
    return null;
  }
}
