import { NextResponse } from 'next/server';
import { prisma } from './prisma.js';
import { requireAuth } from './session.js';
import { verifyCsrf, getClientIp, isValidObjectId } from './security.js';

export const SERVICE_DEPARTMENTS = ['HR', 'IT', 'FINANCE', 'FACILITIES'];
export const TICKET_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const TICKET_STATUSES = [
  'SUBMITTED',
  'TRIAGED',
  'ASSIGNED',
  'IN_PROGRESS',
  'WAITING_FOR_EMPLOYEE',
  'WAITING_FOR_APPROVAL',
  'WAITING_FOR_EXTERNAL_PARTY',
  'ON_HOLD',
  'ESCALATED',
  'RESOLVED',
  'CLOSED',
  'REOPENED',
  'REJECTED',
  'CANCELLED',
];

export const VALID_STATUS_TRANSITIONS = {
  SUBMITTED: ['TRIAGED', 'ASSIGNED', 'WAITING_FOR_APPROVAL', 'IN_PROGRESS', 'REJECTED', 'CANCELLED', 'ESCALATED'],
  TRIAGED: ['ASSIGNED', 'WAITING_FOR_APPROVAL', 'IN_PROGRESS', 'ON_HOLD', 'REJECTED', 'CANCELLED', 'ESCALATED'],
  ASSIGNED: ['IN_PROGRESS', 'WAITING_FOR_EMPLOYEE', 'WAITING_FOR_APPROVAL', 'WAITING_FOR_EXTERNAL_PARTY', 'ON_HOLD', 'ESCALATED', 'RESOLVED', 'REJECTED', 'CANCELLED'],
  IN_PROGRESS: ['WAITING_FOR_EMPLOYEE', 'WAITING_FOR_APPROVAL', 'WAITING_FOR_EXTERNAL_PARTY', 'ON_HOLD', 'ESCALATED', 'RESOLVED', 'REJECTED'],
  WAITING_FOR_EMPLOYEE: ['IN_PROGRESS', 'ON_HOLD', 'ESCALATED', 'RESOLVED', 'CANCELLED'],
  WAITING_FOR_APPROVAL: ['IN_PROGRESS', 'ASSIGNED', 'REJECTED', 'CANCELLED', 'ESCALATED'],
  WAITING_FOR_EXTERNAL_PARTY: ['IN_PROGRESS', 'ON_HOLD', 'ESCALATED', 'RESOLVED'],
  ON_HOLD: ['IN_PROGRESS', 'ASSIGNED', 'ESCALATED', 'RESOLVED', 'REJECTED', 'CANCELLED'],
  ESCALATED: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_EMPLOYEE', 'WAITING_FOR_APPROVAL', 'RESOLVED', 'REJECTED'],
  RESOLVED: ['CLOSED', 'REOPENED'],
  REOPENED: ['ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_EMPLOYEE', 'ESCALATED', 'RESOLVED', 'REJECTED'],
  CLOSED: [],
  REJECTED: [],
  CANCELLED: [],
};

export const SLA_PAUSE_STATUSES = new Set([
  'WAITING_FOR_EMPLOYEE',
  'WAITING_FOR_APPROVAL',
  'WAITING_FOR_EXTERNAL_PARTY',
  'ON_HOLD',
]);

export const DEPARTMENT_ADMIN_ROLES = {
  HR: ['HR_ADMIN', 'SUPER_ADMIN'],
  IT: ['IT_ADMIN', 'SUPER_ADMIN'],
  FINANCE: ['FINANCE_ADMIN', 'SUPER_ADMIN'],
  FACILITIES: ['HR_ADMIN', 'IT_ADMIN', 'SUPER_ADMIN'],
};

export const ALL_SERVICE_ADMIN_ROLES = ['HR_ADMIN', 'IT_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN'];
export const ALL_PORTAL_ROLES = [
  'EMPLOYEE',
  'MANAGER',
  'HR_ADMIN',
  'FINANCE_ADMIN',
  'IT_ADMIN',
  'SUPER_ADMIN',
];

