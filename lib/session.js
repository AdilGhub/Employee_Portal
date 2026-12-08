import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { prisma } from './prisma.js';
import { SESSION_COOKIE_NAME, verifyAuthToken } from './auth.js';
import { getPortalCapabilities } from './rbac.js';

export const SAFE_SELF_SELECT = {
  id: true,
  employeeId: true,
  name: true,
  gender: true,
  email: true,
  emailVerified: true,
  phone: true,
  department: true,
  departmentId: true,
  designation: true,
  managerId: true,
  role: true,
  status: true,
  joiningDate: true,
  employmentType: true,
  address: true,
  createdAt: true,
};

const INTERNAL_AUTH_SELECT = {
  ...SAFE_SELF_SELECT,
  tokenVersion: true,
};

export const PUBLIC_DIRECTORY_SELECT = {
  id: true,
  employeeId: true,
  name: true,
  email: true,
  department: true,
  departmentId: true,
  designation: true,
  managerId: true,
  status: true,
};

function stripInternalAuthFields(employee) {
  const { tokenVersion: _ignored, ...safeUser } = employee;
  return safeUser;
}

export async function getSessionUserFromToken(token) {
  const decoded = verifyAuthToken(token);
  if (!decoded?.sub || typeof decoded.jti !== 'string' || typeof decoded.tokenVersion !== 'number') {
    return null;
  }

  const [employee, session] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: decoded.sub },
      select: INTERNAL_AUTH_SELECT,
    }),
    prisma.userSession.findUnique({
      where: { jti: decoded.jti },
      select: { employeeId: true, expiresAt: true },
    }),
  ]);

  if (!employee || employee.status !== 'Active') {
    return null;
  }

  if (decoded.tokenVersion !== employee.tokenVersion) {
    return null;
  }

  if (!session || session.employeeId !== employee.id || session.expiresAt <= new Date()) {
    return null;
  }

  return stripInternalAuthFields(employee);
}

export async function getServerSessionUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getSessionUserFromToken(token);
}

export async function requireAuth(request, { allowDemoViewer = false } = {}) {
  const token = request.cookies?.get(SESSION_COOKIE_NAME)?.value;
  if (!token) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Authentication required.' },
        { status: 401 }
      ),
    };
  }

  const decoded = verifyAuthToken(token);
  if (!decoded?.sub || typeof decoded.jti !== 'string' || typeof decoded.tokenVersion !== 'number') {
    return {
      errorResponse: NextResponse.json(
        { error: 'Invalid or expired session.' },
        { status: 401 }
      ),
    };
  }

  const [employee, session] = await Promise.all([
    prisma.employee.findUnique({
      where: { id: decoded.sub },
      select: INTERNAL_AUTH_SELECT,
    }),
    prisma.userSession.findUnique({
      where: { jti: decoded.jti },
      select: { employeeId: true, expiresAt: true },
    }),
  ]);

  if (!employee) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Account not found.' },
        { status: 401 }
      ),
    };
  }

  if (employee.status !== 'Active') {
    return {
      errorResponse: NextResponse.json(
        { error: `Account is ${employee.status.toLowerCase()}. Access denied.` },
        { status: 403 }
      ),
    };
  }

  if (decoded.tokenVersion !== employee.tokenVersion) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Session invalidated. Please sign in again.' },
        { status: 401 }
      ),
    };
  }

  if (!session || session.employeeId !== employee.id || session.expiresAt <= new Date()) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Session expired or revoked. Please sign in again.' },
        { status: 401 }
      ),
    };
  }

  const safeUser = stripInternalAuthFields(employee);

  if (!allowDemoViewer && safeUser.role === 'DEMO_VIEWER') {
    return {
      errorResponse: NextResponse.json(
        { error: 'Demo Viewer accounts are restricted to read-only demo endpoints.' },
        { status: 403 }
      ),
    };
  }

  return {
    user: {
      ...safeUser,
      capabilities: getPortalCapabilities(safeUser.role),
    },
    jti: decoded.jti,
  };
}

export async function requireDemoViewer(request) {
  const auth = await requireAuth(request, { allowDemoViewer: true });
  if (auth.errorResponse) {
    return auth;
  }
  if (auth.user.role !== 'DEMO_VIEWER') {
    return {
      errorResponse: NextResponse.json(
        { error: 'Forbidden: Demo Viewer account required.' },
        { status: 403 }
      ),
    };
  }
  return auth;
}

export async function requireRole(request, allowedRoles) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth;
  }

  if (!allowedRoles.includes(auth.user.role)) {
    return {
      errorResponse: NextResponse.json(
        { error: 'Forbidden: insufficient permissions.' },
        { status: 403 }
      ),
    };
  }

  return auth;
}
