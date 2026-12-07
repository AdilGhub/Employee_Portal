import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  adjustLeaveBalance,
  getEmployeeOwnBalances,
  initializeAnnualBalances,
} from '../lib/leaveBalanceService.js';
import { GET as employeeGetBalances } from '../app/api/leave/balances/route.js';
import { GET as adminGetBalances } from '../app/api/admin/leave/balances/route.js';
import { POST as adminPostInitBalances } from '../app/api/admin/leave/balances/initialize/route.js';
import { POST as adminPostAdjustBalance } from '../app/api/admin/leave/balances/adjust/route.js';

const IDS = {
  hr: '507f1f77bcf86cd799439011',
  superAdmin: '507f1f77bcf86cd799439012',
  employee: '507f1f77bcf86cd799439013',
  manager: '507f1f77bcf86cd799439014',
  finance: '507f1f77bcf86cd799439015',
  it: '507f1f77bcf86cd799439016',
  annualType: '507f1f77bcf86cd799439021',
  unpaidType: '507f1f77bcf86cd799439022',
  compOffType: '507f1f77bcf86cd799439023',
  tenureType: '507f1f77bcf86cd799439024',
  balance1: '507f1f77bcf86cd799439041',
};

function makeToken(sub, role, jti = 'jti-bal-1') {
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
});

