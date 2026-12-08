import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { getDayLeaveAndWfhContext } from '../lib/attendanceService.js';
import {
  detectLeaveAttachmentSignature,
  getAuthorizedLeaveAttachment,
  uploadLeaveAttachment,
} from '../lib/leaveAttachmentService.js';
import { computeAnnualAllocationForYear } from '../lib/leaveBalanceService.js';
import {
  computeMonthlyAccrualDays,
  executeMonthlyAccrual,
  previewMonthlyAccrual,
} from '../lib/leaveAccrualService.js';
import { previewLeaveRequest } from '../lib/leaveRequestService.js';
import {
  grantCompOffAttendanceException,
  submitCompOffRequest,
} from '../lib/compOffService.js';
import {
  buildCsvDocument,
  generateLeaveReport,
  sanitizeCsvCell,
} from '../lib/leaveReportService.js';
import { PATCH as cancelLeavePatch } from '../app/api/leave/requests/[id]/cancel/route.js';
import { PATCH as revokeLeavePatch } from '../app/api/admin/leave/requests/[id]/revoke/route.js';
import { POST as accrualPost } from '../app/api/admin/leave/accruals/route.js';
import { GET as reportGet } from '../app/api/admin/leave/reports/route.js';
import { prisma } from '../lib/prisma.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const MGR_ID = '507f1f77bcf86cd799439012';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';
const LT_ANNUAL_ID = '507f1f77bcf86cd799439021';
const LT_MONTHLY_ID = '507f1f77bcf86cd799439022';
const LT_COMPOFF_ID = '507f1f77bcf86cd799439023';
const REQ_ID = '507f1f77bcf86cd799439031';
const ASSET_ID = '507f1f77bcf86cd799439041';

function makeAuthReq(url, { method = 'GET', userId = EMP_ID, role = 'EMPLOYEE', body = null } = {}) {
  const token = jwt.sign(
    { sub: userId, role, jti: `jti-${userId}`, tokenVersion: 1 },
    process.env.JWT_SECRET,
    {
      algorithm: 'HS256',
      issuer: 'employee-portal',
      audience: 'employee-portal-web',
      expiresIn: '1h',
    }
  );
  const headers = new Headers({
    cookie: `portal_session=${token}`,
    origin: 'http://localhost:3100',
    host: 'localhost:3100',
  });
  if (body !== null) {
    headers.set('content-type', 'application/json');
  }
  const req = new Request(url, {
    method,
    headers,
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  });
  req.cookies = {
    get: (name) => (name === 'portal_session' ? { value: token } : undefined),
  };
  return req;
}

test('UI-to-API contract check: EmployeeLeaveClient and AdminLeaveClient use exact backend decision & status enums', async () => {
  const [empUi, adminUi] = await Promise.all([
    fs.readFile(path.join(process.cwd(), 'components/portal/EmployeeLeaveClient.js'), 'utf8'),
    fs.readFile(path.join(process.cwd(), 'components/portal/AdminLeaveClient.js'), 'utf8'),
  ]);

  assert.equal(empUi.includes("handleTeamDecision('APPROVE')"), false);
  assert.equal(empUi.includes("handleTeamDecision('REJECT')"), false);
  assert.equal(empUi.includes("handleTeamDecision('APPROVED')"), true);
  assert.equal(empUi.includes("handleTeamDecision('REJECTED')"), true);
  assert.equal(empUi.includes('CANCELLATION_REQUESTED'), false);
  assert.equal(empUi.includes('CANCELLATION_PENDING'), true);
  assert.equal(empUi.includes('/api/leave/requests/preview'), true);
  assert.equal(empUi.includes('/api/leave/attachments'), true);
  assert.equal(empUi.includes('/api/leave/team-calendar'), true);

  assert.equal(adminUi.includes("decision: 'APPROVE'"), false);
  assert.equal(adminUi.includes("decision: 'APPROVED'"), true);
  assert.equal(adminUi.includes('/api/admin/leave/accruals'), true);
  assert.equal(adminUi.includes('/api/admin/leave/reports'), true);
  assert.equal(adminUi.includes('/api/admin/leave/comp-off/exception'), true);
});

