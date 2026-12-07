import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { writeAuditLog } from '../../../../lib/audit.js';
import { hashToken, isMailerConfigured, sendPasswordResetEmail } from '../../../../lib/mailer.js';
import {
  consumeRateLimit,
  getAppBaseUrl,
  getClientIp,
  verifyCsrf,
} from '../../../../lib/security.js';
import { EMAIL_REGEX } from '../../../../lib/validation.js';

const RESET_TTL_MS = 15 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const ipAddress = getClientIp(request);

  try {
    if (!isMailerConfigured) {
      return NextResponse.json(
        { error: 'Gmail SMTP is not configured. Set SMTP_USER and SMTP_PASS in .env.' },
        { status: 500 }
      );
    }

    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    const acctRate = await consumeRateLimit({
      key: `forgot_acct:${email}`,
      maxAttempts: 5,
      windowMs: RATE_WINDOW_MS,
    });

    if (!acctRate.allowed) {
      return NextResponse.json(
        { error: `Too many password reset requests. Try again in ${acctRate.retryAfterSeconds} seconds.` },
        { status: 429 }
      );
    }

    if (ipAddress !== 'untrusted') {
      const ipRate = await consumeRateLimit({
        key: `forgot_ip:${ipAddress}`,
        maxAttempts: 15,
        windowMs: RATE_WINDOW_MS,
      });
      if (!ipRate.allowed) {
        return NextResponse.json(
          { error: `Too many requests from this network. Try again in ${ipRate.retryAfterSeconds} seconds.` },
          { status: 429 }
        );
      }
    }

    const employee = await prisma.employee.findUnique({ where: { email } });
    if (!employee || employee.status === 'Inactive' || employee.status === 'Suspended') {
      await writeAuditLog({
        action: 'AUTH_PASSWORD_RESET_UNKNOWN',
        module: 'auth',
        metadata: { email },
        ipAddress,
      });
      return NextResponse.json({
        message: 'If an active account matches that email, a password reset link has been sent.',
      });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + RESET_TTL_MS);

    await prisma.passwordResetToken.upsert({
      where: { email },
      update: {
        tokenHash: hashToken(rawToken),
        expiresAt,
      },
      create: {
        email,
        tokenHash: hashToken(rawToken),
        expiresAt,
      },
    });

    const resetUrl = `${getAppBaseUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;

    await sendPasswordResetEmail(email, resetUrl);

    await writeAuditLog({
      actorId: employee.id,
      action: 'AUTH_PASSWORD_RESET_REQUESTED',
      module: 'auth',
      targetType: 'Employee',
      targetId: employee.id,
      ipAddress,
    });

    return NextResponse.json({
      message: 'If an active account matches that email, a password reset link has been sent.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to send password reset link.' },
      { status: 500 }
    );
  }
}
