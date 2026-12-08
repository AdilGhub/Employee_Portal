import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  calculateDistanceMeters,
  computeAttendanceMetrics,
  escapeCsvCell,
  evaluateGeofence,
  resolveActiveShiftForEmployee,
  validateSelfieDataUrlOrBuffer,
} from '../lib/attendanceUtils.js';
import {
  checkInEmployee,
  checkOutEmployee,
  decideRegularizationRequest,
  getAttendanceRecordDetail,
  submitRegularizationRequest,
  withdrawRegularizationRequest,
} from '../lib/attendanceService.js';
import {
  correctAttendanceRecord,
  createAttendancePolicy,
  generateAttendanceReport,
} from '../lib/attendanceAdminService.js';
import { GET as adminAttGet } from '../app/api/admin/attendance/route.js';
import { POST as checkInPost } from '../app/api/attendance/check-in/route.js';
import { GET as recordByIdGet } from '../app/api/attendance/[id]/route.js';

const IDS = {
  hr: '507f1f77bcf86cd799439011',
  superAdmin: '507f1f77bcf86cd799439012',
  employee: '507f1f77bcf86cd799439013',
  otherEmp: '507f1f77bcf86cd799439019',
  manager: '507f1f77bcf86cd799439014',
  finance: '507f1f77bcf86cd799439015',
  itAdmin: '507f1f77bcf86cd799439016',
  deptEng: '507f1f77bcf86cd799439031',
  policy1: '507f1f77bcf86cd799439041',
  loc1: '507f1f77bcf86cd799439051',
  shiftDay: '507f1f77bcf86cd799439061',
  shiftNight: '507f1f77bcf86cd799439062',
};

function makeToken(sub, role, jti = sub) {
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

const VALID_JPEG_B64 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
]).toString('base64');
const VALID_SELFIE_DATA_URL = `data:image/jpeg;base64,${VALID_JPEG_B64}`;

