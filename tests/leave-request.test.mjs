import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import { computeAnnualAllocationForYear } from '../lib/leaveBalanceService.js';
import {
  calculateLeaveDurationAndSlots,
  decideLeaveRequest,
  getLeaveRequestDetails,
  requestLeaveCancellation,
  revokeApprovedLeaveRequest,
  submitLeaveRequest,
  validateLeaveSubmitPayload,
  withdrawLeaveRequest,
} from '../lib/leaveRequestService.js';
import { GET as empGetRequests, POST as empPostRequest } from '../app/api/leave/requests/route.js';
import { GET as empGetRequestById } from '../app/api/leave/requests/[id]/route.js';
import { PATCH as empWithdrawRequest } from '../app/api/leave/requests/[id]/withdraw/route.js';
import { PATCH as empCancelRequest } from '../app/api/leave/requests/[id]/cancel/route.js';
import { PATCH as decideRequestRoute } from '../app/api/leave/requests/[id]/decision/route.js';
import { GET as teamRequestsRoute } from '../app/api/leave/team-requests/route.js';
import { GET as adminGetRequests } from '../app/api/admin/leave/requests/route.js';
import { PATCH as adminRevokeRoute } from '../app/api/admin/leave/requests/[id]/revoke/route.js';

const IDS = {
  hr: '507f1f77bcf86cd799439011',
  superAdmin: '507f1f77bcf86cd799439012',
  employee: '507f1f77bcf86cd799439013',
  otherEmployee: '507f1f77bcf86cd799439019',
  manager: '507f1f77bcf86cd799439014',
  finance: '507f1f77bcf86cd799439015',
  annualType: '507f1f77bcf86cd799439021',
  unpaidType: '507f1f77bcf86cd799439022',
  req1: '507f1f77bcf86cd799439051',
};

function makeToken(sub, role, jti = 'jti-req-1') {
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
        managerId: role === 'EMPLOYEE' ? IDS.manager : null,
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
  while (restorers.length) restorers.pop()();
});

