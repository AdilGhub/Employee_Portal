import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import {
  addDaysToDateKey,
  daysBetweenDateKeys,
  getCompanyTodayKey,
  isValidDateKey,
  parseDateKeyToUtcDate,
} from './leaveDates.js';
import { isValidObjectId } from './security.js';
import { SAFE_ATTENDANCE_EMPLOYEE_SELECT } from './attendanceAdminService.js';
import {
  buildShiftWindowUtc,
  computeAttendanceMetrics,
  deletePrivateSelfie,
  evaluateGeofence,
  getCompanyTimeParts,
  resolveActiveShiftForEmployee,
  savePrivateSelfie,
  stripSensitiveGeoFields,
  validateSelfieDataUrlOrBuffer,
} from './attendanceUtils.js';

function isTransientTxError(err) {
  if (!err) return false;
  if (err.code === 'P2034') return true;
  if (Array.isArray(err.errorLabels) && err.errorLabels.includes('TransientTransactionError')) {
    return true;
  }
  return /WriteConflict/i.test(String(err.message || ''));
}

async function runTxWithRetry(db, fn, maxRetries = 2) {
  let attempt = 0;
  while (true) {
    try {
      return await db.$transaction(fn);
    } catch (err) {
      if (attempt < maxRetries && isTransientTxError(err)) {
        attempt += 1;
        continue;
      }
      throw err;
    }
  }
}

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Post-commit attendance notification failed:', err?.message || err);
  }
}

async function resolveShiftForEmployeeDate(employee, dateKey, db) {
  const [assignments, shifts] = await Promise.all([
    db.shiftAssignment.findMany({
      where: {
        OR: [
          { scope: 'EMPLOYEE', employeeId: employee.id },
          ...(employee.departmentId
            ? [{ scope: 'DEPARTMENT', departmentId: employee.departmentId }]
            : []),
        ],
      },
    }),
    db.shift.findMany({ where: { isActive: true } }),
  ]);

  return resolveActiveShiftForEmployee({ employee, dateKey, assignments, shifts });
}

export async function getDayLeaveAndWfhContext({ employee, dateKey }, db = prisma) {
  const locationFilters = employee.workLocation ? ['ALL', employee.workLocation] : ['ALL'];

  const [leaveRequests, wfhRequests, holidays, schedules] = await Promise.all([
    db.leaveRequest.findMany({
      where: {
        employeeId: employee.id,
        status: 'APPROVED',
        startDateKey: { lte: dateKey },
        endDateKey: { gte: dateKey },
      },
      include: { leaveType: { select: { id: true, code: true, name: true } } },
    }),
    db.wfhRequest.findMany({
      where: {
        employeeId: employee.id,
        status: 'APPROVED',
        startDateKey: { lte: dateKey },
        endDateKey: { gte: dateKey },
      },
    }),
    db.holiday.findMany({
      where: {
        dateKey,
        location: { in: locationFilters },
      },
    }),
    typeof db.workSchedulePolicy?.findMany === 'function'
      ? db.workSchedulePolicy.findMany({
          where: {
            isActive: true,
            location: { in: locationFilters },
          },
        })
      : typeof db.workSchedulePolicy?.findFirst === 'function'
        ? db.workSchedulePolicy
            .findFirst({
              where: {
                isActive: true,
                OR: [
                  { location: 'ALL' },
                  ...(employee.workLocation ? [{ location: employee.workLocation }] : []),
                ],
              },
            })
            .then((s) => (s ? [s] : []))
        : Promise.resolve([]),
  ]);

  const specificSchedule = employee.workLocation
    ? schedules.find((s) => s.location === employee.workLocation)
    : null;
  const fallbackSchedule = schedules.find((s) => s.location === 'ALL') || null;
  const schedule = specificSchedule || fallbackSchedule;

  const hasFullDayLeave = leaveRequests.some((lr) => lr.dayMode === 'FULL_DAY');
  const hasFirstHalfLeave = leaveRequests.some((lr) => lr.dayMode === 'FIRST_HALF');
  const hasSecondHalfLeave = leaveRequests.some((lr) => lr.dayMode === 'SECOND_HALF');
  const isFullDayLeave = hasFullDayLeave || (hasFirstHalfLeave && hasSecondHalfLeave);
  const isHalfDayLeave = !isFullDayLeave && (hasFirstHalfLeave || hasSecondHalfLeave);

  const approvedLeave =
    leaveRequests.find((lr) => lr.dayMode === 'FULL_DAY') ||
    (isFullDayLeave && leaveRequests.length > 0 ? { ...leaveRequests[0], dayMode: 'FULL_DAY' } : leaveRequests[0] || null);

  const approvedWfh =
    wfhRequests.find((w) => w.dayMode === 'FULL_DAY') || wfhRequests[0] || null;
  const mandatoryHoliday = holidays.find((h) => !h.isOptional) || null;
  const dayOfWeek = parseDateKeyToUtcDate(dateKey).getUTCDay();
  const isWeeklyOff = schedule?.weekendDays?.includes(dayOfWeek) || false;

  return {
    approvedLeave,
    approvedLeaves: leaveRequests,
    approvedLeaveDayMode: isFullDayLeave
      ? 'FULL_DAY'
      : hasFirstHalfLeave
        ? 'FIRST_HALF'
        : hasSecondHalfLeave
          ? 'SECOND_HALF'
          : null,
    isFullDayLeave,
    isHalfDayLeave,
    approvedWfh,
    mandatoryHoliday,
    isWeeklyOff,
  };
}

