import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import {
  getSessionCookieOptions,
  hashPassword,
  SESSION_MAX_AGE_SECONDS,
  signAuthToken,
} from '../../../../lib/auth.js';
import { createNotification } from '../../../../lib/notifications.js';
import { consumeRateLimit, getClientIp, verifyCsrf } from '../../../../lib/security.js';
import {
  validateSelfSignupAccountInput,
  validateSelfSignupInput,
} from '../../../../lib/validation.js';

export const dynamic = 'force-dynamic';

const SIGNUP_WINDOW_MS = 15 * 60 * 1000;
const OTP_VERIFIED_MAX_AGE_MS = 15 * 60 * 1000;

const DEFAULT_DEPARTMENTS = [
  'Administration',
  'Customer Support',
  'Engineering',
  'Executive',
  'Finance',
  'Human Resources',
  'IT & Security',
  'Legal & Compliance',
  'Operations',
  'Product',
  'Quality Assurance',
  'Research & Development',
  'Sales & Marketing',
];

export async function GET() {
  try {
    const depts = await prisma.department.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    });
    const merged = Array.from(
      new Set([...DEFAULT_DEPARTMENTS, ...depts.map((d) => d.name).filter(Boolean)])
    ).sort((a, b) => a.localeCompare(b));
    return NextResponse.json({ departments: merged });
  } catch {
    return NextResponse.json({ departments: DEFAULT_DEPARTMENTS });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const ipAddress = getClientIp(request);

  try {
    if (ipAddress !== 'untrusted') {
      const ipRate = await consumeRateLimit({
        key: `signup_ip:${ipAddress}`,
        maxAttempts: 15,
        windowMs: SIGNUP_WINDOW_MS,
      });
      if (!ipRate.allowed) {
        return NextResponse.json(
          { error: `Too many signup attempts. Try again in ${ipRate.retryAfterSeconds} seconds.` },
          { status: 429 }
        );
      }
    }

    const body = await request.json();
    const isMinimalActivate = body?.mode === 'activate_minimal';
    const validated = isMinimalActivate
      ? validateSelfSignupAccountInput(body)
      : validateSelfSignupInput(body);
    if (validated.error) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const data = validated.data;

    const emailRate = await consumeRateLimit({
      key: `signup_email:${data.email}`,
      maxAttempts: 5,
      windowMs: SIGNUP_WINDOW_MS,
    });
    if (!emailRate.allowed) {
      return NextResponse.json(
        { error: `Too many attempts for this email. Try again in ${emailRate.retryAfterSeconds} seconds.` },
        { status: 429 }
      );
    }

    const existing = await prisma.employee.findUnique({
      where: { email: data.email },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists. Please sign in.' },
        { status: 409 }
      );
    }

    const otpRecord = await prisma.emailOtp.findUnique({
      where: { email: data.email },
    });
    if (
      !otpRecord ||
      !otpRecord.verified ||
      Date.now() - new Date(otpRecord.updatedAt).getTime() > OTP_VERIFIED_MAX_AGE_MS
    ) {
      return NextResponse.json(
        { error: 'Email verification via OTP is required before creating an account.' },
        { status: 400 }
      );
    }

    const deptName = isMinimalActivate ? 'Pending Onboarding' : data.department;
    const deptRecord = !isMinimalActivate
      ? await prisma.department.findFirst({ where: { name: deptName }, select: { id: true } })
      : null;

    const passwordHash = await hashPassword(data.password);
    const employeeId = `EMP-${crypto.randomInt(100000, 999999)}`;

    const created = await prisma.$transaction(async (tx) => {
      const consumedOtp = await tx.emailOtp.deleteMany({
        where: { email: data.email, verified: true },
      });
      if (consumedOtp.count !== 1) {
        throw new Error('OTP_ALREADY_CONSUMED');
      }

      const emp = await tx.employee.create({
        data: {
          employeeId,
          name: data.name,
          gender: isMinimalActivate ? 'Prefer not to say' : data.gender,
          email: data.email,
          emailVerified: true,
          phone: isMinimalActivate ? '0000000000' : data.phone,
          department: deptName,
          departmentId: deptRecord?.id || null,
          designation: isMinimalActivate ? null : data.designation,
          employmentType: isMinimalActivate ? 'Full-Time' : data.employmentType,
          workLocation: isMinimalActivate ? null : data.workLocation,
          address: isMinimalActivate ? 'Pending Onboarding' : data.address,
          role: 'EMPLOYEE',
          status: 'Active',
          passwordHash,
          tokenVersion: 1,
        },
        select: {
          id: true,
          employeeId: true,
          name: true,
          email: true,
          department: true,
          designation: true,
          role: true,
          status: true,
          tokenVersion: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: emp.id,
          action: 'EMPLOYEE_SELF_SIGNUP',
          module: 'auth',
          targetType: 'Employee',
          targetId: emp.id,
          metadata: {
            employeeId: emp.employeeId,
            department: emp.department,
            mode: isMinimalActivate ? 'activate_minimal' : 'full',
          },
          ipAddress,
        },
      });

      return emp;
    });

    try {
      const admins = await prisma.employee.findMany({
        where: { role: { in: ['HR_ADMIN', 'SUPER_ADMIN'] }, status: 'Active' },
        select: { id: true },
        take: 10,
      });
      for (const admin of admins) {
        await createNotification({
          employeeId: admin.id,
          title: 'New Employee Registered',
          message: `${created.name} (${created.employeeId}) registered via self-signup.`,
          type: 'info',
          link: '/admin/employees',
        });
      }
    } catch {
      // ignore notification failure
    }

    const { tokenVersion: _tv, ...safeEmployee } = created;
    const response = NextResponse.json(
      {
        message: 'Employee account registered and verified successfully!',
        registered: true,
        employee: safeEmployee,
      },
      { status: 201 }
    );

    if (isMinimalActivate) {
      const jti = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
      await prisma.userSession.create({
        data: {
          jti,
          employeeId: created.id,
          expiresAt,
        },
      });
      const token = signAuthToken(created, jti);
      response.cookies.set({
        ...getSessionCookieOptions(),
        value: token,
      });
    }

    return response;
  } catch (err) {
    if (err?.message === 'OTP_ALREADY_CONSUMED') {
      return NextResponse.json(
        { error: 'Email verification was already used. Please request a new OTP.' },
        { status: 409 }
      );
    }
    if (err?.code === 'P2002') {
      return NextResponse.json(
        { error: 'An account with this email or employee ID already exists.' },
        { status: 409 }
      );
    }
    console.error('Self-signup failed:', err);
    return NextResponse.json(
      { error: 'Failed to complete registration.' },
      { status: 500 }
    );
  }
}