function createInMemoryLeaveDb() {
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
        id: IDS.otherEmployee,
        employeeId: 'EMP003',
        name: 'Charlie',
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
        name: 'Bob Manager',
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
        maxConsecutiveDays: 10,
        countWeekends: false,
        countHolidays: false,
        requiresDocument: false,
        documentThresholdDays: null,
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
        allowHalfDay: true,
        allowNegativeBalance: false,
        maxNegativeDays: 0,
        maxConsecutiveDays: null,
        countWeekends: false,
        countHolidays: false,
        requiresDocument: false,
        documentThresholdDays: null,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
    ],
    holidays: [{ dateKey: '2027-01-01', location: 'ALL', isOptional: false }],
    schedules: [{ location: 'ALL', weekendDays: [0, 6], isActive: true }],
    balances: [],
    requests: [],
    yearSplits: [],
    timeSlots: [],
    histories: [],
    audits: [],
  };

  const db = {
    $transaction: async (fn) => {
      const snapshot = structuredClone({
        balances: state.balances,
        requests: state.requests,
        yearSplits: state.yearSplits,
        timeSlots: state.timeSlots,
        histories: state.histories,
        audits: state.audits,
      });

      const tx = {
        employee: {
          findUnique: async ({ where }) => state.employees.find((e) => e.id === where.id) || null,
        },
        leaveType: {
          findUnique: async ({ where }) => state.leaveTypes.find((lt) => lt.id === where.id) || null,
        },
        employeeLeaveEligibility: { findUnique: async () => null },
        workSchedulePolicy: { findMany: async () => state.schedules },
        holiday: {
          findMany: async ({ where }) =>
            state.holidays.filter(
              (h) => h.dateKey >= where.dateKey.gte && h.dateKey <= where.dateKey.lte
            ),
        },
        fileAsset: { findUnique: async () => null },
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
            const found = state.balances.find(
              (b) => b.employeeId === k.employeeId && b.leaveTypeId === k.leaveTypeId && b.year === k.year
            );
            if (found) return found;
            const row = { id: `bal-${state.balances.length + 1}`, ...create };
            state.balances.push(row);
            return row;
          },
          updateMany: async ({ where, data }) => {
            const b = state.balances.find((row) => row.id === where.id && row.version === where.version);
            if (!b) return { count: 0 };
            if (where.availableDays?.gte !== undefined && b.availableDays < where.availableDays.gte) {
              return { count: 0 };
            }
            if (where.pendingDays?.gte !== undefined && b.pendingDays < where.pendingDays.gte) {
              return { count: 0 };
            }
            if (where.usedDays?.gte !== undefined && b.usedDays < where.usedDays.gte) {
              return { count: 0 };
            }
            if (data.pendingDays?.increment) b.pendingDays += data.pendingDays.increment;
            if (data.pendingDays?.decrement) b.pendingDays -= data.pendingDays.decrement;
            if (data.availableDays?.increment) b.availableDays += data.availableDays.increment;
            if (data.availableDays?.decrement) b.availableDays -= data.availableDays.decrement;
            if (data.usedDays?.increment) b.usedDays += data.usedDays.increment;
            if (data.usedDays?.decrement) b.usedDays -= data.usedDays.decrement;
            b.version += 1;
            return { count: 1 };
          },
        },
        leaveRequest: {
          create: async ({ data }) => {
            const row = { id: `507f1f77bcf86cd7994390${50 + state.requests.length}`, ...data, createdAt: new Date() };
            state.requests.push(row);
            return row;
          },
          findUnique: async ({ where }) => {
            const r = state.requests.find((x) => x.id === where.id);
            if (!r) return null;
            return {
              ...r,
              leaveType: state.leaveTypes.find((lt) => lt.id === r.leaveTypeId),
              employee: state.employees.find((e) => e.id === r.employeeId),
              yearSplits: state.yearSplits.filter((ys) => ys.leaveRequestId === r.id),
            };
          },
          updateMany: async ({ where, data }) => {
            const r = state.requests.find(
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
        employeeTimeSlot: {
          createMany: async ({ data }) => {
            for (const slot of data) {
              const clash = state.timeSlots.find(
                (s) =>
                  s.employeeId === slot.employeeId &&
                  s.dateKey === slot.dateKey &&
                  s.halfSlot === slot.halfSlot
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
        leaveRequestYearSplit: {
          createMany: async ({ data }) => {
            state.yearSplits.push(...data);
            return { count: data.length };
          },
        },
        workflowHistory: {
          create: async ({ data }) => {
            state.histories.push({ ...data, createdAt: new Date() });
            return data;
          },
        },
        auditLog: {
          create: async ({ data }) => {
            state.audits.push({ ...data, createdAt: new Date() });
            return data;
          },
        },
      };

      try {
        return await fn(tx);
      } catch (err) {
        state.balances = snapshot.balances;
        state.requests = snapshot.requests;
        state.yearSplits = snapshot.yearSplits;
        state.timeSlots = snapshot.timeSlots;
        state.histories = snapshot.histories;
        state.audits = snapshot.audits;
        throw err;
      }
    },
    leaveRequest: {
      findUnique: async ({ where }) => {
        const r = state.requests.find((x) => x.id === where.id);
        if (!r) return null;
        return {
          ...r,
          leaveType: state.leaveTypes.find((lt) => lt.id === r.leaveTypeId),
          employee: state.employees.find((e) => e.id === r.employeeId),
          yearSplits: state.yearSplits.filter((ys) => ys.leaveRequestId === r.id),
        };
      },
    },
    workflowHistory: {
      findMany: async ({ where }) =>
        state.histories.filter((h) => h.entityType === where.entityType && h.entityId === where.entityId),
    },
  };

  return { state, db };
}

test('joining-year proration follows exact month-end and floor rules', () => {
  const lt = { annualAllocation: 12 };
  assert.equal(computeAnnualAllocationForYear({ joiningDate: '2026-01-01' }, lt, 2026), 12);
  assert.equal(computeAnnualAllocationForYear({ joiningDate: '2026-04-29' }, lt, 2026), 9);
  assert.equal(computeAnnualAllocationForYear({ joiningDate: '2026-04-30' }, lt, 2026), 8);
  assert.equal(computeAnnualAllocationForYear({ joiningDate: '2028-02-28' }, lt, 2028), 11); // leap year: 28 < 29
  assert.equal(computeAnnualAllocationForYear({ joiningDate: '2028-02-29' }, lt, 2028), 10); // leap year last day
  assert.equal(computeAnnualAllocationForYear({ joiningDate: '2026-12-30' }, lt, 2026), 1);
  assert.equal(computeAnnualAllocationForYear({ joiningDate: '2026-12-31' }, lt, 2026), 0);
  assert.equal(computeAnnualAllocationForYear({ joiningDate: '2026-12-31' }, lt, 2027), 12);
  // Floor check: 15 * 5 / 12 = 6.25 -> 6
  assert.equal(computeAnnualAllocationForYear({ joiningDate: '2026-08-15' }, { annualAllocation: 15 }, 2026), 6);
});

test('date validation, half-day rules, weekends, holidays, and cross-year split calculation', () => {
  assert.match(
    validateLeaveSubmitPayload({
      leaveTypeId: IDS.annualType,
      startDateKey: '2026-12-10',
      endDateKey: '2026-12-11',
      dayMode: 'FIRST_HALF',
      reason: 'Half day',
    }).error,
    /startDateKey equal to endDateKey/
  );

  // 2026-12-30 (Wed) to 2027-01-04 (Mon):
  // Dec 30 = 1, Dec 31 = 1, Jan 1 = Holiday (skipped), Jan 2/3 = Sat/Sun (skipped), Jan 4 = 1
  const calc = calculateLeaveDurationAndSlots({
    startDateKey: '2026-12-30',
    endDateKey: '2027-01-04',
    dayMode: 'FULL_DAY',
    leaveType: { countWeekends: false, countHolidays: false },
    weekendDays: [0, 6],
    holidayDateKeys: new Set(['2027-01-01']),
  });
  assert.equal(calc.durationDays, 3);
  assert.deepEqual(calc.yearSplits, [
    { year: 2026, days: 2 },
    { year: 2027, days: 1 },
  ]);
  assert.equal(calc.slots.length, 6);
});

test('cross-year submission, slot conflicts, complementary half-days, unpaid leave, and insufficient balance', async () => {
  const { state, db } = createInMemoryLeaveDb();

  // Past date rejected
  const past = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-20',
      body: {
        leaveTypeId: IDS.annualType,
        startDateKey: '2026-12-19',
        endDateKey: '2026-12-19',
        dayMode: 'FULL_DAY',
        reason: 'Past date',
      },
    },
    db,
    async () => {}
  );
  assert.equal(past.status, 400);

  // Cross-year submission: 2026-12-30 to 2027-01-04 -> 2 days in 2026, 1 day in 2027
  const cross = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-20',
      body: {
        leaveTypeId: IDS.annualType,
        startDateKey: '2026-12-30',
        endDateKey: '2027-01-04',
        dayMode: 'FULL_DAY',
        reason: 'New Year break',
      },
    },
    db,
    async () => {}
  );
  assert.equal(cross.status, 201);
  assert.equal(cross.leaveRequest.status, 'PENDING_MANAGER');
  assert.equal(state.balances.find((b) => b.year === 2026).pendingDays, 2);
  assert.equal(state.balances.find((b) => b.year === 2026).availableDays, 10);
  assert.equal(state.balances.find((b) => b.year === 2027).pendingDays, 1);
  assert.equal(state.balances.find((b) => b.year === 2027).availableDays, 11);

  // Half-day conflict against existing full-day slot -> 409 and no partial balance mutation
  const overlap = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-20',
      body: {
        leaveTypeId: IDS.annualType,
        startDateKey: '2026-12-30',
        endDateKey: '2026-12-30',
        dayMode: 'FIRST_HALF',
        reason: 'Overlap check',
      },
    },
    db,
    async () => {}
  );
  assert.equal(overlap.status, 409);
  assert.equal(state.balances.find((b) => b.year === 2026).pendingDays, 2);

  // Complementary half-days on 2026-12-22 (Tue): FIRST_HALF + SECOND_HALF unpaid
  const am = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-20',
      body: {
        leaveTypeId: IDS.annualType,
        startDateKey: '2026-12-22',
        endDateKey: '2026-12-22',
        dayMode: 'FIRST_HALF',
        reason: 'Morning errand',
      },
    },
    db,
    async () => {}
  );
  assert.equal(am.status, 201);

  const pmUnpaid = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-20',
      body: {
        leaveTypeId: IDS.unpaidType,
        startDateKey: '2026-12-22',
        endDateKey: '2026-12-22',
        dayMode: 'SECOND_HALF',
        reason: 'Afternoon unpaid',
      },
    },
    db,
    async () => {}
  );
  assert.equal(pmUnpaid.status, 201);
  // Unpaid did NOT create any LeaveBalance row for UNPAID
  assert.equal(state.balances.some((b) => b.leaveTypeId === IDS.unpaidType), false);

  // Insufficient balance (only 9.5 left in 2026, request 10 days? maxConsecutive is 10; request 10 weekdays)
  const tooMuch = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.annualType,
        startDateKey: '2026-12-07',
        endDateKey: '2026-12-18',
        dayMode: 'FULL_DAY',
        reason: 'Too many days',
      },
    },
    db,
    async () => {}
  );
  assert.equal(tooMuch.status, 400);
});