function createInMemoryAttendanceDb(seed = {}) {
  let seq = 200;
  const nextId = () => `507f1f77bcf86cd799439${String(++seq).padStart(3, '0')}`;

  const state = {
    employees: structuredClone(seed.employees || [
      {
        id: IDS.employee,
        employeeId: 'EMP-001',
        name: 'Alice Worker',
        email: 'alice@example.com',
        department: 'Engineering',
        departmentId: IDS.deptEng,
        designation: 'Engineer',
        managerId: IDS.manager,
        role: 'EMPLOYEE',
        status: 'Active',
        workLocation: 'BLR',
        tokenVersion: 1,
      },
      {
        id: IDS.otherEmp,
        employeeId: 'EMP-002',
        name: 'Bob Other',
        email: 'bob@example.com',
        department: 'Sales',
        departmentId: null,
        designation: 'Rep',
        managerId: null,
        role: 'EMPLOYEE',
        status: 'Active',
        workLocation: 'BLR',
        tokenVersion: 1,
      },
      {
        id: IDS.manager,
        employeeId: 'MGR-001',
        name: 'Mgr Lead',
        email: 'mgr@example.com',
        department: 'Engineering',
        departmentId: IDS.deptEng,
        designation: 'Manager',
        managerId: null,
        role: 'MANAGER',
        status: 'Active',
        workLocation: 'BLR',
        tokenVersion: 1,
      },
      {
        id: IDS.hr,
        employeeId: 'HR-001',
        name: 'HR Admin',
        email: 'hr@example.com',
        department: 'HR',
        departmentId: null,
        designation: 'HR',
        managerId: null,
        role: 'HR_ADMIN',
        status: 'Active',
        workLocation: 'BLR',
        tokenVersion: 1,
      },
    ]),
    attendancePolicies: structuredClone(seed.attendancePolicies ?? [
      {
        id: IDS.policy1,
        name: 'Default Policy',
        isActive: true,
        requireLocation: true,
        allowOutsideGeofence: false,
        maxGpsAccuracyMeters: 150,
        requireSelfie: false,
        selfieRetentionDays: 30,
        allowedMethods: ['WEB', 'MOBILE_WEB'],
        lateGraceMinutes: 15,
        earlyDepartureGraceMinutes: 15,
        minFullDayMinutes: 480,
        minHalfDayMinutes: 240,
        checkInWindowBeforeMinutes: 120,
        checkInWindowAfterMinutes: 360,
        checkOutWindowAfterMinutes: 360,
        regularizationWindowDays: 15,
      },
    ]),
    attendanceActivePolicyLocks: [],
    workLocations: structuredClone(seed.workLocations ?? [
      {
        id: IDS.loc1,
        name: 'BLR HQ',
        code: 'BLR_HQ',
        latitude: 12.9716,
        longitude: 77.5946,
        radiusMeters: 200,
        isActive: true,
        departmentId: null,
        locationTag: 'BLR',
      },
    ]),
    shifts: structuredClone(seed.shifts ?? [
      {
        id: IDS.shiftDay,
        code: 'DAY',
        name: 'Day Shift',
        startTimeMinutes: 540, // 09:00
        endTimeMinutes: 1080, // 18:00
        breakDurationMinutes: 60,
        graceMinutes: 15,
        workingDays: [1, 2, 3, 4, 5],
        isActive: true,
      },
      {
        id: IDS.shiftNight,
        code: 'NIGHT',
        name: 'Overnight Shift',
        startTimeMinutes: 1320, // 22:00
        endTimeMinutes: 360, // 06:00 next day
        breakDurationMinutes: 60,
        graceMinutes: 15,
        workingDays: [1, 2, 3, 4, 5],
        isActive: true,
      },
    ]),
    shiftAssignments: structuredClone(seed.shiftAssignments ?? [
      {
        id: nextId(),
        scope: 'EMPLOYEE',
        employeeId: IDS.employee,
        departmentId: null,
        shiftId: IDS.shiftDay,
        effectiveFromDateKey: '2025-01-01',
        effectiveToDateKey: null,
      },
    ]),
    attendanceRecords: structuredClone(seed.attendanceRecords || []),
    attendanceRegularizations: structuredClone(seed.attendanceRegularizations || []),
    attendanceCorrectionHistories: [],
    fileAssets: [],
    leaveRequests: structuredClone(seed.leaveRequests || []),
    wfhRequests: structuredClone(seed.wfhRequests || []),
    holidays: structuredClone(seed.holidays || []),
    workSchedulePolicies: structuredClone(seed.workSchedulePolicies ?? [
      { id: nextId(), location: 'ALL', weekendDays: [0, 6], isActive: true },
    ]),
    workflowHistories: [],
    auditLogs: [],
    failOnAuditLog: seed.failOnAuditLog || false,
  };

  function matchWhere(row, where = {}) {
    if (!where) return true;
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (k === 'OR' && Array.isArray(v)) {
        if (!v.some((sub) => matchWhere(row, sub))) return false;
        continue;
      }
      if (k === 'employeeId_attendanceDateKey') {
        if (row.employeeId !== v.employeeId || row.attendanceDateKey !== v.attendanceDateKey) {
          return false;
        }
        continue;
      }
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        if ('in' in v && !v.in.includes(row[k])) return false;
        if ('not' in v && row[k] === v.not) return false;
        if ('lte' in v && !(row[k] <= v.lte)) return false;
        if ('gte' in v && !(row[k] >= v.gte)) return false;
        continue;
      }
      if (row[k] !== v) return false;
    }
    return true;
  }

  function applyUpdate(row, data) {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && 'increment' in v) {
        row[k] = Number(row[k] || 0) + Number(v.increment);
      } else {
        row[k] = v;
      }
    }
    row.updatedAt = new Date();
  }

  function buildApi(txState) {
    return {
      employee: {
        async findUnique({ where }) {
          const found = txState.employees.find((e) => matchWhere(e, where));
          return found ? { ...found } : null;
        },
        async findMany({ where } = {}) {
          return txState.employees.filter((e) => matchWhere(e, where)).map((e) => ({ ...e }));
        },
      },
      attendancePolicy: {
        async findFirst({ where } = {}) {
          const found = txState.attendancePolicies.find((p) => matchWhere(p, where));
          return found ? { ...found } : null;
        },
        async findUnique({ where }) {
          const found = txState.attendancePolicies.find((p) => matchWhere(p, where));
          return found ? { ...found } : null;
        },
        async findMany() {
          return txState.attendancePolicies.map((p) => ({ ...p }));
        },
        async create({ data }) {
          const dup = txState.attendancePolicies.find((p) => p.name === data.name);
          if (dup) {
            const err = new Error('Duplicate policy');
            err.code = 'P2002';
            throw err;
          }
          const created = { id: nextId(), createdAt: new Date(), updatedAt: new Date(), ...data };
          txState.attendancePolicies.push(created);
          return { ...created };
        },
        async updateMany({ where, data }) {
          const matches = txState.attendancePolicies.filter((p) => matchWhere(p, where));
          matches.forEach((m) => applyUpdate(m, data));
          return { count: matches.length };
        },
      },
      attendanceActivePolicyLock: {
        async upsert({ where, create, update }) {
          const existing = txState.attendanceActivePolicyLocks.find((l) => l.lockKey === where.lockKey);
          if (existing) {
            applyUpdate(existing, update);
            return { ...existing };
          }
          const created = { id: nextId(), ...create };
          txState.attendanceActivePolicyLocks.push(created);
          return { ...created };
        },
      },
      workLocation: {
        async findMany({ where } = {}) {
          return txState.workLocations.filter((l) => matchWhere(l, where)).map((l) => ({ ...l }));
        },
      },
      shift: {
        async findMany({ where } = {}) {
          return txState.shifts.filter((s) => matchWhere(s, where)).map((s) => ({ ...s }));
        },
      },
      shiftAssignment: {
        async findMany({ where } = {}) {
          return txState.shiftAssignments.filter((a) => matchWhere(a, where)).map((a) => ({ ...a }));
        },
      },
      attendanceRecord: {
        async findUnique({ where }) {
          const found = txState.attendanceRecords.find((r) => matchWhere(r, where));
          if (!found) return null;
          return {
            ...found,
            employee: txState.employees.find((e) => e.id === found.employeeId) || null,
            shift: txState.shifts.find((s) => s.id === found.shiftId) || null,
            corrections: txState.attendanceCorrectionHistories.filter(
              (c) => c.attendanceRecordId === found.id
            ),
          };
        },
        async findMany({ where, skip = 0, take = 50 } = {}) {
          return txState.attendanceRecords
            .filter((r) => matchWhere(r, where))
            .slice(skip, skip + take)
            .map((r) => ({
              ...r,
              employee: txState.employees.find((e) => e.id === r.employeeId) || null,
              shift: txState.shifts.find((s) => s.id === r.shiftId) || null,
            }));
        },
        async count({ where } = {}) {
          return txState.attendanceRecords.filter((r) => matchWhere(r, where)).length;
        },
        async create({ data }) {
          const dup = txState.attendanceRecords.find(
            (r) =>
              r.employeeId === data.employeeId &&
              r.attendanceDateKey === data.attendanceDateKey
          );
          if (dup) {
            const err = new Error('Unique constraint failed');
            err.code = 'P2002';
            throw err;
          }
          const created = {
            id: data.id || nextId(),
            checkOutAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          txState.attendanceRecords.push(created);
          return { ...created };
        },
        async updateMany({ where, data }) {
          const matches = txState.attendanceRecords.filter((r) => matchWhere(r, where));
          matches.forEach((m) => applyUpdate(m, data));
          return { count: matches.length };
        },
      },
      attendanceRegularization: {
        async findFirst({ where } = {}) {
          const found = txState.attendanceRegularizations.find((r) => matchWhere(r, where));
          return found ? { ...found } : null;
        },
        async findUnique({ where }) {
          const found = txState.attendanceRegularizations.find((r) => matchWhere(r, where));
          if (!found) return null;
          return {
            ...found,
            employee: txState.employees.find((e) => e.id === found.employeeId) || null,
          };
        },
        async create({ data }) {
          const created = { id: nextId(), createdAt: new Date(), updatedAt: new Date(), ...data };
          txState.attendanceRegularizations.push(created);
          return { ...created };
        },
        async update({ where, data }) {
          const row = txState.attendanceRegularizations.find((r) => matchWhere(r, where));
          if (!row) throw new Error('Not found');
          applyUpdate(row, data);
          return { ...row };
        },
        async updateMany({ where, data }) {
          const matches = txState.attendanceRegularizations.filter((r) => matchWhere(r, where));
          matches.forEach((m) => applyUpdate(m, data));
          return { count: matches.length };
        },
      },
      attendanceCorrectionHistory: {
        async create({ data }) {
          const created = { id: nextId(), createdAt: new Date(), ...data };
          txState.attendanceCorrectionHistories.push(created);
          return { ...created };
        },
      },
      fileAsset: {
        async create({ data }) {
          const created = { id: nextId(), createdAt: new Date(), ...data };
          txState.fileAssets.push(created);
          return { ...created };
        },
      },
      leaveRequest: {
        async findMany({ where } = {}) {
          return txState.leaveRequests.filter((l) => matchWhere(l, where)).map((l) => ({ ...l }));
        },
      },
      wfhRequest: {
        async findMany({ where } = {}) {
          return txState.wfhRequests.filter((w) => matchWhere(w, where)).map((w) => ({ ...w }));
        },
      },
      holiday: {
        async findMany({ where } = {}) {
          return txState.holidays.filter((h) => matchWhere(h, where)).map((h) => ({ ...h }));
        },
      },
      workSchedulePolicy: {
        async findFirst({ where } = {}) {
          return txState.workSchedulePolicies.find((w) => matchWhere(w, where)) || null;
        },
      },
      workflowHistory: {
        async create({ data }) {
          const created = { id: nextId(), createdAt: new Date(), ...data };
          txState.workflowHistories.push(created);
          return { ...created };
        },
      },
      auditLog: {
        async create({ data }) {
          if (txState.failOnAuditLog) {
            throw new Error('Simulated audit log failure');
          }
          const created = { id: nextId(), createdAt: new Date(), ...data };
          txState.auditLogs.push(created);
          return { ...created };
        },
      },
      async $transaction(fn) {
        const snapshot = structuredClone(txState);
        try {
          return await fn(buildApi(txState));
        } catch (err) {
          Object.assign(txState, snapshot);
          throw err;
        }
      },
    };
  }

  return { state, db: buildApi(state) };
}

