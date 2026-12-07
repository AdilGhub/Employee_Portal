import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  createHoliday,
  createWorkSchedule,
  deleteHoliday,
  updateHoliday,
  updateWorkSchedule,
} from '../lib/leaveCalendarService.js';
import {
  decideLeaveRequest,
  reassignLeaveRequestManager,
  requestLeaveCancellation,
  submitLeaveRequest,
} from '../lib/leaveRequestService.js';
import { GET as empGetHolidays } from '../app/api/leave/holidays/route.js';
import { GET as adminGetHolidays, POST as adminPostHolidays } from '../app/api/admin/leave/holidays/route.js';
import { PATCH as adminPatchHoliday, DELETE as adminDeleteHoliday } from '../app/api/admin/leave/holidays/[id]/route.js';
import { GET as adminGetSchedules, POST as adminPostSchedules } from '../app/api/admin/leave/schedules/route.js';
import { PATCH as adminPatchSchedule } from '../app/api/admin/leave/schedules/[id]/route.js';
import { PATCH as adminReassignRoute } from '../app/api/admin/leave/requests/[id]/reassign/route.js';
import { GET as empGetRequests } from '../app/api/leave/requests/route.js';
import { GET as teamGetRequests } from '../app/api/leave/team-requests/route.js';
import { GET as adminGetRequests } from '../app/api/admin/leave/requests/route.js';

const IDS = {
  hr: '507f1f77bcf86cd799439011',
  employee: '507f1f77bcf86cd799439013',
  otherEmployee: '507f1f77bcf86cd799439019',
  manager1: '507f1f77bcf86cd799439014',
  manager2: '507f1f77bcf86cd799439018',
  leaveType1: '507f1f77bcf86cd799439021',
  docType: '507f1f77bcf86cd799439025',
  negType: '507f1f77bcf86cd799439026',
  assetOwned: '507f1f77bcf86cd799439061',
  assetOther: '507f1f77bcf86cd799439062',
  holiday1: '507f1f77bcf86cd799439071',
  schedule1: '507f1f77bcf86cd799439081',
  req1: '507f1f77bcf86cd799439051',
};

function makeToken(sub, role, jti = 'jti-rem-1') {
  return jwt.sign({ sub, role, jti, tokenVersion: 1 }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    issuer: 'employee-portal',
    audience: 'employee-portal-web',
    expiresIn: '1h',
  });
}

function makeRequest(
  url,
  { method = 'GET', token = null, body = null, origin = 'http://localhost:3100' } = {}
) {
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

function createRemediationDb({
  schedules = [{ id: IDS.schedule1, location: 'BLR', weekendDays: [0, 6], isActive: true }],
  holidays = [],
} = {}) {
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
        managerId: IDS.manager1,
      },
      {
        id: IDS.otherEmployee,
        employeeId: 'EMP002',
        name: 'Other',
        role: 'EMPLOYEE',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2025-01-01T00:00:00.000Z'),
        workLocation: 'DXB',
        managerId: null,
      },
      {
        id: IDS.manager1,
        employeeId: 'MGR001',
        name: 'Manager One',
        role: 'MANAGER',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2024-01-01T00:00:00.000Z'),
        workLocation: 'BLR',
        managerId: null,
      },
      {
        id: IDS.manager2,
        employeeId: 'MGR002',
        name: 'Manager Two',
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
        id: IDS.leaveType1,
        code: 'ANNUAL',
        name: 'Annual Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 12,
        allowHalfDay: false,
        allowNegativeBalance: false,
        maxNegativeDays: 0,
        maxConsecutiveDays: 2,
        countWeekends: false,
        countHolidays: false,
        requiresDocument: false,
        documentThresholdDays: null,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
      {
        id: IDS.docType,
        code: 'MED',
        name: 'Medical Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 10,
        allowHalfDay: true,
        allowNegativeBalance: false,
        maxNegativeDays: 0,
        maxConsecutiveDays: 10,
        countWeekends: false,
        countHolidays: false,
        requiresDocument: true,
        documentThresholdDays: null,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
      {
        id: IDS.negType,
        code: 'ADV',
        name: 'Advance Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 1,
        allowHalfDay: true,
        allowNegativeBalance: true,
        maxNegativeDays: 3,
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
    assets: [
      { id: IDS.assetOwned, ownerEmployeeId: IDS.employee },
      { id: IDS.assetOther, ownerEmployeeId: IDS.otherEmployee },
    ],
    schedules,
    holidays,
    balances: [],
    requests: [],
    yearSplits: [],
    timeSlots: [],
    histories: [],
    audits: [],
  };

  const db = {
    $transaction: async (fn) => {
      const tx = {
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
          findMany: async ({ where }) =>
            state.holidays.filter(
              (h) =>
                h.dateKey >= where.dateKey.gte &&
                h.dateKey <= where.dateKey.lte &&
                where.location.in.includes(h.location) &&
                h.isOptional === where.isOptional
            ),
        },
        fileAsset: {
          findUnique: async ({ where }) => state.assets.find((a) => a.id === where.id) || null,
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
            const row = {
              id: `507f1f77bcf86cd7994390${50 + state.requests.length}`,
              ...data,
              createdAt: new Date(),
            };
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
            state.timeSlots.push(...data);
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
      return fn(tx);
    },
  };

  return { state, db };
}

test('missing WorkSchedulePolicy blocks submission; empty Holiday list with active schedule succeeds', async () => {
  const noScheduleDb = createRemediationDb({ schedules: [] });
  const blocked = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.leaveType1,
        startDateKey: '2026-12-10',
        endDateKey: '2026-12-10',
        dayMode: 'FULL_DAY',
        reason: 'Needs schedule',
      },
    },
    noScheduleDb.db,
    async () => {}
  );
  assert.equal(blocked.status, 400);
  assert.match(blocked.error, /No active work schedule policy/);

  // Explicit active schedule with 0 holidays succeeds
  const validNoHolidaysDb = createRemediationDb({
    schedules: [{ id: IDS.schedule1, location: 'BLR', weekendDays: [0, 6], isActive: true }],
    holidays: [],
  });
  const ok = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.leaveType1,
        startDateKey: '2026-12-10',
        endDateKey: '2026-12-10',
        dayMode: 'FULL_DAY',
        reason: 'Empty holidays ok',
      },
    },
    validNoHolidaysDb.db,
    async () => {}
  );
  assert.equal(ok.status, 201);
});

