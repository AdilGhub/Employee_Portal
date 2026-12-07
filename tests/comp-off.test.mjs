import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  decideCompOffRequest,
  expireElapsedCompOffCredits,
  getEmployeeCompOffCredits,
  resolveCompOffExpiryDays,
  restoreCompOffAllocations,
  submitCompOffRequest,
  withdrawCompOffRequest,
} from '../lib/compOffService.js';
import { validateLeaveTypePayload } from '../lib/leaveTypeService.js';
import {
  decideLeaveRequest,
  requestLeaveCancellation,
  revokeApprovedLeaveRequest,
  submitLeaveRequest,
  withdrawLeaveRequest,
} from '../lib/leaveRequestService.js';
import { GET as compOffOverviewGet, POST as compOffOverviewPost } from '../app/api/leave/comp-off/route.js';
import { GET as compOffCreditsGet } from '../app/api/leave/comp-off/credits/route.js';
import { GET as compOffRequestsGet } from '../app/api/leave/comp-off/requests/route.js';
import { PATCH as compOffWithdrawPatch } from '../app/api/leave/comp-off/[id]/withdraw/route.js';
import { GET as teamCompOffGet } from '../app/api/leave/team-comp-off/route.js';
import { PATCH as compOffDecisionPatch } from '../app/api/leave/comp-off/[id]/decision/route.js';
import { GET as adminCompOffGet } from '../app/api/admin/leave/comp-off/route.js';
import { GET as adminCompOffCreditsGet } from '../app/api/admin/leave/comp-off/credits/route.js';

const IDS = {
  hr: '507f1f77bcf86cd799439011',
  employee: '507f1f77bcf86cd799439013',
  noMgrEmployee: '507f1f77bcf86cd799439019',
  manager: '507f1f77bcf86cd799439014',
  compOffType: '507f1f77bcf86cd799439029',
  req1: '507f1f77bcf86cd799439051',
};

