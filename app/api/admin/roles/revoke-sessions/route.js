import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma';
import { writeAuditLog } from '../../../../../lib/audit';
import { ADMIN_PORTAL_ROLES, DEMO_ROLE, canUpdateEmployeeStatus } from '../../../../../lib/rbac';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../lib/security';
import { requireRole } from '../../../../../lib/session';

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const targetId = String(body?.employeeId || '').trim();
  if (!isValidObjectId(targetId)) {
    return NextResponse.json({ error: 'Valid employeeId is required.' }, { status: 400 });
  }

  try {
    const target = await prisma.employee.findUnique({
      where: { id: targetId },
      select: { id: true, employeeId: true, name: true, role: true, isDemo: true },
    });
    if (!target) {
      return NextResponse.json({ error: 'Employee not found.' }, { status: 404 });
    }
    if (target.role === DEMO_ROLE || target.isDemo) {
      return NextResponse.json(
        { error: 'Forbidden: cannot modify DEMO_VIEWER or demo records.' },
        { status: 403 }
      );
    }

    const isSelf = auth.user.id === target.id;
    if (auth.user.role === 'HR_ADMIN' && ADMIN_PORTAL_ROLES.includes(target.role)) {
      return NextResponse.json(
        { error: 'Forbidden: HR_ADMIN cannot revoke administrator sessions.' },
        { status: 403 }
      );
    }
    if (!canUpdateEmployeeStatus(auth.user.role, target.role, isSelf)) {
      return NextResponse.json(
        { error: 'Forbidden: you cannot revoke sessions for this account.' },
        { status: 403 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: target.id },
        data: { tokenVersion: { increment: 1 } },
      });
      const deleted = await tx.userSession.deleteMany({
        where: { employeeId: target.id },
      });
      return { revokedSessions: deleted.count || 0 };
    });

    await writeAuditLog({
      actorId: auth.user.id,
      action: 'ADMIN_SESSIONS_REVOKED',
      module: 'auth',
      targetType: 'Employee',
      targetId: target.id,
      metadata: {
        targetEmployeeId: target.employeeId,
        targetRole: target.role,
        revokedSessions: result.revokedSessions,
      },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({
      message: `Revoked active sessions for ${target.name}.`,
      revokedSessions: result.revokedSessions,
    });
  } catch (err) {
    console.error('Session revocation failed:', err);
    return NextResponse.json({ error: 'Failed to revoke sessions.' }, { status: 500 });
  }
}
