import crypto from 'crypto';
import nodemailer from 'nodemailer';

const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;

export const isMailerConfigured =
  Boolean(SMTP_USER && SMTP_PASS) &&
  SMTP_USER !== 'your-email@gmail.com' &&
  SMTP_PASS !== 'your-16-char-app-password';

export function hashOtp(email, otp) {
  return crypto
    .createHash('sha256')
    .update(`${email.toLowerCase()}:${otp}`)
    .digest('hex');
}

export async function sendOtpEmail(email, otp) {
  if (!isMailerConfigured) {
    throw new Error('Gmail SMTP is not configured. Set SMTP_USER and SMTP_PASS in .env.');
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: `"Employee Registration" <${SMTP_USER}>`,
    to: email,
    subject: 'Your Email Verification OTP',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
        <h2>Email Verification</h2>
        <p>Use the following one-time password (OTP) to verify your email address:</p>
        <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #2563eb; margin: 20px 0;">
          ${otp}
        </p>
        <p>This code expires in 1 minute.</p>
      </div>
    `,
  });
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

export async function sendPasswordResetEmail(email, resetUrl) {
  if (!isMailerConfigured) {
    throw new Error('Gmail SMTP is not configured. Set SMTP_USER and SMTP_PASS in .env.');
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: `"Employee Portal" <${SMTP_USER}>`,
    to: email,
    subject: 'Reset Your Employee Portal Password',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto;">
        <h2>Password Reset Request</h2>
        <p>Click the button below to set up a new password for your Employee Portal account:</p>
        <p style="margin: 24px 0;">
          <a
            href="${resetUrl}"
            style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 8px; font-weight: 600;"
          >
            Reset Password
          </a>
        </p>
        <p style="color: #475569; font-size: 13px;">
          Or copy and paste this link into your browser:<br />
          <a href="${resetUrl}">${resetUrl}</a>
        </p>
        <p style="color: #64748b; font-size: 13px;">This link expires in 15 minutes.</p>
      </div>
    `,
  });
}

export async function sendEmployeeInvitationEmail({ email, name, employeeId, activateUrl }) {
  if (!isMailerConfigured) {
    throw new Error('Gmail SMTP is not configured. Set SMTP_USER and SMTP_PASS in .env.');
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });

  await transporter.sendMail({
    from: `"Employee Portal" <${SMTP_USER}>`,
    to: email,
    subject: 'Activate Your Employee Portal Account',
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 540px; margin: 0 auto;">
        <h2>Welcome to the Employee Portal, ${name}</h2>
        <p>Your HR administrator has provisioned your employee account (<strong>${employeeId}</strong>).</p>
        <p>Click the button below to set your password and activate your account:</p>
        <p style="margin: 24px 0;">
          <a
            href="${activateUrl}"
            style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 8px; font-weight: 600;"
          >
            Activate Account
          </a>
        </p>
        <p style="color: #475569; font-size: 13px;">
          Or copy and paste this link into your browser:<br />
          <a href="${activateUrl}">${activateUrl}</a>
        </p>
        <p style="color: #64748b; font-size: 13px;">This invitation link expires in 48 hours.</p>
      </div>
    `,
  });
}