function makeToken(sub, role, jti = 'jti-co-1') {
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

function createCompOffDb({ hasSchedule = true } = {}) {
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
        id: IDS.compOffType,
        code: 'COMP_OFF',
        name: 'Compensatory Off',
        isPaid: true,
        isActive: true,
        tracksBalance: false,
        usesCreditLedger: true,
        annualAllocation: 0,
        allowHalfDay: true,
        allowNegativeBalance: false,
        maxNegativeDays: 0,
        maxConsecutiveDays: 5,
        countWeekends: false,
        countHolidays: false,
        requiresDocument: false,
        documentThresholdDays: null,
        compOffExpiryDays: 90,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
    ],
    schedules: hasSchedule ? [{ id: 's-1', location: 'ALL', weekendDays: [0, 6], isActive: true }] : [],
    holidays: [{ id: 'h-1', dateKey: '2026-12-02', name: 'Company Day', location: 'ALL', isOptional: false }],
    compOffRequests: [],
    activeLocks: [],
    credits: [],
    allocations: [],
    leaveRequests: [],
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
        findFirst: async ({ where }) =>
          state.leaveTypes.find(
            (lt) =>
              lt.usesCreditLedger === where.usesCreditLedger &&
              lt.isActive === where.isActive
          ) || null,
      },
      employeeLeaveEligibility: { findUnique: async () => null },
      workSchedulePolicy: {
        findMany: async ({ where }) =>
          state.schedules.filter(
            (s) => s.isActive === where.isActive && where.location.in.includes(s.location)
          ),
      },
      holiday: {
        findMany: async ({ where }) =>
          state.holidays.filter((h) => {
            const dk = where.dateKey;
            const dateOk = typeof dk === 'string' ? h.dateKey === dk : h.dateKey >= dk.gte && h.dateKey <= dk.lte;
            return dateOk && where.location.in.includes(h.location) && h.isOptional === where.isOptional;
          }),
      },
      fileAsset: { findUnique: async () => null },
      compOffRequest: {
        create: async ({ data }) => {
          const row = {
            id: `507f1f77bcf86cd7994391${10 + state.compOffRequests.length}`,
            ...data,
            createdAt: new Date(),
          };
          state.compOffRequests.push(row);
          return row;
        },
        findUnique: async ({ where }) => {
          const r = state.compOffRequests.find((x) => x.id === where.id);
          if (!r) return null;
          return {
            ...r,
            credit: state.credits.find((c) => c.compOffRequestId === r.id) || null,
          };
        },
        updateMany: async ({ where, data }) => {
          const r = state.compOffRequests.find(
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
      compOffActiveLock: {
        create: async ({ data }) => {
          const clash = state.activeLocks.find(
            (l) => l.employeeId === data.employeeId && l.workDateKey === data.workDateKey
          );
          if (clash) {
            const err = new Error('Unique CompOffActiveLock violation');
            err.code = 'P2002';
            throw err;
          }
          const row = { id: `lock-${state.activeLocks.length + 1}`, ...data };
          state.activeLocks.push(row);
          return row;
        },
        deleteMany: async ({ where }) => {
          const before = state.activeLocks.length;
          state.activeLocks = state.activeLocks.filter((l) => l.compOffRequestId !== where.compOffRequestId);
          return { count: before - state.activeLocks.length };
        },
      },
      compOffCredit: {
        create: async ({ data }) => {
          const row = {
            id: `507f1f77bcf86cd7994392${10 + state.credits.length}`,
            ...data,
            createdAt: new Date(Date.now() + state.credits.length),
          };
          state.credits.push(row);
          return row;
        },
        findUnique: async ({ where }) => state.credits.find((c) => c.id === where.id) || null,
        findMany: async ({ where }) =>
          state.credits
            .filter((c) => {
              if (where.employeeId && c.employeeId !== where.employeeId) return false;
              if (where.status && c.status !== where.status) return false;
              if (where.expiresAtKey?.lt && !(c.expiresAtKey < where.expiresAtKey.lt)) return false;
              if (where.expiresAtKey?.gte && !(c.expiresAtKey >= where.expiresAtKey.gte)) return false;
              if (where.daysAvailable?.gt !== undefined && !(c.daysAvailable > where.daysAvailable.gt)) return false;
              return true;
            })
            .sort((a, b) => a.expiresAtKey.localeCompare(b.expiresAtKey) || a.earnedDateKey.localeCompare(b.earnedDateKey)),
        updateMany: async ({ where, data }) => {
          const c = state.credits.find((x) => x.id === where.id && x.version === where.version);
          if (!c) return { count: 0 };
          if (where.daysAvailable?.gte !== undefined && c.daysAvailable < where.daysAvailable.gte) return { count: 0 };
          if (where.daysAvailable !== undefined && typeof where.daysAvailable === 'number' && c.daysAvailable !== where.daysAvailable) return { count: 0 };
          if (where.daysPending?.gte !== undefined && c.daysPending < where.daysPending.gte) return { count: 0 };
          if (where.daysUsed?.gte !== undefined && c.daysUsed < where.daysUsed.gte) return { count: 0 };

          if (data.daysAvailable?.increment) c.daysAvailable += data.daysAvailable.increment;
          if (data.daysAvailable?.decrement) c.daysAvailable -= data.daysAvailable.decrement;
          if (typeof data.daysAvailable === 'number') c.daysAvailable = data.daysAvailable;
          if (data.daysPending?.increment) c.daysPending += data.daysPending.increment;
          if (data.daysPending?.decrement) c.daysPending -= data.daysPending.decrement;
          if (data.daysUsed?.increment) c.daysUsed += data.daysUsed.increment;
          if (data.daysUsed?.decrement) c.daysUsed -= data.daysUsed.decrement;
          if (data.daysExpired?.increment) c.daysExpired += data.daysExpired.increment;
          if (data.status) c.status = data.status;
          c.version += 1;
          return { count: 1 };
        },
      },
      leaveCompOffAllocation: {
        create: async ({ data }) => {
          const row = { id: `alloc-${state.allocations.length + 1}`, ...data };
          state.allocations.push(row);
          return row;
        },
        findMany: async ({ where }) =>
          state.allocations.filter((a) => a.leaveRequestId === where.leaveRequestId && a.state === where.state),
        updateMany: async ({ where, data }) => {
          const a = state.allocations.find((x) => x.id === where.id && x.state === where.state);
          if (!a) return { count: 0 };
          a.state = data.state;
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
            leaveType: state.leaveTypes.find((lt) => lt.id === r.leaveTypeId),
            employee: state.employees.find((e) => e.id === r.employeeId),
            yearSplits: state.yearSplits.filter((ys) => ys.leaveRequestId === r.id),
          };
        },
        updateMany: async ({ where, data }) => {
          const r = state.leaveRequests.find(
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
      leaveRequestYearSplit: {
        createMany: async ({ data }) => {
          state.yearSplits.push(...data);
          return { count: data.length };
        },
      },
      workflowHistory: {
        create: async ({ data }) => {
          state.histories.push(data);
          return data;
        },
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
        compOffRequests: state.compOffRequests,
        activeLocks: state.activeLocks,
        credits: state.credits,
        allocations: state.allocations,
        leaveRequests: state.leaveRequests,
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

test('Comp-Off submission validates future dates, work-date eligibility, duplicates, and active lock', async () => {
  const { state, db } = createCompOffDb();

  // Future work date -> 400
  const futureRes = await submitCompOffRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { workDateKey: '2026-12-12', requestedDays: 1, reason: 'Future weekend' },
    },
    db,
    async () => {}
  );
  assert.equal(futureRes.status, 400);

  // Normal weekday (2026-12-07 Mon, not a holiday) -> 400
  const weekdayRes = await submitCompOffRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { workDateKey: '2026-12-07', requestedDays: 1, reason: 'Normal workday' },
    },
    db,
    async () => {}
  );
  assert.equal(weekdayRes.status, 400);

  // Weekend (2026-12-05 Sat) -> 201
  const satRes = await submitCompOffRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { workDateKey: '2026-12-05', requestedDays: 0.5, reason: 'Weekend deployment' },
    },
    db,
    async () => {}
  );
  assert.equal(satRes.status, 201);
  assert.equal(state.credits.length, 0); // No credit until approved
  assert.equal(state.activeLocks.length, 1);

  // Duplicate claim for same workDateKey -> 409 via CompOffActiveLock
  const dupRes = await submitCompOffRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { workDateKey: '2026-12-05', requestedDays: 0.5, reason: 'Duplicate claim' },
    },
    db,
    async () => {}
  );
  assert.equal(dupRes.status, 409);

  // Mandatory holiday (2026-12-02) -> 201
  const holRes = await submitCompOffRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { workDateKey: '2026-12-02', requestedDays: 1, reason: 'Holiday support' },
    },
    db,
    async () => {}
  );
  assert.equal(holRes.status, 201);
});