test('location-specific schedule & holiday, and optional holiday counted as leave day', async () => {
  // DXB has Fri/Sat weekends [5, 6]; 2026-12-11 is Fri (weekend for DXB), 2026-12-14 is BLR-only holiday (not DXB),
  // 2026-12-15 is optional holiday -> MUST count as leave day!
  const { db } = createRemediationDb({
    schedules: [
      { id: 's-all', location: 'ALL', weekendDays: [0, 6], isActive: true },
      { id: 's-dxb', location: 'DXB', weekendDays: [5, 6], isActive: true },
    ],
    holidays: [
      { dateKey: '2026-12-14', location: 'BLR', isOptional: false },
      { dateKey: '2026-12-15', location: 'ALL', isOptional: true },
    ],
  });

  // 2026-12-11 (Fri) .. 2026-12-15 (Tue) for DXB:
  // Dec 11 Fri (DXB weekend, skip), Dec 12 Sat (DXB weekend, skip), Dec 13 Sun (DXB working!), Dec 14 Mon (BLR-only holiday, counts for DXB!), Dec 15 Tue (optional holiday, counts!) = 3 days (use negType maxConsecutiveDays=5)
  const dxbRes = await submitLeaveRequest(
    {
      actorId: IDS.otherEmployee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.negType,
        startDateKey: '2026-12-11',
        endDateKey: '2026-12-15',
        dayMode: 'FULL_DAY',
        reason: 'DXB schedule + optional holiday',
      },
    },
    db,
    async () => {}
  );
  assert.equal(dxbRes.status, 201);
  assert.equal(dxbRes.leaveRequest.durationDays, 3);
});

