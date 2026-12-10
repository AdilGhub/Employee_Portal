import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { signAuthToken, SESSION_COOKIE_NAME } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { getNavGroupsForPortal } from '../lib/navigation.js';
import {
  getUnifiedLeaveLedger,
  createLeaveDelegation,
} from '../lib/leaveDelegationService.js';
import { GET as searchGet } from '../app/api/search/route.js';
import { GET as healthGet } from '../app/api/health/route.js';
import { POST as leaveSchedulerPost } from '../app/api/admin/leave/scheduler/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const OTHER_ID = '507f1f77bcf86cd799439019';
const MGR_ID = '507f1f77bcf86cd799439012';
const HR_ID = '507f1f77bcf86cd799439013';
const DEMO_ID = '507f1f77bcf86cd799439017';

function makeAuthReq(url, { method = 'GET', userId = EMP_ID, role = 'EMPLOYEE', origin = 'http://localhost:3100', body = null } = {}) {
  const jti = `jti-${userId}-${role}`;
  const token = signAuthToken({ id: userId, role, tokenVersion: 0 }, jti);
  const headers = new Headers({
    cookie: `${SESSION_COOKIE_NAME}=${token}`,
    host: 'localhost:3100',
  });
  if (origin) headers.set('origin', origin);
  if (body !== null) headers.set('content-type', 'application/json');

  const req = new Request(url, {
    method,
    headers,
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  });
  req.cookies = { get: () => ({ value: token }) };
  return req;
}

function setupMocks() {
  for (const m of ['leaveDelegation', 'leaveAccrualEntry', 'leaveBalanceAdjustment', 'leaveRequest', 'serviceTicket', 'compOffCredit']) {
    if (!prisma[m]) prisma[m] = {};
  }
  const users = new Map([
    [EMP_ID, { id: EMP_ID, employeeId: 'EMP-101', name: 'Asha Employee', email: 'asha@corp.local', role: 'EMPLOYEE', status: 'Active', tokenVersion: 0, department: 'Engineering', isDemo: false }],
    [OTHER_ID, { id: OTHER_ID, employeeId: 'EMP-109', name: 'Other Employee', email: 'other@corp.local', role: 'EMPLOYEE', status: 'Active', tokenVersion: 0, department: 'Engineering', isDemo: false }],
    [MGR_ID, { id: MGR_ID, employeeId: 'EMP-102', name: 'Vikram Manager', email: 'vikram@corp.local', role: 'MANAGER', status: 'Active', tokenVersion: 0, department: 'Engineering', isDemo: false }],
    [HR_ID, { id: HR_ID, employeeId: 'EMP-103', name: 'Priya HR', email: 'priya@corp.local', role: 'HR_ADMIN', status: 'Active', tokenVersion: 0, department: 'HR', isDemo: false }],
    [DEMO_ID, { id: DEMO_ID, employeeId: 'DEMO-001', name: 'Demo Viewer', email: 'demo.viewer@yourcompany.local', role: 'DEMO_VIEWER', status: 'Active', tokenVersion: 0, department: 'Demo', isDemo: true }],
  ]);

  prisma.employee.findUnique = async ({ where }) => users.get(where.id) || null;
  prisma.userSession.findUnique = async ({ where }) => {
    const uid = String(where.jti || '').split('-')[1];
    const u = users.get(uid);
    if (!u) return null;
    return { id: 'sess-1', jti: where.jti, employeeId: u.id, expiresAt: new Date(Date.now() + 3600_000), employee: u };
  };
}

test('Stage 2 Navigation & Portal Isolation: admin nav scoped per role, employee nav excludes admin routes', () => {
  const empNav = getNavGroupsForPortal('employee', 'EMPLOYEE').flatMap((g) => g.items.map((i) => i.href));
  assert.ok(empNav.includes('/employee/directory'));
  assert.ok(empNav.includes('/employee/service-desk/catalogue'));
  assert.ok(!empNav.some((h) => h.startsWith('/admin')));

  const finNav = getNavGroupsForPortal('admin', 'FINANCE_ADMIN').flatMap((g) => g.items.map((i) => i.href));
  assert.ok(finNav.includes('/admin/payroll'));
  assert.ok(finNav.includes('/admin/service-desk/finance'));
  assert.ok(!finNav.includes('/admin/employees'));
  assert.ok(!finNav.includes('/admin/service-desk/it'));

  const itNav = getNavGroupsForPortal('admin', 'IT_ADMIN').flatMap((g) => g.items.map((i) => i.href));
  assert.ok(itNav.includes('/admin/service-desk/it/assets'));
  assert.ok(!itNav.includes('/admin/payroll'));
});