export class ServiceDeskError extends Error {
  constructor(message, status = 400, code = 'SERVICE_DESK_ERROR') {
    super(message);
    this.name = 'ServiceDeskError';
    this.status = status;
    this.code = code;
  }
}

export function assertObjectId(value, label = 'ID') {
  if (!isValidObjectId(value)) {
    throw new ServiceDeskError(`Invalid ${label}.`, 400, 'INVALID_ID');
  }
}

export function sanitizeText(value, maxLen = 2000, label = 'Text', required = false) {
  const s = String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim();
  if (required && !s) {
    throw new ServiceDeskError(`${label} is required.`, 400, 'VALIDATION_ERROR');
  }
  if (s.length > maxLen) {
    throw new ServiceDeskError(`${label} exceeds maximum length of ${maxLen} characters.`, 400, 'VALIDATION_ERROR');
  }
  return s;
}

export async function requireSdUser(request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return { user: null, errorResponse };
  if (user.role === 'DEMO_VIEWER' || !ALL_PORTAL_ROLES.includes(user.role)) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: 'Forbidden: Demo Viewer or unsupported role cannot access production Service Desk.' },
        { status: 403 }
      ),
    };
  }
  return { user, errorResponse: null };
}

export function canManageDepartment(role, department) {
  if (role === 'SUPER_ADMIN') return true;
  const allowed = DEPARTMENT_ADMIN_ROLES[department];
  return Array.isArray(allowed) && allowed.includes(role);
}

export function getAuthorizedDepartmentsForRole(role) {
  if (role === 'SUPER_ADMIN') return [...SERVICE_DEPARTMENTS];
  return SERVICE_DEPARTMENTS.filter((dept) => canManageDepartment(role, dept));
}

export async function requireSdDepartmentAdmin(request, department = null) {
  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return { user: null, errorResponse };

  if (!ALL_SERVICE_ADMIN_ROLES.includes(user.role)) {
    return {
      user: null,
      errorResponse: NextResponse.json({ error: 'Forbidden: Department administrator access required.' }, { status: 403 }),
    };
  }
  if (department) {
    const dept = String(department).toUpperCase();
    if (!SERVICE_DEPARTMENTS.includes(dept) || !canManageDepartment(user.role, dept)) {
      return {
        user: null,
        errorResponse: NextResponse.json({ error: `Forbidden: Role ${user.role} cannot access ${dept} queue.` }, { status: 403 }),
      };
    }
  }
  return { user, errorResponse: null };
}

export function checkSdCsrf(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error || 'Invalid request origin.' }, { status: 403 });
  }
  return null;
}

export async function readSdJsonBody(request) {
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { body: null, errorResponse: NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 }) };
    }
    return { body, errorResponse: null };
  } catch {
    return { body: null, errorResponse: NextResponse.json({ error: 'Malformed JSON request body.' }, { status: 400 }) };
  }
}

