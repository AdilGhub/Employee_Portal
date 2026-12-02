import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { hashOtp } from '../../../../lib/mailer';
import { EMAIL_REGEX } from '../../../../lib/validation';

const MAX_OTP_ATTEMPTS = 5;

export async function POST(request) {
  try {
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const otp = String(body.otp || '').trim();

    if (!EMAIL_REGEX.test(email) || !/^\d{6}$/.test(otp)) {
      return NextResponse.json(
        { error: 'Enter a valid email and 6-digit OTP.' },
        { status: 400 }
      );
    }

    const record = await prisma.emailOtp.findUnique({ where: { email } });
    if (!record || record.expiresAt < new Date()) {
      return NextResponse.json(
        { error: 'OTP expired or not found. Please request a new OTP.' },
        { status: 400 }
      );
    }

    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      return NextResponse.json(
        { error: 'Too many invalid attempts. Please request a new OTP.' },
        { status: 429 }
      );
    }

    if (record.otpHash !== hashOtp(email, otp)) {
      await prisma.emailOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      return NextResponse.json(
        { error: 'Invalid OTP. Please try again.' },
        { status: 400 }
      );
    }

    await prisma.emailOtp.update({
      where: { id: record.id },
      data: { verified: true },
    });

    return NextResponse.json({
      message: 'Email verified successfully.',
      verified: true,
    });
  } catch (err) {
    console.error('Failed to verify OTP:', err);
    return NextResponse.json(
      { error: 'Failed to verify OTP.' },
      { status: 500 }
    );
  }
}
