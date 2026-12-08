import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import { canAssignRole, getPortalCapabilities, isAdminRole, isDemoRole } from '../lib/rbac.js';
import { getDemoDashboardData } from '../lib/demoService.js';
import { GET as demoGet } from '../app/api/demo/route.js';
import { GET as leaveBalGet } from '../app/api/leave/balances/route.js';
import { POST as leaveReqPost } from '../app/api/leave/requests/route.js';
import { GET as adminAttGet } from '../app/api/admin/attendance/route.js';

const IDS = {
  demo: '507f1f77bcf86cd799439099',
  emp: '507f1f77bcf86cd799439013',
  hr: '507f1f77bcf86cd799439011',
};

function makeToken(sub, role, jti = sub) {
  return jwt.sign({ sub, role, jti, tokenVersion: 1 }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    issuer: 'employee-portal',
    audience: 'employee-portal-web',
    expiresIn: '1h',
  });
}

function makeRequest(url, { method = 'GET', token = null, body = null, origin = 'http://localhost:3100' } = {}) {
  const headers = new Headers();
  if (token) headers.set('cookie', `portal_session=${token}`);
  if (origin) headers.set('origin', origin);
  if (body !== null) headers.set('content-type', 'application/json');
  const req = new Request(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  req.cookies = {
    get: (name) => (name === 'portal_session' && token ? { value: token } : undefined),
  };
  return req;
}

test('DEMO_VIEWER RBAC isolation prevents admin/employee capabilities and role assignment', () => {
  assert.equal(isDemoRole('DEMO_VIEWER'), true);
  assert.equal(isAdminRole('DEMO_VIEWER'), false);
  assert.equal(canAssignRole('SUPER_ADMIN', 'EMPLOYEE', 'DEMO_VIEWER', false), false);

  const caps = getPortalCapabilities('DEMO_VIEWER');
  assert.equal(caps.canAccessDemoPortal, true);
  assert.equal(caps.canAccessEmployeePortal, false);
  assert.equal(caps.canAccessAdminPortal, false);
  assert.equal(caps.canManageEmployees, false);
  assert.equal(caps.canViewAuditLogs, false);
});

test('getDemoDashboardData enforces isDemo: true isolation, omits sensitive fields, and shows 9 modules', async () => {
  const capturedWheres = [];
  const makeFinder = (model, rows) => async ({ where } = {}) => {
    capturedWheres.push({ model, where });
    return rows.filter((r) => (where?.isDemo !== undefined ? r.isDemo === where.isDemo : true));
  };

  const mockDb = {
    department: { findMany: makeFinder('department', [{ id: 'd1', name: 'Demo Eng', code: 'DEMO_ENG', isActive: true, isDemo: true }, { id: 'd2', name: 'Real Finance', code: 'FIN', isActive: true, isDemo: false }]) },
    employee: { findMany: makeFinder('employee', [{ id: 'e1', employeeId: 'DEMO-1', name: 'Demo Emp', department: 'Demo Eng', role: 'EMPLOYEE', status: 'Active', isDemo: true }, { id: 'e2', employeeId: 'REAL-1', name: 'Real CEO', department: 'Real Finance', role: 'SUPER_ADMIN', status: 'Active', isDemo: false }]) },
    leaveType: { findMany: makeFinder('leaveType', [{ id: 'lt1', code: 'DEMO_AL', name: 'Demo Annual', isPaid: true, annualAllocation: 24, isActive: true, isDemo: true }]) },
    leaveBalance: { findMany: makeFinder('leaveBalance', []) },
    leaveRequest: { findMany: makeFinder('leaveRequest', [{ id: 'lr1', startDateKey: '2026-05-01', endDateKey: '2026-05-02', dayMode: 'FULL_DAY', durationDays: 2, reason: 'Demo', status: 'APPROVED', isDemo: true, employee: { name: 'Demo Emp', employeeId: 'DEMO-1', department: 'Demo Eng' }, leaveType: { name: 'Demo Annual' } }, { id: 'lr-real', startDateKey: '2026-05-01', endDateKey: '2026-05-02', dayMode: 'FULL_DAY', durationDays: 2, reason: 'Confidential medical', status: 'APPROVED', isDemo: false }]) },
    compOffRequest: { findMany: makeFinder('compOffRequest', []) },
    wfhRequest: { findMany: makeFinder('wfhRequest', []) },
    shift: { findMany: makeFinder('shift', []) },
    workLocation: { findMany: makeFinder('workLocation', []) },
    attendanceRecord: { findMany: makeFinder('attendanceRecord', []) },
    attendanceRegularization: { findMany: makeFinder('attendanceRegularization', []) },
  };

  const data = await getDemoDashboardData(mockDb);
  assert.equal(data.modules.length, 9);
  for (const q of capturedWheres) {
    assert.deepEqual(q.where, { isDemo: true });
  }

  const leaveMod = data.modules.find((m) => m.id === 'leave');
  assert.equal(leaveMod.status, 'AVAILABLE');
  assert.equal(leaveMod.records.length, 1);
  assert.equal(leaveMod.records[0].id, 'lr1');

  const orgMod = data.modules.find((m) => m.id === 'organization');
  assert.equal(orgMod.status, 'AVAILABLE');
  assert.equal(orgMod.records.some((r) => r.employeeName === 'Real CEO'), false);

  const payrollMod = data.modules.find((m) => m.id === 'payroll');
  assert.equal(payrollMod.status, 'AWAITING_IMPLEMENTATION');
  assert.equal(payrollMod.records.length, 0);
});

test('DEMO_VIEWER can access /api/demo only and is blocked from employee/admin APIs and write endpoints', async () => {
  const saved = {
    empFindUnique: prisma.employee.findUnique,
    sessionFindUnique: prisma.userSession.findUnique,
    deptFindMany: prisma.department.findMany,
    empFindMany: prisma.employee.findMany,
    ltFindMany: prisma.leaveType.findMany,
    lbFindMany: prisma.leaveBalance.findMany,
    lrFindMany: prisma.leaveRequest.findMany,
    coFindMany: prisma.compOffRequest.findMany,
    wfhFindMany: prisma.wfhRequest.findMany,
    shFindMany: prisma.shift.findMany,
    wlFindMany: prisma.workLocation.findMany,
    arFindMany: prisma.attendanceRecord.findMany,
    regFindMany: prisma.attendanceRegularization.findMany,
  };

  prisma.employee.findUnique = async ({ where }) => {
    if (where.id === IDS.demo) return { id: IDS.demo, name: 'Demo Viewer', role: 'DEMO_VIEWER', status: 'Active', tokenVersion: 1 };
    if (where.id === IDS.emp) return { id: IDS.emp, name: 'Real Emp', role: 'EMPLOYEE', status: 'Active', tokenVersion: 1 };
    if (where.id === IDS.hr) return { id: IDS.hr, name: 'Real HR', role: 'HR_ADMIN', status: 'Active', tokenVersion: 1 };
    return null;
  };
  prisma.userSession.findUnique = async ({ where }) => ({
    id: '507f1f77bcf86cd799439099',
    jti: where.jti,
    employeeId: where.jti,
    expiresAt: new Date(Date.now() + 3600_000),
  });
  for (const m of [
    'department',
    'employee',
    'leaveType',
    'leaveBalance',
    'leaveRequest',
    'compOffRequest',
    'wfhRequest',
    'shift',
    'workLocation',
    'attendanceRecord',
    'attendanceRegularization',
  ]) {
    prisma[m].findMany = async () => [];
  }

  try {
    const demoToken = makeToken(IDS.demo, 'DEMO_VIEWER', IDS.demo);
    const empToken = makeToken(IDS.emp, 'EMPLOYEE', IDS.emp);
    const hrToken = makeToken(IDS.hr, 'HR_ADMIN', IDS.hr);

    // Demo Viewer -> 200 on /api/demo
    const demoOk = await demoGet(makeRequest('http://localhost:3100/api/demo', { token: demoToken }));
    assert.equal(demoOk.status, 200);

    // Unauthenticated -> 401 on /api/demo
    const demoUnauth = await demoGet(makeRequest('http://localhost:3100/api/demo'));
    assert.equal(demoUnauth.status, 401);

    // Normal Employee / HR cannot use /api/demo -> 403
    const empOnDemo = await demoGet(makeRequest('http://localhost:3100/api/demo', { token: empToken }));
    assert.equal(empOnDemo.status, 403);

    // Demo Viewer blocked from normal Employee & Admin APIs -> 403
    const demoOnBal = await leaveBalGet(makeRequest('http://localhost:3100/api/leave/balances', { token: demoToken }));
    assert.equal(demoOnBal.status, 403);

    const demoOnAdmin = await adminAttGet(makeRequest('http://localhost:3100/api/admin/attendance', { token: demoToken }));
    assert.equal(demoOnAdmin.status, 403);

    // Demo Viewer blocked from write operations -> 403
    const demoWrite = await leaveReqPost(
      makeRequest('http://localhost:3100/api/leave/requests', {
        method: 'POST',
        token: demoToken,
        body: { leaveTypeId: '507f1f77bcf86cd799439021', startDateKey: '2026-06-01', endDateKey: '2026-06-01', reason: 'test' },
      })
    );
    assert.equal(demoWrite.status, 403);

    // Normal HR_ADMIN retains permissions -> 200
    prisma.attendanceRecord.count = async () => 0;
    const hrOk = await adminAttGet(makeRequest('http://localhost:3100/api/admin/attendance', { token: hrToken }));
    assert.equal(hrOk.status, 200);
  } finally {
    prisma.employee.findUnique = saved.empFindUnique;
    prisma.userSession.findUnique = saved.sessionFindUnique;
    prisma.department.findMany = saved.deptFindMany;
    prisma.employee.findMany = saved.empFindMany;
    prisma.leaveType.findMany = saved.ltFindMany;
    prisma.leaveBalance.findMany = saved.lbFindMany;
    prisma.leaveRequest.findMany = saved.lrFindMany;
    prisma.compOffRequest.findMany = saved.coFindMany;
    prisma.wfhRequest.findMany = saved.wfhFindMany;
    prisma.shift.findMany = saved.shFindMany;
    prisma.workLocation.findMany = saved.wlFindMany;
    prisma.attendanceRecord.findMany = saved.arFindMany;
    prisma.attendanceRegularization.findMany = saved.regFindMany;
  }
});
