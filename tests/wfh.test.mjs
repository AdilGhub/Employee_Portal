import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  createWfhPolicy,
  decideWfhRequest,
  getWfhRequestDetails,
  requestWfhCancellation,
  revokeApprovedWfhRequest,
  submitWfhRequest,
  updateWfhPolicy,
  withdrawWfhRequest,
} from '../lib/wfhService.js';
import { submitLeaveRequest } from '../lib/leaveRequestService.js';
import { GET as wfhPolicyGet } from '../app/api/leave/wfh/policy/route.js';
import { GET as empWfhGet, POST as empWfhPost } from '../app/api/leave/wfh/route.js';
import { GET as empWfhByIdGet } from '../app/api/leave/wfh/[id]/route.js';
import { PATCH as empWfhWithdraw } from '../app/api/leave/wfh/[id]/withdraw/route.js';
import { PATCH as empWfhCancel } from '../app/api/leave/wfh/[id]/cancel/route.js';
import { PATCH as wfhDecisionPatch } from '../app/api/leave/wfh/[id]/decision/route.js';
import { GET as teamWfhGet } from '../app/api/leave/team-wfh/route.js';
import { GET as adminWfhGet } from '../app/api/admin/leave/wfh/route.js';
import { PATCH as adminWfhRevoke } from '../app/api/admin/leave/wfh/[id]/revoke/route.js';
import { GET as adminWfhPoliciesGet, POST as adminWfhPoliciesPost } from '../app/api/admin/leave/wfh/policies/route.js';
import { PATCH as adminWfhPolicyPatch } from '../app/api/admin/leave/wfh/policies/[id]/route.js';

const IDS = {
  hr: '507f1f77bcf86cd799439011',
  employee: '507f1f77bcf86cd799439013',
  noMgrEmployee: '507f1f77bcf86cd799439019',
  manager: '507f1f77bcf86cd799439014',
  annualType: '507f1f77bcf86cd799439021',
  policy1: '507f1f77bcf86cd799439085',
  req1: '507f1f77bcf86cd799439051',
};

function makeToken(sub, role, jti = 'jti-wfh-1') {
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
        workLocation: 'BLR',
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
  while (restorers.length) restorers.pop()();
});

