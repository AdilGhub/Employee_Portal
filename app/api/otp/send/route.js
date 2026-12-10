import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { hashOtp, hashToken, isMailerConfigured, sendOtpEmail } from '../../../../lib/mailer.js';
import { consumeRateLimit, getClientIp, verifyCsrf } from '../../../../lib/security.js';
import { requireAuth } from '../../../../lib/session.js';
import { EMAIL_REGEX } from '../../../../lib/validation.js';

const OTP_TTL_MS = 60 * 1000;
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
    const inviteToken = String(body.inviteToken || '').trim();
    const purpose = String(body.purpose || '').trim().toLowerCase();

    if (!EMAIL_REGEX.test(email)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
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
        include: {
          employee: { select: { email: true, status: true } },
        },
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
      if (existing) {
        return NextResponse.json(
          { error: 'An account with this email already exists. Please sign in instead.' },
          { status: 409 }
        );
      }
      authorized = true;
    }

    if (!authorized) {
      return NextResponse.json(
        { error: 'Authentication or valid invitation token is required.' },
        { status: 401 }
      );
    }

    const rate = await consumeRateLimit({
      key: `otp_send:${email}`,
      maxAttempts: 5,
      windowMs: RATE_WINDOW_MS,
    });

    if (!rate.allowed) {
      return NextResponse.json(
        { error: `Too many OTP requests. Try again in ${rate.retryAfterSeconds} seconds.` },
        { status: 429 }
      );
    }

    if (ipAddress !== 'untrusted') {
      const ipRate = await consumeRateLimit({
        key: `otp_send_ip:${ipAddress}`,
        maxAttempts: 15,
        windowMs: RATE_WINDOW_MS,
      });
      if (!ipRate.allowed) {
        return NextResponse.json(
          { error: `Too many OTP requests from this network. Try again in ${ipRate.retryAfterSeconds} seconds.` },
          { status: 429 }
        );
      }
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    await prisma.emailOtp.upsert({
      where: { email },
      update: {
        otpHash: hashOtp(email, otp),
        attempts: 0,
        verified: false,
        expiresAt,
      },
      create: {
        email,
        otpHash: hashOtp(email, otp),
        attempts: 0,
        verified: false,
        expiresAt,
      },
    });

    await sendOtpEmail(email, otp);

    return NextResponse.json({ message: `OTP sent to ${email}.` });
  } catch (err) {
    console.error('Failed to send OTP:', err);
    return NextResponse.json(
      { error: err.message || 'Failed to send verification OTP.' },
      { status: 500 }
    );
  }
}
