import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import { GET as rolesGet } from '../app/api/admin/roles/route.js';
import { POST as revokePost } from '../app/api/admin/roles/revoke-sessions/route.js';
import { PATCH as employeePatch } from '../app/api/admin/employees/[id]/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';
const IT_ID = '507f1f77bcf86cd799439015';
const SUPER_ID = '507f1f77bcf86cd799439016';
const DEMO_ID = '507f1f77bcf86cd799439017';

function makeAuthReq(
  url,
  { method = 'GET', userId = HR_ID, role = 'HR_ADMIN', body = null, origin = 'http://localhost:3100' } = {}
) {
  const token = jwt.sign(
    { sub: userId, role, jti: `jti-${userId}`, tokenVersion: 1 },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', issuer: 'employee-portal', audience: 'employee-portal-web', expiresIn: '1h' }
  );
  const headers = new Headers({ cookie: `portal_session=${token}`, host: 'localhost:3100' });
  if (origin) headers.set('origin', origin);
  if (body !== null) headers.set('content-type', 'application/json');
  const req = new Request(url, {
    method,
    headers,
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  });
  req.cookies = { get: (n) => (n === 'portal_session' ? { value: token } : undefined) };
  return req;
}

function stubSessionAuth() {
  const origSessionFind = prisma.userSession.findUnique;
  const origEmpFind = prisma.employee.findUnique;

  prisma.userSession.findUnique = async ({ where }) => {
    const id = String(where.jti || '').replace('jti-', '') || HR_ID;
    return {
      id: `sess-${id}`,
      jti: where.jti,
      employeeId: id,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600_000),
    };
  };

  prisma.employee.findUnique = async ({ where }) => {
    const roleMap = {
      [EMP_ID]: 'EMPLOYEE',
      [HR_ID]: 'HR_ADMIN',
      [FIN_ID]: 'FINANCE_ADMIN',
      [IT_ID]: 'IT_ADMIN',
      [SUPER_ID]: 'SUPER_ADMIN',
      [DEMO_ID]: 'DEMO_VIEWER',
    };
    return {
      id: where.id,
      employeeId: `E-${where.id.slice(-4)}`,
      name: 'Test User',
      email: 'test@example.com',
      role: roleMap[where.id] || 'EMPLOYEE',
      isActive: true,
      status: 'Active',
      accountStatus: 'ACTIVE',
      employmentStatus: 'ACTIVE',
      tokenVersion: 1,
      isDemo: where.id === DEMO_ID,
      isDemoAccount: where.id === DEMO_ID,
    };
  };

  return () => {
    prisma.userSession.findUnique = origSessionFind;
    prisma.employee.findUnique = origEmpFind;
  };
}

test('Roles & Access Control: no app page renders ModuleScaffold placeholder', () => {
  function walk(dir, out = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (p.endsWith('page.js')) out.push(p);
    }
    return out;
  }
  const pagesWithScaffold = walk('app').filter((f) => fs.readFileSync(f, 'utf8').includes('ModuleScaffold'));
  assert.deepEqual(pagesWithScaffold, []);
});