function createWfhDb({ policies = null } = {}) {
  const state = {
    employees: [
      {
        id: IDS.employee,
        employeeId: 'EMP001',
        name: 'Alice',
        role: 'EMPLOYEE',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2025-01-01T00:00:00.000Z'),
        workLocation: 'BLR',
        managerId: IDS.manager,
      },
      {
        id: IDS.noMgrEmployee,
        employeeId: 'EMP002',
        name: 'Bob',
        role: 'EMPLOYEE',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2025-01-01T00:00:00.000Z'),
        workLocation: 'BLR',
        managerId: null,
      },
      {
        id: IDS.manager,
        employeeId: 'MGR001',
        name: 'Manager',
        role: 'MANAGER',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2024-01-01T00:00:00.000Z'),
        workLocation: 'BLR',
        managerId: null,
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
        annualAllocation: 12,
        allowHalfDay: true,
        allowNegativeBalance: false,
        maxNegativeDays: 0,
        maxConsecutiveDays: 5,
        countWeekends: false,
        countHolidays: false,
        requiresDocument: false,
        documentThresholdDays: null,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
    ],
    schedules: [{ id: 's-1', location: 'ALL', weekendDays: [0, 6], isActive: true }],
    holidays: [],
    policies:
      policies !== null
        ? policies
        : [
            {
              id: IDS.policy1,
              name: 'Standard WFH',
              isActive: true,
              maxDaysPerMonth: 4,
              maxConsecutiveDays: 2,
              allowHalfDay: true,
              requiresApproval: true,
              allowExceptionWithApproval: false,
              blackoutDateKeys: ['2026-12-25'],
            },
          ],
    policyLocks:
      policies !== null
        ? policies
            .filter((p) => p.isActive)
            .map((p, idx) => ({ id: `plock-${idx + 1}`, lockKey: 'ACTIVE_WFH_POLICY', policyId: p.id }))
        : [{ id: 'plock-1', lockKey: 'ACTIVE_WFH_POLICY', policyId: IDS.policy1 }],
    monthlyQuotas: [],
    wfhRequests: [],
    leaveRequests: [],
    balances: [],
    compOffCredits: [],
    yearSplits: [],
    timeSlots: [],
    histories: [],
    audits: [],
  };

  function makeTx() {
    return {
      employee: {
        findUnique: async ({ where }) => state.employees.find((e) => e.id === where.id) || null,
      },
      leaveType: {
        findUnique: async ({ where }) => state.leaveTypes.find((lt) => lt.id === where.id) || null,
      },
      employeeLeaveEligibility: { findUnique: async () => null },
      workSchedulePolicy: {
        findMany: async ({ where }) =>
          state.schedules.filter(
            (s) => s.isActive === where.isActive && where.location.in.includes(s.location)
          ),
      },
      holiday: {
        findMany: async () => [],
      },
      fileAsset: { findUnique: async () => null },
      wfhPolicy: {
        findFirst: async ({ where }) =>
          state.policies.find((p) => {
            if (where?.isActive !== undefined && p.isActive !== where.isActive) return false;
            if (where?.id?.not && p.id === where.id.not) return false;
            return true;
          }) || null,
        findUnique: async ({ where }) => state.policies.find((p) => p.id === where.id) || null,
        create: async ({ data }) => {
          const row = { id: `pol-${state.policies.length + 1}`, ...data, updatedAt: new Date() };
          state.policies.push(row);
          return row;
        },
        update: async ({ where, data }) => {
          const row = state.policies.find((p) => p.id === where.id);
          Object.assign(row, data, { updatedAt: new Date() });
          return row;
        },
      },
      wfhActivePolicyLock: {
        create: async ({ data }) => {
          const clash = state.policyLocks.find((l) => l.lockKey === data.lockKey);
          if (clash) {
            const err = new Error('Unique WfhActivePolicyLock violation');
            err.code = 'P2002';
            throw err;
          }
          const row = { id: `plock-${state.policyLocks.length + 1}`, ...data };
          state.policyLocks.push(row);
          return row;
        },
        deleteMany: async ({ where }) => {
          const before = state.policyLocks.length;
          state.policyLocks = state.policyLocks.filter((l) => l.policyId !== where.policyId);
          return { count: before - state.policyLocks.length };
        },
      },
      wfhMonthlyQuota: {
        findUnique: async ({ where }) => {
          const k = where.employeeId_monthKey;
          return (
            state.monthlyQuotas.find((q) => q.employeeId === k.employeeId && q.monthKey === k.monthKey) ||
            null
          );
        },
        upsert: async ({ where, create }) => {
          const k = where.employeeId_monthKey;
          const existing = state.monthlyQuotas.find(
            (q) => q.employeeId === k.employeeId && q.monthKey === k.monthKey
          );
          if (existing) return existing;
          const row = { id: `quota-${state.monthlyQuotas.length + 1}`, ...create };
          state.monthlyQuotas.push(row);
          return row;
        },
        updateMany: async ({ where, data }) => {
          const q = state.monthlyQuotas.find((row) => row.id === where.id && row.version === where.version);
          if (!q) return { count: 0 };
          if (where.usedDays?.lte !== undefined && q.usedDays > where.usedDays.lte) return { count: 0 };
          if (where.usedDays?.gte !== undefined && q.usedDays < where.usedDays.gte) return { count: 0 };
          if (data.usedDays?.increment) q.usedDays += data.usedDays.increment;
          if (data.usedDays?.decrement) q.usedDays -= data.usedDays.decrement;
          q.version += 1;
          return { count: 1 };
        },
      },
      wfhRequest: {
        create: async ({ data }) => {
          const row = {
            id: `507f1f77bcf86cd7994394${10 + state.wfhRequests.length}`,
            ...data,
            createdAt: new Date(),
          };
          state.wfhRequests.push(row);
          return row;
        },
        findUnique: async ({ where }) => {
          const r = state.wfhRequests.find((x) => x.id === where.id);
          if (!r) return null;
          return {
            ...r,
            employee: state.employees.find((e) => e.id === r.employeeId),
          };
        },
        updateMany: async ({ where, data }) => {
          const r = state.wfhRequests.find(
            (x) =>
              x.id === where.id &&
              x.status === where.status &&
              x.version === where.version &&
              (where.employeeId ? x.employeeId === where.employeeId : true) &&
              (where.assignedManagerId ? x.assignedManagerId === where.assignedManagerId : true)
          );
          if (!r) return { count: 0 };
          Object.assign(r, { ...data, version: r.version + 1 });
          return { count: 1 };
        },
      },
      leaveBalance: {
        findUnique: async ({ where }) => {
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
          const row = { id: `bal-${state.balances.length + 1}`, ...create };
          state.balances.push(row);
          return row;
        },
        updateMany: async ({ where, data }) => {
          const b = state.balances.find((row) => row.id === where.id && row.version === where.version);
          if (!b) return { count: 0 };
          if (data.pendingDays?.increment) b.pendingDays += data.pendingDays.increment;
          if (data.availableDays?.decrement) b.availableDays -= data.availableDays.decrement;
          b.version += 1;
          return { count: 1 };
        },
      },
      leaveRequest: {
        create: async ({ data }) => {
          const row = {
            id: `507f1f77bcf86cd7994393${10 + state.leaveRequests.length}`,
            ...data,
            createdAt: new Date(),
          };
          state.leaveRequests.push(row);
          return row;
        },
        findUnique: async ({ where }) => {
          const r = state.leaveRequests.find((x) => x.id === where.id);
          if (!r) return null;
          return {
            ...r,
            leaveType: state.leaveTypes[0],
            employee: state.employees.find((e) => e.id === r.employeeId),
            yearSplits: state.yearSplits.filter((ys) => ys.leaveRequestId === r.id),
          };
        },
      },
      leaveRequestYearSplit: {
        createMany: async ({ data }) => {
          state.yearSplits.push(...data);
          return { count: data.length };
        },
      },
      employeeTimeSlot: {
        findMany: async ({ where }) =>
          state.timeSlots.filter((s) => {
            if (where.employeeId && s.employeeId !== where.employeeId) return false;
            if (where.ownerType && s.ownerType !== where.ownerType) return false;
            if (where.ownerId && s.ownerId !== where.ownerId) return false;
            if (where.dateKey?.gte && !(s.dateKey >= where.dateKey.gte)) return false;
            if (where.dateKey?.lte && !(s.dateKey <= where.dateKey.lte)) return false;
            return true;
          }),
        createMany: async ({ data }) => {
          for (const slot of data) {
            const clash = state.timeSlots.find(
              (s) => s.employeeId === slot.employeeId && s.dateKey === slot.dateKey && s.halfSlot === slot.halfSlot
            );
            if (clash) {
              const err = new Error('Unique slot violation');
              err.code = 'P2002';
              throw err;
            }
            state.timeSlots.push({ ...slot });
          }
          return { count: data.length };
        },
        deleteMany: async ({ where }) => {
          const before = state.timeSlots.length;
          state.timeSlots = state.timeSlots.filter(
            (s) => !(s.ownerType === where.ownerType && s.ownerId === where.ownerId)
          );
          return { count: before - state.timeSlots.length };
        },
      },
      workflowHistory: {
        create: async ({ data }) => {
          state.histories.push(data);
          return data;
        },
        findMany: async ({ where }) =>
          state.histories.filter((h) => h.entityType === where.entityType && h.entityId === where.entityId),
      },
      auditLog: {
        create: async ({ data }) => {
          state.audits.push(data);
          return data;
        },
      },
    };
  }

  const db = {
    ...makeTx(),
    $transaction: async (fn) => {
      const snapshot = structuredClone({
        policies: state.policies,
        policyLocks: state.policyLocks,
        monthlyQuotas: state.monthlyQuotas,
        wfhRequests: state.wfhRequests,
        leaveRequests: state.leaveRequests,
        balances: state.balances,
        yearSplits: state.yearSplits,
        timeSlots: state.timeSlots,
        histories: state.histories,
        audits: state.audits,
      });
      try {
        return await fn(makeTx());
      } catch (err) {
        Object.assign(state, snapshot);
        throw err;
      }
    },
  };

  return { state, db };
}

test('WFH rejects missing or inactive policy and enforces monthly/consecutive/blackout limits', async () => {
  const noPol = createWfhDb({ policies: [] });
  const r1 = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-10', endDateKey: '2026-12-10', dayMode: 'FULL_DAY', reason: 'WFH' },
    },
    noPol.db,
    async () => {}
  );
  assert.equal(r1.status, 400);

  const inactivePol = createWfhDb({
    policies: [{ id: IDS.policy1, name: 'Off', isActive: false, maxDaysPerMonth: 4, maxConsecutiveDays: 2, allowHalfDay: true, requiresApproval: true, allowExceptionWithApproval: false, blackoutDateKeys: [] }],
  });
  const r2 = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-10', endDateKey: '2026-12-10', dayMode: 'FULL_DAY', reason: 'WFH' },
    },
    inactivePol.db,
    async () => {}
  );
  assert.equal(r2.status, 400);

  const { db } = createWfhDb();
  // Exceeds maxConsecutiveDays (2) -> 400
  const r3 = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-07', endDateKey: '2026-12-09', dayMode: 'FULL_DAY', reason: '3 days' },
    },
    db,
    async () => {}
  );
  assert.equal(r3.status, 400);

  // Blackout date 2026-12-25 -> 400
  const r4 = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-25', endDateKey: '2026-12-25', dayMode: 'FULL_DAY', reason: 'Blackout' },
    },
    db,
    async () => {}
  );
  assert.equal(r4.status, 400);
});