test('FileAsset ownership, maxConsecutiveDays, allowHalfDay=false, allowNegativeBalance=true, REJECT_CANCELLATION, and self-approval rejection', async () => {
  const { state, db } = createRemediationDb();

  // allowHalfDay: false
  const halfBlocked = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.leaveType1,
        startDateKey: '2026-12-10',
        endDateKey: '2026-12-10',
        dayMode: 'FIRST_HALF',
        reason: 'Half blocked',
      },
    },
    db,
    async () => {}
  );
  assert.equal(halfBlocked.status, 400);

  // maxConsecutiveDays: 2 -> 3 days rejected
  const maxBlocked = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.leaveType1,
        startDateKey: '2026-12-07',
        endDateKey: '2026-12-09',
        dayMode: 'FULL_DAY',
        reason: 'Too long',
      },
    },
    db,
    async () => {}
  );
  assert.equal(maxBlocked.status, 400);

  // requiresDocument: true without attachment -> 400; with other employee's attachment -> 400; with own attachment -> 201
  const missingDoc = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.docType,
        startDateKey: '2026-12-10',
        endDateKey: '2026-12-10',
        dayMode: 'FULL_DAY',
        reason: 'Medical',
      },
    },
    db,
    async () => {}
  );
  assert.equal(missingDoc.status, 400);

  const wrongOwnerDoc = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.docType,
        startDateKey: '2026-12-10',
        endDateKey: '2026-12-10',
        dayMode: 'FULL_DAY',
        reason: 'Medical',
        attachmentAssetId: IDS.assetOther,
      },
    },
    db,
    async () => {}
  );
  assert.equal(wrongOwnerDoc.status, 400);

  const validDoc = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.docType,
        startDateKey: '2026-12-10',
        endDateKey: '2026-12-10',
        dayMode: 'FULL_DAY',
        reason: 'Medical',
        attachmentAssetId: IDS.assetOwned,
      },
    },
    db,
    async () => {}
  );
  assert.equal(validDoc.status, 201);

  // allowNegativeBalance: true (annualAllocation=1, maxNegativeDays=3 -> can request 4 days -> availableDays = -3)
  const negOk = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.negType,
        startDateKey: '2026-12-14',
        endDateKey: '2026-12-17',
        dayMode: 'FULL_DAY',
        reason: 'Advance days',
      },
    },
    db,
    async () => {}
  );
  assert.equal(negOk.status, 201);
  assert.equal(state.balances.find((b) => b.leaveTypeId === IDS.negType).availableDays, -3);

  // Self-approval blocked (HR Admin cannot approve own request)
  const selfApprove = await decideLeaveRequest(
    {
      requestId: negOk.leaveRequest.id,
      actor: { id: IDS.employee, role: 'HR_ADMIN' },
      decision: 'APPROVED',
    },
    db,
    async () => {}
  );
  assert.equal(selfApprove.status, 403);

  // Manager approves, employee requests cancellation, manager REJECT_CANCELLATION -> back to APPROVED with slots intact
  await decideLeaveRequest(
    {
      requestId: negOk.leaveRequest.id,
      actor: { id: IDS.manager1, role: 'MANAGER' },
      decision: 'APPROVED',
    },
    db,
    async () => {}
  );
  await requestLeaveCancellation(
    {
      requestId: negOk.leaveRequest.id,
      actorId: IDS.employee,
      actorRole: 'EMPLOYEE',
      todayKey: '2026-12-01',
    },
    db,
    async () => {}
  );
  const rejCancel = await decideLeaveRequest(
    {
      requestId: negOk.leaveRequest.id,
      actor: { id: IDS.manager1, role: 'MANAGER' },
      decision: 'REJECT_CANCELLATION',
      comment: 'Release freeze',
    },
    db,
    async () => {}
  );
  assert.equal(rejCancel.status, 200);
  assert.equal(rejCancel.leaveRequest.status, 'APPROVED');
  assert.equal(state.balances.find((b) => b.leaveTypeId === IDS.negType).usedDays, 4);
});

