import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { addDaysToDateKey, getCompanyTodayKey, isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';
import {
  computeAttendanceMetrics,
  deletePrivateSelfie,
  escapeCsvCell,
} from './attendanceUtils.js';

const ACTIVE_ATTENDANCE_POLICY_LOCK_KEY = 'ACTIVE_ATTENDANCE_POLICY';

export const SAFE_ATTENDANCE_EMPLOYEE_SELECT = {
  id: true,
  employeeId: true,
  name: true,
  email: true,
  department: true,
  departmentId: true,
  designation: true,
  managerId: true,
  role: true,
  status: true,
  employmentStatus: true,
  workLocation: true,
};

function parseStrictBool(val, field, fallback) {
  if (val === undefined) return { ok: true, value: fallback };
  if (typeof val !== 'boolean') return { ok: false, error: `${field} must be a boolean.` };
  return { ok: true, value: val };
}

function parseIntRange(val, field, min, max, fallback) {
  if (val === undefined) return { ok: true, value: fallback };
  const n = Number(val);
  if (!Number.isInteger(n) || n < min || n > max) {
    return { ok: false, error: `${field} must be an integer between ${min} and ${max}.` };
  }
  return { ok: true, value: n };
}

function parseFloatRange(val, field, min, max, fallback) {
  if (val === undefined) return { ok: true, value: fallback };
  const n = Number(val);
  if (!Number.isFinite(n) || n < min || n > max) {
    return { ok: false, error: `${field} must be a number between ${min} and ${max}.` };
  }
  return { ok: true, value: n };
}

export function validateAttendancePolicyPayload(body, { existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const name = body.name !== undefined ? String(body.name || '').trim() : existing?.name || '';
  if (name.length < 2 || name.length > 80) {
    return { error: 'Policy name must be 2-80 characters.' };
  }

  const isActive = parseStrictBool(body.isActive, 'isActive', existing?.isActive ?? false);
  if (!isActive.ok) return { error: isActive.error };

  const requireLocation = parseStrictBool(
    body.requireLocation,
    'requireLocation',
    existing?.requireLocation ?? true
  );
  if (!requireLocation.ok) return { error: requireLocation.error };

  const allowOutsideGeofence = parseStrictBool(
    body.allowOutsideGeofence,
    'allowOutsideGeofence',
    existing?.allowOutsideGeofence ?? false
  );
  if (!allowOutsideGeofence.ok) return { error: allowOutsideGeofence.error };

  const maxGpsAccuracyMeters = parseFloatRange(
    body.maxGpsAccuracyMeters,
    'maxGpsAccuracyMeters',
    10,
    10000,
    existing?.maxGpsAccuracyMeters ?? 150
  );
  if (!maxGpsAccuracyMeters.ok) return { error: maxGpsAccuracyMeters.error };

  const requireSelfie = parseStrictBool(
    body.requireSelfie,
    'requireSelfie',
    existing?.requireSelfie ?? false
  );
  if (!requireSelfie.ok) return { error: requireSelfie.error };

  const selfieRetentionDays = parseIntRange(
    body.selfieRetentionDays,
    'selfieRetentionDays',
    1,
    365,
    existing?.selfieRetentionDays ?? 30
  );
  if (!selfieRetentionDays.ok) return { error: selfieRetentionDays.error };

  const lateGraceMinutes = parseIntRange(
    body.lateGraceMinutes,
    'lateGraceMinutes',
    0,
    180,
    existing?.lateGraceMinutes ?? 15
  );
  if (!lateGraceMinutes.ok) return { error: lateGraceMinutes.error };

  const earlyDepartureGraceMinutes = parseIntRange(
    body.earlyDepartureGraceMinutes,
    'earlyDepartureGraceMinutes',
    0,
    180,
    existing?.earlyDepartureGraceMinutes ?? 15
  );
  if (!earlyDepartureGraceMinutes.ok) return { error: earlyDepartureGraceMinutes.error };

  const minFullDayMinutes = parseIntRange(
    body.minFullDayMinutes,
    'minFullDayMinutes',
    60,
    1440,
    existing?.minFullDayMinutes ?? 480
  );
  if (!minFullDayMinutes.ok) return { error: minFullDayMinutes.error };

  const minHalfDayMinutes = parseIntRange(
    body.minHalfDayMinutes,
    'minHalfDayMinutes',
    30,
    1440,
    existing?.minHalfDayMinutes ?? 240
  );
  if (!minHalfDayMinutes.ok) return { error: minHalfDayMinutes.error };

  if (minHalfDayMinutes.value > minFullDayMinutes.value) {
    return { error: 'minHalfDayMinutes cannot exceed minFullDayMinutes.' };
  }

  const checkInWindowBeforeMinutes = parseIntRange(
    body.checkInWindowBeforeMinutes,
    'checkInWindowBeforeMinutes',
    0,
    720,
    existing?.checkInWindowBeforeMinutes ?? 120
  );
  if (!checkInWindowBeforeMinutes.ok) return { error: checkInWindowBeforeMinutes.error };

  const checkInWindowAfterMinutes = parseIntRange(
    body.checkInWindowAfterMinutes,
    'checkInWindowAfterMinutes',
    0,
    1440,
    existing?.checkInWindowAfterMinutes ?? 360
  );
  if (!checkInWindowAfterMinutes.ok) return { error: checkInWindowAfterMinutes.error };

  const checkOutWindowAfterMinutes = parseIntRange(
    body.checkOutWindowAfterMinutes,
    'checkOutWindowAfterMinutes',
    0,
    1440,
    existing?.checkOutWindowAfterMinutes ?? 360
  );
  if (!checkOutWindowAfterMinutes.ok) return { error: checkOutWindowAfterMinutes.error };

  const regularizationWindowDays = parseIntRange(
    body.regularizationWindowDays,
    'regularizationWindowDays',
    1,
    180,
    existing?.regularizationWindowDays ?? 15
  );
  if (!regularizationWindowDays.ok) return { error: regularizationWindowDays.error };

  const VALID_METHODS = new Set(['WEB', 'MOBILE_WEB']);
  const rawMethods =
    body.allowedMethods !== undefined
      ? body.allowedMethods
      : existing?.allowedMethods?.length
      ? existing.allowedMethods
      : ['WEB', 'MOBILE_WEB'];
  if (!Array.isArray(rawMethods) || rawMethods.length === 0) {
    return { error: 'allowedMethods must be a non-empty array.' };
  }
  const allowedMethods = [...new Set(rawMethods.map((m) => String(m).trim().toUpperCase()))];
  if (allowedMethods.some((m) => !VALID_METHODS.has(m))) {
    return { error: 'allowedMethods entries must be WEB or MOBILE_WEB.' };
  }

  return {
    data: {
      name,
      isActive: isActive.value,
      requireLocation: requireLocation.value,
      allowOutsideGeofence: allowOutsideGeofence.value,
      maxGpsAccuracyMeters: maxGpsAccuracyMeters.value,
      requireSelfie: requireSelfie.value,
      selfieRetentionDays: selfieRetentionDays.value,
      allowedMethods,
      lateGraceMinutes: lateGraceMinutes.value,
      earlyDepartureGraceMinutes: earlyDepartureGraceMinutes.value,
      minFullDayMinutes: minFullDayMinutes.value,
      minHalfDayMinutes: minHalfDayMinutes.value,
      checkInWindowBeforeMinutes: checkInWindowBeforeMinutes.value,
      checkInWindowAfterMinutes: checkInWindowAfterMinutes.value,
      checkOutWindowAfterMinutes: checkOutWindowAfterMinutes.value,
      regularizationWindowDays: regularizationWindowDays.value,
    },
  };
}

export async function listAttendancePolicies(db = prisma) {
  return db.attendancePolicy.findMany({ orderBy: { createdAt: 'desc' } });
}

export async function createAttendancePolicy({ actorId, body, ipAddress = null }, db = prisma) {
  const parsed = validateAttendancePolicyPayload(body);
  if (parsed.error) return { error: parsed.error, status: 400 };

  try {
    const policy = await db.$transaction(async (tx) => {
      if (parsed.data.isActive) {
        await tx.attendancePolicy.updateMany({
          where: { isActive: true },
          data: { isActive: false },
        });
      }
      const created = await tx.attendancePolicy.create({
        data: { ...parsed.data, createdById: actorId },
      });
      if (created.isActive) {
        await tx.attendanceActivePolicyLock.upsert({
          where: { lockKey: ACTIVE_ATTENDANCE_POLICY_LOCK_KEY },
          create: { lockKey: ACTIVE_ATTENDANCE_POLICY_LOCK_KEY, policyId: created.id },
          update: { policyId: created.id },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_ATTENDANCE_POLICY_CREATED',
          module: 'attendance',
          targetType: 'AttendancePolicy',
          targetId: created.id,
          metadata: { name: created.name, isActive: created.isActive },
          ipAddress,
        },
      });
      return created;
    });
    return { status: 201, policy };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'An attendance policy with this name already exists.', status: 409 };
    }
    throw err;
  }
}

