import { NextResponse } from 'next/server';
import { getClientIp, verifyCsrf } from './security.js';
import { requireAuth, requireRole } from './session.js';

export const ENGAGEMENT_ADMIN_ROLES = ['HR_ADMIN', 'SUPER_ADMIN'];
export const ENGAGEMENT_MANAGER_ROLES = ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'];
export const ENGAGEMENT_PORTAL_ROLES = [
  'EMPLOYEE',
  'MANAGER',
  'HR_ADMIN',
  'FINANCE_ADMIN',
  'IT_ADMIN',
  'SUPER_ADMIN',
];

export class EngagementConflictError extends Error {
  constructor(message = 'Engagement record was modified concurrently. Please refresh and retry.') {
    super(message);
    this.status = 409;
  }
}

export function isHrEngagementAdmin(role) {
  return role === 'HR_ADMIN' || role === 'SUPER_ADMIN';
}

export function handleEngagementError(err) {
  if (err instanceof EngagementConflictError || err?.status === 409) {
    return NextResponse.json({ error: err.message || 'Concurrent modification conflict.' }, { status: 409 });
  }
  console.error('Engagement API error:', err);
  return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
}

export async function guardEngagementPortal(request, { mutate = false, roles = ENGAGEMENT_PORTAL_ROLES } = {}) {
  if (mutate) {
    const csrf = verifyCsrf(request);
    if (!csrf.ok) {
      return { errorResponse: NextResponse.json({ error: csrf.error || 'Invalid CSRF token.' }, { status: 403 }) };
    }
  }
  const auth = roles === ENGAGEMENT_PORTAL_ROLES ? await requireAuth(request) : await requireRole(request, roles);
  if (auth.errorResponse) {
    return { errorResponse: auth.errorResponse };
  }
  if (auth.user.role === 'DEMO_VIEWER') {
    return {
      errorResponse: NextResponse.json(
        { error: 'Forbidden: Demo Viewer cannot access production engagement records.' },
        { status: 403 }
      ),
    };
  }
  return { user: auth.user, ipAddress: getClientIp(request) };
}
