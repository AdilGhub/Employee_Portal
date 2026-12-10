import { NextResponse } from 'next/server';
import { prisma } from './prisma.js';
import { requireAuth, requireRole } from './session.js';
import { verifyCsrf, getClientIp, isValidObjectId } from './security.js';

export const ORG_ADMIN_ROLES = ['HR_ADMIN', 'SUPER_ADMIN'];
export const ORG_DIRECTORY_ROLES = [
  'EMPLOYEE',
  'MANAGER',
  'HR_ADMIN',
  'FINANCE_ADMIN',
  'IT_ADMIN',
  'SUPER_ADMIN',
];

export class OrgValidationError extends Error {
  constructor(message, code = 'ORG_VALIDATION_ERROR') {
    super(message);
    this.name = 'OrgValidationError';
    this.status = 400;
    this.code = code;
  }
}

export class OrgConflictError extends Error {
  constructor(message, code = 'ORG_CONFLICT_ERROR') {
    super(message);
    this.name = 'OrgConflictError';
    this.status = 409;
    this.code = code;
  }
}

export class OrgNotFoundError extends Error {
  constructor(message = 'Organization record not found.', code = 'ORG_NOT_FOUND') {
    super(message);
    this.name = 'OrgNotFoundError';
    this.status = 404;
    this.code = code;
  }
}

export class OrgForbiddenError extends Error {
  constructor(message = 'You are not authorized to perform this action.', code = 'ORG_FORBIDDEN') {
    super(message);
    this.name = 'OrgForbiddenError';
    this.status = 403;
    this.code = code;
  }
}

export function assertObjectId(value, label = 'ID') {
  if (!isValidObjectId(value)) {
    throw new OrgValidationError(`Invalid ${label}.`);
  }
}

export async function requireOrgUser(request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return { user: null, errorResponse };
  if (user.role === 'DEMO_VIEWER' || !ORG_DIRECTORY_ROLES.includes(user.role)) {
    return {
      user: null,
      errorResponse: NextResponse.json(
        { error: 'Forbidden: Demo Viewer or unsupported role cannot access production organization data.' },
        { status: 403 }
      ),
    };
  }
  return { user, errorResponse: null };
}

export async function requireOrgAdmin(request) {
  const { user, errorResponse } = await requireRole(request, ORG_ADMIN_ROLES);
  if (errorResponse) return { user: null, errorResponse };
  return { user, errorResponse: null };
}

export function checkOrgCsrf(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error || 'Invalid request origin.' }, { status: 403 });
  }
  return null;
}

export async function readOrgJsonBody(request) {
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

export function handleOrgError(error, context = 'Organization operation') {
  if (
    error instanceof OrgValidationError ||
    error instanceof OrgConflictError ||
    error instanceof OrgNotFoundError ||
    error instanceof OrgForbiddenError
  ) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }
  if (error && typeof error === 'object') {
    if (error.code === 'P2002') {
      return NextResponse.json({ error: 'A record with the same unique code or name already exists.', code: 'DUPLICATE_RECORD' }, { status: 409 });
    }
    if (error.code === 'P2025') {
      return NextResponse.json({ error: 'The referenced organization record was not found.', code: 'NOT_FOUND' }, { status: 404 });
    }
  }
  console.error(`${context} error:`, error?.message || error);
  return NextResponse.json({ error: `${context} failed.` }, { status: 500 });
}

export async function recordOrgAudit({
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
        module: 'organization',
        targetType: entityType || null,
        targetId: entityId || null,
        metadata: { ...(metadata || {}), ...(summary ? { summary } : {}) },
        ipAddress: request ? getClientIp(request) : null,
      },
    });
  } catch (err) {
    console.error('Failed to record organization audit log:', err?.message || err);
  }
}
