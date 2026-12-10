import { redirect } from 'next/navigation';
import { prisma } from '../../../lib/prisma';
import { getServerSessionUser } from '../../../lib/session';
import { isAdminRole } from '../../../lib/rbac';
import AdminDashboardClient from '../../../components/portal/AdminDashboardClient';

export const dynamic = 'force-dynamic';

const ROLE_MODULE_SCOPE = {
  HR_ADMIN: ['auth', 'employees', 'departments', 'leave', 'attendance', 'performance', 'learning', 'engagement', 'organization'],
  FINANCE_ADMIN: ['payroll', 'expenses', 'travel'],
  IT_ADMIN: ['tickets', 'service-desk'],
};

export default async function AdminDashboardPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (user.role === 'DEMO_VIEWER') redirect('/demo');
  if (!isAdminRole(user.role)) redirect('/unauthorized');

  const isHr = user.role === 'HR_ADMIN';
  const isFin = user.role === 'FINANCE_ADMIN';
  const isIt = user.role === 'IT_ADMIN';
  const isSuper = user.role === 'SUPER_ADMIN';

  const allowedModules = ROLE_MODULE_SCOPE[user.role] || null;
  const auditWhere = allowedModules ? { module: { in: allowedModules } } : {};

  const [
    totalEmployees,
    activeEmployees,
    invitedEmployees,
    departmentsCount,
    openHrTickets,
    pendingProfileChanges,
    pendingLeaveEscalations,
    draftPayrollRuns,
    finalizedPayslips,
    pendingFinanceExpenses,
    flaggedExpenses,
    openFinanceTickets,
    openItTickets,
    highPriorityItTickets,
    unassignedItTickets,
    totalItAssets,
    assignedItAssets,
    auditLogs,
  ] = await Promise.all([
    isHr || isSuper ? prisma.employee.count({ where: { isDemo: false } }) : Promise.resolve(0),
    isHr || isSuper ? prisma.employee.count({ where: { isDemo: false, status: 'Active' } }) : Promise.resolve(0),
    isHr || isSuper ? prisma.employee.count({ where: { isDemo: false, status: 'Invited' } }) : Promise.resolve(0),
    isHr || isSuper ? prisma.department.count({ where: { isDemo: false, isActive: true } }) : Promise.resolve(0),
    isHr || isSuper
      ? prisma.serviceTicket.count({ where: { department: 'HR', isDemo: false, status: { notIn: ['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED'] } } })
      : Promise.resolve(0),
    isHr || isSuper ? prisma.profileChangeRequest.count({ where: { status: 'PENDING_APPROVAL' } }) : Promise.resolve(0),
    isHr || isSuper ? prisma.leaveRequest.count({ where: { status: 'PENDING_HR' } }) : Promise.resolve(0),
    isFin || isSuper ? prisma.payrollRun.count({ where: { status: { in: ['DRAFT', 'IN_REVIEW'] } } }) : Promise.resolve(0),
    isFin || isSuper ? prisma.payslip.count() : Promise.resolve(0),
    isFin || isSuper ? prisma.expenseClaim.count({ where: { status: { in: ['MANAGER_APPROVED', 'FINANCE_REVIEW'] } } }) : Promise.resolve(0),
    isFin || isSuper ? prisma.expenseClaim.count({ where: { status: 'RETURNED_FOR_CORRECTION' } }) : Promise.resolve(0),
    isFin || isSuper
      ? prisma.serviceTicket.count({ where: { department: 'FINANCE', isDemo: false, status: { notIn: ['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED'] } } })
      : Promise.resolve(0),
    isIt || isSuper
      ? prisma.serviceTicket.count({ where: { department: 'IT', isDemo: false, status: { notIn: ['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED'] } } })
      : Promise.resolve(0),
    isIt || isSuper
      ? prisma.serviceTicket.count({ where: { department: 'IT', isDemo: false, priority: { in: ['HIGH', 'CRITICAL'] }, status: { notIn: ['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED'] } } })
      : Promise.resolve(0),
    isIt || isSuper
      ? prisma.serviceTicket.count({ where: { department: 'IT', isDemo: false, assignedToId: null, status: { notIn: ['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED'] } } })
      : Promise.resolve(0),
    isIt || isSuper ? prisma.iTAsset.count() : Promise.resolve(0),
    isIt || isSuper ? prisma.iTAsset.count({ where: { status: 'ASSIGNED' } }) : Promise.resolve(0),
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
        openHrTickets,
        pendingProfileChanges,
        pendingLeaveEscalations,
        draftPayrollRuns,
        finalizedPayslips,
        pendingFinanceExpenses,
        flaggedExpenses,
        openFinanceTickets,
        openItTickets,
        highPriorityItTickets,
        unassignedItTickets,
        totalItAssets,
        assignedItAssets,
      }}
      recentAuditLogs={serializedLogs}
    />
  );
}
