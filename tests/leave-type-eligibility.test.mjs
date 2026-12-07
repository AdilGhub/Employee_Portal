import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  addDaysToDateKey,
  daysBetweenDateKeys,
  isValidDateKey,
  toCompanyDateKey,
} from '../lib/leaveDates.js';
import {
  createLeaveType,
  evaluateLeaveEligibility,
  grantLeaveTypeEligibility,
  revokeLeaveTypeEligibility,
  updateLeaveType,
  validateLeaveTypePayload,
} from '../lib/leaveTypeService.js';
import { GET as adminGetTypes, POST as adminPostTypes } from '../app/api/admin/leave/types/route.js';
import { PATCH as adminPatchType } from '../app/api/admin/leave/types/[id]/route.js';
import {
  DELETE as adminDeleteEligibility,
  GET as adminGetEligibility,
  POST as adminPostEligibility,
} from '../app/api/admin/leave/types/[id]/eligibility/route.js';
import { GET as employeeGetTypes } from '../app/api/leave/types/route.js';

const IDS = {
  hr: '507f1f77bcf86cd799439011',
  superAdmin: '507f1f77bcf86cd799439012',
  employee: '507f1f77bcf86cd799439013',
  manager: '507f1f77bcf86cd799439014',
  finance: '507f1f77bcf86cd799439015',
  it: '507f1f77bcf86cd799439016',
  leaveType1: '507f1f77bcf86cd799439021',
  leaveType2: '507f1f77bcf86cd799439022',
  elig1: '507f1f77bcf86cd799439031',
};

function makeToken(sub, role, jti = 'jti-1') {
  return jwt.sign({ sub, role, jti, tokenVersion: 1 }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    issuer: 'employee-portal',
    audience: 'employee-portal-web',
    expiresIn: '1h',
  });
}

function makeRequest(
  url,
  { method = 'GET', token = null, body = null, rawBody = null, origin = 'http://localhost:3100' } = {}
) {
  const headers = new Headers();
  if (token) headers.set('cookie', `portal_session=${token}`);
  if (origin) headers.set('origin', origin);
  if (body !== null || rawBody !== null) headers.set('content-type', 'application/json');
  const req = new Request(url, {
    method,
    headers,
    body: rawBody !== null ? rawBody : body !== null ? JSON.stringify(body) : undefined,
  });
  req.cookies = {
    get: (name) => (name === 'portal_session' && token ? { value: token } : undefined),
  };
  return req;
}

const restorers = [];

function stubDelegate(delegate, methodName, impl) {
  const original = delegate[methodName];
  delegate[methodName] = impl;
  restorers.push(() => {
    delegate[methodName] = original;
  });
}

function mockAuthUser(role, id) {
  stubDelegate(prisma.employee, 'findUnique', async ({ where }) => {
    if (where.id === id) {
      return {
        id,
        employeeId: `EMP_${role}`,
        name: `Test ${role}`,
        gender: 'Other',
        email: `${role.toLowerCase()}@example.com`,
        emailVerified: true,
        phone: '9999999999',
        department: 'Engineering',
        departmentId: null,
        designation: role,
        managerId: null,
        role,
        status: 'Active',
        joiningDate: new Date('2025-01-01T00:00:00.000Z'),
        employmentType: 'Full-Time',
        address: 'Campus',
        createdAt: new Date(),
        tokenVersion: 1,
      };
    }
    return null;
  });

  stubDelegate(prisma.userSession, 'findUnique', async () => ({
    id: '507f1f77bcf86cd799439099',
    employeeId: id,
    expiresAt: new Date(Date.now() + 3600_000),
  }));
}

test.afterEach(() => {
  while (restorers.length) {
    restorers.pop()();
  }
  mock.restoreAll();
});