export function handleSdError(error, context = 'Service Desk operation') {
  if (error instanceof ServiceDeskError) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  if (error && typeof error === 'object') {
    if (error.code === 'P2002') {
      return NextResponse.json({ error: 'A duplicate Service Desk record already exists.', code: 'DUPLICATE_RECORD' }, { status: 409 });
    }
    if (error.code === 'P2025') {
      return NextResponse.json({ error: 'Service Desk record not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
  }
  console.error(`${context} error:`, error?.message || error);
  return NextResponse.json({ error: `${context} failed.` }, { status: 500 });
}

export async function enforceSdRateLimit(userId, bucket = 'ticket_create', limit = 20, windowMs = 60_000) {
  const key = `sd:${bucket}:${userId}`;
  const now = new Date();
  const existing = await prisma.authRateLimit.findUnique({ where: { key } });
  if (!existing || existing.resetAt <= now) {
    await prisma.authRateLimit.upsert({
      where: { key },
      update: { count: 1, resetAt: new Date(now.getTime() + windowMs) },
      create: { key, count: 1, resetAt: new Date(now.getTime() + windowMs) },
    });
    return;
  }
  if (existing.count >= limit) {
    throw new ServiceDeskError('Too many Service Desk requests. Please wait a moment and try again.', 429, 'RATE_LIMITED');
  }
  await prisma.authRateLimit.update({
    where: { key },
    data: { count: { increment: 1 } },
  });
}

const DEPT_PREFIX = {
  HR: 'HR',
  IT: 'IT',
  FINANCE: 'FIN',
  FACILITIES: 'FAC',
};

export async function generateTicketNumber(department, now = new Date()) {
  const year = now.getUTCFullYear();
  const deptCode = DEPT_PREFIX[department] || 'SD';
  const prefix = `${deptCode}-${year}`;
  const seqRecord = await prisma.ticketSequence.upsert({
    where: { prefix },
    update: { nextSeq: { increment: 1 } },
    create: { prefix, nextSeq: 1 },
  });
  return `${prefix}-${String(seqRecord.nextSeq).padStart(6, '0')}`;
}

/**
 * Computes SLA due timestamp respecting configured business hours, weekends, and holidays.
 */
export function computeSlaDueDate(startAt, targetMinutes, slaPolicy = null, holidayDateKeys = new Set()) {
  const minutes = Math.max(1, Number(targetMinutes) || 240);
  if (!slaPolicy || slaPolicy.useBusinessHours === false) {
    return new Date(startAt.getTime() + minutes * 60_000);
  }

  const startHour = Number.isInteger(slaPolicy.businessStartHour) ? slaPolicy.businessStartHour : 9;
  const endHour = Number.isInteger(slaPolicy.businessEndHour) ? slaPolicy.businessEndHour : 18;
  const workingDays = Array.isArray(slaPolicy.workingDaysJson)
    ? new Set(slaPolicy.workingDaysJson)
    : new Set([1, 2, 3, 4, 5]);

  if (endHour <= startHour) {
    return new Date(startAt.getTime() + minutes * 60_000);
  }

  let cursor = new Date(startAt.getTime());
  let remaining = minutes;
  let guard = 0;

  while (remaining > 0 && guard < 365 * 24) {
    guard += 1;
    const dayOfWeek = cursor.getUTCDay(); // 0=Sun..6=Sat
    const dateKey = cursor.toISOString().slice(0, 10);

    if (!workingDays.has(dayOfWeek) || holidayDateKeys.has(dateKey)) {
      cursor.setUTCHours(startHour, 0, 0, 0);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      continue;
    }

    const hour = cursor.getUTCHours() + cursor.getUTCMinutes() / 60;
    if (hour < startHour) {
      cursor.setUTCHours(startHour, 0, 0, 0);
    } else if (hour >= endHour) {
      cursor.setUTCHours(startHour, 0, 0, 0);
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      continue;
    }

    const dayEnd = new Date(cursor.getTime());
    dayEnd.setUTCHours(endHour, 0, 0, 0);
    const availMinutes = Math.max(0, Math.floor((dayEnd.getTime() - cursor.getTime()) / 60_000));

    if (remaining <= availMinutes) {
      return new Date(cursor.getTime() + remaining * 60_000);
    }
    remaining -= availMinutes;
    cursor.setUTCHours(startHour, 0, 0, 0);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return new Date(startAt.getTime() + minutes * 60_000);
}

export async function recordSdAudit({
  actorId,
  action,
  entityType,
  entityId,
  summary,
  metadata = {},
  request = null,
}) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: actorId && isValidObjectId(actorId) ? actorId : null,
        action,
        module: 'service_desk',
        targetType: entityType || null,
        targetId: entityId || null,
        metadata: { ...(metadata || {}), ...(summary ? { summary } : {}) },
        ipAddress: request ? getClientIp(request) : null,
      },
    });
  } catch (err) {
    console.error('Failed to record Service Desk audit log:', err?.message || err);
  }
}
