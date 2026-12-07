import { redirect } from 'next/navigation';
import { prisma } from '../../../lib/prisma';
import { getServerSessionUser } from '../../../lib/session';
import { isAdminRole } from '../../../lib/rbac';
import AdminAuditLogsClient from '../../../components/portal/AdminAuditLogsClient';

export const dynamic = 'force-dynamic';

const ROLE_MODULE_SCOPE = {
  HR_ADMIN: ['auth', 'employees', 'departments', 'leave', 'attendance', 'performance', 'learning', 'engagement'],
  FINANCE_ADMIN: ['payroll', 'expenses', 'travel'],
  IT_ADMIN: ['tickets'],
};

export default async function AdminAuditLogsPage() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/');
  }
  if (!isAdminRole(user.role)) {
    redirect('/unauthorized');
  }

  const allowedModules = ROLE_MODULE_SCOPE[user.role] || null;
  const where = allowedModules ? { module: { in: allowedModules } } : {};

  const logs = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: {
      actor: {
        select: {
          employeeId: true,
          name: true,
        },
      },
    },
  });

  const rows = logs.map((l) => ({
    id: l.id,
    module: l.module,
    action: l.action,
    targetType: l.targetType || null,
    actorName: l.actor?.name || null,
    actorEmployeeId: l.actor?.employeeId || null,
    createdAt: l.createdAt.toISOString(),
  }));

  return <AdminAuditLogsClient logs={rows} role={user.role} />;
}