test('WFH auto-approval when requiresApproval=false, exception routing, and LeaveBalance/CompOffCredit untouched', async () => {
  const { state, db } = createWfhDb({
    policies: [
      {
        id: IDS.policy1,
        name: 'Auto WFH',
        isActive: true,
        maxDaysPerMonth: 4,
        maxConsecutiveDays: 2,
        allowHalfDay: true,
        requiresApproval: false,
        allowExceptionWithApproval: true,
        blackoutDateKeys: ['2026-12-25'],
      },
    ],
  });

  // Normal request within limits -> auto-approved, slots reserved, zero LeaveBalance/CompOffCredit change
  const autoRes = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-08', endDateKey: '2026-12-09', dayMode: 'FULL_DAY', reason: 'Focus work' },
    },
    db,
    async () => {
      throw new Error('Notify down');
    }
  );
  assert.equal(autoRes.status, 201);
  assert.equal(autoRes.wfhRequest.status, 'APPROVED');
  assert.equal(state.timeSlots.length, 4);
  assert.equal(state.balances.length, 0);
  assert.equal(state.compOffCredits.length, 0);
  assert.ok(state.audits.some((a) => a.action === 'WFH_REQUEST_AUTO_APPROVED'));

  // Exception (blackout date with allowExceptionWithApproval=true) -> NOT auto-approved; routes to PENDING_MANAGER
  const excRes = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-25', endDateKey: '2026-12-25', dayMode: 'FULL_DAY', reason: 'Blackout exception' },
    },
    db,
    async () => {}
  );
  assert.equal(excRes.status, 201);
  assert.equal(excRes.wfhRequest.status, 'PENDING_MANAGER');

  // Exceeds maxDaysPerMonth (already 3 days in Dec, request 2 more -> 5 > 4; allowExceptionWithApproval=true routes to manager)
  const overMonth = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-14', endDateKey: '2026-12-15', dayMode: 'FULL_DAY', reason: 'Month exception' },
    },
    db,
    async () => {}
  );
  assert.equal(overMonth.status, 201);
  assert.equal(overMonth.wfhRequest.status, 'PENDING_MANAGER');
});