test('Cancel and Revoke API routes accept comment (preferred) and reason (backward-compatible fallback)', async () => {
  const origTx = prisma.$transaction;
  const origEmpFind = prisma.employee.findUnique;
  const origSessFind = prisma.userSession.findUnique;
  try {
    prisma.userSession.findUnique = async ({ where }) => ({
      id: 'sess1',
      jti: where?.jti,
      employeeId: String(where?.jti || '').replace(/^jti-/, '') || EMP_ID,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600_000),
    });
    prisma.employee.findUnique = async ({ where }) => ({
      id: where.id,
      role: where.id === HR_ID ? 'HR_ADMIN' : 'EMPLOYEE',
      status: 'Active',
      tokenVersion: 1,
      employeeId: 'E001',
      name: 'Test User',
    });

    const commentsSeen = [];
    prisma.$transaction = async (fn) =>
      fn({
        leaveRequest: {
          findUnique: async () => ({
            id: REQ_ID,
            employeeId: EMP_ID,
            status: 'APPROVED',
            startDateKey: '2099-05-10',
            endDateKey: '2099-05-10',
            durationDays: 1,
            version: 0,
            leaveType: { id: LT_ANNUAL_ID, isPaid: true, tracksBalance: true, usesCreditLedger: false },
            employee: { id: EMP_ID, joiningDate: new Date('2024-01-01T00:00:00Z') },
            yearSplits: [{ year: 2099, days: 1 }],
          }),
          updateMany: async ({ data }) => {
            if (data.decisionComment) commentsSeen.push(data.decisionComment);
            return { count: 1 };
          },
        },
        employeeTimeSlot: { deleteMany: async () => ({ count: 2 }) },
        leaveBalance: {
          findUnique: async () => ({ id: 'bal1', version: 0, usedDays: 1, pendingDays: 0, availableDays: 11 }),
          updateMany: async () => ({ count: 1 }),
        },
        workflowHistory: {
          create: async ({ data }) => {
            if (data.comment) commentsSeen.push(data.comment);
            return data;
          },
        },
        auditLog: { create: async () => ({ id: 'aud1' }) },
      });

    const cancelRes = await cancelLeavePatch(
      makeAuthReq(`http://localhost:3100/api/leave/requests/${REQ_ID}/cancel`, {
        method: 'PATCH',
        userId: EMP_ID,
        role: 'EMPLOYEE',
        body: { reason: 'Legacy reason fallback' },
      }),
      { params: Promise.resolve({ id: REQ_ID }) }
    );
    assert.equal(cancelRes.status, 200);
    assert.equal(commentsSeen.includes('Legacy reason fallback'), true);

    const revokeRes = await revokeLeavePatch(
      makeAuthReq(`http://localhost:3100/api/admin/leave/requests/${REQ_ID}/revoke`, {
        method: 'PATCH',
        userId: HR_ID,
        role: 'HR_ADMIN',
        body: { reason: 'Legacy revoke reason' },
      }),
      { params: Promise.resolve({ id: REQ_ID }) }
    );
    assert.equal(revokeRes.status, 200);
    assert.equal(commentsSeen.includes('Legacy revoke reason'), true);
  } finally {
    prisma.$transaction = origTx;
    prisma.employee.findUnique = origEmpFind;
    prisma.userSession.findUnique = origSessFind;
  }
});