export async function getAttendanceDashboardState(
  { employeeId, now = new Date() },
  db = prisma
) {
  const employee = await db.employee.findUnique({
    where: { id: employeeId },
    select: SAFE_ATTENDANCE_EMPLOYEE_SELECT,
  });
  if (!employee || employee.status !== 'Active' || ['EXITED', 'ARCHIVED'].includes(employee.employmentStatus)) {
    return { error: 'Active employee account required.', status: 403 };
  }

  const todayKey = getCompanyTodayKey(now);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);

  const [policy, todayRecord, yesterdayRecord, assignedShift, dayContext, recentRecords, pendingRegularizations] =
    await Promise.all([
      db.attendancePolicy.findFirst({ where: { isActive: true } }),
      db.attendanceRecord.findUnique({
        where: { employeeId_attendanceDateKey: { employeeId, attendanceDateKey: todayKey } },
        include: {
          shift: { select: { id: true, code: true, name: true, startTimeMinutes: true, endTimeMinutes: true } },
          checkInWorkLocation: { select: { id: true, name: true, code: true } },
          checkOutWorkLocation: { select: { id: true, name: true, code: true } },
        },
      }),
      db.attendanceRecord.findUnique({
        where: { employeeId_attendanceDateKey: { employeeId, attendanceDateKey: yesterdayKey } },
        include: {
          shift: { select: { id: true, code: true, name: true, startTimeMinutes: true, endTimeMinutes: true } },
        },
      }),
      resolveShiftForEmployeeDate(employee, todayKey, db),
      getDayLeaveAndWfhContext({ employee, dateKey: todayKey }, db),
      db.attendanceRecord.findMany({
        where: { employeeId },
        orderBy: { attendanceDateKey: 'desc' },
        take: 14,
        include: {
          shift: { select: { id: true, code: true, name: true } },
          checkInWorkLocation: { select: { id: true, name: true, code: true } },
        },
      }),
      db.attendanceRegularization.findMany({
        where: { employeeId, status: { in: ['PENDING_MANAGER', 'PENDING_HR'] } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

  const openOvernightRecord =
    yesterdayRecord &&
    yesterdayRecord.checkInAt &&
    !yesterdayRecord.checkOutAt &&
    yesterdayRecord.shiftEndMinutesSnapshot !== null &&
    yesterdayRecord.shiftStartMinutesSnapshot !== null &&
    yesterdayRecord.shiftEndMinutesSnapshot <= yesterdayRecord.shiftStartMinutesSnapshot
      ? yesterdayRecord
      : null;

  return {
    status: 200,
    dashboard: {
      employee,
      todayKey,
      policy,
      assignedShift,
      activeRecord: stripSensitiveGeoFields(openOvernightRecord || todayRecord || null),
      todayRecord: stripSensitiveGeoFields(todayRecord || null),
      dayContext,
      recentRecords: recentRecords.map((r) => stripSensitiveGeoFields(r)),
      pendingRegularizations,
    },
  };
}

export async function checkInEmployee(
  { employeeId, body = {}, ipAddress = null, now = new Date() },
  db = prisma
) {
  const employee = await db.employee.findUnique({
    where: { id: employeeId },
    select: SAFE_ATTENDANCE_EMPLOYEE_SELECT,
  });
  if (!employee || employee.status !== 'Active' || ['EXITED', 'ARCHIVED'].includes(employee.employmentStatus)) {
    return { error: 'Active employee account required.', status: 403 };
  }

  const policy = await db.attendancePolicy.findFirst({ where: { isActive: true } });
  if (!policy) {
    return { error: 'No active attendance policy is configured. Contact HR.', status: 400 };
  }

  const source = String(body?.source || 'WEB').trim().toUpperCase();
  if (!['WEB', 'MOBILE_WEB'].includes(source)) {
    return { error: 'Invalid attendance source.', status: 400 };
  }
  if (policy.allowedMethods?.length && !policy.allowedMethods.includes(source)) {
    return { error: `Attendance method ${source} is not permitted by policy.`, status: 403 };
  }
  if (policy.allowedMethods?.length && !policy.allowedMethods.includes(source)) {
    return { error: `Attendance method ${source} is not permitted by policy.`, status: 403 };
  }

  const todayKey = getCompanyTodayKey(now);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);

  // Check if yesterday has an unclosed overnight shift record
  const yesterdayRec = await db.attendanceRecord.findUnique({
    where: { employeeId_attendanceDateKey: { employeeId, attendanceDateKey: yesterdayKey } },
  });
  if (
    yesterdayRec &&
    yesterdayRec.checkInAt &&
    !yesterdayRec.checkOutAt &&
    yesterdayRec.shiftEndMinutesSnapshot !== null &&
    yesterdayRec.shiftStartMinutesSnapshot !== null &&
    yesterdayRec.shiftEndMinutesSnapshot <= yesterdayRec.shiftStartMinutesSnapshot
  ) {
    return {
      error: `You have an open overnight check-in from ${yesterdayKey}. Please check out first.`,
      status: 409,
    };
  }

  const existingToday = await db.attendanceRecord.findUnique({
    where: { employeeId_attendanceDateKey: { employeeId, attendanceDateKey: todayKey } },
  });
  if (existingToday && existingToday.checkInAt) {
    return { error: 'You have already checked in for today.', status: 409 };
  }

  const dayContext = await getDayLeaveAndWfhContext({ employee, dateKey: todayKey }, db);
  if (dayContext.approvedLeave && dayContext.approvedLeave.dayMode === 'FULL_DAY') {
    return {
      error: 'You have an approved full-day leave for today. Office check-in is blocked.',
      status: 409,
    };
  }
  if (dayContext.approvedWfh && dayContext.approvedWfh.dayMode === 'FULL_DAY') {
    return {
      error: 'You have approved full-day WFH for today. Office check-in is not required.',
      status: 409,
    };
  }

  const shift = await resolveShiftForEmployeeDate(employee, todayKey, db);
  const shiftSnapshot = shift
    ? {
        startTimeMinutes: shift.startTimeMinutes,
        endTimeMinutes: shift.endTimeMinutes,
        breakDurationMinutes: shift.breakDurationMinutes,
        graceMinutes: shift.graceMinutes,
      }
    : {
        startTimeMinutes: 540,
        endTimeMinutes: 1080,
        breakDurationMinutes: 60,
        graceMinutes: policy.lateGraceMinutes,
      };

  // Validate check-in window when a shift is assigned
  if (shift) {
    const { shiftStartUtc } = buildShiftWindowUtc(todayKey, shiftSnapshot);
    const earliestMs = shiftStartUtc.getTime() - policy.checkInWindowBeforeMinutes * 60000;
    const latestMs = shiftStartUtc.getTime() + policy.checkInWindowAfterMinutes * 60000;
    if (now.getTime() < earliestMs) {
      return {
        error: `Check-in is too early. Allowed up to ${policy.checkInWindowBeforeMinutes} minutes before shift start.`,
        status: 400,
      };
    }
    if (now.getTime() > latestMs) {
      return {
        error: `Check-in window has closed (${policy.checkInWindowAfterMinutes} minutes after shift start). Please submit a regularization request.`,
        status: 400,
      };
    }
  }

  const workLocations = await db.workLocation.findMany({ where: { isActive: true } });
  const geo = evaluateGeofence({
    locationInput: body?.location || body,
    workLocations,
    policy,
    employee,
  });
  if (!geo.ok) {
    return { error: geo.error, status: geo.status || 400, geoStatus: geo.geoStatus };
  }

  let selfieValidated = null;
  if (body?.selfieDataUrl) {
    const selfieRes = validateSelfieDataUrlOrBuffer(body.selfieDataUrl);
    if (!selfieRes.ok) {
      return { error: selfieRes.error, status: 400 };
    }
    selfieValidated = selfieRes;
  } else if (policy.requireSelfie) {
    return { error: 'Selfie evidence is required by the active attendance policy.', status: 400 };
  }

  let savedSelfie = null;
  if (selfieValidated) {
    savedSelfie = await savePrivateSelfie({
      employeeId,
      buffer: selfieValidated.buffer,
      ext: selfieValidated.ext,
      mimeType: selfieValidated.mimeType,
    });
  }

  const metrics = computeAttendanceMetrics({
    checkInAt: now,
    checkOutAt: null,
    attendanceDateKey: todayKey,
    shiftSnapshot,
    policy,
  });

  try {
    const record = await runTxWithRetry(db, async (tx) => {
      let selfieAsset = null;
      if (savedSelfie && selfieValidated) {
        const retentionDays = Number(policy.selfieRetentionDays || 30);
        const expiresAt = new Date(now.getTime() + retentionDays * 86400000);
        selfieAsset = await tx.fileAsset.create({
          data: {
            ownerEmployeeId: employeeId,
            module: 'attendance-selfie',
            storageProvider: savedSelfie.storageProvider || 'local-private',
            storageKey: savedSelfie.storageKey,
            fileUrl: null,
            originalName: `checkin-${todayKey}.${selfieValidated.ext}`,
            mimeType: selfieValidated.mimeType,
            sizeBytes: selfieValidated.sizeBytes,
            expiresAt,
          },
        });
      }

      const created = await tx.attendanceRecord.create({
        data: {
          employeeId,
          attendanceDateKey: todayKey,
          shiftId: shift?.id || null,
          shiftStartMinutesSnapshot: shiftSnapshot.startTimeMinutes,
          shiftEndMinutesSnapshot: shiftSnapshot.endTimeMinutes,
          shiftBreakMinutesSnapshot: shiftSnapshot.breakDurationMinutes,
          shiftGraceMinutesSnapshot: shiftSnapshot.graceMinutes,
          checkInAt: now,
          checkOutAt: null,
          checkInSource: source,
          checkInLatitude: geo.latitude,
          checkInLongitude: geo.longitude,
          checkInAccuracyMeters: geo.accuracyMeters,
          checkInDistanceMeters: geo.distanceMeters,
          checkInGeoStatus: geo.geoStatus,
          checkInWorkLocationId: geo.workLocation?.id || null,
          checkInSelfieFileId: selfieAsset?.id || null,
          status: 'INCOMPLETE',
          isLate: metrics.isLate,
          lateMinutes: metrics.lateMinutes,
          version: 0,
        },
        include: {
          shift: { select: { id: true, code: true, name: true } },
          checkInWorkLocation: { select: { id: true, name: true, code: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: employeeId,
          action: 'EMPLOYEE_ATTENDANCE_CHECK_IN',
          module: 'attendance',
          targetType: 'AttendanceRecord',
          targetId: created.id,
          metadata: {
            attendanceDateKey: todayKey,
            source,
            geoStatus: geo.geoStatus,
            workLocationId: geo.workLocation?.id || null,
            isLate: metrics.isLate,
            lateMinutes: metrics.lateMinutes,
            hasSelfie: Boolean(selfieAsset),
          },
          ipAddress,
        },
      });

      return created;
    });

    return { status: 201, record };
  } catch (err) {
    if (savedSelfie) {
      await deletePrivateSelfie({
        storageProvider: savedSelfie.storageProvider || 'local-private',
        storageKey: savedSelfie.storageKey,
      });
    }
    if (err.code === 'P2002') {
      return { error: 'Duplicate check-in detected for today.', status: 409 };
    }
    throw err;
  }
}

export async function checkOutEmployee(
  { employeeId, body = {}, ipAddress = null, now = new Date() },
  db = prisma
) {
  const employee = await db.employee.findUnique({
    where: { id: employeeId },
    select: SAFE_ATTENDANCE_EMPLOYEE_SELECT,
  });
  if (!employee || employee.status !== 'Active' || ['EXITED', 'ARCHIVED'].includes(employee.employmentStatus)) {
    return { error: 'Active employee account required.', status: 403 };
  }

  const policy = await db.attendancePolicy.findFirst({ where: { isActive: true } });
  if (!policy) {
    return { error: 'No active attendance policy is configured.', status: 400 };
  }

  const source = String(body?.source || 'WEB').trim().toUpperCase();
  if (!['WEB', 'MOBILE_WEB'].includes(source)) {
    return { error: 'Invalid attendance source.', status: 400 };
  }
  if (policy.allowedMethods?.length && !policy.allowedMethods.includes(source)) {
    return { error: `Attendance method ${source} is not permitted by policy.`, status: 403 };
  }

  const todayKey = getCompanyTodayKey(now);
  const yesterdayKey = addDaysToDateKey(todayKey, -1);

  const [todayRecord, yesterdayRecord] = await Promise.all([
    db.attendanceRecord.findUnique({
      where: { employeeId_attendanceDateKey: { employeeId, attendanceDateKey: todayKey } },
    }),
    db.attendanceRecord.findUnique({
      where: { employeeId_attendanceDateKey: { employeeId, attendanceDateKey: yesterdayKey } },
    }),
  ]);

  let targetRecord = null;
  if (todayRecord && todayRecord.checkInAt && !todayRecord.checkOutAt) {
    targetRecord = todayRecord;
  } else if (
    yesterdayRecord &&
    yesterdayRecord.checkInAt &&
    !yesterdayRecord.checkOutAt &&
    yesterdayRecord.shiftEndMinutesSnapshot !== null &&
    yesterdayRecord.shiftStartMinutesSnapshot !== null &&
    yesterdayRecord.shiftEndMinutesSnapshot <= yesterdayRecord.shiftStartMinutesSnapshot
  ) {
    targetRecord = yesterdayRecord;
  } else if (todayRecord && todayRecord.checkOutAt) {
    return { error: 'You have already checked out for today.', status: 409 };
  } else {
    return { error: 'No open check-in record found to check out from.', status: 400 };
  }

  if (now <= new Date(targetRecord.checkInAt)) {
    return { error: 'Check-out time must be after check-in time.', status: 400 };
  }

  const workLocations = await db.workLocation.findMany({ where: { isActive: true } });
  const geo = evaluateGeofence({
    locationInput: body?.location || body,
    workLocations,
    policy,
    employee,
  });
  if (!geo.ok) {
    return { error: geo.error, status: geo.status || 400, geoStatus: geo.geoStatus };
  }

  let selfieValidated = null;
  if (body?.selfieDataUrl) {
    const selfieRes = validateSelfieDataUrlOrBuffer(body.selfieDataUrl);
    if (!selfieRes.ok) {
      return { error: selfieRes.error, status: 400 };
    }
    selfieValidated = selfieRes;
  } else if (policy.requireSelfie) {
    return { error: 'Selfie evidence is required for check-out by policy.', status: 400 };
  }

  let savedSelfie = null;
  if (selfieValidated) {
    savedSelfie = await savePrivateSelfie({
      employeeId,
      buffer: selfieValidated.buffer,
      ext: selfieValidated.ext,
      mimeType: selfieValidated.mimeType,
    });
  }

  const shiftSnapshot = {
    startTimeMinutes: targetRecord.shiftStartMinutesSnapshot ?? 540,
    endTimeMinutes: targetRecord.shiftEndMinutesSnapshot ?? 1080,
    breakDurationMinutes: targetRecord.shiftBreakMinutesSnapshot ?? 60,
    graceMinutes: targetRecord.shiftGraceMinutesSnapshot ?? policy.lateGraceMinutes,
  };

  const metrics = computeAttendanceMetrics({
    checkInAt: targetRecord.checkInAt,
    checkOutAt: now,
    attendanceDateKey: targetRecord.attendanceDateKey,
    shiftSnapshot,
    policy,
  });

  try {
    const updated = await runTxWithRetry(db, async (tx) => {
      let selfieAsset = null;
      if (savedSelfie && selfieValidated) {
        const retentionDays = Number(policy.selfieRetentionDays || 30);
        const expiresAt = new Date(now.getTime() + retentionDays * 86400000);
        selfieAsset = await tx.fileAsset.create({
          data: {
            ownerEmployeeId: employeeId,
            module: 'attendance-selfie',
            storageProvider: savedSelfie.storageProvider || 'local-private',
            storageKey: savedSelfie.storageKey,
            fileUrl: null,
            originalName: `checkout-${targetRecord.attendanceDateKey}.${selfieValidated.ext}`,
            mimeType: selfieValidated.mimeType,
            sizeBytes: selfieValidated.sizeBytes,
            expiresAt,
          },
        });
      }

      const res = await tx.attendanceRecord.updateMany({
        where: {
          id: targetRecord.id,
          version: targetRecord.version,
          checkOutAt: null,
        },
        data: {
          checkOutAt: now,
          checkOutSource: source,
          checkOutLatitude: geo.latitude,
          checkOutLongitude: geo.longitude,
          checkOutAccuracyMeters: geo.accuracyMeters,
          checkOutDistanceMeters: geo.distanceMeters,
          checkOutGeoStatus: geo.geoStatus,
          checkOutWorkLocationId: geo.workLocation?.id || null,
          checkOutSelfieFileId: selfieAsset?.id || null,
          status: metrics.status,
          isLate: metrics.isLate,
          lateMinutes: metrics.lateMinutes,
          isEarlyDeparture: metrics.isEarlyDeparture,
          earlyDepartureMinutes: metrics.earlyDepartureMinutes,
          workedMinutes: metrics.workedMinutes,
          breakMinutes: metrics.breakMinutes,
          version: { increment: 1 },
        },
      });
      if (res.count === 0) {
        throw new Error('CONFLICT');
      }

      await tx.auditLog.create({
        data: {
          actorId: employeeId,
          action: 'EMPLOYEE_ATTENDANCE_CHECK_OUT',
          module: 'attendance',
          targetType: 'AttendanceRecord',
          targetId: targetRecord.id,
          metadata: {
            attendanceDateKey: targetRecord.attendanceDateKey,
            source,
            geoStatus: geo.geoStatus,
            workedMinutes: metrics.workedMinutes,
            status: metrics.status,
          },
          ipAddress,
        },
      });

      return tx.attendanceRecord.findUnique({
        where: { id: targetRecord.id },
        include: {
          shift: { select: { id: true, code: true, name: true } },
          checkInWorkLocation: { select: { id: true, name: true, code: true } },
          checkOutWorkLocation: { select: { id: true, name: true, code: true } },
        },
      });
    });

    return { status: 200, record: updated };
  } catch (err) {
    if (savedSelfie) {
      await deletePrivateSelfie({
        storageProvider: savedSelfie.storageProvider || 'local-private',
        storageKey: savedSelfie.storageKey,
      });
    }
    if (err.message === 'CONFLICT') {
      return { error: 'Concurrent check-out detected. Please refresh.', status: 409 };
    }
    throw err;
  }
}

export async function listEmployeeAttendance(
  { employeeId, startDateKey = null, endDateKey = null, page = 1, pageSize = 20 },
  db = prisma
) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(100, Math.max(1, Number(pageSize) || 20));
  const where = { employeeId };
  if (startDateKey || endDateKey) {
    where.attendanceDateKey = {};
    if (startDateKey && isValidDateKey(startDateKey)) where.attendanceDateKey.gte = startDateKey;
    if (endDateKey && isValidDateKey(endDateKey)) where.attendanceDateKey.lte = endDateKey;
  }

  const [total, records] = await Promise.all([
    db.attendanceRecord.count({ where }),
    db.attendanceRecord.findMany({
      where,
      orderBy: { attendanceDateKey: 'desc' },
      skip: (safePage - 1) * safeSize,
      take: safeSize,
      include: {
        shift: { select: { id: true, code: true, name: true } },
        checkInWorkLocation: { select: { id: true, name: true, code: true } },
        checkOutWorkLocation: { select: { id: true, name: true, code: true } },
      },
    }),
  ]);

  return {
    records: records.map((r) => stripSensitiveGeoFields(r)),
    pagination: {
      page: safePage,
      pageSize: safeSize,
      totalItems: total,
      totalPages: Math.max(1, Math.ceil(total / safeSize)),
    },
  };
}

export async function getAttendanceRecordDetail({ recordId, viewer }, db = prisma) {
  if (!isValidObjectId(recordId)) {
    return { error: 'Invalid attendance record id.', status: 400 };
  }
  const record = await db.attendanceRecord.findUnique({
    where: { id: recordId },
    include: {
      employee: { select: SAFE_ATTENDANCE_EMPLOYEE_SELECT },
      shift: { select: { id: true, code: true, name: true, startTimeMinutes: true, endTimeMinutes: true } },
      checkInWorkLocation: { select: { id: true, name: true, code: true } },
      checkOutWorkLocation: { select: { id: true, name: true, code: true } },
      corrections: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!record) return { error: 'Attendance record not found.', status: 404 };

  const isHrOrSuper = viewer.role === 'HR_ADMIN' || viewer.role === 'SUPER_ADMIN';
  const isOwner = record.employeeId === viewer.id;
  const isManagerOfEmployee =
    viewer.role === 'MANAGER' && record.employee?.managerId === viewer.id;

  if (!isHrOrSuper && !isOwner && !isManagerOfEmployee) {
    return { error: 'You are not authorized to view this attendance record.', status: 403 };
  }

  return {
    status: 200,
    record: stripSensitiveGeoFields(record, { includeRawCoordinates: isHrOrSuper }),
  };
}

export async function listTeamAttendance(
  { managerId, dateKey = null, startDateKey = null, endDateKey = null, page = 1, pageSize = 25 },
  db = prisma
) {
  const teamMembers = await db.employee.findMany({
    where: { managerId, status: 'Active' },
    select: SAFE_ATTENDANCE_EMPLOYEE_SELECT,
    orderBy: { name: 'asc' },
  });
  const memberIds = teamMembers.map((m) => m.id);
  if (memberIds.length === 0) {
    return {
      teamMembers: [],
      records: [],
      summary: { totalTeam: 0, present: 0, late: 0, incomplete: 0 },
      pagination: { page: 1, pageSize, totalItems: 0, totalPages: 1 },
    };
  }

  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(100, Math.max(1, Number(pageSize) || 25));
  const where = { employeeId: { in: memberIds } };
  if (dateKey && isValidDateKey(dateKey)) {
    where.attendanceDateKey = dateKey;
  } else if (startDateKey || endDateKey) {
    where.attendanceDateKey = {};
    if (startDateKey && isValidDateKey(startDateKey)) where.attendanceDateKey.gte = startDateKey;
    if (endDateKey && isValidDateKey(endDateKey)) where.attendanceDateKey.lte = endDateKey;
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
      },
    }),
  ]);

  return {
    teamMembers,
    records: records.map((r) => stripSensitiveGeoFields(r)),
    summary: {
      totalTeam: teamMembers.length,
      present: records.filter((r) => r.status === 'PRESENT').length,
      late: records.filter((r) => r.isLate || r.status === 'LATE').length,
      incomplete: records.filter((r) => r.status === 'INCOMPLETE').length,
    },
    pagination: {
      page: safePage,
      pageSize: safeSize,
      totalItems: total,
      totalPages: Math.max(1, Math.ceil(total / safeSize)),
    },
  };
}

export async function submitRegularizationRequest(
  { employeeId, body, ipAddress = null, now = new Date() },
  db = prisma,
  notify = createNotification
) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }

  const employee = await db.employee.findUnique({
    where: { id: employeeId },
    select: SAFE_ATTENDANCE_EMPLOYEE_SELECT,
  });
  if (!employee || employee.status !== 'Active' || ['EXITED', 'ARCHIVED'].includes(employee.employmentStatus)) {
    return { error: 'Active employee account required.', status: 403 };
  }

  const attendanceDateKey = String(body.attendanceDateKey || '').trim();
  if (!isValidDateKey(attendanceDateKey)) {
    return { error: 'attendanceDateKey must be a valid YYYY-MM-DD date.', status: 400 };
  }

  const todayKey = getCompanyTodayKey(now);
  if (attendanceDateKey > todayKey) {
    return { error: 'Cannot submit attendance regularization for a future date.', status: 400 };
  }

  const policy = await db.attendancePolicy.findFirst({ where: { isActive: true } });
  const maxWindowDays = Number(policy?.regularizationWindowDays ?? 15);
  if (daysBetweenDateKeys(attendanceDateKey, todayKey) > maxWindowDays) {
    return {
      error: `Regularization window expired (${maxWindowDays} days limit).`,
      status: 400,
    };
  }

  const VALID_TYPES = new Set([
    'MISSED_CHECK_IN',
    'MISSED_CHECK_OUT',
    'INCORRECT_TIMESTAMP',
    'LOCATION_EXCEPTION',
    'OTHER',
  ]);
  const type = String(body.type || '').trim().toUpperCase();
  if (!VALID_TYPES.has(type)) {
    return { error: 'Invalid regularization type.', status: 400 };
  }

  const reason = String(body.reason || '').trim();
  if (reason.length < 5 || reason.length > 400) {
    return { error: 'Reason is required (5-400 characters).', status: 400 };
  }

  const requestedCheckInAt = body.requestedCheckInAt ? new Date(body.requestedCheckInAt) : null;
  const requestedCheckOutAt = body.requestedCheckOutAt ? new Date(body.requestedCheckOutAt) : null;
  if (requestedCheckInAt && Number.isNaN(requestedCheckInAt.getTime())) {
    return { error: 'Invalid requestedCheckInAt timestamp.', status: 400 };
  }
  if (requestedCheckOutAt && Number.isNaN(requestedCheckOutAt.getTime())) {
    return { error: 'Invalid requestedCheckOutAt timestamp.', status: 400 };
  }
  if (requestedCheckInAt && requestedCheckOutAt && requestedCheckOutAt <= requestedCheckInAt) {
    return { error: 'requestedCheckOutAt must be after requestedCheckInAt.', status: 400 };
  }
  if (!requestedCheckInAt && !requestedCheckOutAt && type !== 'LOCATION_EXCEPTION') {
    return { error: 'Requested check-in or check-out timestamp is required.', status: 400 };
  }

  const dayContext = await getDayLeaveAndWfhContext({ employee, dateKey: attendanceDateKey }, db);
  if (dayContext.approvedLeave && dayContext.approvedLeave.dayMode === 'FULL_DAY') {
    return {
      error: 'Cannot regularize attendance on an approved full-day leave date.',
      status: 409,
    };
  }

  const duplicatePending = await db.attendanceRegularization.findFirst({
    where: {
      employeeId,
      attendanceDateKey,
      status: { in: ['PENDING_MANAGER', 'PENDING_HR'] },
    },
  });
  if (duplicatePending) {
    return {
      error: 'A pending regularization request already exists for this date.',
      status: 409,
    };
  }

  const existingRecord = await db.attendanceRecord.findUnique({
    where: { employeeId_attendanceDateKey: { employeeId, attendanceDateKey } },
  });

  let assignedManagerId = null;
  let initialStatus = 'PENDING_HR';
  if (employee.managerId) {
    const mgr = await db.employee.findUnique({
      where: { id: employee.managerId },
      select: { id: true, status: true },
    });
    if (mgr && mgr.status === 'Active') {
      assignedManagerId = mgr.id;
      initialStatus = 'PENDING_MANAGER';
    }
  }

  const regularization = await runTxWithRetry(db, async (tx) => {
    const created = await tx.attendanceRegularization.create({
      data: {
        employeeId,
        attendanceRecordId: existingRecord?.id || null,
        attendanceDateKey,
        type,
        requestedCheckInAt,
        requestedCheckOutAt,
        reason,
        status: initialStatus,
        assignedManagerId,
        version: 0,
      },
    });

    await tx.workflowHistory.create({
      data: {
        entityType: 'ATTENDANCE_REGULARIZATION',
        entityId: created.id,
        actorId: employeeId,
        actorRole: employee.role === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE',
        action: 'SUBMITTED',
        fromStatus: null,
        toStatus: initialStatus,
        assignedToId: assignedManagerId,
        comment: reason,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: employeeId,
        action: 'EMPLOYEE_ATTENDANCE_REGULARIZATION_SUBMITTED',
        module: 'attendance',
        targetType: 'AttendanceRegularization',
        targetId: created.id,
        metadata: { attendanceDateKey, type, initialStatus, assignedManagerId },
        ipAddress,
      },
    });

    return created;
  });

  if (assignedManagerId) {
    await notifySafe(notify, {
      employeeId: assignedManagerId,
      title: 'Attendance Regularization Pending',
      message: `${employee.name} submitted a regularization request for ${attendanceDateKey}.`,
      type: 'info',
      link: `/employee/attendance/regularization/${regularization.id}`,
    });
  }

  return { status: 201, regularization };
}