test('Stage 2 Global Search & Health Check: DEMO_VIEWER blocked on search; health error sanitized', async () => {
  setupMocks();
  const demoRes = await searchGet(makeAuthReq('http://localhost:3100/api/search?q=Asha', { userId: DEMO_ID, role: 'DEMO_VIEWER' }));
  assert.equal(demoRes.status, 403);

  prisma.employee.findMany = async () => [{ id: EMP_ID, employeeId: 'EMP-101', name: 'Asha Employee', department: 'Engineering', designation: 'SWE' }];
  prisma.serviceTicket.findMany = async () => [];
  const empRes = await searchGet(makeAuthReq('http://localhost:3100/api/search?q=Asha', { userId: EMP_ID, role: 'EMPLOYEE' }));
  assert.equal(empRes.status, 200);
  const body = await empRes.json();
  assert.equal(body.employees.length, 1);
  assert.equal(body.employees[0].phone, undefined);

  // Health check never leaks raw DB URL/error
  prisma.$connect = async () => {
    throw new Error('mongodb+srv://secret-user:secret-pass@cluster0.mongodb.net failed');
  };
  const healthRes = await healthGet();
  const healthJson = await healthRes.json();
  assert.equal(healthJson.dbConnected, false);
  assert.ok(!healthJson.error.includes('mongodb+srv'));
});

test('Stage 3 Leave Ledger, Delegation & Scheduler RBAC', async () => {
  setupMocks();

  // Ledger ownership check
  await assert.rejects(() => getUnifiedLeaveLedger({ id: EMP_ID, role: 'EMPLOYEE' }, OTHER_ID, 2026), (err) => err.status === 403);

  prisma.leaveAccrualEntry.findMany = async () => [{ id: 'a1', daysAccrued: 1, periodKey: '2026-01', idempotencyKey: 'k1', createdAt: new Date('2026-01-31'), leaveType: { name: 'Casual' } }];
  prisma.leaveBalanceAdjustment.findMany = async () => [];
  prisma.leaveRequest.findMany = async () => [{ id: 'r1', totalDays: 2, status: 'APPROVED', startDateKey: '2026-02-10', endDateKey: '2026-02-11', createdAt: new Date('2026-02-01'), leaveType: { name: 'Casual' } }];

  const ledger = await getUnifiedLeaveLedger({ id: EMP_ID, role: 'EMPLOYEE' }, EMP_ID, 2026);
  assert.equal(ledger.entries.length, 2);
  assert.equal(ledger.entries[0].entryType, 'CONSUMPTION');
  assert.equal(ledger.entries[1].entryType, 'ACCRUAL');

  // Delegation: EMPLOYEE blocked, self-delegation & circular delegation blocked
  await assert.rejects(() => createLeaveDelegation({ id: EMP_ID, role: 'EMPLOYEE' }, { delegateId: MGR_ID, startDateKey: '2026-03-01', endDateKey: '2026-03-05' }), (err) => err.status === 403);
  await assert.rejects(() => createLeaveDelegation({ id: MGR_ID, role: 'MANAGER' }, { delegateId: MGR_ID, startDateKey: '2026-03-01', endDateKey: '2026-03-05' }), (err) => err.code === 'SELF_DELEGATION');

  prisma.employee.findFirst = async () => ({ id: OTHER_ID, name: 'Other' });
  prisma.leaveDelegation.findFirst = async () => ({ id: 'del-rev' });
  await assert.rejects(
    () => createLeaveDelegation({ id: MGR_ID, role: 'MANAGER' }, { delegateId: OTHER_ID, startDateKey: '2026-03-01', endDateKey: '2026-03-05' }),
    (err) => err.code === 'CIRCULAR_DELEGATION'
  );

  // Leave Scheduler blocks EMPLOYEE
  const schedRes = await leaveSchedulerPost(
    makeAuthReq('http://localhost:3100/api/admin/leave/scheduler', { method: 'POST', userId: EMP_ID, role: 'EMPLOYEE' })
  );
  assert.equal(schedRes.status, 403);
});
