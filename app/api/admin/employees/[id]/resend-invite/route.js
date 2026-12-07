import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma';
import { writeAuditLog } from '../../../../../../lib/audit';
import { hashToken, isMailerConfigured, sendEmployeeInvitationEmail } from '../../../../../../lib/mailer';
import { getAppBaseUrl, getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../lib/security.js';
import { requireRole } from '../../../../../../lib/session';

const INVITE_TTL_MS = 48 * 60 * 60 * 1000;

export async function POST(request, context) {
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
    return NextResponse.json({ error: 'Invalid employee ID.' }, { status: 400 });
  }

  try {
    const employee = await prisma.employee.findUnique({ where: { id } });
    if (!employee) {
      return NextResponse.json({ error: 'Employee not found.' }, { status: 404 });
    }

    if (employee.status !== 'Invited') {
      return NextResponse.json(
        { error: 'Invitation can only be resent for accounts with Invited status.' },
        { status: 400 }
      );
    }

    if (!isMailerConfigured) {
      return NextResponse.json(
        { error: 'Gmail SMTP is not configured. Set SMTP_USER and SMTP_PASS in .env.' },
        { status: 500 }
      );
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

    await prisma.invitationToken.upsert({
      where: { employeeId: employee.id },
      update: { tokenHash: hashToken(rawToken), expiresAt },
      create: { employeeId: employee.id, tokenHash: hashToken(rawToken), expiresAt },
    });

    const activateUrl = `${getAppBaseUrl()}/activate?token=${encodeURIComponent(rawToken)}`;

    await sendEmployeeInvitationEmail({
      email: employee.email,
      name: employee.name,
      employeeId: employee.employeeId,
      activateUrl,
    });

    await writeAuditLog({
      actorId: auth.user.id,
      action: 'ADMIN_INVITE_RESENT',
      module: 'employees',
      targetType: 'Employee',
      targetId: employee.id,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ message: `Invitation email resent to ${employee.email}.` });
  } catch (err) {
    console.error('Resend invite failed:', err);
    return NextResponse.json(
      { error: 'Failed to resend invitation email.' },
      { status: 500 }
    );
  }
}
