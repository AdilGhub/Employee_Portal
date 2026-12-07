import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import {
  getSessionCookieOptions,
  SESSION_MAX_AGE_SECONDS,
  signAuthToken,
  verifyPassword,
} from '../../../../lib/auth.js';
import { writeAuditLog } from '../../../../lib/audit.js';
import { getPortalCapabilities } from '../../../../lib/rbac.js';
import {
  consumeRateLimit,
  getClientIp,
  resetRateLimit,
  verifyCsrf,
} from '../../../../lib/security.js';
import { SAFE_SELF_SELECT } from '../../../../lib/session.js';
import { EMAIL_REGEX } from '../../../../lib/validation.js';

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_ACCOUNT_LOGIN_ATTEMPTS = 5;
const MAX_IP_LOGIN_ATTEMPTS = 20;

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const ipAddress = getClientIp(request);

  try {
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!EMAIL_REGEX.test(email) || !password) {
      return NextResponse.json(
        { error: 'Please enter a valid email address and password.' },
        { status: 400 }
      );
    }

    const acctRateKey = `login_acct:${email}`;
    const acctRate = await consumeRateLimit({
      key: acctRateKey,
      maxAttempts: MAX_ACCOUNT_LOGIN_ATTEMPTS,
      windowMs: LOGIN_WINDOW_MS,
    });

    if (!acctRate.allowed) {
      await writeAuditLog({
        action: 'AUTH_LOGIN_RATE_LIMITED',
        module: 'auth',
        targetType: 'Employee',
        metadata: { email, scope: 'account' },
        ipAddress,
      });
      return NextResponse.json(
        { error: `Too many login attempts for this account. Try again in ${acctRate.retryAfterSeconds} seconds.` },
        { status: 429 }
      );
    }

    if (ipAddress !== 'untrusted') {
      const ipRate = await consumeRateLimit({
        key: `login_ip:${ipAddress}`,
        maxAttempts: MAX_IP_LOGIN_ATTEMPTS,
        windowMs: LOGIN_WINDOW_MS,
      });
      if (!ipRate.allowed) {
        return NextResponse.json(
          { error: `Too many login attempts from this network. Try again in ${ipRate.retryAfterSeconds} seconds.` },
          { status: 429 }
        );
      }
    }

    const employee = await prisma.employee.findUnique({ where: { email } });
    if (!employee || !employee.passwordHash) {
      await writeAuditLog({
        action: 'AUTH_LOGIN_FAILED',
        module: 'auth',
        targetType: 'Employee',
        metadata: { email, reason: 'invalid_credentials' },
        ipAddress,
      });
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    const passwordValid = await verifyPassword(password, employee.passwordHash);
    if (!passwordValid) {
      await writeAuditLog({
        actorId: employee.id,
        action: 'AUTH_LOGIN_FAILED',
        module: 'auth',
        targetType: 'Employee',
        targetId: employee.id,
        metadata: { email, reason: 'wrong_password' },
        ipAddress,
      });
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    if (employee.status === 'Invited') {
      return NextResponse.json(
        { error: 'Your account is not activated yet. Please open your invitation link.' },
        { status: 403 }
      );
    }

    if (employee.status === 'Inactive' || employee.status === 'Suspended') {
      await writeAuditLog({
        actorId: employee.id,
        action: 'AUTH_LOGIN_BLOCKED',
        module: 'auth',
        targetType: 'Employee',
        targetId: employee.id,
        metadata: { status: employee.status },
        ipAddress,
      });
      return NextResponse.json(
        { error: `Your account is ${employee.status.toLowerCase()}. Contact your administrator.` },
        { status: 403 }
      );
    }

    let activeEmployee = employee;
    if (employee.status !== 'Active') {
      activeEmployee = await prisma.employee.update({
        where: { id: employee.id },
        data: { status: 'Active' },
      });
    }

    await resetRateLimit(acctRateKey);

    const safeUser = await prisma.employee.findUnique({
      where: { id: activeEmployee.id },
      select: {
        ...SAFE_SELF_SELECT,
        tokenVersion: true,
      },
    });

    const jti = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);

    await prisma.userSession.create({
      data: {
        jti,
        employeeId: safeUser.id,
        expiresAt,
      },
    });

    const token = signAuthToken(safeUser, jti);
    const { tokenVersion: _ignored, ...clientUser } = safeUser;

    await writeAuditLog({
      actorId: clientUser.id,
      action: 'AUTH_LOGIN_SUCCESS',
      module: 'auth',
      targetType: 'Employee',
      targetId: clientUser.id,
      metadata: { role: clientUser.role },
      ipAddress,
    });

    const response = NextResponse.json({
      message: `Welcome, ${clientUser.name}!`,
      user: {
        ...clientUser,
        capabilities: getPortalCapabilities(clientUser.role),
      },
    });

    response.cookies.set({
      ...getSessionCookieOptions(),
      value: token,
    });
    return response;
  } catch (err) {
    console.error('Login failed:', err);
    return NextResponse.json(
      { error: 'Unable to log in right now.' },
      { status: 500 }
    );
  }
}