test('Roles & Access Control: GET /api/admin/roles enforces RBAC and returns 7-role matrix with safe projections', async () => {
  const restore = stubSessionAuth();
  const origGroupBy = prisma.employee.groupBy;
  const origFindMany = prisma.employee.findMany;
  const origAuditFindMany = prisma.auditLog.findMany;

  prisma.employee.groupBy = async () => [
    { role: 'EMPLOYEE', _count: { _all: 10 } },
    { role: 'SUPER_ADMIN', _count: { _all: 1 } },
  ];
  prisma.employee.findMany = async () => [
    {
      id: EMP_ID,
      employeeId: 'E-1001',
      name: 'Alice',
      email: 'alice@example.com',
      department: 'Engineering',
      designation: 'Developer',
      role: 'EMPLOYEE',
      status: 'Active',
      employmentStatus: 'ACTIVE',
      isDemo: false,
      _count: { sessions: 2 },
    },
    {
      id: SUPER_ID,
      employeeId: 'E-0001',
      name: 'Super',
      email: 'super@example.com',
      department: 'Executive',
      designation: 'CTO',
      role: 'SUPER_ADMIN',
      status: 'Active',
      employmentStatus: 'ACTIVE',
      isDemo: false,
      _count: { sessions: 1 },
    },
    {
      id: DEMO_ID,
      employeeId: 'DEMO-001',
      name: 'Demo Viewer',
      email: 'demo.viewer@yourcompany.local',
      department: 'Demo',
      designation: 'Viewer',
      role: 'DEMO_VIEWER',
      status: 'Active',
      employmentStatus: 'ACTIVE',
      isDemo: true,
      _count: { sessions: 0 },
    },
  ];
  prisma.auditLog.findMany = async () => [];

  try {
    for (const [uid, role] of [
      [EMP_ID, 'EMPLOYEE'],
      [FIN_ID, 'FINANCE_ADMIN'],
      [IT_ID, 'IT_ADMIN'],
      [DEMO_ID, 'DEMO_VIEWER'],
    ]) {
      const denied = await rolesGet(
        makeAuthReq('http://localhost:3100/api/admin/roles', { userId: uid, role })
      );
      assert.equal(denied.status, 403);
    }

    const hrRes = await rolesGet(
      makeAuthReq('http://localhost:3100/api/admin/roles', { userId: HR_ID, role: 'HR_ADMIN' })
    );
    assert.equal(hrRes.status, 200);
    const hrData = await hrRes.json();
    assert.equal(hrData.roleMatrix.length, 7);
    const hrMatrixEntry = hrData.roleMatrix.find((r) => r.role === 'HR_ADMIN');
    assert.equal(hrMatrixEntry.capabilities.canAccessPayrollAdmin, false);

    const superRowForHr = hrData.users.find((u) => u.id === SUPER_ID);
    assert.deepEqual(superRowForHr.assignableRoles, []);
    assert.equal(superRowForHr.canRevokeSessions, false);

    const empRowForHr = hrData.users.find((u) => u.id === EMP_ID);
    assert.deepEqual(empRowForHr.assignableRoles, ['EMPLOYEE', 'MANAGER']);
    assert.equal(empRowForHr.canRevokeSessions, true);

    const demoRowForHr = hrData.users.find((u) => u.id === DEMO_ID);
    assert.deepEqual(demoRowForHr.assignableRoles, []);
    assert.equal(demoRowForHr.canRevokeSessions, false);
  } finally {
    restore();
    prisma.employee.groupBy = origGroupBy;
    prisma.employee.findMany = origFindMany;
    prisma.auditLog.findMany = origAuditFindMany;
  }
});

test('Roles & Access Control: session revocation and role update enforce CSRF, hierarchy guardrails, and audit logging', async () => {
  const restore = stubSessionAuth();
  const origTx = prisma.$transaction;
  const origAuditCreate = prisma.auditLog.create;
  const auditLogs = [];

  prisma.$transaction = async (fn) =>
    fn({
      employee: { update: async () => ({ id: EMP_ID }) },
      userSession: { deleteMany: async () => ({ count: 2 }) },
    });
  prisma.auditLog.create = async ({ data }) => {
    auditLogs.push(data);
    return { id: 'audit-1', ...data };
  };

  try {
    const csrfBlocked = await revokePost(
      makeAuthReq('http://localhost:3100/api/admin/roles/revoke-sessions', {
        method: 'POST',
        userId: HR_ID,
        role: 'HR_ADMIN',
        origin: 'https://evil.example',
        body: { employeeId: EMP_ID },
      })
    );
    assert.equal(csrfBlocked.status, 403);

    const hrBlockedSuper = await revokePost(
      makeAuthReq('http://localhost:3100/api/admin/roles/revoke-sessions', {
        method: 'POST',
        userId: HR_ID,
        role: 'HR_ADMIN',
        body: { employeeId: SUPER_ID },
      })
    );
    assert.equal(hrBlockedSuper.status, 403);

    const demoBlocked = await revokePost(
      makeAuthReq('http://localhost:3100/api/admin/roles/revoke-sessions', {
        method: 'POST',
        userId: SUPER_ID,
        role: 'SUPER_ADMIN',
        body: { employeeId: DEMO_ID },
      })
    );
    assert.equal(demoBlocked.status, 403);

    const patchDemoBlocked = await employeePatch(
      makeAuthReq(`http://localhost:3100/api/admin/employees/${DEMO_ID}`, {
        method: 'PATCH',
        userId: SUPER_ID,
        role: 'SUPER_ADMIN',
        body: { role: 'EMPLOYEE' },
      }),
      { params: Promise.resolve({ id: DEMO_ID }) }
    );
    assert.equal(patchDemoBlocked.status, 403);

    const okRevoke = await revokePost(
      makeAuthReq('http://localhost:3100/api/admin/roles/revoke-sessions', {
        method: 'POST',
        userId: HR_ID,
        role: 'HR_ADMIN',
        body: { employeeId: EMP_ID },
      })
    );
    assert.equal(okRevoke.status, 200);
    const revokeJson = await okRevoke.json();
    assert.equal(revokeJson.revokedSessions, 2);
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, 'ADMIN_SESSIONS_REVOKED');
    assert.equal(auditLogs[0].module, 'auth');
  } finally {
    restore();
    prisma.$transaction = origTx;
    prisma.auditLog.create = origAuditCreate;
  }
});