test('manager reassignment transfers authority, blocks previous manager, and rejects non-PENDING_MANAGER', async () => {
  const { state, db } = createRemediationDb();

  const sub = await submitLeaveRequest(
    {
      actorId: IDS.employee,
      todayKey: '2026-12-01',
      body: {
        leaveTypeId: IDS.leaveType1,
        startDateKey: '2026-12-10',
        endDateKey: '2026-12-10',
        dayMode: 'FULL_DAY',
        reason: 'Reassign test',
      },
    },
    db,
    async () => {}
  );
  assert.equal(sub.status, 201);
  const reqId = sub.leaveRequest.id;

  // Non-HR cannot reassign
  const empReassign = await reassignLeaveRequestManager(
    { requestId: reqId, actor: { id: IDS.manager1, role: 'MANAGER' }, newManagerId: IDS.manager2 },
    db,
    async () => {}
  );
  assert.equal(empReassign.status, 403);

  // Cannot assign non-MANAGER role
  const badRole = await reassignLeaveRequestManager(
    { requestId: reqId, actor: { id: IDS.hr, role: 'HR_ADMIN' }, newManagerId: IDS.otherEmployee },
    db,
    async () => {}
  );
  assert.equal(badRole.status, 400);

  // HR reassigns manager1 -> manager2
  const reassigned = await reassignLeaveRequestManager(
    { requestId: reqId, actor: { id: IDS.hr, role: 'HR_ADMIN' }, newManagerId: IDS.manager2, comment: 'Manager OOO' },
    db,
    async () => {}
  );
  assert.equal(reassigned.status, 200);
  assert.equal(reassigned.leaveRequest.assignedManagerId, IDS.manager2);
  assert.ok(state.histories.some((h) => h.action === 'REASSIGNED' && h.assignedToId === IDS.manager2));
  assert.ok(state.audits.some((a) => a.action === 'ADMIN_LEAVE_REQUEST_REASSIGNED'));

  // Previous manager (manager1) immediately loses decision authority -> 403
  const oldMgrTry = await decideLeaveRequest(
    { requestId: reqId, actor: { id: IDS.manager1, role: 'MANAGER' }, decision: 'APPROVED' },
    db,
    async () => {}
  );
  assert.equal(oldMgrTry.status, 403);

  // New manager (manager2) approves -> 200
  const newMgrOk = await decideLeaveRequest(
    { requestId: reqId, actor: { id: IDS.manager2, role: 'MANAGER' }, decision: 'APPROVED' },
    db,
    async () => {}
  );
  assert.equal(newMgrOk.status, 200);

  // Reassigning an already APPROVED request is rejected -> 409
  const reassignApproved = await reassignLeaveRequestManager(
    { requestId: reqId, actor: { id: IDS.hr, role: 'HR_ADMIN' }, newManagerId: IDS.manager1 },
    db,
    async () => {}
  );
  assert.equal(reassignApproved.status, 409);
});

