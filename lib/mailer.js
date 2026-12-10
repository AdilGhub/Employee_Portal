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
    from: `"Employee Portal" <${SMTP_USER}>`,
    to: email,
    subject: 'Employee Portal — Email Verification Code',
    text: `Your Employee Portal verification OTP is ${otp}. It expires in 60 seconds. If you did not request this code, please ignore this email.`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; background-color: #f8fafc; padding: 32px 16px;">
        <div style="max-width: 520px; margin: 0 auto; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
          <div style="background: linear-gradient(135deg, #1e293b, #312e81); padding: 20px 24px; color: #ffffff;">
            <div style="font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.85;">Employee Portal</div>
            <h2 style="margin: 6px 0 0; font-size: 20px; font-weight: 600;">Email Verification Code</h2>
          </div>
          <div style="padding: 24px; color: #334155; font-size: 14px; line-height: 1.6;">
            <p style="margin-top: 0;">Hello,</p>
            <p>Use the one-time verification code below to verify your email address (<strong>${email}</strong>) and complete your registration:</p>
            <div style="margin: 24px 0; padding: 16px; background-color: #f1f5f9; border: 1px dashed #94a3b8; border-radius: 8px; text-align: center;">
              <span style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1e293b;">${otp}</span>
            </div>
            <p style="margin-bottom: 0; color: #475569;">This verification code is valid for <strong>1 minute (60 seconds)</strong>. For your security, never share this code with anyone.</p>
          </div>
          <div style="background-color: #f8fafc; padding: 14px 24px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">
            If you did not initiate this registration request, you may safely ignore this email.
          </div>
        </div>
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