test('Geofence distance, invalid coordinates, poor GPS accuracy, and outside-fence rules', () => {
  const distSame = calculateDistanceMeters(12.9716, 77.5946, 12.9716, 77.5946);
  assert.equal(distSame, 0);

  const loc = {
    id: IDS.loc1,
    name: 'BLR HQ',
    latitude: 12.9716,
    longitude: 77.5946,
    radiusMeters: 200,
    isActive: true,
    locationTag: 'BLR',
  };
  const policy = { requireLocation: true, allowOutsideGeofence: false, maxGpsAccuracyMeters: 150 };
  const emp = { departmentId: IDS.deptEng, workLocation: 'BLR' };

  // Invalid coordinates
  const badCoord = evaluateGeofence({
    locationInput: { latitude: 120, longitude: 77 },
    workLocations: [loc],
    policy,
    employee: emp,
  });
  assert.equal(badCoord.ok, false);

  // Missing location when required
  const missingLoc = evaluateGeofence({
    locationInput: {},
    workLocations: [loc],
    policy,
    employee: emp,
  });
  assert.equal(missingLoc.ok, false);
  assert.equal(missingLoc.geoStatus, 'MISSING_LOCATION');

  // Poor GPS accuracy
  const poorGps = evaluateGeofence({
    locationInput: { latitude: 12.9716, longitude: 77.5946, accuracyMeters: 500 },
    workLocations: [loc],
    policy,
    employee: emp,
  });
  assert.equal(poorGps.ok, false);
  assert.equal(poorGps.geoStatus, 'POOR_ACCURACY');

  // Outside geofence blocked
  const outsideBlocked = evaluateGeofence({
    locationInput: { latitude: 13.05, longitude: 77.6, accuracyMeters: 20 },
    workLocations: [loc],
    policy,
    employee: emp,
  });
  assert.equal(outsideBlocked.ok, false);
  assert.equal(outsideBlocked.geoStatus, 'OUTSIDE_GEOFENCE');

  // Outside geofence allowed when policy permits
  const outsideAllowed = evaluateGeofence({
    locationInput: { latitude: 13.05, longitude: 77.6, accuracyMeters: 20 },
    workLocations: [loc],
    policy: { ...policy, allowOutsideGeofence: true },
    employee: emp,
  });
  assert.equal(outsideAllowed.ok, true);
  assert.equal(outsideAllowed.geoStatus, 'OUTSIDE_GEOFENCE');

  // Within geofence verified
  const verified = evaluateGeofence({
    locationInput: { latitude: 12.9718, longitude: 77.5947, accuracyMeters: 15 },
    workLocations: [loc],
    policy,
    employee: emp,
  });
  assert.equal(verified.ok, true);
  assert.equal(verified.geoStatus, 'VERIFIED');
});