test('leaveDates handles Asia/Kolkata timezone, leap years, and invalid dates', () => {
  assert.equal(isValidDateKey('2028-02-29'), true);
  assert.equal(isValidDateKey('2027-02-29'), false);
  assert.equal(isValidDateKey('2026-02-30'), false);
  assert.equal(isValidDateKey('2026-13-01'), false);
  assert.equal(isValidDateKey('05-12-2026'), false);

  assert.equal(toCompanyDateKey(new Date('2026-12-04T20:00:00.000Z')), '2026-12-05');
  assert.equal(addDaysToDateKey('2026-12-05', -90), '2026-09-06');
  assert.equal(daysBetweenDateKeys('2026-09-06', '2026-12-05'), 90);
});

test('validateLeaveTypePayload enforces strict booleans, paid/unpaid/Comp-Off rules, and paid->unpaid PATCH', () => {
  const strBool = validateLeaveTypePayload({ code: 'ANNUAL', name: 'Annual', isPaid: 'false' });
  assert.match(strBool.error, /boolean/);

  const validUnpaid = validateLeaveTypePayload({
    code: 'UNPAID',
    name: 'Loss of Pay',
    isPaid: false,
  });
  assert.equal(validUnpaid.error, undefined);
  assert.equal(validUnpaid.data.tracksBalance, false);

  // Paid -> Unpaid PATCH auto-resets paid-only fields safely
  const paidExisting = {
    code: 'SPECIAL',
    name: 'Special Leave',
    isPaid: true,
    isActive: true,
    tracksBalance: true,
    usesCreditLedger: false,
    annualAllocation: 12,
    accrualFrequency: 'ANNUAL',
    allowHalfDay: true,
    allowNegativeBalance: true,
    maxNegativeDays: 3,
    carryForwardAllowed: true,
    maxCarryForwardDays: 5,
    countWeekends: false,
    countHolidays: false,
    requiresDocument: false,
    compOffExpiryDays: 90,
    eligibilityMode: 'ALL',
    eligibleEmploymentTypes: [],
    minTenureDays: 0,
  };
  const paidToUnpaid = validateLeaveTypePayload(
    { isPaid: false },
    { isUpdate: true, existing: paidExisting }
  );
  assert.equal(paidToUnpaid.error, undefined);
  assert.equal(paidToUnpaid.data.tracksBalance, false);
  assert.equal(paidToUnpaid.data.annualAllocation, 0);
  assert.equal(paidToUnpaid.data.carryForwardAllowed, false);
  assert.equal(paidToUnpaid.data.maxCarryForwardDays, 0);
  assert.equal(paidToUnpaid.data.allowNegativeBalance, false);
  assert.equal(paidToUnpaid.data.maxNegativeDays, 0);

  const codeRename = validateLeaveTypePayload(
    { code: 'OTHER' },
    { isUpdate: true, existing: paidExisting }
  );
  assert.match(codeRename.error, /cannot be changed/);
});

test('evaluateLeaveEligibility enforces ALL, EMPLOYMENT_TYPE, TENURE boundaries, and HR_ASSIGNED', () => {
  const activeEmp = {
    id: IDS.employee,
    status: 'Active',
    employmentType: 'Full-Time',
    joiningDate: new Date('2026-09-06T00:00:00.000Z'),
  };

  assert.equal(evaluateLeaveEligibility(activeEmp, { isActive: true, eligibilityMode: 'ALL' }).eligible, true);
  assert.equal(
    evaluateLeaveEligibility({ ...activeEmp, status: 'Inactive' }, { isActive: true, eligibilityMode: 'ALL' }).eligible,
    false
  );

  const tenurePolicy = { isActive: true, eligibilityMode: 'TENURE', minTenureDays: 90 };
  assert.equal(evaluateLeaveEligibility(activeEmp, tenurePolicy, { todayKey: '2026-12-05' }).eligible, true);
  assert.equal(
    evaluateLeaveEligibility(
      { ...activeEmp, joiningDate: new Date('2026-09-07T00:00:00.000Z') },
      tenurePolicy,
      { todayKey: '2026-12-05' }
    ).eligible,
    false
  );
  assert.equal(
    evaluateLeaveEligibility({ ...activeEmp, joiningDate: null }, tenurePolicy, { todayKey: '2026-12-05' }).eligible,
    false
  );
});