function createInMemoryBalanceDb() {
  const state = {
    employees: [
      {
        id: IDS.employee,
        employeeId: 'EMP001',
        name: 'Alice',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2026-09-06T00:00:00.000Z'),
      },
      {
        id: IDS.manager,
        employeeId: 'EMP002',
        name: 'Inactive Bob',
        status: 'Inactive',
        employmentType: 'Full-Time',
        joiningDate: new Date('2024-01-01T00:00:00.000Z'),
      },
    ],
    leaveTypes: [
      {
        id: IDS.annualType,
        code: 'ANNUAL',
        name: 'Annual Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 18,
        allowNegativeBalance: false,
        maxNegativeDays: 0,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
      {
        id: IDS.unpaidType,
        code: 'UNPAID',
        name: 'Loss of Pay',
        isPaid: false,
        isActive: true,
        tracksBalance: false,
        usesCreditLedger: false,
        annualAllocation: 0,
        allowNegativeBalance: false,
        maxNegativeDays: 0,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
      {
        id: IDS.compOffType,
        code: 'COMP_OFF',
        name: 'Comp-Off',
        isPaid: true,
        isActive: true,
        tracksBalance: false,
        usesCreditLedger: true,
        annualAllocation: 0,
        allowNegativeBalance: false,
        maxNegativeDays: 0,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
      {
        id: IDS.tenureType,
        code: 'LOYALTY',
        name: 'Tenure Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 5,
        allowNegativeBalance: false,
        maxNegativeDays: 0,
        eligibilityMode: 'TENURE',
        eligibleEmploymentTypes: [],
        minTenureDays: 90,
      },
    ],
    balances: [],
    adjustments: [],
    audits: [],
  };

  const db = {
    $transaction: async (fn) => {
      const snapshot = structuredClone({
        balances: state.balances,
        adjustments: state.adjustments,
        audits: state.audits,
      });
      const tx = {
        employee: {
          findMany: async ({ where }) =>
            state.employees.filter((e) => (where?.status ? e.status === where.status : true)),
          findUnique: async ({ where }) => state.employees.find((e) => e.id === where.id) || null,
        },
        leaveType: {
          findMany: async ({ where }) =>
            state.leaveTypes.filter((lt) => (where?.isActive ? lt.isActive : true)),
          findUnique: async ({ where }) => state.leaveTypes.find((lt) => lt.id === where.id) || null,
        },
        employeeLeaveEligibility: {
          findMany: async () => [],
        },
        leaveBalance: {
          findUnique: async ({ where }) => {
            if (where.id) return state.balances.find((b) => b.id === where.id) || null;
            const k = where.employeeId_leaveTypeId_year;
            return (
              state.balances.find(
                (b) => b.employeeId === k.employeeId && b.leaveTypeId === k.leaveTypeId && b.year === k.year
              ) || null
            );
          },
          upsert: async ({ where, create }) => {
            const k = where.employeeId_leaveTypeId_year;
            const existing = state.balances.find(
              (b) => b.employeeId === k.employeeId && b.leaveTypeId === k.leaveTypeId && b.year === k.year
            );
            if (existing) return existing;
            const row = { id: `bal-${state.balances.length + 1}`, ...create, updatedAt: new Date() };
            state.balances.push(row);
            return row;
          },
          updateMany: async ({ where, data }) => {
            const target = state.balances.find(
              (b) =>
                b.id === where.id &&
                b.version === where.version &&
                b.availableDays >= where.availableDays.gte
            );
            if (!target) return { count: 0 };
            target.adjustedDays += data.adjustedDays.increment;
            target.availableDays += data.availableDays.increment;
            target.version += data.version.increment;
            return { count: 1 };
          },
        },
        leaveBalanceAdjustment: {
          create: async ({ data }) => {
            const row = { id: `adj-${state.adjustments.length + 1}`, ...data, createdAt: new Date() };
            state.adjustments.push(row);
            return row;
          },
        },
        auditLog: {
          create: async ({ data }) => {
            state.audits.push(data);
            return data;
          },
        },
      };
      try {
        return await fn(tx);
      } catch (err) {
        state.balances = snapshot.balances;
        state.adjustments = snapshot.adjustments;
        state.audits = snapshot.audits;
        throw err;
      }
    },
  };

  return { state, db };
}

test('initializeAnnualBalances is idempotent, filters inactive/unpaid/Comp-Off, and checks tenure boundary', async () => {
  const { state, db } = createInMemoryBalanceDb();

  // todayKey = 2026-12-05, joiningDate = 2026-09-06 -> exactly 90 days -> eligible for LOYALTY
  const first = await initializeAnnualBalances(
    { year: 2026, actorId: IDS.hr, todayKey: '2026-12-05' },
    db
  );
  assert.equal(first.status, 200);
  assert.equal(first.result.createdCount, 2); // ANNUAL + LOYALTY only (UNPAID & COMP_OFF excluded; inactive Bob excluded)
  assert.equal(state.balances.length, 2);
  assert.equal(state.audits.length, 1);

  // Duplicate initialization is idempotent and does not reset balances
  state.balances[0].availableDays = 10;
  const second = await initializeAnnualBalances(
    { year: 2026, actorId: IDS.hr, todayKey: '2026-12-05' },
    db
  );
  assert.equal(second.status, 200);
  assert.equal(second.result.createdCount, 0);
  assert.equal(second.result.skippedExistingCount, 2);
  assert.equal(state.balances[0].availableDays, 10);

  // Tenure boundary failure: 2026-12-04 (only 89 days since 2026-09-06) -> LOYALTY ineligible for 2027
  const third = await initializeAnnualBalances(
    { year: 2027, actorId: IDS.hr, todayKey: '2026-12-04' },
    db
  );
  assert.equal(third.result.createdCount, 1); // ANNUAL only
  assert.equal(third.result.ineligibleCount, 1);
});

test('concurrent initialization handles P2002 gracefully without duplicating balances', async () => {
  let findCalls = 0;
  const existingRow = { id: IDS.balance1, employeeId: IDS.employee, leaveTypeId: IDS.annualType, year: 2026, availableDays: 18 };
  const fakeDb = {
    $transaction: async (fn) =>
      fn({
        employee: {
          findMany: async () => [{ id: IDS.employee, status: 'Active', joiningDate: new Date('2025-01-01T00:00:00Z') }],
        },
        leaveType: {
          findMany: async () => [
            { id: IDS.annualType, code: 'ANNUAL', isActive: true, isPaid: true, tracksBalance: true, usesCreditLedger: false, annualAllocation: 18, eligibilityMode: 'ALL' },
          ],
        },
        employeeLeaveEligibility: { findMany: async () => [] },
        leaveBalance: {
          findUnique: async () => (++findCalls === 1 ? null : existingRow),
          upsert: async () => {
            const err = new Error('Unique constraint');
            err.code = 'P2002';
            throw err;
          },
        },
        auditLog: { create: async () => ({}) },
      }),
  };

  const res = await initializeAnnualBalances({ year: 2026, actorId: IDS.hr }, fakeDb);
  assert.equal(res.status, 200);
  assert.equal(res.result.createdCount, 0);
  assert.equal(res.result.skippedExistingCount, 1);
});

test('adjustLeaveBalance enforces positive/negative rules, unpaid/Comp-Off exclusion, reason, concurrency, and audit atomicity', async () => {
  const { state, db } = createInMemoryBalanceDb();
  await initializeAnnualBalances({ year: 2026, actorId: IDS.hr, todayKey: '2026-12-05' }, db);

  // Positive adjustment (Alice joined 2026-09-06 -> 4 months remaining -> floor(18*4/12) = 6 days)
  const pos = await adjustLeaveBalance(
    { employeeId: IDS.employee, leaveTypeId: IDS.annualType, year: 2026, deltaDays: 2, reason: 'Bonus grant', actorId: IDS.hr },
    db
  );
  assert.equal(pos.status, 200);
  assert.equal(pos.adjustment.previousBalance, 6);
  assert.equal(pos.adjustment.resultingBalance, 8);

  // Negative adjustment within available
  const neg = await adjustLeaveBalance(
    { employeeId: IDS.employee, leaveTypeId: IDS.annualType, year: 2026, deltaDays: -5, reason: 'Correction', actorId: IDS.superAdmin },
    db
  );
  assert.equal(neg.status, 200);
  assert.equal(neg.adjustment.resultingBalance, 3);

  // Insufficient balance rejection
  const overNeg = await adjustLeaveBalance(
    { employeeId: IDS.employee, leaveTypeId: IDS.annualType, year: 2026, deltaDays: -20, reason: 'Too much', actorId: IDS.hr },
    db
  );
  assert.equal(overNeg.status, 400);

  // Missing reason rejected
  const noReason = await adjustLeaveBalance(
    { employeeId: IDS.employee, leaveTypeId: IDS.annualType, year: 2026, deltaDays: 1, reason: ' ', actorId: IDS.hr },
    db
  );
  assert.equal(noReason.status, 400);

  // Unpaid & Comp-Off adjustments rejected
  const unpaidAdj = await adjustLeaveBalance(
    { employeeId: IDS.employee, leaveTypeId: IDS.unpaidType, year: 2026, deltaDays: 1, reason: 'Invalid', actorId: IDS.hr },
    db
  );
  assert.equal(unpaidAdj.status, 400);

  const compOffAdj = await adjustLeaveBalance(
    { employeeId: IDS.employee, leaveTypeId: IDS.compOffType, year: 2026, deltaDays: 1, reason: 'Invalid', actorId: IDS.hr },
    db
  );
  assert.equal(compOffAdj.status, 400);

  // Concurrent adjustment (version mismatch -> updateMany count 0 -> 409)
  const conflictDb = {
    $transaction: async (fn) =>
      fn({
        employee: { findUnique: async () => state.employees[0] },
        leaveType: { findUnique: async () => state.leaveTypes[0] },
        leaveBalance: {
          findUnique: async () => state.balances[0],
          updateMany: async () => ({ count: 0 }),
        },
      }),
  };
  const conflictRes = await adjustLeaveBalance(
    { employeeId: IDS.employee, leaveTypeId: IDS.annualType, year: 2026, deltaDays: 1, reason: 'Race', actorId: IDS.hr },
    conflictDb
  );
  assert.equal(conflictRes.status, 409);

  // Audit failure rolls back balance & adjustment
  const beforeAvail = state.balances[0].availableDays;
  const beforeAdjCount = state.adjustments.length;
  const origTx = db.$transaction;
  const failAuditDb = {
    $transaction: async (fn) =>
      origTx(async (tx) => {
        tx.auditLog.create = async () => {
          throw new Error('AuditLog failure');
        };
        return fn(tx);
      }),
  };
  await assert.rejects(
    () => adjustLeaveBalance(
      { employeeId: IDS.employee, leaveTypeId: IDS.annualType, year: 2026, deltaDays: 1, reason: 'Should rollback', actorId: IDS.hr },
      failAuditDb
    ),
    /AuditLog failure/
  );
  assert.equal(state.balances[0].availableDays, beforeAvail);
  assert.equal(state.adjustments.length, beforeAdjCount);
});

test('balance APIs enforce self-only employee access, manager restriction, HR/SUPER_ADMIN RBAC, CSRF, and malformed JSON', async () => {
  // Employee self-only GET /api/leave/balances (ignores any ?employeeId query param)
  mockAuthUser('EMPLOYEE', IDS.employee);
  let queriedEmployeeId = null;
  stubDelegate(prisma.leaveBalance, 'findMany', async ({ where }) => {
    queriedEmployeeId = where.employeeId;
    return [{ id: IDS.balance1, year: 2026, availableDays: 18 }];
  });
  const empBalRes = await employeeGetBalances(
    makeRequest(`http://localhost:3100/api/leave/balances?year=2026&employeeId=${IDS.manager}`, {
      token: makeToken(IDS.employee, 'EMPLOYEE'),
    })
  );
  assert.equal(empBalRes.status, 200);
  assert.equal(queriedEmployeeId, IDS.employee);
  while (restorers.length) restorers.pop()();

  // MANAGER, EMPLOYEE, FINANCE_ADMIN, IT_ADMIN cannot access admin balance endpoints
  for (const deniedRole of ['EMPLOYEE', 'MANAGER', 'FINANCE_ADMIN', 'IT_ADMIN']) {
    const id = IDS[deniedRole.toLowerCase()] || IDS.employee;
    mockAuthUser(deniedRole, id);
    const res = await adminGetBalances(
      makeRequest('http://localhost:3100/api/admin/leave/balances', { token: makeToken(id, deniedRole) })
    );
    assert.equal(res.status, 403);
    while (restorers.length) restorers.pop()();
  }

  // HR_ADMIN & SUPER_ADMIN authorized; CSRF + malformed JSON + invalid ObjectId checks
  mockAuthUser('HR_ADMIN', IDS.hr);
  const csrfFail = await adminPostInitBalances(
    makeRequest('http://localhost:3100/api/admin/leave/balances/initialize', {
      method: 'POST',
      token: makeToken(IDS.hr, 'HR_ADMIN'),
      origin: null,
      body: { year: 2026 },
    })
  );
  assert.equal(csrfFail.status, 403);

  const badJson = await adminPostAdjustBalance(
    makeRequest('http://localhost:3100/api/admin/leave/balances/adjust', {
      method: 'POST',
      token: makeToken(IDS.hr, 'HR_ADMIN'),
      rawBody: '{invalid',
    })
  );
  assert.equal(badJson.status, 400);

  const badObjId = await adminPostAdjustBalance(
    makeRequest('http://localhost:3100/api/admin/leave/balances/adjust', {
      method: 'POST',
      token: makeToken(IDS.hr, 'HR_ADMIN'),
      body: { employeeId: 'bad', leaveTypeId: IDS.annualType, deltaDays: 1, reason: 'Test' },
    })
  );
  assert.equal(badObjId.status, 400);
});