test('WFH shares EmployeeTimeSlot with Leave (conflicts on same slot, complementary half-days allowed) and enforces lifecycle', async () => {
  const { state, db } = createWfhDb();

  // Submit half-day WFH (FIRST_HALF = AM on 2026-12-10)
  const wfhAm = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-10', endDateKey: '2026-12-10', dayMode: 'FIRST_HALF', reason: 'Morning WFH' },
    },
    db,
    async () => {}
  );
  assert.equal(wfhAm.status, 201);

  // Full-day Leave on 2026-12-10 conflicts with WFH AM slot -> 409 and zero LeaveBalance created!
  const leaveConflict = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: {
        leaveTypeId: IDS.annualType,
        startDateKey: '2026-12-10',
        endDateKey: '2026-12-10',
        dayMode: 'FULL_DAY',
        reason: 'Conflict test',
      },
    },
    db,
    async () => {}
  );
  assert.equal(leaveConflict.status, 409);
  assert.equal(state.balances.length, 0);

  // Complementary SECOND_HALF Leave (PM) on 2026-12-10 succeeds!
  const leavePm = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: {
        leaveTypeId: IDS.annualType,
        startDateKey: '2026-12-10',
        endDateKey: '2026-12-10',
        dayMode: 'SECOND_HALF',
        reason: 'Afternoon leave',
      },
    },
    db,
    async () => {}
  );
  assert.equal(leavePm.status, 201);

  // Duplicate WFH on 2026-12-10 AM -> 409
  const dupWfh = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-10', endDateKey: '2026-12-10', dayMode: 'FIRST_HALF', reason: 'Dup' },
    },
    db,
    async () => {}
  );
  assert.equal(dupWfh.status, 409);

  // Self-approval blocked
  const selfApp = await decideWfhRequest(
    { requestId: wfhAm.wfhRequest.id, actor: { id: IDS.employee, role: 'HR_ADMIN' }, decision: 'APPROVED' },
    db,
    async () => {}
  );
  assert.equal(selfApp.status, 403);

  // Manager approves, employee requests cancellation, manager approves cancellation -> releases WFH AM slot only (Leave PM slot kept!)
  const mgrApp = await decideWfhRequest(
    { requestId: wfhAm.wfhRequest.id, actor: { id: IDS.manager, role: 'MANAGER' }, decision: 'APPROVED' },
    db,
    async () => {}
  );
  assert.equal(mgrApp.status, 200);

  const reqCancel = await requestWfhCancellation(
    { requestId: wfhAm.wfhRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE', todayKey: '2026-12-07' },
    db,
    async () => {}
  );
  assert.equal(reqCancel.status, 200);
  assert.equal(reqCancel.wfhRequest.status, 'CANCELLATION_PENDING');
  assert.equal(state.timeSlots.filter((s) => s.ownerType === 'WFH_REQUEST').length, 1);

  const appCancel = await decideWfhRequest(
    { requestId: wfhAm.wfhRequest.id, actor: { id: IDS.manager, role: 'MANAGER' }, decision: 'APPROVE_CANCELLATION' },
    db,
    async () => {}
  );
  assert.equal(appCancel.status, 200);
  assert.equal(appCancel.wfhRequest.status, 'CANCELLED');
  assert.equal(state.timeSlots.filter((s) => s.ownerType === 'WFH_REQUEST').length, 0);
  assert.equal(state.timeSlots.filter((s) => s.ownerType === 'LEAVE_REQUEST').length, 1);

  // Double cancellation blocked
  const dblCancel = await requestWfhCancellation(
    { requestId: wfhAm.wfhRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE', todayKey: '2026-12-07' },
    db,
    async () => {}
  );
  assert.equal(dblCancel.status, 400);

  // Managerless HR fallback & withdrawal releasing slots
  const noMgrWfh = await submitWfhRequest(
    {
      actorId: IDS.noMgrEmployee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-11', endDateKey: '2026-12-11', dayMode: 'FULL_DAY', reason: 'No mgr' },
    },
    db,
    async () => {}
  );
  assert.equal(noMgrWfh.wfhRequest.status, 'PENDING_HR');

  const wd = await withdrawWfhRequest(
    { requestId: noMgrWfh.wfhRequest.id, actorId: IDS.noMgrEmployee, actorRole: 'EMPLOYEE' },
    db,
    async () => {}
  );
  assert.equal(wd.status, 200);
  assert.equal(wd.wfhRequest.status, 'WITHDRAWN');
  assert.equal(state.timeSlots.filter((s) => s.ownerId === noMgrWfh.wfhRequest.id).length, 0);
});

