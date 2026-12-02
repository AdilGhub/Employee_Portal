import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { hashToken, isMailerConfigured, sendPasswordResetEmail } from '../../../../lib/mailer';
import { EMAIL_REGEX } from '../../../../lib/validation';

const RESET_TTL_MS = 15 * 60 * 1000;

export async function POST(request) {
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

    const employee = await prisma.employee.findFirst({ where: { email } });
    if (!employee) {
      return NextResponse.json(
        { error: 'No employee found with that email address.' },
        { status: 404 }
      );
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

    const origin =
      request.headers.get('origin') ||
      process.env.NEXT_PUBLIC_APP_URL ||
      'http://localhost:3100';
    const resetUrl = `${origin}/reset-password?token=${encodeURIComponent(rawToken)}`;

    await sendPasswordResetEmail(email, resetUrl);

    return NextResponse.json({
      message: `Password reset link sent to ${email}.`,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to send password reset link.' },
      { status: 500 }
    );
  }
}