test('Attendance getDayLeaveAndWfhContext prefers location-specific schedule and distinguishes half-day vs full-day leave', async () => {
  const employee = { id: EMP_ID, workLocation: 'BLR' };

  const makeDb = (leaves) => ({
    leaveRequest: { findMany: async () => leaves },
    wfhRequest: { findMany: async () => [] },
    holiday: { findMany: async () => [] },
    workSchedulePolicy: {
      findMany: async () => [
        { location: 'ALL', weekendDays: [0, 6], isActive: true },
        { location: 'BLR', weekendDays: [0], isActive: true }, // Saturday 2026-12-05 is working in BLR
      ],
    },
  });

  // 2026-12-05 is a Saturday: working day in BLR (weekendDays=[0]), weekend in ALL ([0,6])
  const halfDayCtx = await getDayLeaveAndWfhContext(
    { employee, dateKey: '2026-12-05' },
    makeDb([{ id: 'lr1', dayMode: 'FIRST_HALF', leaveType: { id: LT_ANNUAL_ID, code: 'ANNUAL', name: 'Annual' } }])
  );
  assert.equal(halfDayCtx.isWeeklyOff, false);
  assert.equal(halfDayCtx.isHalfDayLeave, true);
  assert.equal(halfDayCtx.isFullDayLeave, false);
  assert.equal(halfDayCtx.approvedLeaveDayMode, 'FIRST_HALF');

  // Complementary FIRST_HALF + SECOND_HALF on same day => isFullDayLeave = true
  const bothHalvesCtx = await getDayLeaveAndWfhContext(
    { employee, dateKey: '2026-12-05' },
    makeDb([
      { id: 'lr1', dayMode: 'FIRST_HALF', leaveType: { id: LT_ANNUAL_ID, code: 'ANNUAL', name: 'Annual' } },
      { id: 'lr2', dayMode: 'SECOND_HALF', leaveType: { id: LT_ANNUAL_ID, code: 'ANNUAL', name: 'Annual' } },
    ])
  );
  assert.equal(bothHalvesCtx.isFullDayLeave, true);
  assert.equal(bothHalvesCtx.isHalfDayLeave, false);
  assert.equal(bothHalvesCtx.approvedLeaveDayMode, 'FULL_DAY');
});

test('Supporting document upload validates signatures, fails safely when storage unconfigured, and enforces authorization', async () => {
  const pdfBuf = Buffer.from('%PDF-1.4\n%test-content\n', 'utf8');
  const badBuf = Buffer.from('not-a-valid-pdf-or-image-payload', 'utf8');

  assert.deepEqual(detectLeaveAttachmentSignature(pdfBuf), { mimeType: 'application/pdf', ext: 'pdf' });
  assert.equal(detectLeaveAttachmentSignature(badBuf), null);

  const mockDb = {
    employee: { findUnique: async () => ({ id: EMP_ID, employeeId: 'E001', status: 'Active' }) },
    $transaction: async (fn) =>
      fn({
        fileAsset: {
          create: async ({ data }) => ({ id: ASSET_ID, ...data, createdAt: new Date() }),
        },
        auditLog: { create: async () => ({ id: 'aud1' }) },
      }),
  };

  const badRes = await uploadLeaveAttachment(
    { actorId: EMP_ID, fileName: 'fake.pdf', declaredMimeType: 'application/pdf', buffer: badBuf },
    mockDb
  );
  assert.equal(badRes.status, 400);

  const unconfiguredRes = await uploadLeaveAttachment(
    { actorId: EMP_ID, fileName: 'med.pdf', declaredMimeType: 'application/pdf', buffer: pdfBuf },
    mockDb,
    {
      putPrivateObject: async () => {
        throw new Error('Private storage not configured.');
      },
      deletePrivateObject: async () => ({ ok: true }),
    }
  );
  assert.equal(unconfiguredRes.status, 503);

  const okRes = await uploadLeaveAttachment(
    { actorId: EMP_ID, fileName: 'med.pdf', declaredMimeType: 'application/pdf', buffer: pdfBuf },
    mockDb,
    {
      putPrivateObject: async () => ({ storageProvider: 'local-private', storageKey: 'leave-attachments/test.pdf' }),
      deletePrivateObject: async () => ({ ok: true }),
    }
  );
  assert.equal(okRes.status, 201);
  assert.equal(okRes.asset.module, 'leave');

  const authDb = {
    fileAsset: {
      findUnique: async () => ({
        id: ASSET_ID,
        ownerEmployeeId: EMP_ID,
        module: 'leave',
        storageProvider: 'local-private',
        storageKey: 'leave-attachments/test.pdf',
        originalName: 'med.pdf',
        mimeType: 'application/pdf',
        sizeBytes: pdfBuf.length,
      }),
    },
    leaveRequest: {
      findFirst: async ({ where }) => (where.assignedManagerId === MGR_ID ? { id: REQ_ID } : null),
    },
    compOffRequest: { findFirst: async () => null },
  };
  const mockStorage = { getPrivateObject: async () => pdfBuf };

  const ownerGet = await getAuthorizedLeaveAttachment({ assetId: ASSET_ID, actor: { id: EMP_ID, role: 'EMPLOYEE' } }, authDb, mockStorage);
  assert.equal(ownerGet.status, 200);

  const mgrGet = await getAuthorizedLeaveAttachment({ assetId: ASSET_ID, actor: { id: MGR_ID, role: 'MANAGER' } }, authDb, mockStorage);
  assert.equal(mgrGet.status, 200);

  const finForbidden = await getAuthorizedLeaveAttachment({ assetId: ASSET_ID, actor: { id: FIN_ID, role: 'FINANCE_ADMIN' } }, authDb, mockStorage);
  assert.equal(finForbidden.status, 403);
});

