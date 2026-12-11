import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import {
  ADMIN_PORTAL_ROLES,
  DEMO_ROLE,
  ROLES,
  canAssignRole,
  canUpdateEmployeeStatus,
  getPortalCapabilities,
} from '../../../../lib/rbac';
import { requireRole } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

const ALL_SEVEN_ROLES = [...ROLES, DEMO_ROLE];

const ROLE_DESCRIPTIONS = {
  EMPLOYEE: 'Standard employee self-service access across personal profile, leave, attendance, payslips, travel/expenses, performance, learning, engagement, directory, and service desk.',
  MANAGER: 'All employee permissions plus direct-report team approvals, team calendars, team performance reviews, team learning, and team engagement.',
  HR_ADMIN: 'HR administration across employees, departments, leave, attendance, performance, learning, engagement, organization lifecycle, and HR/Facilities helpdesk. Blocked from confidential payroll, bank, and tax data.',
  FINANCE_ADMIN: 'Finance administration across payroll runs, salary structures, tax declarations, travel & expense policies/reimbursements, and Finance helpdesk. Blocked from HR & IT queues.',
  IT_ADMIN: 'IT administration across IT helpdesk queues, IT asset lifecycle, and Facilities helpdesk. Blocked from HR & Finance confidential records.',
  SUPER_ADMIN: 'Full platform governance across all portals, role assignments (including administrator roles), and audit oversight.',
  DEMO_VIEWER: 'Strictly read-only demonstration account isolated to /demo. Cannot access production employee/admin portals or perform mutations.',
};

