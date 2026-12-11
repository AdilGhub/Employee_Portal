import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma';
import { writeAuditLog } from '../../../../../lib/audit';
import { wouldCreateManagerCycle } from '../../../../../lib/employeeService';
import { createNotification } from '../../../../../lib/notifications';
import { ADMIN_PORTAL_ROLES, canAssignRole, canUpdateEmployeeStatus } from '../../../../../lib/rbac.js';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';
import { validateAccountStatus } from '../../../../../lib/validation';

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid employee record ID.' }, { status: 400 });
  }

  try {
    const target = await prisma.employee.findUnique({ where: { id } });
    if (!target) {
      return NextResponse.json({ error: 'Employee not found.' }, { status: 404 });
    }
    if (target.role === 'DEMO_VIEWER' || target.isDemo) {
      return NextResponse.json(
        { error: 'Forbidden: DEMO_VIEWER and demo accounts cannot be modified.' },
        { status: 403 }
      );
    }

    if (auth.user.role === 'HR_ADMIN' && ADMIN_PORTAL_ROLES.includes(target.role)) {
      return NextResponse.json(
        { error: 'Forbidden: HR_ADMIN cannot modify administrator accounts.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const isSelf = auth.user.id === target.id;
    const updates = {};
    let shouldInvalidateSession = false;

    if (body.role !== undefined && body.role !== target.role) {
      const nextRole = String(body.role).trim();
      if (!canAssignRole(auth.user.role, target.role, nextRole, isSelf)) {
        return NextResponse.json(
          { error: 'Forbidden: you cannot assign this role or modify your own role.' },
          { status: 403 }
        );
      }
      updates.role = nextRole;
      shouldInvalidateSession = true;
    }

    if (body.status !== undefined && body.status !== target.status) {
      const nextStatus = String(body.status).trim();
      if (!validateAccountStatus(nextStatus)) {
        return NextResponse.json({ error: 'Invalid account status.' }, { status: 400 });
      }
      if (!canUpdateEmployeeStatus(auth.user.role, target.role, isSelf)) {
        return NextResponse.json(
          { error: 'Forbidden: you cannot change this account status.' },
          { status: 403 }
        );
      }
      updates.status = nextStatus;
      shouldInvalidateSession = true;
    }

    if (body.designation !== undefined) {
      const designation = String(body.designation || '').trim();
      if (designation.length > 80) {
        return NextResponse.json({ error: 'Designation cannot exceed 80 characters.' }, { status: 400 });
      }
      updates.designation = designation || null;
    }

    if (body.departmentId !== undefined) {
      if (body.departmentId === null || body.departmentId === '') {
        updates.departmentId = null;
      } else {
        const deptId = String(body.departmentId).trim();
        if (!isValidObjectId(deptId)) {
          return NextResponse.json({ error: 'Invalid department ID.' }, { status: 400 });
        }
        const dept = await prisma.department.findUnique({
          where: { id: deptId },
          select: { id: true, name: true },
        });
        if (!dept) {
          return NextResponse.json({ error: 'Department not found.' }, { status: 404 });
        }
        updates.departmentId = dept.id;
        updates.department = dept.name;
      }
    } else if (body.department !== undefined) {
      const deptName = String(body.department || '').trim();
      if (!deptName || deptName.length > 60) {
        return NextResponse.json({ error: 'Invalid department name.' }, { status: 400 });
      }
      updates.department = deptName;
    }

    if (body.managerId !== undefined) {
      if (body.managerId === null || body.managerId === '') {
        updates.managerId = null;
      } else {
        const mgrId = String(body.managerId).trim();
        if (!isValidObjectId(mgrId)) {
          return NextResponse.json({ error: 'Invalid manager ID.' }, { status: 400 });
        }
        const mgr = await prisma.employee.findUnique({
          where: { id: mgrId },
          select: { id: true },
        });
        if (!mgr) {
          return NextResponse.json({ error: 'Reporting manager not found.' }, { status: 404 });
        }
        const hasCycle = await wouldCreateManagerCycle(target.id, mgrId);
        if (hasCycle) {
          return NextResponse.json(
            { error: 'Invalid hierarchy: circular reporting relationship detected.' },
            { status: 400 }
          );
        }
        updates.managerId = mgrId;
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ error: 'No valid fields provided to update.' }, { status: 400 });
    }

    if (shouldInvalidateSession) {
      updates.tokenVersion = { increment: 1 };
    }

    const updated = await prisma.$transaction(async (tx) => {
      const emp = await tx.employee.update({
        where: { id: target.id },
        data: updates,
        select: {
          id: true,
          employeeId: true,
          name: true,
          email: true,
          department: true,
          departmentId: true,
          designation: true,
          managerId: true,
          role: true,
          status: true,
        },
      });

      if (shouldInvalidateSession) {
        await tx.userSession.deleteMany({ where: { employeeId: target.id } });
      }

      return emp;
    });

    await createNotification({
      employeeId: target.id,
      title: 'Account Updated',
      message: `Your profile/access was updated by ${auth.user.name}.`,
      type: 'info',
    });

    await writeAuditLog({
      actorId: auth.user.id,
      action: 'ADMIN_EMPLOYEE_UPDATED',
      module: 'employees',
      targetType: 'Employee',
      targetId: target.id,
      metadata: {
        changedFields: Object.keys(updates).filter((k) => k !== 'tokenVersion'),
        previousRole: target.role,
        newRole: updated.role,
        previousStatus: target.status,
        newStatus: updated.status,
      },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      message: 'Employee updated successfully.',
      employee: updated,
    });
  } catch (err) {
    console.error('Admin employee update failed:', err);
    return NextResponse.json(
      { error: 'Failed to update employee.' },
      { status: 500 }
    );
  }
}