test('Leave preview calculates working days, excludes weekends/holidays, detects conflicts, and performs zero writes', async () => {
  let writeCalled = false;
  const mockDb = {
    employee: {
      findUnique: async () => ({
        id: EMP_ID,
        employeeId: 'E001',
        name: 'Alice',
        role: 'EMPLOYEE',
        status: 'Active',
        employmentType: 'FULL_TIME',
        joiningDate: new Date('2024-01-01T00:00:00Z'),
        workLocation: 'BLR',
        managerId: MGR_ID,
      }),
    },
    leaveType: {
      findUnique: async () => ({
        id: LT_ANNUAL_ID,
        code: 'ANNUAL',
        name: 'Annual Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 12,
        accrualFrequency: 'ANNUAL',
        allowHalfDay: true,
        allowNegativeBalance: false,
        maxNegativeDays: 0,
        maxConsecutiveDays: 10,
        countWeekends: false,
        countHolidays: false,
        requiresDocument: false,
        documentThresholdDays: 2,
        eligibilityMode: 'ALL',
      }),
    },
    workSchedulePolicy: {
      findMany: async () => [{ location: 'ALL', weekendDays: [0, 6], isActive: true }],
    },
    holiday: {
      findMany: async () => [{ dateKey: '2026-12-25' }], // Friday Christmas
    },
    employeeTimeSlot: {
      findMany: async () => [],
    },
    leaveBalance: {
      findMany: async () => [{ year: 2026, availableDays: 10, pendingDays: 0 }],
    },
    leaveRequest: {
      create: async () => {
        writeCalled = true;
        throw new Error('Should not write');
      },
    },
  };

  // 2026-12-24 (Thu) to 2026-12-28 (Mon): Thu(1) + Fri(Holiday) + Sat(Wknd) + Sun(Wknd) + Mon(1) = 2 working days
  const res = await previewLeaveRequest(
    {
      actorId: EMP_ID,
      todayKey: '2026-12-07',
      body: {
        leaveTypeId: LT_ANNUAL_ID,
        startDateKey: '2026-12-24',
        endDateKey: '2026-12-28',
        dayMode: 'FULL_DAY',
      },
    },
    mockDb
  );

  assert.equal(res.status, 200);
  assert.equal(res.preview.valid, true);
  assert.equal(res.preview.durationDays, 2);
  assert.equal(res.preview.excludedWeekends, 2);
  assert.equal(res.preview.excludedHolidays, 1);
  assert.equal(res.preview.balances[0].projectedAvailableDays, 8);
  assert.equal(writeCalled, false);
});