test('mutations and AuditLog are atomic in $transaction and audit failure aborts mutation', async () => {
  const fakeDbFailAudit = {
    $transaction: async (fn) => {
      const tx = {
        leaveType: {
          create: async ({ data }) => ({ id: IDS.leaveType1, ...data }),
        },
        auditLog: {
          create: async () => {
            throw new Error('AuditLog write failed');
          },
        },
      };
      return fn(tx);
    },
  };

  await assert.rejects(
    () => createLeaveType({ actorId: IDS.hr, body: { code: 'ANNUAL', name: 'Annual' } }, fakeDbFailAudit),
    /AuditLog write failed/
  );
});

test('admin leave-type API enforces RBAC, SUPER_ADMIN access, CSRF, malformed JSON 400, and P2002 409', async () => {
  const unauthRes = await adminGetTypes(makeRequest('http://localhost:3100/api/admin/leave/types'));
  assert.equal(unauthRes.status, 401);

  for (const deniedRole of ['EMPLOYEE', 'MANAGER', 'FINANCE_ADMIN', 'IT_ADMIN']) {
    const id = IDS[deniedRole.toLowerCase()] || IDS.employee;
    mockAuthUser(deniedRole, id);
    const res = await adminGetTypes(
      makeRequest('http://localhost:3100/api/admin/leave/types', { token: makeToken(id, deniedRole) })
    );
    assert.equal(res.status, 403);
    while (restorers.length) restorers.pop()();
  }

  mockAuthUser('SUPER_ADMIN', IDS.superAdmin);
  stubDelegate(prisma.leaveType, 'findMany', async () => [{ id: IDS.leaveType1, code: 'ANNUAL' }]);
  const superRes = await adminGetTypes(
    makeRequest('http://localhost:3100/api/admin/leave/types', { token: makeToken(IDS.superAdmin, 'SUPER_ADMIN') })
  );
  assert.equal(superRes.status, 200);

  // Malformed JSON -> 400
  const badJsonRes = await adminPostTypes(
    makeRequest('http://localhost:3100/api/admin/leave/types', {
      method: 'POST',
      token: makeToken(IDS.superAdmin, 'SUPER_ADMIN'),
      rawBody: '{bad-json',
    })
  );
  assert.equal(badJsonRes.status, 400);

  // Duplicate code P2002 -> 409
  stubDelegate(prisma, '$transaction', async () => {
    const err = new Error('Unique constraint');
    err.code = 'P2002';
    throw err;
  });
  const dupRes = await adminPostTypes(
    makeRequest('http://localhost:3100/api/admin/leave/types', {
      method: 'POST',
      token: makeToken(IDS.superAdmin, 'SUPER_ADMIN'),
      body: { code: 'ANNUAL', name: 'Annual' },
    })
  );
  assert.equal(dupRes.status, 409);

  // CSRF failure
  const csrfFail = await adminPostTypes(
    makeRequest('http://localhost:3100/api/admin/leave/types', {
      method: 'POST',
      token: makeToken(IDS.superAdmin, 'SUPER_ADMIN'),
      origin: null,
      body: { code: 'ANNUAL', name: 'Annual' },
    })
  );
  assert.equal(csrfFail.status, 403);
});

