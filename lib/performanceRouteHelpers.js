import { NextResponse } from 'next/server';
import { getClientIp, verifyCsrf } from './security.js';
import { requireAuth, requireRole } from './session.js';
import { PerfConflictError } from './performanceCycleService.js';

export const PERF_ADMIN_ROLES = ['HR_ADMIN', 'SUPER_ADMIN'];
export const PERF_PORTAL_ROLES = ['EMPLOYEE', 'MANAGER', 'HR_ADMIN', 'FINANCE_ADMIN', 'IT_ADMIN', 'SUPER_ADMIN'];

export function handlePerfError(err) {
  if (err instanceof PerfConflictError || err?.status === 409) {
    return NextResponse.json({ error: err.message || 'Concurrent modification conflict.' }, { status: 409 });
  }
  console.error('Performance API error:', err);
  return NextResponse.json({ error: 'Internal server error.' }, { status: 500 });
}

export async function guardPerfPortal(request, { mutate = false, roles = PERF_PORTAL_ROLES } = {}) {
  if (mutate) {
    const csrf = verifyCsrf(request);
    if (!csrf.ok) {
      return { errorResponse: NextResponse.json({ error: csrf.error || 'Invalid CSRF token.' }, { status: 403 }) };
    }
  }
  const auth = roles === PERF_PORTAL_ROLES ? await requireAuth(request) : await requireRole(request, roles);
  if (auth.errorResponse) {
    return { errorResponse: auth.errorResponse };
  }
  return { user: auth.user, ipAddress: getClientIp(request) };
}