test('Monthly accrual does not grant upfront annual balance, enforces joining-month rule, and is idempotent', async () => {
  const empEarly = { id: EMP_ID, employeeId: 'E001', name: 'Early', status: 'Active', joiningDate: new Date('2026-12-10T00:00:00Z') };
  const empLastDay = { id: '507f1f77bcf86cd799439099', employeeId: 'E099', name: 'LastDay', status: 'Active', joiningDate: new Date('2026-12-31T00:00:00Z') };
  const monthlyType = {
    id: LT_MONTHLY_ID,
    code: 'EARNED_M',
    name: 'Earned Leave',
    isActive: true,
    isPaid: true,
    tracksBalance: true,
    usesCreditLedger: false,
    annualAllocation: 18,
    accrualFrequency: 'MONTHLY',
    eligibilityMode: 'ALL',
  };

  // Upfront annual allocation for MONTHLY type must be 0
  assert.equal(computeAnnualAllocationForYear(empEarly, monthlyType, 2026), 0);

  // Joining-month rule for monthly accrual
  const c1 = computeMonthlyAccrualDays(empEarly, monthlyType, {
    year: 2026,
    month: 12,
    lastDay: 31,
    periodEndDateKey: '2026-12-31',
  });
  assert.equal(c1.eligible, true);
  assert.equal(c1.days, 1.5);

  const c2 = computeMonthlyAccrualDays(empLastDay, monthlyType, {
    year: 2026,
    month: 12,
    lastDay: 31,
    periodEndDateKey: '2026-12-31',
  });
  assert.equal(c2.eligible, false);
  assert.equal(c2.days, 0);

  const entries = new Map();
  const balances = new Map();

  const db = {
    employee: { findMany: async () => [empEarly] },
    leaveType: { findMany: async () => [monthlyType] },
    leaveAccrualEntry: { findMany: async () => Array.from(entries.values()) },
    employeeLeaveEligibility: { findMany: async () => [] },
    auditLog: { create: async () => ({ id: 'aud1' }) },
    $transaction: async (fn) =>
      fn({
        leaveAccrualEntry: {
          findUnique: async ({ where }) => {
            const k = `${where.employeeId_leaveTypeId_periodKey.employeeId}:${where.employeeId_leaveTypeId_periodKey.leaveTypeId}:${where.employeeId_leaveTypeId_periodKey.periodKey}`;
            return entries.get(k) || null;
          },
          create: async ({ data }) => {
            const k = `${data.employeeId}:${data.leaveTypeId}:${data.periodKey}`;
            if (entries.has(k)) {
              const err = new Error('dup');
              err.code = 'P2002';
              throw err;
            }
            const row = { id: `acc-${entries.size + 1}`, ...data };
            entries.set(k, row);
            return row;
          },
        },
        leaveBalance: {
          findUnique: async ({ where }) => {
            const k = `${where.employeeId_leaveTypeId_year.employeeId}:${where.employeeId_leaveTypeId_year.leaveTypeId}:${where.employeeId_leaveTypeId_year.year}`;
            return balances.get(k) || null;
          },
          upsert: async ({ create }) => {
            const k = `${create.employeeId}:${create.leaveTypeId}:${create.year}`;
            if (!balances.has(k)) balances.set(k, { id: 'bal-m1', ...create });
            return balances.get(k);
          },
          updateMany: async ({ where, data }) => {
            const bal = Array.from(balances.values()).find((b) => b.id === where.id && b.version === where.version);
            if (!bal) return { count: 0 };
            bal.allocatedDays += data.allocatedDays.increment;
            bal.availableDays += data.availableDays.increment;
            bal.version += 1;
            return { count: 1 };
          },
        },
        leaveBalanceAdjustment: { create: async () => ({ id: 'adj1' }) },
      }),
  };

  const previewRes = await previewMonthlyAccrual({ year: 2026, month: 12 }, db);
  assert.equal(previewRes.preview.eligibleToAccrueCount, 1);
  assert.equal(previewRes.preview.totalDaysToAccrue, 1.5);

  const run1 = await executeMonthlyAccrual({ actorId: HR_ID, year: 2026, month: 12 }, db);
  assert.equal(run1.result.accruedCount, 1);
  assert.equal(run1.result.totalDaysAccrued, 1.5);

  // Second execution for same period must skip idempotently
  const run2 = await executeMonthlyAccrual({ actorId: HR_ID, year: 2026, month: 12 }, db);
  assert.equal(run2.result.accruedCount, 0);
  assert.equal(run2.result.skippedExistingCount, 1);

  // RBAC: Employee cannot trigger monthly accrual
  const origEmpFind = prisma.employee.findUnique;
  const origSessFind = prisma.userSession.findUnique;
  try {
    prisma.userSession.findUnique = async ({ where }) => ({
      id: 'sess1',
      jti: where?.jti,
      employeeId: String(where?.jti || '').replace(/^jti-/, '') || EMP_ID,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600_000),
    });
    prisma.employee.findUnique = async () => ({ id: EMP_ID, role: 'EMPLOYEE', status: 'Active', tokenVersion: 1 });
    const empAccrualRes = await accrualPost(
      makeAuthReq('http://localhost:3100/api/admin/leave/accruals', {
        method: 'POST',
        userId: EMP_ID,
        role: 'EMPLOYEE',
        body: { year: 2026, month: 12 },
      })
    );
    assert.equal(empAccrualRes.status, 403);
  } finally {
    prisma.employee.findUnique = origEmpFind;
    prisma.userSession.findUnique = origSessFind;
  }
});