export async function updateAttendancePolicy(
  { policyId, actorId, body, ipAddress = null },
  db = prisma
) {
  const existing = await db.attendancePolicy.findUnique({ where: { id: policyId } });
  if (!existing) return { error: 'Attendance policy not found.', status: 404 };

  const parsed = validateAttendancePolicyPayload(body, { existing });
  if (parsed.error) return { error: parsed.error, status: 400 };

  try {
    const policy = await db.$transaction(async (tx) => {
      if (parsed.data.isActive) {
        await tx.attendancePolicy.updateMany({
          where: { isActive: true, id: { not: existing.id } },
          data: { isActive: false },
        });
        await tx.attendanceActivePolicyLock.upsert({
          where: { lockKey: ACTIVE_ATTENDANCE_POLICY_LOCK_KEY },
          create: { lockKey: ACTIVE_ATTENDANCE_POLICY_LOCK_KEY, policyId: existing.id },
          update: { policyId: existing.id },
        });
      } else if (existing.isActive) {
        await tx.attendanceActivePolicyLock.deleteMany({
          where: { lockKey: ACTIVE_ATTENDANCE_POLICY_LOCK_KEY, policyId: existing.id },
        });
      }

      const updated = await tx.attendancePolicy.update({
        where: { id: existing.id },
        data: parsed.data,
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_ATTENDANCE_POLICY_UPDATED',
          module: 'attendance',
          targetType: 'AttendancePolicy',
          targetId: updated.id,
          metadata: { name: updated.name, isActive: updated.isActive },
          ipAddress,
        },
      });
      return updated;
    });
    return { status: 200, policy };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'Policy name conflict.', status: 409 };
    }
    throw err;
  }
}

