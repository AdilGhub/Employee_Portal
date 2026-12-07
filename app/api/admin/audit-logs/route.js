import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { ADMIN_PORTAL_ROLES } from '../../../../lib/rbac';
import { requireRole } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

const ROLE_MODULE_SCOPE = {
  HR_ADMIN: ['auth', 'employees', 'departments', 'leave', 'attendance', 'performance', 'learning', 'engagement'],
  FINANCE_ADMIN: ['payroll', 'expenses', 'travel'],
  IT_ADMIN: ['tickets'],
};

export async function GET(request) {
  const auth = await requireRole(request, ADMIN_PORTAL_ROLES);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const allowedModules = ROLE_MODULE_SCOPE[auth.user.role] || null;
  const where = allowedModules ? { module: { in: allowedModules } } : {};

  try {
    const logs = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        actor: {
          select: {
            employeeId: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    });
    return NextResponse.json({ logs });
  } catch (err) {
    console.error('Failed to load audit logs:', err);
    return NextResponse.json({ error: 'Failed to load audit logs.' }, { status: 500 });
  }
}