test('Comp-Off attendance verification blocks missing/incomplete/insufficient attendance when enabled and supports HR exception', async () => {
  const makeCompOffDb = (attendanceRecord, { requireAtt = true, minMins = 240 } = {}) => ({
    $transaction: async (fn) =>
      fn({
        employee: {
          findUnique: async () => ({
            id: EMP_ID,
            employeeId: 'E001',
            name: 'Alice',
            role: 'EMPLOYEE',
            status: 'Active',
            workLocation: 'ALL',
            managerId: MGR_ID,
          }),
        },
        leaveType: {
          findFirst: async () => ({
            id: LT_COMPOFF_ID,
            code: 'COMPOFF',
            isActive: true,
            usesCreditLedger: true,
            compOffExpiryDays: 90,
            compOffRequireAttendance: requireAtt,
            compOffMinWorkMinutes: minMins,
            eligibilityMode: 'ALL',
          }),
        },
        workSchedulePolicy: { findMany: async () => [{ location: 'ALL', weekendDays: [0, 6], isActive: true }] },
        holiday: { findMany: async () => [] },
        attendanceRecord: { findUnique: async () => attendanceRecord },
        compOffRequest: {
          create: async ({ data }) => ({ id: 'co1', ...data }),
          findUnique: async () => ({ id: 'co1', status: 'PENDING', hrOverrideUsed: true }),
        },
        compOffActiveLock: { create: async () => ({ id: 'lock1' }) },
        workflowHistory: { create: async () => ({ id: 'wh1' }) },
        auditLog: { create: async () => ({ id: 'aud1' }) },
      }),
  });

  // 1. Missing attendance
  const miss = await submitCompOffRequest(
    { actorId: EMP_ID, todayKey: '2026-12-07', body: { workDateKey: '2026-12-06', requestedDays: 1, reason: 'Sunday deploy' } },
    makeCompOffDb(null)
  );
  assert.equal(miss.status, 400);

  // 2. Incomplete attendance
  const inc = await submitCompOffRequest(
    { actorId: EMP_ID, todayKey: '2026-12-07', body: { workDateKey: '2026-12-06', requestedDays: 1, reason: 'Sunday deploy' } },
    makeCompOffDb({ status: 'INCOMPLETE', checkInAt: new Date(), checkOutAt: null, workedMinutes: 0 })
  );
  assert.equal(inc.status, 400);

  // 3. Insufficient hours (120 < 240)
  const low = await submitCompOffRequest(
    { actorId: EMP_ID, todayKey: '2026-12-07', body: { workDateKey: '2026-12-06', requestedDays: 1, reason: 'Sunday deploy' } },
    makeCompOffDb({ status: 'HALF_DAY', checkInAt: new Date(), checkOutAt: new Date(), workedMinutes: 120 })
  );
  assert.equal(low.status, 400);

  // 4. Sufficient hours (300 >= 240)
  const ok = await submitCompOffRequest(
    { actorId: EMP_ID, todayKey: '2026-12-07', body: { workDateKey: '2026-12-06', requestedDays: 1, reason: 'Sunday deploy' } },
    makeCompOffDb({ status: 'PRESENT', checkInAt: new Date(), checkOutAt: new Date(), workedMinutes: 300 }),
    async () => {}
  );
  assert.equal(ok.status, 201);

  // 5. HR manual exception succeeds for HR_ADMIN and blocks EMPLOYEE
  const mgrDenied = await grantCompOffAttendanceException(
    {
      actorId: MGR_ID,
      actorRole: 'MANAGER',
      todayKey: '2026-12-07',
      body: { employeeId: EMP_ID, workDateKey: '2026-12-06', requestedDays: 1, reason: 'Weekend work', hrOverrideReason: 'Verified' },
    },
    makeCompOffDb(null)
  );
  assert.equal(mgrDenied.status, 403);

  const hrOk = await grantCompOffAttendanceException(
    {
      actorId: HR_ID,
      actorRole: 'HR_ADMIN',
      todayKey: '2026-12-07',
      body: { employeeId: EMP_ID, workDateKey: '2026-12-06', requestedDays: 1, reason: 'Weekend work', hrOverrideReason: 'Biometric failure verified' },
    },
    makeCompOffDb(null),
    async () => {}
  );
  assert.equal(hrOk.status, 201);
});