export function validateWorkLocationPayload(body, { existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const name = body.name !== undefined ? String(body.name || '').trim() : existing?.name || '';
  if (name.length < 2 || name.length > 80) {
    return { error: 'Location name must be 2-80 characters.' };
  }
  const code =
    body.code !== undefined
      ? String(body.code || '').trim().toUpperCase()
      : existing?.code || '';
  if (!/^[A-Z0-9_-]{2,32}$/.test(code)) {
    return { error: 'Location code must be 2-32 characters (A-Z, 0-9, _, -).' };
  }

  const lat = parseFloatRange(body.latitude, 'latitude', -90, 90, existing?.latitude);
  if (!lat.ok || lat.value === undefined) return { error: lat.error || 'latitude is required.' };
  const lon = parseFloatRange(body.longitude, 'longitude', -180, 180, existing?.longitude);
  if (!lon.ok || lon.value === undefined) return { error: lon.error || 'longitude is required.' };
  const radius = parseFloatRange(
    body.radiusMeters,
    'radiusMeters',
    10,
    50000,
    existing?.radiusMeters ?? 200
  );
  if (!radius.ok) return { error: radius.error };

  const isActive = parseStrictBool(body.isActive, 'isActive', existing?.isActive ?? true);
  if (!isActive.ok) return { error: isActive.error };

  const departmentId =
    body.departmentId !== undefined
      ? body.departmentId
        ? String(body.departmentId).trim()
        : null
      : existing?.departmentId || null;
  if (departmentId && !isValidObjectId(departmentId)) {
    return { error: 'Invalid departmentId.' };
  }

  const locationTag =
    body.locationTag !== undefined
      ? body.locationTag
        ? String(body.locationTag).trim().toUpperCase()
        : null
      : existing?.locationTag || null;

  return {
    data: {
      name,
      code,
      latitude: lat.value,
      longitude: lon.value,
      radiusMeters: radius.value,
      isActive: isActive.value,
      departmentId,
      locationTag,
    },
  };
}

export async function listWorkLocations(db = prisma) {
  return db.workLocation.findMany({ orderBy: { name: 'asc' } });
}

export async function createWorkLocation({ actorId, body, ipAddress = null }, db = prisma) {
  const parsed = validateWorkLocationPayload(body);
  if (parsed.error) return { error: parsed.error, status: 400 };

  try {
    const location = await db.$transaction(async (tx) => {
      const created = await tx.workLocation.create({ data: parsed.data });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_WORK_LOCATION_CREATED',
          module: 'attendance',
          targetType: 'WorkLocation',
          targetId: created.id,
          metadata: { name: created.name, code: created.code, radiusMeters: created.radiusMeters },
          ipAddress,
        },
      });
      return created;
    });
    return { status: 201, location };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'Work location name or code already exists.', status: 409 };
    }
    throw err;
  }
}