test('Audit failure rolls back WFH submission and routes enforce RBAC, CSRF, malformed JSON, and invalid ObjectIds', async () => {
  const { state, db } = createWfhDb();
  const origTx = db.$transaction;
  const failAuditDb = {
    $transaction: async (fn) =>
      origTx(async (tx) => {
        tx.auditLog.create = async () => {
          throw new Error('Audit failure');
        };
        return fn(tx);
      }),
  };

  await assert.rejects(
    () =>
      submitWfhRequest(
        {
          actorId: IDS.employee,
          todayKey: '2026-12-07',
          body: { startDateKey: '2026-12-10', endDateKey: '2026-12-10', dayMode: 'FULL_DAY', reason: 'Rollback' },
        },
        failAuditDb,
        async () => {}
      ),
    /Audit failure/
  );
  assert.equal(state.wfhRequests.length, 0);
  assert.equal(state.timeSlots.length, 0);

  // Admin policy duplicate active conflict (409)
  const dupActivePol = await createWfhPolicy(
    { actorId: IDS.hr, body: { name: 'Second Active', isActive: true, maxDaysPerMonth: 4, maxConsecutiveDays: 2 } },
    db
  );
  assert.equal(dupActivePol.status, 409);

  // Route handler RBAC, CSRF, malformed JSON, invalid ObjectIds, invalid ?status=
  mockAuthUser('EMPLOYEE', IDS.employee);
  assert.equal(
    (
      await empWfhPost(
        makeRequest('http://localhost:3100/api/leave/wfh', {
          method: 'POST',
          token: makeToken(IDS.employee, 'EMPLOYEE'),
          origin: null,
          body: {},
        })
      )
    ).status,
    403
  );
  assert.equal(
    (
      await empWfhPost(
        makeRequest('http://localhost:3100/api/leave/wfh', {
          method: 'POST',
          token: makeToken(IDS.employee, 'EMPLOYEE'),
          rawBody: '{bad',
        })
      )
    ).status,
    400
  );
  assert.equal(
    (
      await empWfhGet(
        makeRequest('http://localhost:3100/api/leave/wfh?status=BAD', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    400
  );
  assert.equal(
    (
      await empWfhByIdGet(
        makeRequest('http://localhost:3100/api/leave/wfh/bad', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        }),
        { params: Promise.resolve({ id: 'bad' }) }
      )
    ).status,
    400
  );
  assert.equal(
    (
      await empWfhWithdraw(
        makeRequest('http://localhost:3100/api/leave/wfh/bad/withdraw', {
          method: 'PATCH',
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        }),
        { params: Promise.resolve({ id: 'bad' }) }
      )
    ).status,
    400
  );
  assert.equal(
    (
      await empWfhCancel(
        makeRequest('http://localhost:3100/api/leave/wfh/bad/cancel', {
          method: 'PATCH',
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        }),
        { params: Promise.resolve({ id: 'bad' }) }
      )
    ).status,
    400
  );
  assert.equal(
    (
      await teamWfhGet(
        makeRequest('http://localhost:3100/api/leave/team-wfh', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    403
  );
  assert.equal(
    (
      await wfhDecisionPatch(
        makeRequest(`http://localhost:3100/api/leave/wfh/${IDS.req1}/decision`, {
          method: 'PATCH',
          token: makeToken(IDS.employee, 'EMPLOYEE'),
          body: { decision: 'APPROVED' },
        }),
        { params: Promise.resolve({ id: IDS.req1 }) }
      )
    ).status,
    403
  );
  assert.equal(
    (
      await adminWfhGet(
        makeRequest('http://localhost:3100/api/admin/leave/wfh', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    403
  );
  assert.equal(
    (
      await adminWfhPoliciesGet(
        makeRequest('http://localhost:3100/api/admin/leave/wfh/policies', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    403
  );
  assert.equal(
    (
      await adminWfhPoliciesPost(
        makeRequest('http://localhost:3100/api/admin/leave/wfh/policies', {
          method: 'POST',
          token: makeToken(IDS.employee, 'EMPLOYEE'),
          body: {},
        })
      )
    ).status,
    403
  );
  assert.equal(
    (
      await adminWfhRevoke(
        makeRequest(`http://localhost:3100/api/admin/leave/wfh/${IDS.req1}/revoke`, {
          method: 'PATCH',
          token: makeToken(IDS.employee, 'EMPLOYEE'),
          body: { comment: 'Nope' },
        }),
        { params: Promise.resolve({ id: IDS.req1 }) }
      )
    ).status,
    403
  );
  stubDelegate(prisma.wfhPolicy, 'findFirst', async () => null);
  assert.equal(
    (
      await wfhPolicyGet(
        makeRequest('http://localhost:3100/api/leave/wfh/policy', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    404
  );
  while (restorers.length) restorers.pop()();

  // HR_ADMIN policy patch invalid ObjectId -> 400
  mockAuthUser('HR_ADMIN', IDS.hr);
  assert.equal(
    (
      await adminWfhPolicyPatch(
        makeRequest('http://localhost:3100/api/admin/leave/wfh/policies/bad', {
          method: 'PATCH',
          token: makeToken(IDS.hr, 'HR_ADMIN'),
          body: { name: 'X' },
        }),
        { params: Promise.resolve({ id: 'bad' }) }
      )
    ).status,
    400
  );
});

test('WfhMonthlyQuota lifecycle: withdrawal, rejection, approved/rejected cancellation, HR revocation, no double release, and concurrent contention', async () => {
  const { state, db } = createWfhDb();

  // 1. Submit 1 day -> quota=1, then withdraw -> quota=0
  const sub1 = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-08', endDateKey: '2026-12-08', dayMode: 'FULL_DAY', reason: 'Withdraw test' },
    },
    db,
    async () => {}
  );
  assert.equal(sub1.status, 201);
  assert.equal(state.monthlyQuotas[0].usedDays, 1);

  await withdrawWfhRequest(
    { requestId: sub1.wfhRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE' },
    db,
    async () => {}
  );
  assert.equal(state.monthlyQuotas[0].usedDays, 0);

  // Double withdrawal does not double release
  const dblWd = await withdrawWfhRequest(
    { requestId: sub1.wfhRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE' },
    db,
    async () => {}
  );
  assert.equal(dblWd.status, 400);
  assert.equal(state.monthlyQuotas[0].usedDays, 0);

  // 2. Submit 1 day -> quota=1, manager rejects -> quota=0
  const sub2 = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-09', endDateKey: '2026-12-09', dayMode: 'FULL_DAY', reason: 'Reject test' },
    },
    db,
    async () => {}
  );
  assert.equal(state.monthlyQuotas[0].usedDays, 1);
  await decideWfhRequest(
    { requestId: sub2.wfhRequest.id, actor: { id: IDS.manager, role: 'MANAGER' }, decision: 'REJECTED', comment: 'No WFH' },
    db,
    async () => {}
  );
  assert.equal(state.monthlyQuotas[0].usedDays, 0);

  // 3. Submit 2 days -> approve -> request cancellation (quota retained!) -> REJECT_CANCELLATION (quota & slots retained!)
  const sub3 = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-10', endDateKey: '2026-12-11', dayMode: 'FULL_DAY', reason: 'Cancel/Revoke' },
    },
    db,
    async () => {}
  );
  assert.equal(state.monthlyQuotas[0].usedDays, 2);
  await decideWfhRequest(
    { requestId: sub3.wfhRequest.id, actor: { id: IDS.manager, role: 'MANAGER' }, decision: 'APPROVED' },
    db,
    async () => {}
  );
  await requestWfhCancellation(
    { requestId: sub3.wfhRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE', todayKey: '2026-12-07' },
    db,
    async () => {}
  );
  assert.equal(state.monthlyQuotas[0].usedDays, 2); // Not released while CANCELLATION_PENDING

  const rejCancel = await decideWfhRequest(
    { requestId: sub3.wfhRequest.id, actor: { id: IDS.manager, role: 'MANAGER' }, decision: 'REJECT_CANCELLATION', comment: 'Keep WFH' },
    db,
    async () => {}
  );
  assert.equal(rejCancel.status, 200);
  assert.equal(rejCancel.wfhRequest.status, 'APPROVED');
  assert.equal(state.monthlyQuotas[0].usedDays, 2);
  assert.equal(state.timeSlots.filter((s) => s.ownerId === sub3.wfhRequest.id).length, 4);

  // 4. HR revokes approved request -> quota released to 0 & slots deleted
  const nonHrRevoke = await revokeApprovedWfhRequest(
    { requestId: sub3.wfhRequest.id, actor: { id: IDS.manager, role: 'MANAGER' }, comment: 'Nope' },
    db,
    async () => {}
  );
  assert.equal(nonHrRevoke.status, 403);

  const hrRevoke = await revokeApprovedWfhRequest(
    { requestId: sub3.wfhRequest.id, actor: { id: IDS.hr, role: 'HR_ADMIN' }, comment: 'All-hands in office' },
    db,
    async () => {}
  );
  assert.equal(hrRevoke.status, 200);
  assert.equal(hrRevoke.wfhRequest.status, 'REVOKED');
  assert.equal(state.monthlyQuotas[0].usedDays, 0);
  assert.equal(state.timeSlots.length, 0);

  // 5. Concurrent quota contention (WriteConflict P2034 retry -> second fails on quota limit 400)
  // Fill 3 of 4 days in Dec
  await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-14', endDateKey: '2026-12-15', dayMode: 'FULL_DAY', reason: '2 days' },
    },
    db,
    async () => {}
  );
  await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-16', endDateKey: '2026-12-16', dayMode: 'FULL_DAY', reason: '1 day' },
    },
    db,
    async () => {}
  );
  assert.equal(state.monthlyQuotas[0].usedDays, 3);

  // Simulate transient P2034 WriteConflict on first attempt of concurrent request while winner commits 4th day
  let injectedConflict = false;
  const origTx = db.$transaction;
  const contendingDb = {
    $transaction: async (fn) => {
      if (!injectedConflict) {
        injectedConflict = true;
        // Winner commits Dec 17 (4th day) right before loser retries
        await submitWfhRequest(
          {
            actorId: IDS.employee,
            todayKey: '2026-12-07',
            body: { startDateKey: '2026-12-17', endDateKey: '2026-12-17', dayMode: 'FULL_DAY', reason: 'Winner 4th day' },
          },
          { $transaction: origTx },
          async () => {}
        );
        const err = new Error('WriteConflict');
        err.code = 'P2034';
        throw err;
      }
      return origTx(fn);
    },
  };

  const loserRes = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-18', endDateKey: '2026-12-18', dayMode: 'FULL_DAY', reason: 'Loser 5th day' },
    },
    contendingDb,
    async () => {}
  );
  assert.equal(loserRes.status, 400);
  assert.equal(state.monthlyQuotas[0].usedDays, 4); // Never exceeded maxDaysPerMonth=4
});

test('WfhActivePolicyLock, auto-approve assignedManagerId retention, strict comments, past dates, allowHalfDay=false, and missing schedule', async () => {
  // 1. Concurrent active policy creation & deactivation releasing lock
  const { state, db } = createWfhDb({ policies: [] });
  const p1 = await createWfhPolicy(
    { actorId: IDS.hr, body: { name: 'Policy 1', isActive: true, maxDaysPerMonth: 4, maxConsecutiveDays: 2 } },
    db
  );
  assert.equal(p1.status, 201);
  assert.equal(state.policyLocks.length, 1);

  const p2 = await createWfhPolicy(
    { actorId: IDS.hr, body: { name: 'Policy 2', isActive: true, maxDaysPerMonth: 4, maxConsecutiveDays: 2 } },
    db
  );
  assert.equal(p2.status, 409);

  // Create inactive p3, deactivate p1 (releases lock), activate p3 -> succeeds
  const p3 = await createWfhPolicy(
    { actorId: IDS.hr, body: { name: 'Policy 3', isActive: false, maxDaysPerMonth: 4, maxConsecutiveDays: 2 } },
    db
  );
  assert.equal(p3.status, 201);
  await updateWfhPolicy({ id: p1.policy.id, actorId: IDS.hr, body: { isActive: false } }, db);
  assert.equal(state.policyLocks.length, 0);
  const actP3 = await updateWfhPolicy({ id: p3.policy.id, actorId: IDS.hr, body: { isActive: true } }, db);
  assert.equal(actP3.status, 200);
  assert.equal(state.policyLocks.length, 1);

  // 2. Auto-approved request retains assignedManagerId, and manager can approve subsequent cancellation!
  const autoDb = createWfhDb({
    policies: [
      {
        id: IDS.policy1,
        name: 'Auto Policy',
        isActive: true,
        maxDaysPerMonth: 4,
        maxConsecutiveDays: 2,
        allowHalfDay: false,
        requiresApproval: false,
        allowExceptionWithApproval: false,
        blackoutDateKeys: [],
      },
    ],
  });
  const autoSub = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-10', endDateKey: '2026-12-10', dayMode: 'FULL_DAY', reason: 'Auto WFH' },
    },
    autoDb.db,
    async () => {}
  );
  assert.equal(autoSub.status, 201);
  assert.equal(autoSub.wfhRequest.status, 'APPROVED');
  assert.equal(autoSub.wfhRequest.assignedManagerId, IDS.manager);

  await requestWfhCancellation(
    { requestId: autoSub.wfhRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE', todayKey: '2026-12-07' },
    autoDb.db,
    async () => {}
  );
  const mgrCancelApp = await decideWfhRequest(
    { requestId: autoSub.wfhRequest.id, actor: { id: IDS.manager, role: 'MANAGER' }, decision: 'APPROVE_CANCELLATION' },
    autoDb.db,
    async () => {}
  );
  assert.equal(mgrCancelApp.status, 200);
  assert.equal(mgrCancelApp.wfhRequest.status, 'CANCELLED');

  // 3. allowHalfDay: false -> 400
  const halfBlocked = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-11', endDateKey: '2026-12-11', dayMode: 'FIRST_HALF', reason: 'Half WFH' },
    },
    autoDb.db,
    async () => {}
  );
  assert.equal(halfBlocked.status, 400);

  // 4. Past-date submission -> 400 & past-approved WFH self-cancellation -> 400
  const pastSub = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-04', endDateKey: '2026-12-04', dayMode: 'FULL_DAY', reason: 'Past' },
    },
    autoDb.db,
    async () => {}
  );
  assert.equal(pastSub.status, 400);

  const subDec10 = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-10', endDateKey: '2026-12-10', dayMode: 'FULL_DAY', reason: 'Dec 10' },
    },
    autoDb.db,
    async () => {}
  );
  const pastSelfCancel = await requestWfhCancellation(
    { requestId: subDec10.wfhRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE', todayKey: '2026-12-10' },
    autoDb.db,
    async () => {}
  );
  assert.equal(pastSelfCancel.status, 400);

  // 5. Missing WorkSchedulePolicy -> 400
  autoDb.state.schedules = [];
  const noSched = await submitWfhRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { startDateKey: '2026-12-14', endDateKey: '2026-12-14', dayMode: 'FULL_DAY', reason: 'No sched' },
    },
    autoDb.db,
    async () => {}
  );
  assert.equal(noSched.status, 400);

  // 6. Non-string comment in decideWfhRequest -> 400
  const badComment = await decideWfhRequest(
    { requestId: subDec10.wfhRequest.id, actor: { id: IDS.manager, role: 'MANAGER' }, decision: 'REJECTED', comment: { bad: true } },
    autoDb.db,
    async () => {}
  );
  assert.equal(badComment.status, 400);
});