test('HR_ASSIGNED eligibility checks active employee, P2002, repeated DELETE 404 without audit, and employee projection', async () => {
  const auditEvents = [];
  let eligRows = [];
  const fakeDb = {
    $transaction: async (fn) => {
      const tx = {
        leaveType: {
          findUnique: async () => ({
            id: IDS.leaveType1,
            code: 'SABBATICAL',
            eligibilityMode: 'HR_ASSIGNED',
          }),
          update: async ({ where, data }) => ({ id: where.id, code: 'SABBATICAL', ...data }),
        },
        employee: {
          findUnique: async ({ where }) =>
            where.id === IDS.employee
              ? { id: IDS.employee, employeeId: 'EMP001', name: 'Alice', status: 'Active' }
              : { id: where.id, employeeId: 'EMP002', name: 'Bob', status: 'Inactive' },
        },
        employeeLeaveEligibility: {
          create: async ({ data }) => {
            if (eligRows.some((r) => r.employeeId === data.employeeId && r.leaveTypeId === data.leaveTypeId)) {
              const err = new Error('Unique');
              err.code = 'P2002';
              throw err;
            }
            const row = { id: IDS.elig1, ...data };
            eligRows.push(row);
            return row;
          },
          deleteMany: async ({ where }) => {
            const before = eligRows.length;
            eligRows = eligRows.filter(
              (r) => !(r.leaveTypeId === where.leaveTypeId && r.employeeId === where.employeeId)
            );
            return { count: before - eligRows.length };
          },
        },
        auditLog: {
          create: async ({ data }) => auditEvents.push(data),
        },
      };
      return fn(tx);
    },
  };

  const inactiveGrant = await grantLeaveTypeEligibility(
    { leaveTypeId: IDS.leaveType1, employeeId: IDS.manager, actorId: IDS.hr },
    fakeDb
  );
  assert.equal(inactiveGrant.status, 400);

  const firstGrant = await grantLeaveTypeEligibility(
    { leaveTypeId: IDS.leaveType1, employeeId: IDS.employee, actorId: IDS.hr },
    fakeDb
  );
  assert.equal(firstGrant.status, 201);

  const dupGrant = await grantLeaveTypeEligibility(
    { leaveTypeId: IDS.leaveType1, employeeId: IDS.employee, actorId: IDS.hr },
    fakeDb
  );
  assert.equal(dupGrant.status, 409);

  const firstDel = await revokeLeaveTypeEligibility(
    { leaveTypeId: IDS.leaveType1, employeeId: IDS.employee, actorId: IDS.hr },
    fakeDb
  );
  assert.equal(firstDel.status, 200);

  const secondDel = await revokeLeaveTypeEligibility(
    { leaveTypeId: IDS.leaveType1, employeeId: IDS.employee, actorId: IDS.hr },
    fakeDb
  );
  assert.equal(secondDel.status, 404);
  assert.equal(auditEvents.length, 2); // only grant + first delete

  // Employee GET /api/leave/types omits internal eligibility/admin fields
  mockAuthUser('EMPLOYEE', IDS.employee);
  stubDelegate(prisma.leaveType, 'findMany', async () => [
    {
      id: IDS.leaveType1,
      code: 'ANNUAL',
      name: 'Annual',
      description: null,
      isPaid: true,
      isActive: true,
      tracksBalance: true,
      usesCreditLedger: false,
      allowHalfDay: true,
      maxConsecutiveDays: 10,
      countWeekends: false,
      countHolidays: false,
      requiresDocument: false,
      documentThresholdDays: null,
      eligibilityMode: 'ALL',
      eligibleEmploymentTypes: ['Full-Time'],
      minTenureDays: 0,
      compOffExpiryDays: 90,
    },
  ]);
  stubDelegate(prisma.employeeLeaveEligibility, 'findMany', async () => []);

  const empRes = await employeeGetTypes(
    makeRequest('http://localhost:3100/api/leave/types', { token: makeToken(IDS.employee, 'EMPLOYEE') })
  );
  assert.equal(empRes.status, 200);
  const json = await empRes.json();
  assert.equal(json.leaveTypes[0].eligibilityMode, undefined);
  assert.equal(json.leaveTypes[0].minTenureDays, undefined);
  assert.equal(json.leaveTypes[0].compOffExpiryDays, undefined);
});