export async function updateWorkLocation(
  { locationId, actorId, body, ipAddress = null },
  db = prisma
) {
  const existing = await db.workLocation.findUnique({ where: { id: locationId } });
  if (!existing) return { error: 'Work location not found.', status: 404 };

  const parsed = validateWorkLocationPayload(body, { existing });
  if (parsed.error) return { error: parsed.error, status: 400 };

  try {
    const location = await db.$transaction(async (tx) => {
      const updated = await tx.workLocation.update({
        where: { id: existing.id },
        data: parsed.data,
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_WORK_LOCATION_UPDATED',
          module: 'attendance',
          targetType: 'WorkLocation',
          targetId: updated.id,
          metadata: { name: updated.name, isActive: updated.isActive, radiusMeters: updated.radiusMeters },
          ipAddress,
        },
      });
      return updated;
    });
    return { status: 200, location };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'Work location name or code conflict.', status: 409 };
    }
    throw err;
  }
}

export function validateShiftPayload(body, { existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const name = body.name !== undefined ? String(body.name || '').trim() : existing?.name || '';
  if (name.length < 2 || name.length > 80) {
    return { error: 'Shift name must be 2-80 characters.' };
  }
  const code =
    body.code !== undefined
      ? String(body.code || '').trim().toUpperCase()
      : existing?.code || '';
  if (!/^[A-Z0-9_-]{2,32}$/.test(code)) {
    return { error: 'Shift code must be 2-32 characters (A-Z, 0-9, _, -).' };
  }

  const startTimeMinutes = parseIntRange(
    body.startTimeMinutes,
    'startTimeMinutes',
    0,
    1439,
    existing?.startTimeMinutes
  );
  if (!startTimeMinutes.ok || startTimeMinutes.value === undefined) {
    return { error: startTimeMinutes.error || 'startTimeMinutes (0-1439) is required.' };
  }

  const endTimeMinutes = parseIntRange(
    body.endTimeMinutes,
    'endTimeMinutes',
    0,
    1439,
    existing?.endTimeMinutes
  );
  if (!endTimeMinutes.ok || endTimeMinutes.value === undefined) {
    return { error: endTimeMinutes.error || 'endTimeMinutes (0-1439) is required.' };
  }
  if (startTimeMinutes.value === endTimeMinutes.value) {
    return { error: 'startTimeMinutes and endTimeMinutes cannot be identical.' };
  }

  const breakDurationMinutes = parseIntRange(
    body.breakDurationMinutes,
    'breakDurationMinutes',
    0,
    480,
    existing?.breakDurationMinutes ?? 60
  );
  if (!breakDurationMinutes.ok) return { error: breakDurationMinutes.error };

  const graceMinutes = parseIntRange(
    body.graceMinutes,
    'graceMinutes',
    0,
    180,
    existing?.graceMinutes ?? 15
  );
  if (!graceMinutes.ok) return { error: graceMinutes.error };

  const rawDays =
    body.workingDays !== undefined
      ? body.workingDays
      : existing?.workingDays?.length
      ? existing.workingDays
      : [1, 2, 3, 4, 5];
  if (!Array.isArray(rawDays) || rawDays.length === 0) {
    return { error: 'workingDays must be a non-empty array of weekday numbers (0-6).' };
  }
  const workingDays = [...new Set(rawDays.map(Number))];
  if (workingDays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    return { error: 'workingDays entries must be integers between 0 (Sun) and 6 (Sat).' };
  }

  const isActive = parseStrictBool(body.isActive, 'isActive', existing?.isActive ?? true);
  if (!isActive.ok) return { error: isActive.error };

  return {
    data: {
      code,
      name,
      startTimeMinutes: startTimeMinutes.value,
      endTimeMinutes: endTimeMinutes.value,
      breakDurationMinutes: breakDurationMinutes.value,
      graceMinutes: graceMinutes.value,
      workingDays,
      isActive: isActive.value,
    },
  };
}

export async function listShifts(db = prisma) {
  return db.shift.findMany({ orderBy: { name: 'asc' } });
}

export async function createShift({ actorId, body, ipAddress = null }, db = prisma) {
  const parsed = validateShiftPayload(body);
  if (parsed.error) return { error: parsed.error, status: 400 };

  try {
    const shift = await db.$transaction(async (tx) => {
      const created = await tx.shift.create({ data: parsed.data });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_SHIFT_CREATED',
          module: 'attendance',
          targetType: 'Shift',
          targetId: created.id,
          metadata: { code: created.code, name: created.name },
          ipAddress,
        },
      });
      return created;
    });
    return { status: 201, shift };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'Shift code already exists.', status: 409 };
    }
    throw err;
  }
}