test('Reports enforce RBAC and protect CSV exports against formula injection', async () => {
  assert.equal(sanitizeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`.replace(/^"|"$/g, '') ? `"${"'=CMD(\"\"calc\"\")"}"` : '');
  const csv = buildCsvDocument(
    [{ key: 'name', label: 'Name' }, { key: 'note', label: 'Note' }],
    [{ name: '=HYPERLINK("http://evil")', note: '+1+1' }]
  );
  assert.equal(csv.includes(`'=HYPERLINK`), true);
  assert.equal(csv.includes(`'+1+1`), true);

  const finDenied = await generateLeaveReport({ actorRole: 'FINANCE_ADMIN', reportType: 'BALANCE_REGISTER' }, {});
  assert.equal(finDenied.status, 403);

  const origEmpFind = prisma.employee.findUnique;
  const origSessFind = prisma.userSession.findUnique;
  try {
    prisma.userSession.findUnique = async ({ where }) => ({
      id: 'sess1',
      jti: where?.jti,
      employeeId: String(where?.jti || '').replace(/^jti-/, '') || EMP_ID,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600_000),
    });
    prisma.employee.findUnique = async () => ({ id: EMP_ID, role: 'EMPLOYEE', status: 'Active', tokenVersion: 1 });
    const empReportRes = await reportGet(
      makeAuthReq('http://localhost:3100/api/admin/leave/reports?reportType=BALANCE_REGISTER', {
        method: 'GET',
        userId: EMP_ID,
        role: 'EMPLOYEE',
      })
    );
    assert.equal(empReportRes.status, 403);
  } finally {
    prisma.employee.findUnique = origEmpFind;
    prisma.userSession.findUnique = origSessFind;
  }
});
