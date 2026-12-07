import { prisma } from '../../../lib/prisma';
import { getServerSessionUser } from '../../../lib/session';
import EmployeeDashboardClient from '../../../components/portal/EmployeeDashboardClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeDashboardPage() {
  const user = await getServerSessionUser();
  const notifications = await prisma.notification.findMany({
    where: { employeeId: user.id },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });

  const serializedNotifications = notifications.map((n) => ({
    ...n,
    createdAt: n.createdAt.toISOString(),
  }));

  return <EmployeeDashboardClient user={user} notifications={serializedNotifications} />;
}