export async function updateShift({ shiftId, actorId, body, ipAddress = null }, db = prisma) {
  const existing = await db.shift.findUnique({ where: { id: shiftId } });
  if (!existing) return { error: 'Shift not found.', status: 404 };

  const parsed = validateShiftPayload(body, { existing });
  if (parsed.error) return { error: parsed.error, status: 400 };

  try {
    const shift = await db.$transaction(async (tx) => {
      const updated = await tx.shift.update({
        where: { id: existing.id },
        data: parsed.data,
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_SHIFT_UPDATED',
          module: 'attendance',
          targetType: 'Shift',
          targetId: updated.id,
          metadata: { code: updated.code, isActive: updated.isActive },
          ipAddress,
        },
      });
      return updated;
    });
    return { status: 200, shift };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'Shift code conflict.', status: 409 };
    }
    throw err;
  }
}

export async function listShiftAssignments(db = prisma) {
  return db.shiftAssignment.findMany({
    orderBy: [{ effectiveFromDateKey: 'desc' }, { createdAt: 'desc' }],
    take: 100,
    include: {
      shift: { select: { id: true, code: true, name: true, startTimeMinutes: true, endTimeMinutes: true } },
      employee: { select: SAFE_ATTENDANCE_EMPLOYEE_SELECT },
      department: { select: { id: true, name: true, code: true } },
    },
  });
}

export async function createShiftAssignment({ actorId, body, ipAddress = null }, db = prisma) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }
  const scope = String(body.scope || 'EMPLOYEE').trim().toUpperCase();
  if (scope !== 'EMPLOYEE' && scope !== 'DEPARTMENT') {
    return { error: 'scope must be EMPLOYEE or DEPARTMENT.', status: 400 };
  }

  const shiftId = String(body.shiftId || '').trim();
  if (!isValidObjectId(shiftId)) return { error: 'Valid shiftId is required.', status: 400 };

  const effectiveFromDateKey = String(body.effectiveFromDateKey || '').trim();
  if (!isValidDateKey(effectiveFromDateKey)) {
    return { error: 'effectiveFromDateKey must be a valid YYYY-MM-DD date.', status: 400 };
  }
  const effectiveToDateKey = body.effectiveToDateKey
    ? String(body.effectiveToDateKey).trim()
    : null;
  if (effectiveToDateKey && (!isValidDateKey(effectiveToDateKey) || effectiveToDateKey < effectiveFromDateKey)) {
    return { error: 'effectiveToDateKey must be >= effectiveFromDateKey.', status: 400 };
  }

  const employeeId = scope === 'EMPLOYEE' ? String(body.employeeId || '').trim() : null;
  const departmentId = scope === 'DEPARTMENT' ? String(body.departmentId || '').trim() : null;
  if (scope === 'EMPLOYEE' && !isValidObjectId(employeeId)) {
    return { error: 'Valid employeeId is required for EMPLOYEE scope.', status: 400 };
  }
  if (scope === 'DEPARTMENT' && !isValidObjectId(departmentId)) {
    return { error: 'Valid departmentId is required for DEPARTMENT scope.', status: 400 };
  }

  const shift = await db.shift.findUnique({ where: { id: shiftId } });
  if (!shift || !shift.isActive) {
    return { error: 'Active shift not found.', status: 404 };
  }

  if (employeeId) {
    const emp = await db.employee.findUnique({ where: { id: employeeId }, select: { id: true } });
    if (!emp) return { error: 'Employee not found.', status: 404 };
  }
  if (departmentId) {
    const dept = await db.department.findUnique({ where: { id: departmentId }, select: { id: true } });
    if (!dept) return { error: 'Department not found.', status: 404 };
  }

  const existingSameStart = await db.shiftAssignment.findFirst({
    where: {
      scope,
      employeeId,
      departmentId,
      effectiveFromDateKey,
      effectiveToDateKey: null,
    },
  });
  if (existingSameStart) {
    return {
      error: 'An open-ended shift assignment already starts on this date for the target.',
      status: 409,
    };
  }

  const assignment = await db.$transaction(async (tx) => {
    const prevDayKey = addDaysToDateKey(effectiveFromDateKey, -1);
    await tx.shiftAssignment.updateMany({
      where: {
        scope,
        employeeId,
        departmentId,
        effectiveToDateKey: null,
        effectiveFromDateKey: { lt: effectiveFromDateKey },
      },
      data: { effectiveToDateKey: prevDayKey },
    });

    const created = await tx.shiftAssignment.create({
      data: {
        scope,
        employeeId,
        departmentId,
        shiftId,
        effectiveFromDateKey,
        effectiveToDateKey,
        assignedById: actorId,
      },
      include: {
        shift: { select: { id: true, code: true, name: true } },
        employee: { select: SAFE_ATTENDANCE_EMPLOYEE_SELECT },
        department: { select: { id: true, name: true, code: true } },
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_SHIFT_ASSIGNED',
        module: 'attendance',
        targetType: 'ShiftAssignment',
        targetId: created.id,
        metadata: { scope, employeeId, departmentId, shiftId, effectiveFromDateKey },
        ipAddress,
      },
    });
    return created;
  });

  return { status: 201, assignment };
}