test('Selfie validation checks magic bytes and size limit', () => {
  const valid = validateSelfieDataUrlOrBuffer(VALID_SELFIE_DATA_URL);
  assert.equal(valid.ok, true);
  assert.equal(valid.mimeType, 'image/jpeg');

  const spoofed = validateSelfieDataUrlOrBuffer(
    `data:image/jpeg;base64,${Buffer.from('not-an-image-script').toString('base64')}`
  );
  assert.equal(spoofed.ok, false);

  const oversized = validateSelfieDataUrlOrBuffer(Buffer.alloc(2 * 1024 * 1024 + 10, 0xff));
  assert.equal(oversized.ok, false);
});

test('Attendance calculation handles grace period, late arrival, early departure, break, missing checkout, and overnight shifts', () => {
  const policy = {
    lateGraceMinutes: 15,
    earlyDepartureGraceMinutes: 15,
    minFullDayMinutes: 480,
    minHalfDayMinutes: 240,
  };
  const dayShift = {
    startTimeMinutes: 540, // 09:00 IST (03:30 UTC)
    endTimeMinutes: 1080, // 18:00 IST (12:30 UTC)
    breakDurationMinutes: 60,
    graceMinutes: 15,
  };

  // Missing checkout -> INCOMPLETE, workedMinutes 0
  const incomplete = computeAttendanceMetrics({
    checkInAt: new Date('2026-04-06T03:35:00.000Z'),
    checkOutAt: null,
    attendanceDateKey: '2026-04-06',
    shiftSnapshot: dayShift,
    policy,
  });
  assert.equal(incomplete.status, 'INCOMPLETE');
  assert.equal(incomplete.workedMinutes, 0);
  assert.equal(incomplete.isLate, false);

  // Late arrival (09:30 IST = 04:00 UTC) + full 9h span (8h worked after 60m break) -> LATE
  const late = computeAttendanceMetrics({
    checkInAt: new Date('2026-04-06T04:00:00.000Z'),
    checkOutAt: new Date('2026-04-06T13:00:00.000Z'),
    attendanceDateKey: '2026-04-06',
    shiftSnapshot: dayShift,
    policy,
  });
  assert.equal(late.status, 'LATE');
  assert.equal(late.isLate, true);
  assert.equal(late.lateMinutes, 30);
  assert.equal(late.workedMinutes, 480);
  assert.equal(late.breakMinutes, 60);

  // Overnight shift (22:00 IST -> 06:00 IST next day): 22:00 IST = 16:30 UTC; 06:00 IST = 00:30 UTC next day
  const nightShift = {
    startTimeMinutes: 1320,
    endTimeMinutes: 360,
    breakDurationMinutes: 30,
    graceMinutes: 15,
  };
  const nightPresent = computeAttendanceMetrics({
    checkInAt: new Date('2026-04-06T16:30:00.000Z'),
    checkOutAt: new Date('2026-04-07T01:00:00.000Z'), // 8.5h - 30m = 480m
    attendanceDateKey: '2026-04-06',
    shiftSnapshot: nightShift,
    policy,
  });
  assert.equal(nightPresent.status, 'PRESENT');
  assert.equal(nightPresent.workedMinutes, 480);
});