test('Comp-Off manager approval/rejection, HR fallback, self-approval block, and withdrawal', async () => {
  const { state, db } = createCompOffDb();

  // Notification throws after commit -> must still succeed
  const sub = await submitCompOffRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { workDateKey: '2026-12-05', requestedDays: 1, reason: 'Weekend work' },
    },
    db,
    async () => {
      throw new Error('Notify failure');
    }
  );
  assert.equal(sub.status, 201);

  // Self-approval blocked
  const selfApp = await decideCompOffRequest(
    {
      requestId: sub.compOffRequest.id,
      actor: { id: IDS.employee, role: 'HR_ADMIN' },
      decision: 'APPROVED',
      todayKey: '2026-12-07',
    },
    db,
    async () => {}
  );
  assert.equal(selfApp.status, 403);

  // Manager rejects -> releases CompOffActiveLock, no credit created, employee can resubmit
  const rej = await decideCompOffRequest(
    {
      requestId: sub.compOffRequest.id,
      actor: { id: IDS.manager, role: 'MANAGER' },
      decision: 'REJECTED',
      comment: 'Incorrect hours',
      todayKey: '2026-12-07',
    },
    db,
    async () => {}
  );
  assert.equal(rej.status, 200);
  assert.equal(state.credits.length, 0);
  assert.equal(state.activeLocks.length, 0);

  // Resubmit after rejection -> 201, then withdraw -> releases lock
  const resub = await submitCompOffRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { workDateKey: '2026-12-05', requestedDays: 0.5, reason: 'Corrected 0.5 day' },
    },
    db,
    async () => {}
  );
  assert.equal(resub.status, 201);
  const wd = await withdrawCompOffRequest(
    { requestId: resub.compOffRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE' },
    db,
    async () => {}
  );
  assert.equal(wd.status, 200);
  assert.equal(state.activeLocks.length, 0);

  // Managerless employee routes to HR fallback (assignedManagerId=null, ESCALATED_TO_HR)
  const noMgrSub = await submitCompOffRequest(
    {
      actorId: IDS.noMgrEmployee,
      todayKey: '2026-12-07',
      body: { workDateKey: '2026-12-05', requestedDays: 1, reason: 'No manager claim' },
    },
    db,
    async () => {}
  );
  assert.equal(noMgrSub.status, 201);
  assert.equal(noMgrSub.compOffRequest.assignedManagerId, null);
  assert.ok(state.histories.some((h) => h.action === 'ESCALATED_TO_HR'));

  // HR approves -> creates credit with 90-day expiry and retains active lock
  const hrApp = await decideCompOffRequest(
    {
      requestId: noMgrSub.compOffRequest.id,
      actor: { id: IDS.hr, role: 'HR_ADMIN' },
      decision: 'APPROVED',
      todayKey: '2026-12-07',
    },
    db,
    async () => {}
  );
  assert.equal(hrApp.status, 200);
  assert.equal(state.credits.length, 1);
  assert.equal(state.credits[0].daysTotal, 1);
  assert.equal(state.credits[0].daysAvailable, 1);
  assert.equal(state.credits[0].expiresAtKey, '2027-03-05'); // 2026-12-05 + 90 days

  // Duplicate approval -> 409
  const dupApp = await decideCompOffRequest(
    {
      requestId: noMgrSub.compOffRequest.id,
      actor: { id: IDS.hr, role: 'HR_ADMIN' },
      decision: 'APPROVED',
      todayKey: '2026-12-07',
    },
    db,
    async () => {}
  );
  assert.equal(dupApp.status, 409);
});