const VALID_ATTENDANCE_STATUSES = new Set([
  'PRESENT',
  'HALF_DAY',
  'ABSENT',
  'LATE',
  'EARLY_DEPARTURE',
  'INCOMPLETE',
  'ON_LEAVE',
  'WFH',
  'WEEKLY_OFF',
  'HOLIDAY',
]);
const VALID_GEO_STATUSES = new Set([
  'NOT_REQUIRED',
  'VERIFIED',
  'OUTSIDE_GEOFENCE',
  'MISSING_LOCATION',
  'POOR_ACCURACY',
]);

export async function listAdminAttendanceRecords(
  {
    startDateKey = null,
    endDateKey = null,
    employeeId = null,
    department = null,
    status = null,
    geoStatus = null,
    page = 1,
    pageSize = 25,
  },
  db = prisma
) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(100, Math.max(1, Number(pageSize) || 25));

  const where = {};
  if (employeeId && isValidObjectId(employeeId)) {
    where.employeeId = employeeId;
  }
  if (status) {
    const upperStatus = String(status).trim().toUpperCase();
    if (!VALID_ATTENDANCE_STATUSES.has(upperStatus)) {
      return { error: 'Invalid status filter.', status: 400 };
    }
    where.status = upperStatus;
  }
  if (geoStatus) {
    const upperGeo = String(geoStatus).trim().toUpperCase();
    if (!VALID_GEO_STATUSES.has(upperGeo)) {
      return { error: 'Invalid geoStatus filter.', status: 400 };
    }
    where.checkInGeoStatus = upperGeo;
  }
  if (startDateKey || endDateKey) {
    where.attendanceDateKey = {};
    if (startDateKey && isValidDateKey(startDateKey)) where.attendanceDateKey.gte = startDateKey;
    if (endDateKey && isValidDateKey(endDateKey)) where.attendanceDateKey.lte = endDateKey;
  }
  if (department) {
    where.employee = { department };
  }

  const [total, records] = await Promise.all([
    db.attendanceRecord.count({ where }),
    db.attendanceRecord.findMany({
      where,
      orderBy: [{ attendanceDateKey: 'desc' }, { createdAt: 'desc' }],
      skip: (safePage - 1) * safeSize,
      take: safeSize,
      include: {
        employee: { select: SAFE_ATTENDANCE_EMPLOYEE_SELECT },
        shift: { select: { id: true, code: true, name: true } },
        checkInWorkLocation: { select: { id: true, name: true, code: true } },
        checkOutWorkLocation: { select: { id: true, name: true, code: true } },
        corrections: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    }),
  ]);

  return {
    records,
    pagination: {
      page: safePage,
      pageSize: safeSize,
      totalItems: total,
      totalPages: Math.max(1, Math.ceil(total / safeSize)),
    },
  };
}