test('invalid status filter returns 400, non-string cancel comment returns 400, and Holiday/Schedule/Reassign routes enforce RBAC & CSRF', async () => {
  mockAuthUser('EMPLOYEE', IDS.employee);
  const badEmpStatus = await empGetRequests(
    makeRequest('http://localhost:3100/api/leave/requests?status=BOGUS', {
      token: makeToken(IDS.employee, 'EMPLOYEE'),
    })
  );
  assert.equal(badEmpStatus.status, 400);

  // Employee cannot access admin holiday/schedule/reassign routes
  const empAdminHol = await adminGetHolidays(
    makeRequest('http://localhost:3100/api/admin/leave/holidays', {
      token: makeToken(IDS.employee, 'EMPLOYEE'),
    })
  );
  assert.equal(empAdminHol.status, 403);

  const empAdminSched = await adminGetSchedules(
    makeRequest('http://localhost:3100/api/admin/leave/schedules', {
      token: makeToken(IDS.employee, 'EMPLOYEE'),
    })
  );
  assert.equal(empAdminSched.status, 403);

  const empReassignRoute = await adminReassignRoute(
    makeRequest(`http://localhost:3100/api/admin/leave/requests/${IDS.req1}/reassign`, {
      method: 'PATCH',
      token: makeToken(IDS.employee, 'EMPLOYEE'),
      body: { newManagerId: IDS.manager2 },
    }),
    { params: Promise.resolve({ id: IDS.req1 }) }
  );
  assert.equal(empReassignRoute.status, 403);

  // Non-string cancellation comment -> 400
  const badComment = await requestLeaveCancellation(
    { requestId: IDS.req1, actorId: IDS.employee, actorRole: 'EMPLOYEE', comment: { bad: true } },
    {},
    async () => {}
  );
  assert.equal(badComment.status, 400);

  // Employee GET /api/leave/holidays uses safe projection
  stubDelegate(prisma.employee, 'findUnique', async ({ where }) => ({
    id: where.id,
    role: 'EMPLOYEE',
    status: 'Active',
    tokenVersion: 1,
    workLocation: 'BLR',
  }));
  stubDelegate(prisma.holiday, 'findMany', async () => [
    { id: IDS.holiday1, name: 'Republic Day', dateKey: '2026-01-26', year: 2026, location: 'ALL', isOptional: false, description: null },
  ]);
  const empHol = await empGetHolidays(
    makeRequest('http://localhost:3100/api/leave/holidays?year=2026', {
      token: makeToken(IDS.employee, 'EMPLOYEE'),
    })
  );
  assert.equal(empHol.status, 200);
  while (restorers.length) restorers.pop()();

  // Manager invalid status -> 400
  mockAuthUser('MANAGER', IDS.manager1);
  const badTeamStatus = await teamGetRequests(
    makeRequest('http://localhost:3100/api/leave/team-requests?status=NOPE', {
      token: makeToken(IDS.manager1, 'MANAGER'),
    })
  );
  assert.equal(badTeamStatus.status, 400);
  while (restorers.length) restorers.pop()();

  // HR_ADMIN invalid status -> 400 & CSRF check on holiday/schedule
  mockAuthUser('HR_ADMIN', IDS.hr);
  const badAdminStatus = await adminGetRequests(
    makeRequest('http://localhost:3100/api/admin/leave/requests?status=INVALID', {
      token: makeToken(IDS.hr, 'HR_ADMIN'),
    })
  );
  assert.equal(badAdminStatus.status, 400);

  const csrfHol = await adminPostHolidays(
    makeRequest('http://localhost:3100/api/admin/leave/holidays', {
      method: 'POST',
      token: makeToken(IDS.hr, 'HR_ADMIN'),
      origin: null,
      body: { name: 'New Year', dateKey: '2027-01-01' },
    })
  );
  assert.equal(csrfHol.status, 403);

  const csrfSched = await adminPostSchedules(
    makeRequest('http://localhost:3100/api/admin/leave/schedules', {
      method: 'POST',
      token: makeToken(IDS.hr, 'HR_ADMIN'),
      origin: null,
      body: { location: 'ALL', weekendDays: [0, 6] },
    })
  );
  assert.equal(csrfSched.status, 403);

  const badHolId = await adminPatchHoliday(
    makeRequest('http://localhost:3100/api/admin/leave/holidays/bad', {
      method: 'PATCH',
      token: makeToken(IDS.hr, 'HR_ADMIN'),
      body: { name: 'X' },
    }),
    { params: Promise.resolve({ id: 'bad' }) }
  );
  assert.equal(badHolId.status, 400);

  const badDelHolId = await adminDeleteHoliday(
    makeRequest('http://localhost:3100/api/admin/leave/holidays/bad', {
      method: 'DELETE',
      token: makeToken(IDS.hr, 'HR_ADMIN'),
    }),
    { params: Promise.resolve({ id: 'bad' }) }
  );
  assert.equal(badDelHolId.status, 400);

  const badSchedId = await adminPatchSchedule(
    makeRequest('http://localhost:3100/api/admin/leave/schedules/bad', {
      method: 'PATCH',
      token: makeToken(IDS.hr, 'HR_ADMIN'),
      body: { weekendDays: [0, 6] },
    }),
    { params: Promise.resolve({ id: 'bad' }) }
  );
  assert.equal(badSchedId.status, 400);

  // Service-level Holiday & Schedule P2002 / audit verification
  const auditLogs = [];
  const p2002Db = {
    $transaction: async (fn) =>
      fn({
        holiday: {
          create: async () => {
            const err = new Error('Unique');
            err.code = 'P2002';
            throw err;
          },
          findUnique: async () => ({ id: IDS.holiday1, name: 'Test', dateKey: '2026-01-26', location: 'ALL', isOptional: false }),
          update: async ({ where, data }) => ({ id: where.id, ...data }),
          delete: async () => ({}),
        },
        workSchedulePolicy: {
          create: async ({ data }) => ({ id: IDS.schedule1, ...data }),
          findUnique: async () => ({ id: IDS.schedule1, location: 'ALL', weekendDays: [0, 6], isActive: true }),
          update: async ({ where, data }) => ({ id: where.id, location: 'ALL', ...data }),
        },
        auditLog: { create: async ({ data }) => auditLogs.push(data) },
      }),
  };

  const dupHol = await createHoliday(
    { actorId: IDS.hr, body: { name: 'Republic Day', dateKey: '2026-01-26', location: 'ALL' } },
    p2002Db
  );
  assert.equal(dupHol.status, 409);

  const updHol = await updateHoliday({ id: IDS.holiday1, actorId: IDS.hr, body: { isOptional: true } }, p2002Db);
  assert.equal(updHol.status, 200);

  const delHol = await deleteHoliday({ id: IDS.holiday1, actorId: IDS.hr }, p2002Db);
  assert.equal(delHol.status, 200);

  const crSched = await createWorkSchedule({ actorId: IDS.hr, body: { location: 'ALL', weekendDays: [0, 6] } }, p2002Db);
  assert.equal(crSched.status, 201);

  const upSched = await updateWorkSchedule({ id: IDS.schedule1, actorId: IDS.hr, body: { weekendDays: [5, 6] } }, p2002Db);
  assert.equal(upSched.status, 200);
  assert.equal(auditLogs.length, 4);
});