test('approval, withdrawal, future cancellation, HR revocation, duplicate prevention, and notification failure safety', async () => {
  const { state, db } = createInMemoryLeaveDb();

  // Notification throws after commit — request must still succeed!
  const sub = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-10',
      body: {
        leaveTypeId: IDS.annualType,
        startDateKey: '2026-12-28',
        endDateKey: '2026-12-29',
        dayMode: 'FULL_DAY',
        reason: 'Year end',
      },
    },
    db,
    async () => {
      throw new Error('SMTP/Notify down');
    }
  );
  assert.equal(sub.status, 201);
  const reqId = sub.leaveRequest.id;

  // Manager approves
  const approved = await decideLeaveRequest(
    {
      requestId: reqId,
      actor: { id: IDS.manager, role: 'MANAGER' },
      decision: 'APPROVED',
      comment: 'Enjoy',
    },
    db,
    async () => {
      throw new Error('Notify down');
    }
  );
  assert.equal(approved.status, 200);
  assert.equal(state.balances[0].usedDays, 2);
  assert.equal(state.balances[0].pendingDays, 0);

  // Duplicate approval fails with 409
  const dupApprove = await decideLeaveRequest(
    {
      requestId: reqId,
      actor: { id: IDS.manager, role: 'MANAGER' },
      decision: 'APPROVED',
    },
    db,
    async () => {}
  );
  assert.equal(dupApprove.status, 409);

  // Future cancellation request retains slots & usedDays until approved
  const cancelReq = await requestLeaveCancellation(
    { requestId: reqId, actorId: IDS.employee, actorRole: 'EMPLOYEE', todayKey: '2026-12-10' },
    db,
    async () => {}
  );
  assert.equal(cancelReq.status, 200);
  assert.equal(cancelReq.leaveRequest.status, 'CANCELLATION_PENDING');
  assert.equal(state.balances[0].usedDays, 2);
  assert.equal(state.timeSlots.length, 4);

  // Manager approves cancellation -> restores usedDays and removes slots
  const cancelApprove = await decideLeaveRequest(
    {
      requestId: reqId,
      actor: { id: IDS.manager, role: 'MANAGER' },
      decision: 'APPROVE_CANCELLATION',
    },
    db,
    async () => {}
  );
  assert.equal(cancelApprove.status, 200);
  assert.equal(cancelApprove.leaveRequest.status, 'CANCELLED');
  assert.equal(state.balances[0].usedDays, 0);
  assert.equal(state.balances[0].availableDays, 12);
  assert.equal(state.timeSlots.length, 0);

  // Withdrawal & duplicate withdrawal
  const sub2 = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-10',
      body: {
        leaveTypeId: IDS.annualType,
        startDateKey: '2026-12-24',
        endDateKey: '2026-12-24',
        dayMode: 'FULL_DAY',
        reason: 'One day',
      },
    },
    db,
    async () => {}
  );
  const w1 = await withdrawLeaveRequest(
    { requestId: sub2.leaveRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE' },
    db,
    async () => {}
  );
  assert.equal(w1.status, 200);
  assert.equal(state.balances[0].availableDays, 12);
  const w2 = await withdrawLeaveRequest(
    { requestId: sub2.leaveRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE' },
    db,
    async () => {}
  );
  assert.equal(w2.status, 400);

  // Managerless employee routes to PENDING_HR; HR approves then revokes
  const subNoMgr = await submitLeaveRequest(
    {
      actorId: IDS.otherEmployee,
      todayKey: '2026-12-10',
      body: {
        leaveTypeId: IDS.annualType,
        startDateKey: '2026-12-24',
        endDateKey: '2026-12-24',
        dayMode: 'FULL_DAY',
        reason: 'No manager',
      },
    },
    db,
    async () => {}
  );
  assert.equal(subNoMgr.leaveRequest.status, 'PENDING_HR');

  // Manager cannot approve PENDING_HR
  const mgrBlocked = await decideLeaveRequest(
    { requestId: subNoMgr.leaveRequest.id, actor: { id: IDS.manager, role: 'MANAGER' }, decision: 'APPROVED' },
    db,
    async () => {}
  );
  assert.equal(mgrBlocked.status, 403);

  const hrApprove = await decideLeaveRequest(
    { requestId: subNoMgr.leaveRequest.id, actor: { id: IDS.hr, role: 'HR_ADMIN' }, decision: 'APPROVED' },
    db,
    async () => {}
  );
  assert.equal(hrApprove.status, 200);

  const hrRevoke = await revokeApprovedLeaveRequest(
    { requestId: subNoMgr.leaveRequest.id, actor: { id: IDS.hr, role: 'HR_ADMIN' }, comment: 'Urgent coverage' },
    db,
    async () => {}
  );
  assert.equal(hrRevoke.status, 200);
  assert.equal(hrRevoke.leaveRequest.status, 'REVOKED');

  // Unauthorized employee cannot view details
  const unauthView = await getLeaveRequestDetails(
    { requestId: subNoMgr.leaveRequest.id, actor: { id: IDS.employee, role: 'EMPLOYEE' } },
    db
  );
  assert.equal(unauthView.status, 403);
});