export async function correctAttendanceRecord(
  { recordId, actorId, actorRole, body, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(recordId)) {
    return { error: 'Invalid attendance record id.', status: 400 };
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }
  const reason = String(body.reason || '').trim();
  if (reason.length < 3 || reason.length > 300) {
    return { error: 'Correction reason is required (3-300 characters).', status: 400 };
  }

  const existing = await db.attendanceRecord.findUnique({ where: { id: recordId } });
  if (!existing) return { error: 'Attendance record not found.', status: 404 };

  const nextCheckInAt =
    body.checkInAt !== undefined
      ? body.checkInAt
        ? new Date(body.checkInAt)
        : null
      : existing.checkInAt;
  const nextCheckOutAt =
    body.checkOutAt !== undefined
      ? body.checkOutAt
        ? new Date(body.checkOutAt)
        : null
      : existing.checkOutAt;

  if (nextCheckInAt && Number.isNaN(nextCheckInAt.getTime())) {
    return { error: 'Invalid checkInAt timestamp.', status: 400 };
  }
  if (nextCheckOutAt && Number.isNaN(nextCheckOutAt.getTime())) {
    return { error: 'Invalid checkOutAt timestamp.', status: 400 };
  }
  if (nextCheckInAt && nextCheckOutAt && nextCheckOutAt <= nextCheckInAt) {
    return { error: 'checkOutAt must be after checkInAt.', status: 400 };
  }

  const activePolicy = await db.attendancePolicy.findFirst({ where: { isActive: true } });
  const metrics = computeAttendanceMetrics({
    checkInAt: nextCheckInAt,
    checkOutAt: nextCheckOutAt,
    attendanceDateKey: existing.attendanceDateKey,
    shiftSnapshot: {
      startTimeMinutes: existing.shiftStartMinutesSnapshot ?? 540,
      endTimeMinutes: existing.shiftEndMinutesSnapshot ?? 1080,
      breakDurationMinutes: existing.shiftBreakMinutesSnapshot ?? 60,
      graceMinutes: existing.shiftGraceMinutesSnapshot ?? 15,
    },
    policy: activePolicy,
  });

  const VALID_STATUSES = new Set([
    'PRESENT',
    'HALF_DAY',
    'ABSENT',
    'LATE',
    'EARLY_DEPARTURE',
    'INCOMPLETE',
    'ON_LEAVE',
    'WFH',
    'WEEKLY_OFF',
    'HOLIDAY',
  ]);
  const nextStatus = body.status ? String(body.status).trim().toUpperCase() : metrics.status;
  if (!VALID_STATUSES.has(nextStatus)) {
    return { error: 'Invalid attendance status.', status: 400 };
  }

  const updated = await db.$transaction(async (tx) => {
    const res = await tx.attendanceRecord.updateMany({
      where: { id: existing.id, version: existing.version },
      data: {
        checkInAt: nextCheckInAt,
        checkOutAt: nextCheckOutAt,
        status: nextStatus,
        isLate: metrics.isLate,
        lateMinutes: metrics.lateMinutes,
        isEarlyDeparture: metrics.isEarlyDeparture,
        earlyDepartureMinutes: metrics.earlyDepartureMinutes,
        workedMinutes: metrics.workedMinutes,
        breakMinutes: metrics.breakMinutes,
        isRegularized: true,
        originalCheckInAt: existing.originalCheckInAt ?? existing.checkInAt,
        originalCheckOutAt: existing.originalCheckOutAt ?? existing.checkOutAt,
        originalStatus: existing.originalStatus ?? existing.status,
        lastCorrectedById: actorId,
        lastCorrectionReason: reason,
        version: { increment: 1 },
      },
    });
    if (res.count === 0) {
      throw new Error('CONFLICT');
    }

    await tx.attendanceCorrectionHistory.create({
      data: {
        attendanceRecordId: existing.id,
        actorId,
        actorRole,
        source: 'HR_CORRECTION',
        beforeCheckInAt: existing.checkInAt,
        beforeCheckOutAt: existing.checkOutAt,
        beforeStatus: existing.status,
        afterCheckInAt: nextCheckInAt,
        afterCheckOutAt: nextCheckOutAt,
        afterStatus: nextStatus,
        reason,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_ATTENDANCE_CORRECTED',
        module: 'attendance',
        targetType: 'AttendanceRecord',
        targetId: existing.id,
        metadata: {
          employeeId: existing.employeeId,
          attendanceDateKey: existing.attendanceDateKey,
          beforeStatus: existing.status,
          afterStatus: nextStatus,
          reason,
        },
        ipAddress,
      },
    });

    return tx.attendanceRecord.findUnique({ where: { id: existing.id } });
  });

  try {
    await notify({
      employeeId: existing.employeeId,
      title: 'Attendance Record Corrected by HR',
      message: `Your attendance for ${existing.attendanceDateKey} was updated to ${nextStatus}.`,
      type: 'info',
      link: '/employee/attendance/history',
    });
  } catch {
    // Non-blocking post-commit notification
  }

  return { status: 200, record: updated };
}

