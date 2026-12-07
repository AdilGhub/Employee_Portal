import crypto from 'crypto';
import { prisma } from './prisma.js';
import { writeAuditLog } from './audit.js';
import { hashToken, isMailerConfigured, sendEmployeeInvitationEmail } from './mailer.js';
import { canAssignRole } from './rbac.js';
import { getAppBaseUrl, isValidObjectId } from './security.js';

const INVITE_TTL_MS = 48 * 60 * 60 * 1000;

export async function wouldCreateManagerCycle(employeeId, proposedManagerId) {
  if (!proposedManagerId) return false;
  if (employeeId === proposedManagerId) return true;

  let currentId = proposedManagerId;
  const visited = new Set([employeeId]);

  while (currentId) {
    if (visited.has(currentId)) {
      return true;
    }
    visited.add(currentId);
    const mgr = await prisma.employee.findUnique({
      where: { id: currentId },
      select: { managerId: true },
    });
    if (!mgr) break;
    currentId = mgr.managerId;
  }

  return false;
}

export async function provisionEmployeeByAdmin({
  actor,
  data,
  ipAddress,
}) {
  if (!canAssignRole(actor.role, 'EMPLOYEE', data.role, false)) {
    return {
      error: `Your role (${actor.role}) is not authorized to assign role ${data.role}.`,
      status: 403,
    };
  }

  if (data.managerId) {
    if (!isValidObjectId(data.managerId)) {
      return { error: 'Invalid manager ID format.', status: 400 };
    }
    const managerExists = await prisma.employee.findUnique({
      where: { id: data.managerId },
      select: { id: true },
    });
    if (!managerExists) {
      return { error: 'Selected reporting manager does not exist.', status: 404 };
    }
  }

  let resolvedDepartmentName = data.department;
  if (data.departmentId) {
    if (!isValidObjectId(data.departmentId)) {
      return { error: 'Invalid department ID format.', status: 400 };
    }
    const dept = await prisma.department.findUnique({
      where: { id: data.departmentId },
      select: { id: true, name: true },
    });
    if (!dept) {
      return { error: 'Selected department does not exist.', status: 404 };
    }
    resolvedDepartmentName = dept.name;
  }

  const existingEmail = await prisma.employee.findUnique({
    where: { email: data.email },
    select: { id: true },
  });
  if (existingEmail) {
    return { error: 'An employee already exists with this email.', status: 409 };
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

  const created = await prisma.$transaction(async (tx) => {
    const employee = await tx.employee.create({
      data: {
        employeeId: data.employeeId,
        name: data.name,
        gender: data.gender,
        email: data.email,
        emailVerified: false,
        phone: data.phone,
        department: resolvedDepartmentName,
        departmentId: data.departmentId,
        designation: data.designation,
        managerId: data.managerId,
        role: data.role,
        status: 'Invited',
        employmentType: data.employmentType,
        address: data.address,
      },
      select: {
        id: true,
        employeeId: true,
        name: true,
        gender: true,
        email: true,
        emailVerified: true,
        phone: true,
        department: true,
        departmentId: true,
        designation: true,
        managerId: true,
        role: true,
        status: true,
        employmentType: true,
        createdAt: true,
      },
    });

    await tx.invitationToken.create({
      data: {
        employeeId: employee.id,
        tokenHash: hashToken(rawToken),
        expiresAt,
      },
    });

    return employee;
  });

  const activateUrl = `${getAppBaseUrl()}/activate?token=${encodeURIComponent(rawToken)}`;
  let emailSent = false;

  if (isMailerConfigured) {
    try {
      await sendEmployeeInvitationEmail({
        email: created.email,
        name: created.name,
        employeeId: created.employeeId,
        activateUrl,
      });
      emailSent = true;
    } catch (err) {
      console.error('Failed to send invitation email:', err?.message || err);
    }
  }

  await writeAuditLog({
    actorId: actor.id,
    action: 'ADMIN_EMPLOYEE_CREATED',
    module: 'employees',
    targetType: 'Employee',
    targetId: created.id,
    metadata: {
      employeeId: created.employeeId,
      assignedRole: created.role,
      emailSent,
    },
    ipAddress,
  });

  return {
    employee: created,
    emailSent,
    status: 201,
  };
}