const MODULE_ACCESS_MATRIX = {
  EMPLOYEE: {
    leave: 'Own requests & balances',
    attendance: 'Self check-in/out & history',
    payroll: 'Own payslips & tax declarations',
    travelExpenses: 'Own travel & claims',
    performance: 'Self goals & self-assessment',
    learning: 'Catalog & own enrollments',
    engagement: 'Feed, recognition, surveys',
    organization: 'Directory, org chart, own skills',
    serviceDesk: 'Own tickets & knowledge base',
    auditLogs: 'No access',
  },
  MANAGER: {
    leave: 'Team approvals & calendar',
    attendance: 'Team regularizations & views',
    payroll: 'Own payslips only (no team pay)',
    travelExpenses: 'Team travel & claim approvals',
    performance: 'Team goals & evaluations',
    learning: 'Team assignments & progress',
    engagement: 'Team engagement & polls',
    organization: 'Direct reports & org chart',
    serviceDesk: 'Approvals & own tickets',
    auditLogs: 'No access',
  },
  HR_ADMIN: {
    leave: 'Full policy, balances & rollover',
    attendance: 'Policies, shifts, geofences, reports',
    payroll: 'NO ACCESS (salary/bank/tax blocked)',
    travelExpenses: 'Own requests only (no finance admin)',
    performance: 'Cycles, templates, calibration, reports',
    learning: 'Courses, assignments, certs, reports',
    engagement: 'Surveys, eNPS, rewards, moderation',
    organization: 'Departments, lifecycle, directory export',
    serviceDesk: 'HR & Facilities queues',
    auditLogs: 'HR/Auth/Org scoped logs',
  },
  FINANCE_ADMIN: {
    leave: 'Own requests only',
    attendance: 'Own attendance only',
    payroll: 'Full payroll runs, structures & tax',
    travelExpenses: 'Policies, claims review, reimbursements',
    performance: 'Own reviews only',
    learning: 'Own enrollments only',
    engagement: 'Own engagement only',
    organization: 'Directory view (no HR lifecycle)',
    serviceDesk: 'Finance queue',
    auditLogs: 'Payroll/Finance scoped logs',
  },
  IT_ADMIN: {
    leave: 'Own requests only',
    attendance: 'Own attendance only',
    payroll: 'NO ACCESS (own payslips only)',
    travelExpenses: 'Own requests only',
    performance: 'Own reviews only',
    learning: 'Own enrollments only',
    engagement: 'Own engagement only',
    organization: 'Directory view (no HR lifecycle)',
    serviceDesk: 'IT queue, IT assets, Facilities',
    auditLogs: 'IT/Service Desk scoped logs',
  },
  SUPER_ADMIN: {
    leave: 'Full access',
    attendance: 'Full access',
    payroll: 'Full access',
    travelExpenses: 'Full access',
    performance: 'Full access',
    learning: 'Full access',
    engagement: 'Full access',
    organization: 'Full access + admin role assignment',
    serviceDesk: 'All queues & global settings',
    auditLogs: 'Organization-wide audit logs',
  },
  DEMO_VIEWER: {
    leave: 'Read-only demo view (/demo)',
    attendance: 'Read-only demo view (/demo)',
    payroll: 'Read-only demo view (/demo)',
    travelExpenses: 'Read-only demo view (/demo)',
    performance: 'Read-only demo view (/demo)',
    learning: 'Read-only demo view (/demo)',
    engagement: 'Read-only demo view (/demo)',
    organization: 'Read-only demo view (/demo)',
    serviceDesk: 'Read-only demo view (/demo)',
    auditLogs: 'No access',
  },
};

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { searchParams } = new URL(request.url);
  const q = String(searchParams.get('q') || '').trim();
  const roleFilter = String(searchParams.get('role') || '').trim();

  if (roleFilter && !ALL_SEVEN_ROLES.includes(roleFilter)) {
    return NextResponse.json({ error: 'Invalid role filter.' }, { status: 400 });
  }

  try {
    const [groupedCounts, users, recentRoleAudits] = await Promise.all([
      prisma.employee.groupBy({
        by: ['role'],
        _count: { _all: true },
      }),
      prisma.employee.findMany({
        where: {
          ...(roleFilter ? { role: roleFilter } : {}),
          ...(q
            ? {
                OR: [
                  { name: { contains: q, mode: 'insensitive' } },
                  { employeeId: { contains: q, mode: 'insensitive' } },
                  { email: { contains: q, mode: 'insensitive' } },
                  { department: { contains: q, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 150,
        select: {
          id: true,
          employeeId: true,
          name: true,
          email: true,
          department: true,
          designation: true,
          role: true,
          status: true,
          employmentStatus: true,
          isDemo: true,
          _count: {
            select: {
              sessions: {
                where: { expiresAt: { gt: new Date() } },
              },
            },
          },
        },
      }),
      prisma.auditLog.findMany({
        where: {
          action: {
            in: ['ADMIN_EMPLOYEE_UPDATED', 'ADMIN_SESSIONS_REVOKED', 'EMPLOYEE_ROLE_UPDATED'],
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          action: true,
          module: true,
          targetType: true,
          targetId: true,
          metadata: true,
          createdAt: true,
          actor: { select: { employeeId: true, name: true, role: true } },
        },
      }),
    ]);

    const countByRole = {};
    for (const row of groupedCounts) {
      countByRole[row.role] = row._count?._all || 0;
    }

    const roleMatrix = ALL_SEVEN_ROLES.map((role) => ({
      role,
      isAdminPortalRole: ADMIN_PORTAL_ROLES.includes(role),
      isDemoRole: role === DEMO_ROLE,
      userCount: countByRole[role] || 0,
      description: ROLE_DESCRIPTIONS[role],
      capabilities: getPortalCapabilities(role),
      moduleAccess: MODULE_ACCESS_MATRIX[role],
    }));

    const sanitizedUsers = users.map((u) => {
      const isSelf = u.id === auth.user.id;
      const isProtectedDemo = u.role === DEMO_ROLE || u.isDemo;
      const assignableRoles = isProtectedDemo
        ? []
        : ROLES.filter((candidate) => canAssignRole(auth.user.role, u.role, candidate, isSelf));

      return {
        id: u.id,
        employeeId: u.employeeId,
        name: u.name,
        email: u.email,
        department: u.department,
        designation: u.designation,
        role: u.role,
        status: u.status,
        employmentStatus: u.employmentStatus,
        isDemo: Boolean(u.isDemo),
        activeSessionCount: u._count?.sessions || 0,
        isSelf,
        assignableRoles,
        canRevokeSessions:
          !isProtectedDemo && canUpdateEmployeeStatus(auth.user.role, u.role, isSelf),
      };
    });

    return NextResponse.json({
      actorRole: auth.user.role,
      roleMatrix,
      users: sanitizedUsers,
      recentRoleAudits: recentRoleAudits.map((a) => ({
        ...a,
        createdAt: a.createdAt ? new Date(a.createdAt).toISOString() : null,
      })),
    });
  } catch (err) {
    console.error('Admin roles overview failed:', err);
    return NextResponse.json({ error: 'Failed to load roles & access control data.' }, { status: 500 });
  }
}
