import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { hashOtp, hashToken } from '../../../../lib/mailer.js';
import { consumeRateLimit, verifyCsrf } from '../../../../lib/security.js';
import { requireAuth } from '../../../../lib/session.js';
import { EMAIL_REGEX } from '../../../../lib/validation.js';

const MAX_OTP_ATTEMPTS = 5;
const RATE_WINDOW_MS = 15 * 60 * 1000;

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  try {
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const otp = String(body.otp || '').trim();
    const inviteToken = String(body.inviteToken || '').trim();
    const purpose = String(body.purpose || '').trim().toLowerCase();

    if (!EMAIL_REGEX.test(email) || !/^\d{6}$/.test(otp)) {
      return NextResponse.json(
        { error: 'Enter a valid email and 6-digit OTP.' },
        { status: 400 }
      );
    }

    let authorized = false;
    const auth = await requireAuth(request);
    if (!auth.errorResponse && auth.user.email === email) {
      authorized = true;
    } else if (inviteToken) {
      const invite = await prisma.invitationToken.findUnique({
        where: { tokenHash: hashToken(inviteToken) },
        include: { employee: { select: { email: true, status: true } } },
      });
      if (
        invite &&
        invite.expiresAt > new Date() &&
        invite.employee.status === 'Invited' &&
        invite.employee.email === email
      ) {
        authorized = true;
      }
    } else if (purpose === 'signup') {
      const existing = await prisma.employee.findUnique({
        where: { email },
        select: { id: true },
      });
      if (!existing) {
        authorized = true;
      }
    }

    if (!authorized) {
      return NextResponse.json(
        { error: 'Authentication or valid invitation token is required.' },
        { status: 401 }
      );
    }

    const rate = await consumeRateLimit({
      key: `otp_verify:${email}`,
      maxAttempts: 10,
      windowMs: RATE_WINDOW_MS,
    });

    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many verification attempts. Try again in ${rate.retryAfterSeconds} seconds.` },
        { status: 429 }
      );
    }

    const now = new Date();
    const consumed = await prisma.emailOtp.updateMany({
      where: {
        email,
        verified: false,
        otpHash: hashOtp(email, otp),
        expiresAt: { gt: now },
        attempts: { lt: MAX_OTP_ATTEMPTS },
      },
      data: {
        verified: true,
      },
    });

    if (consumed.count === 1) {
      return NextResponse.json({
        message: 'Email verified successfully.',
        verified: true,
      });
    }

    const record = await prisma.emailOtp.findUnique({ where: { email } });
    if (!record || record.expiresAt <= now) {
      return NextResponse.json(
        { error: 'OTP expired or not found. Please request a new OTP.' },
        { status: 400 }
      );
    }

    if (record.verified) {
      return NextResponse.json(
        { error: 'OTP has already been used. Please request a new OTP.' },
        { status: 400 }
      );
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      return NextResponse.json(
        { error: 'Too many invalid attempts. Please request a new OTP.' },
        { status: 429 }
      );
    }

    await prisma.emailOtp.updateMany({
      where: {
        id: record.id,
        verified: false,
        attempts: { lt: MAX_OTP_ATTEMPTS },
      },
      data: { attempts: { increment: 1 } },
    });

    return NextResponse.json(
      { error: 'Invalid OTP. Please try again.' },
      { status: 400 }
    );
  } catch (err) {
    console.error('Failed to verify OTP:', err);
    return NextResponse.json(
      { error: 'Failed to verify OTP.' },
      { status: 500 }
    );
  }
}