export async function withdrawRegularizationRequest(
  { regularizationId, employeeId, ipAddress = null },
  db = prisma
) {
  if (!isValidObjectId(regularizationId)) {
    return { error: 'Invalid regularization id.', status: 400 };
  }
  const existing = await db.attendanceRegularization.findUnique({
    where: { id: regularizationId },
  });
  if (!existing) return { error: 'Regularization request not found.', status: 404 };
  if (existing.employeeId !== employeeId) {
    return { error: 'You can only withdraw your own regularization request.', status: 403 };
  }
  if (!['PENDING_MANAGER', 'PENDING_HR'].includes(existing.status)) {
    return { error: 'Only pending regularization requests can be withdrawn.', status: 409 };
  }

  const updated = await runTxWithRetry(db, async (tx) => {
    const res = await tx.attendanceRegularization.updateMany({
      where: { id: existing.id, version: existing.version, status: existing.status },
      data: { status: 'WITHDRAWN', version: { increment: 1 } },
    });
    if (res.count === 0) throw new Error('CONFLICT');

    await tx.workflowHistory.create({
      data: {
        entityType: 'ATTENDANCE_REGULARIZATION',
        entityId: existing.id,
        actorId: employeeId,
        actorRole: 'EMPLOYEE',
        action: 'WITHDRAWN',
        fromStatus: existing.status,
        toStatus: 'WITHDRAWN',
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: employeeId,
        action: 'EMPLOYEE_ATTENDANCE_REGULARIZATION_WITHDRAWN',
        module: 'attendance',
        targetType: 'AttendanceRegularization',
        targetId: existing.id,
        metadata: { attendanceDateKey: existing.attendanceDateKey },
        ipAddress,
      },
    });

    return tx.attendanceRegularization.findUnique({ where: { id: existing.id } });
  });

  return { status: 200, regularization: updated };
}

