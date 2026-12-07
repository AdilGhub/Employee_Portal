import { prisma } from '../../../lib/prisma';
import { getServerSessionUser } from '../../../lib/session';
import AdminDashboardClient from '../../../components/portal/AdminDashboardClient';

export const dynamic = 'force-dynamic';

const ROLE_MODULE_SCOPE = {
  HR_ADMIN: ['auth', 'employees', 'departments', 'leave', 'attendance', 'performance', 'learning', 'engagement'],
  FINANCE_ADMIN: ['payroll', 'expenses', 'travel'],
  IT_ADMIN: ['tickets'],
};

export default async function AdminDashboardPage() {
  const user = await getServerSessionUser();
  const isHrOrSuper = user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN';

  const allowedModules = ROLE_MODULE_SCOPE[user.role] || null;
  const auditWhere = allowedModules ? { module: { in: allowedModules } } : {};

  const [totalEmployees, activeEmployees, invitedEmployees, departmentsCount, auditLogs] =
    await Promise.all([
      isHrOrSuper ? prisma.employee.count() : Promise.resolve(0),
      isHrOrSuper ? prisma.employee.count({ where: { status: 'Active' } }) : Promise.resolve(0),
      isHrOrSuper ? prisma.employee.count({ where: { status: 'Invited' } }) : Promise.resolve(0),
      isHrOrSuper ? prisma.department.count() : Promise.resolve(0),
      prisma.auditLog.findMany({
        where: auditWhere,
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          actor: {
            select: {
              employeeId: true,
              name: true,
            },
          },
        },
      }),
    ]);

  const serializedLogs = auditLogs.map((l) => ({
    ...l,
    createdAt: l.createdAt.toISOString(),
  }));

  return (
    <AdminDashboardClient
      user={user}
      stats={{
        totalEmployees,
        activeEmployees,
        invitedEmployees,
        departmentsCount,
      }}
      recentAuditLogs={serializedLogs}
    />
  );
}