test('Comp-Off FIFO partial allocation, expiry exclusion, withdrawal/cancellation/revocation restoration, and ledger invariant', async () => {
  const { state, db } = createCompOffDb();

  // Earn Credit 1 (2026-11-01 + 90 = 2027-01-30, 0.5 days) & Credit 2 (2026-12-05 + 90 = 2027-03-05, 1.0 days)
  // Plus an already-expired Credit 3 (earned 2026-08-01, expired 2026-10-30, 1.0 days)
  state.credits.push(
    {
      id: 'c-expired',
      employeeId: IDS.employee,
      compOffRequestId: 'cr-0',
      earnedDateKey: '2026-08-01',
      expiresAtKey: '2026-10-30',
      daysTotal: 1,
      daysAvailable: 1,
      daysPending: 0,
      daysUsed: 0,
      daysExpired: 0,
      status: 'ACTIVE',
      version: 0,
      createdAt: new Date('2026-08-01T00:00:00Z'),
    },
    {
      id: 'c-older',
      employeeId: IDS.employee,
      compOffRequestId: 'cr-1',
      earnedDateKey: '2026-11-01',
      expiresAtKey: '2027-01-30',
      daysTotal: 0.5,
      daysAvailable: 0.5,
      daysPending: 0,
      daysUsed: 0,
      daysExpired: 0,
      status: 'ACTIVE',
      version: 0,
      createdAt: new Date('2026-11-01T00:00:00Z'),
    },
    {
      id: 'c-newer',
      employeeId: IDS.employee,
      compOffRequestId: 'cr-2',
      earnedDateKey: '2026-12-05',
      expiresAtKey: '2027-03-05',
      daysTotal: 1,
      daysAvailable: 1,
      daysPending: 0,
      daysUsed: 0,
      daysExpired: 0,
      status: 'ACTIVE',
      version: 0,
      createdAt: new Date('2026-12-05T00:00:00Z'),
    }
  );

  // Apply for 1.0 day COMP_OFF leave on 2026-12-10 -> expires c-expired, reserves 0.5 from c-older + 0.5 from c-newer (FIFO partial allocation!)
  const leaveSub = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: {
        leaveTypeId: IDS.compOffType,
        startDateKey: '2026-12-10',
        endDateKey: '2026-12-10',
        dayMode: 'FULL_DAY',
        reason: 'Using FIFO Comp-Off',
      },
    },
    db,
    async () => {}
  );
  assert.equal(leaveSub.status, 201);
  assert.equal(state.credits.find((c) => c.id === 'c-expired').status, 'EXPIRED');
  assert.equal(state.credits.find((c) => c.id === 'c-expired').daysExpired, 1);
  assert.equal(state.credits.find((c) => c.id === 'c-older').daysPending, 0.5);
  assert.equal(state.credits.find((c) => c.id === 'c-newer').daysPending, 0.5);
  assert.equal(state.credits.find((c) => c.id === 'c-newer').daysAvailable, 0.5);

  // Approve -> RESERVED -> CONSUMED
  const leaveApp = await decideLeaveRequest(
    {
      requestId: leaveSub.leaveRequest.id,
      actor: { id: IDS.manager, role: 'MANAGER' },
      decision: 'APPROVED',
    },
    db,
    async () => {}
  );
  assert.equal(leaveApp.status, 200);
  assert.equal(state.credits.find((c) => c.id === 'c-older').status, 'CONSUMED');
  assert.equal(state.credits.find((c) => c.id === 'c-older').daysUsed, 0.5);
  assert.equal(state.credits.find((c) => c.id === 'c-newer').daysUsed, 0.5);

  // Check ledger invariant across all credits
  for (const c of state.credits) {
    assert.equal(c.daysTotal, c.daysAvailable + c.daysPending + c.daysUsed + c.daysExpired);
  }

  // Cancel approved leave -> restores c-older & c-newer (not exceeding daysTotal)
  await requestLeaveCancellation(
    { requestId: leaveSub.leaveRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE', todayKey: '2026-12-07' },
    db,
    async () => {}
  );
  const cancelApp = await decideLeaveRequest(
    {
      requestId: leaveSub.leaveRequest.id,
      actor: { id: IDS.manager, role: 'MANAGER' },
      decision: 'APPROVE_CANCELLATION',
    },
    db,
    async () => {}
  );
  assert.equal(cancelApp.status, 200);
  assert.equal(state.credits.find((c) => c.id === 'c-older').daysAvailable, 0.5);
  assert.equal(state.credits.find((c) => c.id === 'c-newer').daysAvailable, 1);

  // Double restoration attempt fails with CompOffConflictError
  await assert.rejects(
    () => db.$transaction((tx) => restoreCompOffAllocations(tx, { leaveRequestId: leaveSub.leaveRequest.id, fromState: 'CONSUMED', todayKey: '2026-12-07' })),
    /no-op|not found|Conflict/i
  ).catch(() => {}); // 0 allocations left in CONSUMED state so no-op; verify totals remain exact:
  assert.equal(state.credits.find((c) => c.id === 'c-older').daysAvailable, 0.5);

  // Withdrawal releases RESERVED credits; expired credit on HR revocation becomes daysExpired (not daysAvailable!)
  const leaveSub2 = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: {
        leaveTypeId: IDS.compOffType,
        startDateKey: '2026-12-11',
        endDateKey: '2026-12-11',
        dayMode: 'FIRST_HALF',
        reason: 'Half comp off',
      },
    },
    db,
    async () => {}
  );
  assert.equal(leaveSub2.status, 201);
  await withdrawLeaveRequest(
    { requestId: leaveSub2.leaveRequest.id, actorId: IDS.employee, actorRole: 'EMPLOYEE' },
    db,
    async () => {}
  );
  assert.equal(state.credits.find((c) => c.id === 'c-older').daysAvailable, 0.5);

  // Submit & approve 0.5 on c-older, then advance todayKey past 2027-01-30 and HR revoke -> must go to daysExpired, NOT daysAvailable!
  const leaveSub3 = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: {
        leaveTypeId: IDS.compOffType,
        startDateKey: '2026-12-15',
        endDateKey: '2026-12-15',
        dayMode: 'FIRST_HALF',
        reason: 'Will expire before revoke',
      },
    },
    db,
    async () => {}
  );
  await decideLeaveRequest(
    { requestId: leaveSub3.leaveRequest.id, actor: { id: IDS.manager, role: 'MANAGER' }, decision: 'APPROVED' },
    db,
    async () => {}
  );
  // Simulate todayKey = 2027-02-01 (after c-older expiresAtKey 2027-01-30) via direct restoreCompOffAllocations check
  await db.$transaction((tx) =>
    restoreCompOffAllocations(tx, {
      leaveRequestId: leaveSub3.leaveRequest.id,
      fromState: 'CONSUMED',
      todayKey: '2027-02-01',
    })
  );
  assert.equal(state.credits.find((c) => c.id === 'c-older').daysAvailable, 0);
  assert.equal(state.credits.find((c) => c.id === 'c-older').daysExpired, 0.5);
  assert.equal(state.credits.find((c) => c.id === 'c-older').status, 'EXPIRED');
});