export async function decideRegularizationRequest(
  { regularizationId, actorId, actorRole, action, comment = null, ipAddress = null, now = new Date() },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(regularizationId)) {
    return { error: 'Invalid regularization id.', status: 400 };
  }
  const decision = String(action || '').trim().toUpperCase();
  if (decision !== 'APPROVE' && decision !== 'REJECT') {
    return { error: 'action must be APPROVE or REJECT.', status: 400 };
  }
  const cleanComment = comment ? String(comment).trim() : null;
  if (decision === 'REJECT' && (!cleanComment || cleanComment.length < 3)) {
    return { error: 'A rejection comment (at least 3 characters) is required.', status: 400 };
  }

  const existing = await db.attendanceRegularization.findUnique({
    where: { id: regularizationId },
    include: { employee: { select: SAFE_ATTENDANCE_EMPLOYEE_SELECT } },
  });
  if (!existing) return { error: 'Regularization request not found.', status: 404 };

  if (existing.employeeId === actorId) {
    return { error: 'Self-approval of regularization requests is prohibited.', status: 403 };
  }

  const isHrOrSuper = actorRole === 'HR_ADMIN' || actorRole === 'SUPER_ADMIN';
  const isAssignedManager =
    actorRole === 'MANAGER' && existing.assignedManagerId === actorId;
  if (!isHrOrSuper && !isAssignedManager) {
    return { error: 'You are not authorized to decide this regularization request.', status: 403 };
  }
  if (!['PENDING_MANAGER', 'PENDING_HR'].includes(existing.status)) {
    return { error: `Regularization request is already ${existing.status}.`, status: 409 };
  }
  if (existing.status === 'PENDING_HR' && !isHrOrSuper) {
    return { error: 'Only HR_ADMIN or SUPER_ADMIN can decide PENDING_HR requests.', status: 403 };
  }

  if (decision === 'APPROVE') {
    const dayCtx = await getDayLeaveAndWfhContext(
      { employee: existing.employee, dateKey: existing.attendanceDateKey },
      db
    );
    if (dayCtx.approvedLeave && dayCtx.approvedLeave.dayMode === 'FULL_DAY') {
      return {
        error: 'Cannot approve regularization on an approved full-day leave date.',
        status: 409,
      };
    }
  }

  const nextRegStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
  const policy = await db.attendancePolicy.findFirst({ where: { isActive: true } });

  try {
    const updated = await runTxWithRetry(db, async (tx) => {
      const claim = await tx.attendanceRegularization.updateMany({
        where: {
          id: existing.id,
          version: existing.version,
          status: existing.status,
        },
        data: {
          status: nextRegStatus,
          decidedById: actorId,
          decisionComment: cleanComment,
          decidedAt: now,
          version: { increment: 1 },
        },
      });
      if (claim.count === 0) throw new Error('CONFLICT');

      if (decision === 'APPROVE') {
        let record = await tx.attendanceRecord.findUnique({
          where: {
            employeeId_attendanceDateKey: {
              employeeId: existing.employeeId,
              attendanceDateKey: existing.attendanceDateKey,
            },
          },
        });

        const shift = await resolveShiftForEmployeeDate(existing.employee, existing.attendanceDateKey, tx);
        const shiftSnapshot = {
          startTimeMinutes: record?.shiftStartMinutesSnapshot ?? shift?.startTimeMinutes ?? 540,
          endTimeMinutes: record?.shiftEndMinutesSnapshot ?? shift?.endTimeMinutes ?? 1080,
          breakDurationMinutes: record?.shiftBreakMinutesSnapshot ?? shift?.breakDurationMinutes ?? 60,
          graceMinutes:
            record?.shiftGraceMinutesSnapshot ?? shift?.graceMinutes ?? policy?.lateGraceMinutes ?? 15,
        };

        const afterCheckInAt = existing.requestedCheckInAt || record?.checkInAt || null;
        const afterCheckOutAt = existing.requestedCheckOutAt || record?.checkOutAt || null;

        const metrics = computeAttendanceMetrics({
          checkInAt: afterCheckInAt,
          checkOutAt: afterCheckOutAt,
          attendanceDateKey: existing.attendanceDateKey,
          shiftSnapshot,
          policy,
        });

        if (!record) {
          record = await tx.attendanceRecord.create({
            data: {
              employeeId: existing.employeeId,
              attendanceDateKey: existing.attendanceDateKey,
              shiftId: shift?.id || null,
              shiftStartMinutesSnapshot: shiftSnapshot.startTimeMinutes,
              shiftEndMinutesSnapshot: shiftSnapshot.endTimeMinutes,
              shiftBreakMinutesSnapshot: shiftSnapshot.breakDurationMinutes,
              shiftGraceMinutesSnapshot: shiftSnapshot.graceMinutes,
              checkInAt: afterCheckInAt,
              checkOutAt: afterCheckOutAt,
              checkInSource: 'REGULARIZATION',
              checkOutSource: afterCheckOutAt ? 'REGULARIZATION' : null,
              status: metrics.status,
              isLate: metrics.isLate,
              lateMinutes: metrics.lateMinutes,
              isEarlyDeparture: metrics.isEarlyDeparture,
              earlyDepartureMinutes: metrics.earlyDepartureMinutes,
              workedMinutes: metrics.workedMinutes,
              breakMinutes: metrics.breakMinutes,
              isRegularized: true,
              lastCorrectedById: actorId,
              lastCorrectionReason: existing.reason,
              version: 0,
            },
          });

          await tx.attendanceCorrectionHistory.create({
            data: {
              attendanceRecordId: record.id,
              regularizationId: existing.id,
              actorId,
              actorRole,
              source: 'REGULARIZATION',
              beforeCheckInAt: null,
              beforeCheckOutAt: null,
              beforeStatus: null,
              afterCheckInAt,
              afterCheckOutAt,
              afterStatus: metrics.status,
              reason: existing.reason,
            },
          });
        } else {
          const recUpd = await tx.attendanceRecord.updateMany({
            where: { id: record.id, version: record.version },
            data: {
              checkInAt: afterCheckInAt,
              checkOutAt: afterCheckOutAt,
              status: metrics.status,
              isLate: metrics.isLate,
              lateMinutes: metrics.lateMinutes,
              isEarlyDeparture: metrics.isEarlyDeparture,
              earlyDepartureMinutes: metrics.earlyDepartureMinutes,
              workedMinutes: metrics.workedMinutes,
              breakMinutes: metrics.breakMinutes,
              isRegularized: true,
              originalCheckInAt: record.originalCheckInAt ?? record.checkInAt,
              originalCheckOutAt: record.originalCheckOutAt ?? record.checkOutAt,
              originalStatus: record.originalStatus ?? record.status,
              lastCorrectedById: actorId,
              lastCorrectionReason: existing.reason,
              version: { increment: 1 },
            },
          });
          if (recUpd.count === 0) throw new Error('CONFLICT');

          await tx.attendanceCorrectionHistory.create({
            data: {
              attendanceRecordId: record.id,
              regularizationId: existing.id,
              actorId,
              actorRole,
              source: 'REGULARIZATION',
              beforeCheckInAt: record.checkInAt,
              beforeCheckOutAt: record.checkOutAt,
              beforeStatus: record.status,
              afterCheckInAt,
              afterCheckOutAt,
              afterStatus: metrics.status,
              reason: existing.reason,
            },
          });
        }

        await tx.attendanceRegularization.update({
          where: { id: existing.id },
          data: { attendanceRecordId: record.id },
        });
      }

      await tx.workflowHistory.create({
        data: {
          entityType: 'ATTENDANCE_REGULARIZATION',
          entityId: existing.id,
          actorId,
          actorRole: isHrOrSuper ? actorRole : 'MANAGER',
          action: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          fromStatus: existing.status,
          toStatus: nextRegStatus,
          comment: cleanComment,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action:
            decision === 'APPROVE'
              ? 'ATTENDANCE_REGULARIZATION_APPROVED'
              : 'ATTENDANCE_REGULARIZATION_REJECTED',
          module: 'attendance',
          targetType: 'AttendanceRegularization',
          targetId: existing.id,
          metadata: {
            employeeId: existing.employeeId,
            attendanceDateKey: existing.attendanceDateKey,
            decision: nextRegStatus,
          },
          ipAddress,
        },
      });

      return tx.attendanceRegularization.findUnique({ where: { id: existing.id } });
    });

    await notifySafe(notify, {
      employeeId: existing.employeeId,
      title: `Attendance Regularization ${nextRegStatus}`,
      message: `Your regularization request for ${existing.attendanceDateKey} was ${nextRegStatus.toLowerCase()}.`,
      type: decision === 'APPROVE' ? 'success' : 'warning',
      link: `/employee/attendance/regularization/${existing.id}`,
    });

    return { status: 200, regularization: updated };
  } catch (err) {
    if (err.message === 'CONFLICT') {
      return { error: 'Concurrent modification detected. Please refresh.', status: 409 };
    }
    throw err;
  }
}