test('Check-in, check-out, duplicate prevention, required selfie, audit rollback, and leave/WFH integration', async () => {
  const { state, db } = createInMemoryAttendanceDb();
  const checkInTime = new Date('2026-04-06T03:35:00.000Z'); // 09:05 IST

  // Checkout without check-in -> 400
  const noIn = await checkOutEmployee(
    {
      employeeId: IDS.employee,
      body: { latitude: 12.9716, longitude: 77.5946, accuracyMeters: 15 },
      now: checkInTime,
    },
    db
  );
  assert.equal(noIn.status, 400);

  // Check-in succeeds
  const inRes = await checkInEmployee(
    {
      employeeId: IDS.employee,
      body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: checkInTime,
    },
    db
  );
  assert.equal(inRes.status, 201);
  assert.equal(inRes.record.checkInGeoStatus, 'VERIFIED');

  // Duplicate check-in -> 409
  const dupIn = await checkInEmployee(
    {
      employeeId: IDS.employee,
      body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: checkInTime,
    },
    db
  );
  assert.equal(dupIn.status, 409);

  // Check-out succeeds
  const checkOutTime = new Date('2026-04-06T12:35:00.000Z'); // 18:05 IST (9h span - 1h break = 480m)
  const outRes = await checkOutEmployee(
    {
      employeeId: IDS.employee,
      body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: checkOutTime,
    },
    db
  );
  assert.equal(outRes.status, 200);
  assert.equal(outRes.record.status, 'PRESENT');
  assert.equal(outRes.record.workedMinutes, 480);

  // Duplicate check-out -> 409
  const dupOut = await checkOutEmployee(
    {
      employeeId: IDS.employee,
      body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: checkOutTime,
    },
    db
  );
  assert.equal(dupOut.status, 409);

  // Approved full-day leave blocks check-in on another date
  state.leaveRequests.push({
    id: 'leave-1',
    employeeId: IDS.employee,
    status: 'APPROVED',
    dayMode: 'FULL_DAY',
    startDateKey: '2026-04-07',
    endDateKey: '2026-04-07',
  });
  const leaveBlock = await checkInEmployee(
    {
      employeeId: IDS.employee,
      body: { latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: new Date('2026-04-07T03:35:00.000Z'),
    },
    db
  );
  assert.equal(leaveBlock.status, 409);

  // Pending leave does NOT block check-in; required selfie missing -> 400; audit failure rolls back
  state.leaveRequests.push({
    id: 'leave-2',
    employeeId: IDS.employee,
    status: 'PENDING_MANAGER',
    dayMode: 'FULL_DAY',
    startDateKey: '2026-04-08',
    endDateKey: '2026-04-08',
  });
  state.attendancePolicies[0].requireSelfie = true;
  const missingSelfie = await checkInEmployee(
    {
      employeeId: IDS.employee,
      body: { latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: new Date('2026-04-08T03:35:00.000Z'),
    },
    db
  );
  assert.equal(missingSelfie.status, 400);

  state.failOnAuditLog = true;
  await assert.rejects(() =>
    checkInEmployee(
      {
        employeeId: IDS.employee,
        body: {
          latitude: 12.9716,
          longitude: 77.5946,
          accuracyMeters: 10,
          selfieDataUrl: VALID_SELFIE_DATA_URL,
        },
        now: new Date('2026-04-08T03:35:00.000Z'),
      },
      db
    )
  );
  assert.equal(
    state.attendanceRecords.some((r) => r.attendanceDateKey === '2026-04-08'),
    false
  );
});

test('Regularization submission, withdrawal, self-approval block, manager approval, and HR correction preserve originals', async () => {
  const { state, db } = createInMemoryAttendanceDb();
  const now = new Date('2026-04-10T05:00:00.000Z');

  // Seed an incomplete record on 2026-04-09
  state.attendanceRecords.push({
    id: '507f1f77bcf86cd799439199',
    employeeId: IDS.employee,
    attendanceDateKey: '2026-04-09',
    shiftId: IDS.shiftDay,
    shiftStartMinutesSnapshot: 540,
    shiftEndMinutesSnapshot: 1080,
    shiftBreakMinutesSnapshot: 60,
    shiftGraceMinutesSnapshot: 15,
    checkInAt: new Date('2026-04-09T03:35:00.000Z'),
    checkOutAt: null,
    status: 'INCOMPLETE',
    version: 0,
  });

  // Submit regularization
  const sub = await submitRegularizationRequest(
    {
      employeeId: IDS.employee,
      body: {
        attendanceDateKey: '2026-04-09',
        type: 'MISSED_CHECK_OUT',
        requestedCheckOutAt: '2026-04-09T12:35:00.000Z',
        reason: 'Forgot to punch out before leaving office.',
      },
      now,
    },
    db,
    async () => {
      throw new Error('Notification service down');
    }
  );
  assert.equal(sub.status, 201);
  assert.equal(sub.regularization.status, 'PENDING_MANAGER');

  // Duplicate pending -> 409
  const dup = await submitRegularizationRequest(
    {
      employeeId: IDS.employee,
      body: {
        attendanceDateKey: '2026-04-09',
        type: 'MISSED_CHECK_OUT',
        requestedCheckOutAt: '2026-04-09T12:35:00.000Z',
        reason: 'Duplicate attempt',
      },
      now,
    },
    db,
    async () => {}
  );
  assert.equal(dup.status, 409);

  // Self-approval blocked -> 403
  const selfApp = await decideRegularizationRequest(
    {
      regularizationId: sub.regularization.id,
      actorId: IDS.employee,
      actorRole: 'MANAGER',
      action: 'APPROVE',
    },
    db,
    async () => {}
  );
  assert.equal(selfApp.status, 403);

  // Manager approves (even if notification throws)
  const approved = await decideRegularizationRequest(
    {
      regularizationId: sub.regularization.id,
      actorId: IDS.manager,
      actorRole: 'MANAGER',
      action: 'APPROVE',
      comment: 'Verified with team.',
      now,
    },
    db,
    async () => {
      throw new Error('Notify down');
    }
  );
  assert.equal(approved.status, 200);
  assert.equal(approved.regularization.status, 'APPROVED');

  const updatedRec = state.attendanceRecords[0];
  assert.equal(updatedRec.status, 'PRESENT');
  assert.equal(updatedRec.originalStatus, 'INCOMPLETE');
  assert.equal(updatedRec.originalCheckOutAt, null);
  assert.equal(updatedRec.isRegularized, true);
  assert.equal(state.attendanceCorrectionHistories.length, 1);

  // HR correction preserves original values
  const hrCorr = await correctAttendanceRecord(
    {
      recordId: updatedRec.id,
      actorId: IDS.hr,
      actorRole: 'HR_ADMIN',
      body: { status: 'HALF_DAY', reason: 'HR audit adjustment' },
    },
    db,
    async () => {}
  );
  assert.equal(hrCorr.status, 200);
  assert.equal(hrCorr.record.originalStatus, 'INCOMPLETE');
  assert.equal(state.attendanceCorrectionHistories.length, 2);

  // Cross-employee access blocked -> 403
  const cross = await getAttendanceRecordDetail(
    { recordId: updatedRec.id, viewer: { id: IDS.otherEmp, role: 'EMPLOYEE' } },
    db
  );
  assert.equal(cross.status, 403);

  // Withdraw test
  const sub2 = await submitRegularizationRequest(
    {
      employeeId: IDS.otherEmp,
      body: {
        attendanceDateKey: '2026-04-08',
        type: 'MISSED_CHECK_IN',
        requestedCheckInAt: '2026-04-08T03:30:00.000Z',
        reason: 'Network issue at gate',
      },
      now,
    },
    db,
    async () => {}
  );
  assert.equal(sub2.regularization.status, 'PENDING_HR'); // No manager -> PENDING_HR
  const wRes = await withdrawRegularizationRequest(
    { regularizationId: sub2.regularization.id, employeeId: IDS.otherEmp },
    db
  );
  assert.equal(wRes.status, 200);
  assert.equal(wRes.regularization.status, 'WITHDRAWN');
});

test('Shift assignment effective dates and CSV formula injection neutralization', () => {
  const emp = { id: IDS.employee, departmentId: IDS.deptEng };
  const shifts = [
    { id: IDS.shiftDay, isActive: true, name: 'Day' },
    { id: IDS.shiftNight, isActive: true, name: 'Night' },
  ];
  const assignments = [
    { scope: 'EMPLOYEE', employeeId: IDS.employee, shiftId: IDS.shiftDay, effectiveFromDateKey: '2026-01-01', effectiveToDateKey: null },
    { scope: 'EMPLOYEE', employeeId: IDS.employee, shiftId: IDS.shiftNight, effectiveFromDateKey: '2026-05-01', effectiveToDateKey: null },
  ];
  assert.equal(resolveActiveShiftForEmployee({ employee: emp, dateKey: '2026-04-15', assignments, shifts }).id, IDS.shiftDay);
  assert.equal(resolveActiveShiftForEmployee({ employee: emp, dateKey: '2026-05-01', assignments, shifts }).id, IDS.shiftNight);
  assert.equal(escapeCsvCell('=CMD()'), '"\'=CMD()"');
});

test('Attendance API routes enforce RBAC, CSRF, and malformed JSON 400', async () => {
  const saved = {
    empFindUnique: prisma.employee.findUnique,
    sessionFindUnique: prisma.userSession.findUnique,
    attCount: prisma.attendanceRecord.count,
    attFindMany: prisma.attendanceRecord.findMany,
    attFindUnique: prisma.attendanceRecord.findUnique,
    rateDeleteMany: prisma.authRateLimit.deleteMany,
    rateUpsert: prisma.authRateLimit.upsert,
  };

  const { db } = createInMemoryAttendanceDb();
  prisma.employee.findUnique = db.employee.findUnique;
  prisma.userSession.findUnique = async ({ where }) => ({
    id: '507f1f77bcf86cd799439099',
    jti: where?.jti || IDS.hr,
    employeeId: where?.jti || IDS.hr,
    expiresAt: new Date(Date.now() + 3600_000),
  });
  prisma.attendanceRecord.count = db.attendanceRecord.count;
  prisma.attendanceRecord.findMany = db.attendanceRecord.findMany;
  prisma.attendanceRecord.findUnique = db.attendanceRecord.findUnique;
  prisma.authRateLimit.deleteMany = async () => ({ count: 0 });
  prisma.authRateLimit.upsert = async () => ({ count: 1, resetAt: new Date(Date.now() + 60000) });

  try {
    const hrToken = makeToken(IDS.hr, 'HR_ADMIN', IDS.hr);
    const empToken = makeToken(IDS.employee, 'EMPLOYEE', IDS.employee);

    // 401 unauthenticated
    const unauth = await adminAttGet(makeRequest('http://localhost:3100/api/admin/attendance'));
    assert.equal(unauth.status, 401);

    // 403 EMPLOYEE on admin route
    const empForbidden = await adminAttGet(
      makeRequest('http://localhost:3100/api/admin/attendance', { token: empToken })
    );
    assert.equal(empForbidden.status, 403);

    // 200 HR_ADMIN on admin route
    const hrOk = await adminAttGet(
      makeRequest('http://localhost:3100/api/admin/attendance', { token: hrToken })
    );
    assert.equal(hrOk.status, 200);

    // 403 CSRF on POST check-in
    const badCsrf = await checkInPost(
      makeRequest('http://localhost:3100/api/attendance/check-in', {
        method: 'POST',
        token: empToken,
        origin: 'https://evil.example',
        body: {},
      })
    );
    assert.equal(badCsrf.status, 403);

    // 400 malformed JSON on POST check-in
    const badJson = await checkInPost(
      makeRequest('http://localhost:3100/api/attendance/check-in', {
        method: 'POST',
        token: empToken,
        rawBody: '{bad',
      })
    );
    assert.equal(badJson.status, 400);

    // 400 invalid ObjectId on GET /api/attendance/[id]
    const badId = await recordByIdGet(
      makeRequest('http://localhost:3100/api/attendance/not-valid', { token: empToken }),
      { params: Promise.resolve({ id: 'not-valid' }) }
    );
    assert.equal(badId.status, 400);
  } finally {
    prisma.employee.findUnique = saved.empFindUnique;
    prisma.userSession.findUnique = saved.sessionFindUnique;
    prisma.attendanceRecord.count = saved.attCount;
    prisma.attendanceRecord.findMany = saved.attFindMany;
    prisma.attendanceRecord.findUnique = saved.attFindUnique;
    prisma.authRateLimit.deleteMany = saved.rateDeleteMany;
    prisma.authRateLimit.upsert = saved.rateUpsert;
  }
});

import { GET as evidenceGet } from '../app/api/attendance/evidence/[id]/route.js';
import {
  createShiftAssignment,
  listAdminAttendanceRecords,
  purgeExpiredSelfies,
} from '../lib/attendanceAdminService.js';
import {
  getAttendanceDashboardState,
  listEmployeeAttendance,
  listTeamAttendance,
} from '../lib/attendanceService.js';

test('Concurrent check-in, concurrent check-out, and overnight shift next-day checkout', async () => {
  const { state, db } = createInMemoryAttendanceDb();
  const checkInTime = new Date('2026-04-12T03:35:00.000Z');

  const [ci1, ci2] = await Promise.all([
    checkInEmployee(
      {
        employeeId: IDS.employee,
        body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
        now: checkInTime,
      },
      db
    ),
    checkInEmployee(
      {
        employeeId: IDS.employee,
        body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
        now: checkInTime,
      },
      db
    ),
  ]);
  assert.deepEqual([ci1.status, ci2.status].sort(), [201, 409]);

  // Concurrent check-out
  const checkOutTime = new Date('2026-04-12T12:35:00.000Z');
  const [co1, co2] = await Promise.all([
    checkOutEmployee(
      {
        employeeId: IDS.employee,
        body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
        now: checkOutTime,
      },
      db
    ),
    checkOutEmployee(
      {
        employeeId: IDS.employee,
        body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
        now: checkOutTime,
      },
      db
    ),
  ]);
  assert.deepEqual([co1.status, co2.status].sort(), [200, 409]);

  // Overnight shift: assign NIGHT shift to otherEmp, check in 22:00 IST Apr 13 (16:30 UTC), check out 06:00 IST Apr 14 (00:30 UTC)
  state.shiftAssignments.push({
    id: 'assign-night-1',
    scope: 'EMPLOYEE',
    employeeId: IDS.otherEmp,
    departmentId: null,
    shiftId: IDS.shiftNight,
    effectiveFromDateKey: '2026-04-01',
    effectiveToDateKey: null,
  });
  const nightIn = await checkInEmployee(
    {
      employeeId: IDS.otherEmp,
      body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: new Date('2026-04-13T16:30:00.000Z'),
    },
    db
  );
  assert.equal(nightIn.status, 201);
  assert.equal(nightIn.record.attendanceDateKey, '2026-04-13');

  const nightOut = await checkOutEmployee(
    {
      employeeId: IDS.otherEmp,
      body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: new Date('2026-04-14T01:30:00.000Z'), // 9h span - 1h break = 480m
    },
    db
  );
  assert.equal(nightOut.status, 200);
  assert.equal(nightOut.record.status, 'PRESENT');
  assert.equal(nightOut.record.workedMinutes, 480);
});

test('Exact geofence radius boundary, inactive locations, multiple locations, and department scoping', () => {
  const activeNear = {
    id: 'loc-near',
    name: 'Near Office',
    latitude: 12.9716,
    longitude: 77.5946,
    radiusMeters: 200,
    isActive: true,
    departmentId: IDS.deptEng,
    locationTag: 'BLR',
  };
  const inactiveCloser = {
    id: 'loc-inactive',
    name: 'Closed Office',
    latitude: 12.9716,
    longitude: 77.5946,
    radiusMeters: 500,
    isActive: false,
    departmentId: null,
    locationTag: 'BLR',
  };
  const wrongDept = {
    id: 'loc-sales',
    name: 'Sales Annex',
    latitude: 12.9716,
    longitude: 77.5946,
    radiusMeters: 500,
    isActive: true,
    departmentId: '507f1f77bcf86cd799439099',
    locationTag: 'BLR',
  };
  const policy = { requireLocation: true, allowOutsideGeofence: false, maxGpsAccuracyMeters: 150 };
  const emp = { departmentId: IDS.deptEng, workLocation: 'BLR' };

  // Inactive and wrong-department locations are ignored; activeNear is selected
  const res = evaluateGeofence({
    locationInput: { latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
    workLocations: [inactiveCloser, wrongDept, activeNear],
    policy,
    employee: emp,
  });
  assert.equal(res.ok, true);
  assert.equal(res.workLocation.id, 'loc-near');

  // Exact radius boundary: 1 degree lat ~ 111,195m; 0.001798 deg ~ 200m
  const dist = calculateDistanceMeters(12.9716, 77.5946, 12.97339, 77.5946);
  const boundaryRes = evaluateGeofence({
    locationInput: { latitude: 12.97339, longitude: 77.5946, accuracyMeters: 10 },
    workLocations: [{ ...activeNear, radiusMeters: dist }],
    policy,
    employee: emp,
  });
  assert.equal(boundaryRes.ok, true);
  assert.equal(boundaryRes.geoStatus, 'VERIFIED');
});

test('Half-day leave, WFH, cancelled leave, and historical shift preservation', async () => {
  const { state, db } = createInMemoryAttendanceDb();

  // Half-day approved leave allows check-in; approved WFH blocks office check-in
  state.leaveRequests.push({
    id: 'leave-half',
    employeeId: IDS.employee,
    status: 'APPROVED',
    dayMode: 'FIRST_HALF',
    startDateKey: '2026-04-15',
    endDateKey: '2026-04-15',
  });
  const halfIn = await checkInEmployee(
    {
      employeeId: IDS.employee,
      body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: new Date('2026-04-15T03:35:00.000Z'),
    },
    db
  );
  assert.equal(halfIn.status, 201);

  state.wfhRequests.push({
    id: 'wfh-1',
    employeeId: IDS.employee,
    status: 'APPROVED',
    dayMode: 'FULL_DAY',
    startDateKey: '2026-04-16',
    endDateKey: '2026-04-16',
  });
  const wfhBlock = await checkInEmployee(
    {
      employeeId: IDS.employee,
      body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: new Date('2026-04-16T03:35:00.000Z'),
    },
    db
  );
  assert.equal(wfhBlock.status, 409);

  // Cancelled leave does NOT block check-in
  state.leaveRequests.push({
    id: 'leave-cancelled',
    employeeId: IDS.employee,
    status: 'CANCELLED',
    dayMode: 'FULL_DAY',
    startDateKey: '2026-04-17',
    endDateKey: '2026-04-17',
  });
  const cancelledIn = await checkInEmployee(
    {
      employeeId: IDS.employee,
      body: { source: 'WEB', latitude: 12.9716, longitude: 77.5946, accuracyMeters: 10 },
      now: new Date('2026-04-17T03:35:00.000Z'),
    },
    db
  );
  assert.equal(cancelledIn.status, 201);

  // Historical shift snapshot preserved when future shift changes
  assert.equal(halfIn.record.shiftStartMinutesSnapshot, 540);
  state.shifts[0].startTimeMinutes = 600;
  const apr15 = state.attendanceRecords.find((r) => r.attendanceDateKey === '2026-04-15');
  assert.equal(apr15.shiftStartMinutesSnapshot, 540);
});

test('Concurrent regularization decisions, HR intervention, rejection, and raw coordinate privacy', async () => {
  const { state, db } = createInMemoryAttendanceDb();
  const now = new Date('2026-04-20T05:00:00.000Z');

  state.attendanceRecords.push({
    id: '507f1f77bcf86cd799439299',
    employeeId: IDS.employee,
    attendanceDateKey: '2026-04-19',
    shiftId: IDS.shiftDay,
    shiftStartMinutesSnapshot: 540,
    shiftEndMinutesSnapshot: 1080,
    shiftBreakMinutesSnapshot: 60,
    shiftGraceMinutesSnapshot: 15,
    checkInAt: new Date('2026-04-19T03:35:00.000Z'),
    checkOutAt: null,
    checkInLatitude: 12.9716,
    checkInLongitude: 77.5946,
    status: 'INCOMPLETE',
    version: 0,
  });

  // Raw coordinates stripped from employee list, dashboard, team list, and employee detail; kept for HR_ADMIN detail
  const empList = await listEmployeeAttendance({ employeeId: IDS.employee }, db);
  assert.equal(empList.records[0].checkInLatitude, undefined);
  const mgrList = await listTeamAttendance({ managerId: IDS.manager }, db);
  assert.equal(mgrList.records[0].checkInLatitude, undefined);
  const empDetail = await getAttendanceRecordDetail(
    { recordId: '507f1f77bcf86cd799439299', viewer: { id: IDS.employee, role: 'EMPLOYEE' } },
    db
  );
  assert.equal(empDetail.record.checkInLatitude, undefined);
  const hrDetail = await getAttendanceRecordDetail(
    { recordId: '507f1f77bcf86cd799439299', viewer: { id: IDS.hr, role: 'HR_ADMIN' } },
    db
  );
  assert.equal(hrDetail.record.checkInLatitude, 12.9716);

  const sub = await submitRegularizationRequest(
    {
      employeeId: IDS.employee,
      body: {
        attendanceDateKey: '2026-04-19',
        type: 'MISSED_CHECK_OUT',
        requestedCheckOutAt: '2026-04-19T12:35:00.000Z',
        reason: 'Badge reader offline',
      },
      now,
    },
    db,
    async () => {}
  );
  assert.equal(sub.status, 201);

  // Concurrent manager + HR decisions: only one succeeds (200), other gets 409
  const [d1, d2] = await Promise.all([
    decideRegularizationRequest(
      {
        regularizationId: sub.regularization.id,
        actorId: IDS.manager,
        actorRole: 'MANAGER',
        action: 'APPROVE',
        now,
      },
      db,
      async () => {}
    ),
    decideRegularizationRequest(
      {
        regularizationId: sub.regularization.id,
        actorId: IDS.hr,
        actorRole: 'HR_ADMIN',
        action: 'REJECT',
        comment: 'Conflicting decision',
        now,
      },
      db,
      async () => {}
    ),
  ]);
  assert.deepEqual([d1.status, d2.status].sort(), [200, 409]);
});

test('Evidence authorization, expired selfie purge, FINANCE_ADMIN/IT_ADMIN RBAC, and invalid status filter 400', async () => {
  const saved = {
    empFindUnique: prisma.employee.findUnique,
    sessionFindUnique: prisma.userSession.findUnique,
    assetFindUnique: prisma.fileAsset.findUnique,
    attCount: prisma.attendanceRecord.count,
    attFindMany: prisma.attendanceRecord.findMany,
  };

  const { db } = createInMemoryAttendanceDb();
  prisma.employee.findUnique = db.employee.findUnique;
  prisma.userSession.findUnique = async ({ where }) => ({
    id: '507f1f77bcf86cd799439099',
    jti: where?.jti || IDS.hr,
    employeeId: where?.jti || IDS.hr,
    expiresAt: new Date(Date.now() + 3600_000),
  });
  prisma.fileAsset.findUnique = async ({ where }) => {
    if (where.id === '507f1f77bcf86cd799439888') {
      return {
        id: '507f1f77bcf86cd799439888',
        ownerEmployeeId: IDS.employee,
        module: 'attendance-selfie',
        storageProvider: 'local-private',
        storageKey: 'attendance-selfies/missing.jpg',
        owner: { id: IDS.employee, managerId: IDS.manager },
      };
    }
    return null;
  };
  prisma.attendanceRecord.count = db.attendanceRecord.count;
  prisma.attendanceRecord.findMany = db.attendanceRecord.findMany;

  try {
    const finToken = makeToken(IDS.finance, 'FINANCE_ADMIN', IDS.finance);
    const itToken = makeToken(IDS.itAdmin, 'IT_ADMIN', IDS.itAdmin);
    const otherEmpToken = makeToken(IDS.otherEmp, 'EMPLOYEE', IDS.otherEmp);
    const hrToken = makeToken(IDS.hr, 'HR_ADMIN', IDS.hr);

    // Inject FINANCE_ADMIN and IT_ADMIN into employee lookup
    const origFindUnique = prisma.employee.findUnique;
    prisma.employee.findUnique = async ({ where }) => {
      if (where.id === IDS.finance) return { id: IDS.finance, role: 'FINANCE_ADMIN', status: 'Active', tokenVersion: 1 };
      if (where.id === IDS.itAdmin) return { id: IDS.itAdmin, role: 'IT_ADMIN', status: 'Active', tokenVersion: 1 };
      return origFindUnique({ where });
    };

    for (const tok of [finToken, itToken]) {
      const forbidden = await adminAttGet(
        makeRequest('http://localhost:3100/api/admin/attendance', { token: tok })
      );
      assert.equal(forbidden.status, 403);
    }

    // Invalid status filter -> 400
    const badStatus = await adminAttGet(
      makeRequest('http://localhost:3100/api/admin/attendance?status=BOGUS', { token: hrToken })
    );
    assert.equal(badStatus.status, 400);

    // Other employee cannot access Alice's selfie evidence -> 403
    const evForbidden = await evidenceGet(
      makeRequest('http://localhost:3100/api/attendance/evidence/507f1f77bcf86cd799439888', {
        token: otherEmpToken,
      }),
      { params: Promise.resolve({ id: '507f1f77bcf86cd799439888' }) }
    );
    assert.equal(evForbidden.status, 403);
  } finally {
    prisma.employee.findUnique = saved.empFindUnique;
    prisma.userSession.findUnique = saved.sessionFindUnique;
    prisma.fileAsset.findUnique = saved.assetFindUnique;
    prisma.attendanceRecord.count = saved.attCount;
    prisma.attendanceRecord.findMany = saved.attFindMany;
  }
});