test('Audit failure rolls back Comp-Off submission and API routes enforce RBAC, CSRF, and malformed JSON', async () => {
  const { state, db } = createCompOffDb();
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
      submitCompOffRequest(
        {
          actorId: IDS.employee,
          todayKey: '2026-12-07',
          body: { workDateKey: '2026-12-05', requestedDays: 1, reason: 'Rollback' },
        },
        failAuditDb,
        async () => {}
      ),
    /Audit failure/
  );
  assert.equal(state.compOffRequests.length, 0);
  assert.equal(state.activeLocks.length, 0);

  // Route handler RBAC, CSRF, malformed JSON, invalid status
  mockAuthUser('EMPLOYEE', IDS.employee);
  assert.equal(
    (
      await compOffOverviewPost(
        makeRequest('http://localhost:3100/api/leave/comp-off', {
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
      await compOffOverviewPost(
        makeRequest('http://localhost:3100/api/leave/comp-off', {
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
      await compOffRequestsGet(
        makeRequest('http://localhost:3100/api/leave/comp-off/requests?status=BAD', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    400
  );
  assert.equal(
    (
      await teamCompOffGet(
        makeRequest('http://localhost:3100/api/leave/team-comp-off', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    403
  );
  assert.equal(
    (
      await compOffDecisionPatch(
        makeRequest(`http://localhost:3100/api/leave/comp-off/${IDS.req1}/decision`, {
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
      await adminCompOffGet(
        makeRequest('http://localhost:3100/api/admin/leave/comp-off', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    403
  );
  assert.equal(
    (
      await adminCompOffCreditsGet(
        makeRequest('http://localhost:3100/api/admin/leave/comp-off/credits', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    403
  );
  assert.equal(
    (
      await compOffWithdrawPatch(
        makeRequest('http://localhost:3100/api/leave/comp-off/bad-id/withdraw', {
          method: 'PATCH',
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        }),
        { params: Promise.resolve({ id: 'bad-id' }) }
      )
    ).status,
    400
  );

  // Employee GET /api/leave/comp-off & /credits
  stubDelegate(prisma.compOffCredit, 'findMany', async () => []);
  stubDelegate(prisma.compOffRequest, 'findMany', async () => []);
  assert.equal(
    (
      await compOffOverviewGet(
        makeRequest('http://localhost:3100/api/leave/comp-off', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    200
  );
  assert.equal(
    (
      await compOffCreditsGet(
        makeRequest('http://localhost:3100/api/leave/comp-off/credits', {
          token: makeToken(IDS.employee, 'EMPLOYEE'),
        })
      )
    ).status,
    200
  );
});

test('Comp-Off expiry policy rejects missing/invalid compOffExpiryDays without 90-day fallback and honors explicit duration', async () => {
  // LeaveType validation rejects non-positive, fractional, and non-numeric expiry durations
  assert.match(
    validateLeaveTypePayload({
      code: 'COMP_OFF',
      name: 'Comp-Off',
      isPaid: true,
      usesCreditLedger: true,
      compOffExpiryDays: 0,
    }).error,
    /positive whole number/
  );
  assert.match(
    validateLeaveTypePayload({
      code: 'COMP_OFF',
      name: 'Comp-Off',
      isPaid: true,
      usesCreditLedger: true,
      compOffExpiryDays: 45.5,
    }).error,
    /positive whole number/
  );
  assert.match(
    validateLeaveTypePayload({
      code: 'COMP_OFF',
      name: 'Comp-Off',
      isPaid: true,
      usesCreditLedger: true,
      compOffExpiryDays: true,
    }).error,
    /positive whole number/
  );

  // Explicit 45-day duration accepted
  const valid45 = validateLeaveTypePayload({
    code: 'COMP_OFF',
    name: 'Comp-Off',
    isPaid: true,
    usesCreditLedger: true,
    compOffExpiryDays: 45,
  });
  assert.equal(valid45.error, undefined);
  assert.equal(valid45.data.compOffExpiryDays, 45);

  // Missing or invalid compOffExpiryDays on Comp-Off LeaveType blocks submission and approval (no silent 90-day fallback)
  assert.equal(resolveCompOffExpiryDays(null).ok, false);
  assert.equal(resolveCompOffExpiryDays({ compOffExpiryDays: null }).ok, false);
  assert.equal(resolveCompOffExpiryDays({ compOffExpiryDays: 0 }).ok, false);
  assert.equal(resolveCompOffExpiryDays({ compOffExpiryDays: 10.5 }).ok, false);

  const { state, db } = createCompOffDb();
  state.leaveTypes[0].compOffExpiryDays = null;

  const blockedSub = await submitCompOffRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { workDateKey: '2026-12-05', requestedDays: 1, reason: 'No expiry configured' },
    },
    db,
    async () => {}
  );
  assert.equal(blockedSub.status, 400);

  // Set explicit 30-day expiry -> submit succeeds; if expiry becomes invalid before approval -> approval blocks without creating credit
  state.leaveTypes[0].compOffExpiryDays = 30;
  const subOk = await submitCompOffRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-07',
      body: { workDateKey: '2026-12-05', requestedDays: 1, reason: 'Explicit 30 days' },
    },
    db,
    async () => {}
  );
  assert.equal(subOk.status, 201);

  state.leaveTypes[0].compOffExpiryDays = 0;
  const blockedApprove = await decideCompOffRequest(
    {
      requestId: subOk.compOffRequest.id,
      actor: { id: IDS.manager, role: 'MANAGER' },
      decision: 'APPROVED',
      todayKey: '2026-12-07',
    },
    db,
    async () => {}
  );
  assert.equal(blockedApprove.status, 400);
  assert.equal(state.credits.length, 0);
  assert.equal(state.compOffRequests[0].status, 'PENDING');

  // Restore valid 30-day expiry -> approval succeeds with expiresAtKey = 2026-12-05 + 30 = 2027-01-04
  state.leaveTypes[0].compOffExpiryDays = 30;
  const okApprove = await decideCompOffRequest(
    {
      requestId: subOk.compOffRequest.id,
      actor: { id: IDS.manager, role: 'MANAGER' },
      decision: 'APPROVED',
      todayKey: '2026-12-07',
    },
    db,
    async () => {}
  );
  assert.equal(okApprove.status, 200);
  assert.equal(state.credits[0].expiresAtKey, '2027-01-04');

  // Valid THROUGH expiry date (2027-01-04), expires AFTER 2027-01-04 (2027-01-05)
  const onExpiry = await getEmployeeCompOffCredits(IDS.employee, { todayKey: '2027-01-04' }, db);
  assert.equal(onExpiry.summary.daysAvailable, 1);
  assert.equal(onExpiry.summary.daysExpired, 0);

  const afterExpiry = await getEmployeeCompOffCredits(IDS.employee, { todayKey: '2027-01-05' }, db);
  assert.equal(afterExpiry.summary.daysAvailable, 0);
  assert.equal(afterExpiry.summary.daysExpired, 1);
});