export async function listRegularizations({ viewer, scope = 'self', status = null }, db = prisma) {
  const where = {};
  if (status) where.status = status;

  if (scope === 'self') {
    where.employeeId = viewer.id;
  } else if (scope === 'team') {
    if (viewer.role !== 'MANAGER' && viewer.role !== 'HR_ADMIN' && viewer.role !== 'SUPER_ADMIN') {
      return { error: 'Forbidden', status: 403 };
    }
    if (viewer.role === 'MANAGER') {
      where.assignedManagerId = viewer.id;
    }
  } else if (scope === 'admin') {
    if (viewer.role !== 'HR_ADMIN' && viewer.role !== 'SUPER_ADMIN') {
      return { error: 'Forbidden', status: 403 };
    }
  }

  const items = await db.attendanceRegularization.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: {
      employee: { select: SAFE_ATTENDANCE_EMPLOYEE_SELECT },
      assignedManager: { select: { id: true, name: true, employeeId: true } },
      decidedBy: { select: { id: true, name: true, employeeId: true } },
    },
  });

  return { status: 200, regularizations: items };
}

export async function getRegularizationDetail({ regularizationId, viewer }, db = prisma) {
  if (!isValidObjectId(regularizationId)) {
    return { error: 'Invalid regularization id.', status: 400 };
  }

  const reg = await db.attendanceRegularization.findUnique({
    where: { id: regularizationId },
    include: {
      employee: { select: SAFE_ATTENDANCE_EMPLOYEE_SELECT },
      assignedManager: { select: { id: true, name: true, employeeId: true } },
      decidedBy: { select: { id: true, name: true, employeeId: true } },
      attendanceRecord: {
        include: {
          corrections: { orderBy: { createdAt: 'desc' } },
        },
      },
    },
  });
  if (!reg) return { error: 'Regularization request not found.', status: 404 };

  const isHrOrSuper = viewer.role === 'HR_ADMIN' || viewer.role === 'SUPER_ADMIN';
  const isOwner = reg.employeeId === viewer.id;
  const isAssignedMgr = viewer.role === 'MANAGER' && reg.assignedManagerId === viewer.id;
  if (!isHrOrSuper && !isOwner && !isAssignedMgr) {
    return { error: 'You are not authorized to view this regularization request.', status: 403 };
  }

  const history = await db.workflowHistory.findMany({
    where: { entityType: 'ATTENDANCE_REGULARIZATION', entityId: reg.id },
    orderBy: { createdAt: 'asc' },
  });

  return { status: 200, regularization: reg, history };
}