test('transaction rolls back completely when AuditLog creation fails', async () => {
  const { state, db } = createInMemoryLeaveDb();
  const origTx = db.$transaction;
  const failAuditDb = {
    $transaction: async (fn) =>
      origTx(async (tx) => {
        tx.auditLog.create = async () => {
          throw new Error('Audit write failure');
        };
        return fn(tx);
      }),
  };

  await assert.rejects(
    () =>
      submitLeaveRequest(
        {
          actorId: IDS.employee,
          todayKey: '2026-12-10',
          body: {
            leaveTypeId: IDS.annualType,
            startDateKey: '2026-12-24',
            endDateKey: '2026-12-24',
            dayMode: 'FULL_DAY',
            reason: 'Rollback test',
          },
        },
        failAuditDb,
        async () => {}
      ),
    /Audit write failure/
  );
  assert.equal(state.requests.length, 0);
  assert.equal(state.timeSlots.length, 0);
  assert.equal(state.balances.length, 0);
});

test('API routes enforce RBAC, CSRF, malformed JSON 400, and invalid ObjectId 400', async () => {
  mockAuthUser('EMPLOYEE', IDS.employee);

  const csrfFail = await empPostRequest(
    makeRequest('http://localhost:3100/api/leave/requests', {
      method: 'POST',
      token: makeToken(IDS.employee, 'EMPLOYEE'),
      origin: null,
      body: {},
    })
  );
  assert.equal(csrfFail.status, 403);

  const badJson = await empPostRequest(
    makeRequest('http://localhost:3100/api/leave/requests', {
      method: 'POST',
      token: makeToken(IDS.employee, 'EMPLOYEE'),
      rawBody: '{bad',
    })
  );
  assert.equal(badJson.status, 400);

  const badId = await empGetRequestById(
    makeRequest('http://localhost:3100/api/leave/requests/bad-id', {
      token: makeToken(IDS.employee, 'EMPLOYEE'),
    }),
    { params: Promise.resolve({ id: 'bad-id' }) }
  );
  assert.equal(badId.status, 400);

  const empTeamDenied = await teamRequestsRoute(
    makeRequest('http://localhost:3100/api/leave/team-requests', {
      token: makeToken(IDS.employee, 'EMPLOYEE'),
    })
  );
  assert.equal(empTeamDenied.status, 403);

  const empAdminDenied = await adminGetRequests(
    makeRequest('http://localhost:3100/api/admin/leave/requests', {
      token: makeToken(IDS.employee, 'EMPLOYEE'),
    })
  );
  assert.equal(empAdminDenied.status, 403);

  const empDecisionDenied = await decideRequestRoute(
    makeRequest(`http://localhost:3100/api/leave/requests/${IDS.req1}/decision`, {
      method: 'PATCH',
      token: makeToken(IDS.employee, 'EMPLOYEE'),
      body: { decision: 'APPROVED' },
    }),
    { params: Promise.resolve({ id: IDS.req1 }) }
  );
  assert.equal(empDecisionDenied.status, 403);
  while (restorers.length) restorers.pop()();

  // MANAGER cannot call HR revoke route
  mockAuthUser('MANAGER', IDS.manager);
  const mgrRevokeDenied = await adminRevokeRoute(
    makeRequest(`http://localhost:3100/api/admin/leave/requests/${IDS.req1}/revoke`, {
      method: 'PATCH',
      token: makeToken(IDS.manager, 'MANAGER'),
      body: { comment: 'Nope' },
    }),
    { params: Promise.resolve({ id: IDS.req1 }) }
  );
  assert.equal(mgrRevokeDenied.status, 403);
  while (restorers.length) restorers.pop()();

  // Withdraw & cancel malformed ObjectId checks
  mockAuthUser('EMPLOYEE', IDS.employee);
  const badWithdraw = await empWithdrawRequest(
    makeRequest('http://localhost:3100/api/leave/requests/bad/withdraw', {
      method: 'PATCH',
      token: makeToken(IDS.employee, 'EMPLOYEE'),
    }),
    { params: Promise.resolve({ id: 'bad' }) }
  );
  assert.equal(badWithdraw.status, 400);

  const badCancel = await empCancelRequest(
    makeRequest('http://localhost:3100/api/leave/requests/bad/cancel', {
      method: 'PATCH',
      token: makeToken(IDS.employee, 'EMPLOYEE'),
    }),
    { params: Promise.resolve({ id: 'bad' }) }
  );
  assert.equal(badCancel.status, 400);
});
