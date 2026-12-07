import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { hashPassword } from '../../../../lib/auth';
import { writeAuditLog } from '../../../../lib/audit';
import { hashToken } from '../../../../lib/mailer';
import { createNotification } from '../../../../lib/notifications';
import { consumeRateLimit, getClientIp, verifyCsrf } from '../../../../lib/security';
import { validateActivationInput } from '../../../../lib/validation';

const ACTIVATE_WINDOW_MS = 15 * 60 * 1000;

export async function GET(request) {
  const ipAddress = getClientIp(request);
  const rate = await consumeRateLimit({
    key: `activate_preview:${ipAddress}`,
    maxAttempts: 20,
    windowMs: ACTIVATE_WINDOW_MS,
  });

  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Try again in ${rate.retryAfterSeconds} seconds.` },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const token = String(searchParams.get('token') || '').trim();

  if (!token) {
    return NextResponse.json({ error: 'Activation token is required.' }, { status: 400 });
  }

  const invite = await prisma.invitationToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: {
      employee: {
        select: {
          employeeId: true,
          name: true,
          email: true,
          department: true,
          designation: true,
          status: true,
        },
      },
    },
  });

  if (!invite || invite.expiresAt < new Date()) {
    return NextResponse.json(
      { error: 'Invitation link is invalid or has expired.' },
      { status: 404 }
    );
  }

  return NextResponse.json({ invitation: invite.employee });
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const ipAddress = getClientIp(request);

  try {
    const rate = await consumeRateLimit({
      key: `activate:${ipAddress}`,
      maxAttempts: 10,
      windowMs: ACTIVATE_WINDOW_MS,
    });

    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many activation attempts. Try again in ${rate.retryAfterSeconds} seconds.` },
        { status: 429 }
      );
    }

    const body = await request.json();
    const validated = validateActivationInput(body);
    if (validated.error) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const { token, password, phone, address } = validated.data;
    const tokenHash = hashToken(token);

    const invite = await prisma.invitationToken.findUnique({
      where: { tokenHash },
      include: { employee: true },
    });

    if (!invite || invite.expiresAt < new Date()) {
      return NextResponse.json(
        { error: 'Invitation link is invalid or has expired.' },
        { status: 400 }
      );
    }

    if (invite.employee.status === 'Inactive' || invite.employee.status === 'Suspended') {
      return NextResponse.json(
        { error: 'This account has been deactivated. Contact HR.' },
        { status: 403 }
      );
    }

    const passwordHash = await hashPassword(password);

    const activated = await prisma.$transaction(async (tx) => {
      const updated = await tx.employee.update({
        where: { id: invite.employeeId },
        data: {
          passwordHash,
          emailVerified: true,
          status: 'Active',
          tokenVersion: { increment: 1 },
          ...(phone !== undefined ? { phone } : {}),
          ...(address !== undefined ? { address } : {}),
        },
        select: {
          id: true,
          employeeId: true,
          name: true,
          email: true,
          role: true,
          status: true,
        },
      });

      await tx.invitationToken.delete({ where: { id: invite.id } });
      return updated;
    });

    await createNotification({
      employeeId: activated.id,
      title: 'Account Activated',
      message: `Welcome ${activated.name}! Your Employee Portal account is now active.`,
      type: 'success',
    });

    await writeAuditLog({
      actorId: activated.id,
      action: 'EMPLOYEE_ACTIVATED',
      module: 'auth',
      targetType: 'Employee',
      targetId: activated.id,
      metadata: { employeeId: activated.employeeId },
      ipAddress,
    });

    return NextResponse.json({
      message: 'Account activated successfully. You can now sign in.',
      employee: activated,
    });
  } catch (err) {
    console.error('Activation error:', err);
    return NextResponse.json(
      { error: 'Failed to activate employee account.' },
      { status: 500 }
    );
  }
}
