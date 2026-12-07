import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { hashPassword } from '../../../../lib/auth';
import { writeAuditLog } from '../../../../lib/audit';
import { hashToken } from '../../../../lib/mailer';
import { consumeRateLimit, getClientIp, verifyCsrf } from '../../../../lib/security';

const RATE_WINDOW_MS = 15 * 60 * 1000;

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const ipAddress = getClientIp(request);

  try {
    const rate = await consumeRateLimit({
      key: `reset:${ipAddress}`,
      maxAttempts: 10,
      windowMs: RATE_WINDOW_MS,
    });

    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many attempts. Try again in ${rate.retryAfterSeconds} seconds.` },
        { status: 429 }
      );
    }

    const body = await request.json();
    const token = String(body.token || '').trim();
    const password = String(body.password || '');

    if (!token) {
      return NextResponse.json(
        { error: 'Reset token is missing or invalid.' },
        { status: 400 }
      );
    }

    if (password.length < 8 || password.length > 128) {
      return NextResponse.json(
        { error: 'Password must be between 8 and 128 characters.' },
        { status: 400 }
      );
    }

    const tokenHash = hashToken(token);
    const resetRecord = await prisma.passwordResetToken.findFirst({
      where: { tokenHash },
    });

    if (!resetRecord || resetRecord.expiresAt < new Date()) {
      return NextResponse.json(
        { error: 'Reset link is invalid or has expired. Please request a new one.' },
        { status: 400 }
      );
    }

    const employee = await prisma.employee.findUnique({
      where: { email: resetRecord.email },
    });

    if (!employee) {
      return NextResponse.json(
        { error: 'Employee account not found.' },
        { status: 404 }
      );
    }

    const passwordHash = await hashPassword(password);

    await prisma.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: employee.id },
        data: {
          passwordHash,
          tokenVersion: { increment: 1 },
        },
      });

      await tx.userSession.deleteMany({
        where: { employeeId: employee.id },
      });

      await tx.passwordResetToken.delete({
        where: { id: resetRecord.id },
      });
    });

    await writeAuditLog({
      actorId: employee.id,
      action: 'AUTH_PASSWORD_RESET_COMPLETED',
      module: 'auth',
      targetType: 'Employee',
      targetId: employee.id,
      ipAddress,
    });

    return NextResponse.json({
      message: 'Password updated successfully. Previous sessions have been signed out.',
    });
  } catch (err) {
    console.error('Reset password error:', err);
    return NextResponse.json(
      { error: 'Failed to reset password.' },
      { status: 500 }
    );
  }
}