export async function purgeExpiredSelfies({ actorId, ipAddress = null, now = new Date() }, db = prisma) {
  const expiredAssets = await db.fileAsset.findMany({
    where: {
      module: 'attendance-selfie',
      expiresAt: { lte: now },
    },
    take: 100,
  });

  let deletedCount = 0;
  let failedCount = 0;
  for (const asset of expiredAssets) {
    const delRes = await deletePrivateSelfie({
      storageProvider: asset.storageProvider || 'local-private',
      storageKey: asset.storageKey,
    });
    if (!delRes?.ok) {
      failedCount += 1;
      continue;
    }
    await db.$transaction(async (tx) => {
      await tx.attendanceRecord.updateMany({
        where: { checkInSelfieFileId: asset.id },
        data: { checkInSelfieFileId: null },
      });
      await tx.attendanceRecord.updateMany({
        where: { checkOutSelfieFileId: asset.id },
        data: { checkOutSelfieFileId: null },
      });
      await tx.fileAsset.delete({ where: { id: asset.id } });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_ATTENDANCE_SELFIE_PURGED',
          module: 'attendance',
          targetType: 'FileAsset',
          targetId: asset.id,
          metadata: { ownerEmployeeId: asset.ownerEmployeeId },
          ipAddress,
        },
      });
    });
    deletedCount += 1;
  }

  return { deletedCount, failedCount };
}

export async function generateAttendanceReport(
  { startDateKey, endDateKey, department = null, workLocation = null, reportType = null, page = 1, pageSize = 500, format = 'json' },
  db = prisma
) {
  const today = getCompanyTodayKey();
  const from = startDateKey && isValidDateKey(startDateKey) ? startDateKey : today;
  const to = endDateKey && isValidDateKey(endDateKey) ? endDateKey : today;
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(500, Math.max(1, Number.parseInt(pageSize, 10) || 500));

  const empWhere = {
    ...(department ? { department } : {}),
    ...(workLocation ? { workLocation } : {}),
  };

  const normalizedType = reportType ? String(reportType).toUpperCase() : '';
  const where = {
    attendanceDateKey: { gte: from, lte: to },
    ...(Object.keys(empWhere).length > 0 ? { employee: empWhere } : {}),
    ...(normalizedType === 'LATE_ARRIVAL' ? { isLate: true } : {}),
    ...(normalizedType === 'EARLY_DEPARTURE' ? { isEarlyDeparture: true } : {}),
    ...(normalizedType === 'MISSING_PUNCH' ? { checkInAt: { not: null }, checkOutAt: null } : {}),
    ...(normalizedType === 'REGULARIZATION' ? { isRegularized: true } : {}),
  };

  const records = await db.attendanceRecord.findMany({
    where,
    orderBy: [{ attendanceDateKey: 'desc' }, { createdAt: 'desc' }],
    skip: (safePage - 1) * safeLimit,
    take: safeLimit,
    include: {
      employee: { select: SAFE_ATTENDANCE_EMPLOYEE_SELECT },
      shift: { select: { code: true, name: true } },
    },
  });

  const summary = {
    totalRecords: records.length,
    present: records.filter((r) => r.status === 'PRESENT').length,
    late: records.filter((r) => r.status === 'LATE' || r.isLate).length,
    earlyDeparture: records.filter((r) => r.status === 'EARLY_DEPARTURE' || r.isEarlyDeparture).length,
    halfDay: records.filter((r) => r.status === 'HALF_DAY').length,
    incomplete: records.filter((r) => r.status === 'INCOMPLETE').length,
    absent: records.filter((r) => r.status === 'ABSENT').length,
    totalWorkedMinutes: records.reduce((sum, r) => sum + Number(r.workedMinutes || 0), 0),
  };

  if (format === 'csv') {
    const header = [
      'Date',
      'Employee Code',
      'Employee Name',
      'Department',
      'Shift',
      'Check In',
      'Check Out',
      'Worked Minutes',
      'Status',
      'Late Minutes',
      'Early Departure Minutes',
      'Check-In Geo Status',
      'Regularized',
    ]
      .map(escapeCsvCell)
      .join(',');

    const rows = records.map((r) =>
      [
        r.attendanceDateKey,
        r.employee?.employeeId || '',
        r.employee?.name || '',
        r.employee?.department || '',
        r.shift?.name || '',
        r.checkInAt ? new Date(r.checkInAt).toISOString() : '',
        r.checkOutAt ? new Date(r.checkOutAt).toISOString() : '',
        r.workedMinutes ?? 0,
        r.status,
        r.lateMinutes ?? 0,
        r.earlyDepartureMinutes ?? 0,
        r.checkInGeoStatus,
        r.isRegularized ? 'Yes' : 'No',
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    return {
      format: 'csv',
      csv: [header, ...rows].join('\n'),
      summary,
    };
  }

  return { format: 'json', records, summary, range: { startDateKey: from, endDateKey: to } };
}
