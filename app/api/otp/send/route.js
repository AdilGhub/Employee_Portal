import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { hashOtp, isMailerConfigured, sendOtpEmail } from '../../../../lib/mailer';
import { EMAIL_REGEX } from '../../../../lib/validation';

const OTP_TTL_MS = 60 * 1000;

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

    const existingEmployee = await prisma.employee.findFirst({ where: { email } });
    if (existingEmployee) {
      return NextResponse.json(
        { error: 'An employee already exists with this email.' },
        { status: 409 }
      );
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
