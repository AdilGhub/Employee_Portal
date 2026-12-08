import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { isValidObjectId } from './security.js';
import {
  addDaysToDateKey,
  getCompanyTodayKey,
  isValidDateKey,
  parseDateKeyToUtcDate,
} from './leaveDates.js';
import {
  evaluateLeaveEligibility,
  SAFE_ELIGIBILITY_EMPLOYEE_SELECT,
} from './leaveTypeService.js';
import { BalanceConflictError, BalanceValidationError } from './leaveBalanceService.js';

export const COMP_OFF_REQUESTED_DAYS = [0.5, 1];
export const COMP_OFF_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];

export const SAFE_COMP_OFF_REQUEST_INCLUDE = {
  employee: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
  assignedManager: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
  decidedBy: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
  credit: {
    select: {
      id: true,
      earnedDateKey: true,
      expiresAtKey: true,
      daysTotal: true,
      daysAvailable: true,
      daysPending: true,
      daysUsed: true,
      daysExpired: true,
      status: true,
    },
  },
};

export class CompOffConflictError extends Error {
  constructor(message = 'Comp-Off record was modified concurrently. Please refresh and retry.') {
    super(message);
    this.name = 'CompOffConflictError';
    this.status = 409;
  }
}

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Post-commit Comp-Off notification failed:', err?.message || err);
  }
}

export function isValidCompOffStatus(status) {
  return typeof status === 'string' && COMP_OFF_STATUSES.includes(status);
}

export function validateCompOffSubmitPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const workDateKey = String(body.workDateKey || '').trim();
  if (!isValidDateKey(workDateKey)) {
    return { error: 'workDateKey must be a valid YYYY-MM-DD date.' };
  }

  const requestedDays = Number(body.requestedDays);
  if (typeof body.requestedDays !== 'number' || !COMP_OFF_REQUESTED_DAYS.includes(requestedDays)) {
    return { error: 'requestedDays must be 0.5 or 1.' };
  }

  const reason = String(body.reason || '').trim();
  if (reason.length < 3 || reason.length > 500) {
    return { error: 'Reason is required (3-500 characters).' };
  }

  const attachmentAssetId =
    body.attachmentAssetId === undefined ||
    body.attachmentAssetId === null ||
    body.attachmentAssetId === ''
      ? null
      : String(body.attachmentAssetId).trim();
  if (attachmentAssetId && !isValidObjectId(attachmentAssetId)) {
    return { error: 'Invalid attachmentAssetId.' };
  }

  return {
    data: {
      workDateKey,
      requestedDays,
      reason,
      attachmentAssetId,
    },
  };
}

export function resolveCompOffExpiryDays(compOffLeaveType) {
  if (!compOffLeaveType) {
    return {
      ok: false,
      error: 'No active Comp-Off leave type policy is configured. Please contact HR.',
    };
  }
  const days = compOffLeaveType.compOffExpiryDays;
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1) {
    return {
      ok: false,
      error: 'Comp-Off expiry duration (compOffExpiryDays) must be configured as a positive whole number.',
    };
  }
  return { ok: true, days };
}

async function checkWorkDateEligibleForCompOff(tx, { employee, workDateKey }) {
  const locationFilters = employee.workLocation ? ['ALL', employee.workLocation] : ['ALL'];

  const [schedules, holidays] = await Promise.all([
    tx.workSchedulePolicy.findMany({
      where: { isActive: true, location: { in: locationFilters } },
    }),
    tx.holiday.findMany({
      where: {
        dateKey: workDateKey,
        location: { in: locationFilters },
        isOptional: false,
      },
      select: { id: true, name: true },
    }),
  ]);

  const specific = employee.workLocation
    ? schedules.find((s) => s.location === employee.workLocation)
    : null;
  const fallbackAll = schedules.find((s) => s.location === 'ALL');
  const activeSchedule = specific || fallbackAll;

  if (!activeSchedule) {
    return {
      ok: false,
      status: 400,
      error: 'No active work schedule policy is configured for your location. Please contact HR.',
    };
  }

  const utcDay = parseDateKeyToUtcDate(workDateKey).getUTCDay();
  const isWeekend = activeSchedule.weekendDays.includes(utcDay);
  const isHoliday = holidays.length > 0;

  if (!isWeekend && !isHoliday) {
    return {
      ok: false,
      status: 400,
      error: 'Comp-Off can only be claimed for extra work on a configured weekend or mandatory holiday.',
    };
  }

  return { ok: true };
}

async function verifyCompOffAttendance(tx, { employeeId, workDateKey, compOffLeaveType }) {
  const requireAttendance = Boolean(compOffLeaveType?.compOffRequireAttendance);
  const minMinutes =
    typeof compOffLeaveType?.compOffMinWorkMinutes === 'number' &&
    compOffLeaveType.compOffMinWorkMinutes > 0
      ? compOffLeaveType.compOffMinWorkMinutes
      : null;

  const record = tx.attendanceRecord?.findUnique
    ? await tx.attendanceRecord.findUnique({
        where: {
          employeeId_attendanceDateKey: {
            employeeId,
            attendanceDateKey: workDateKey,
          },
        },
        select: {
          id: true,
          status: true,
          checkInAt: true,
          checkOutAt: true,
          workedMinutes: true,
        },
      })
    : null;

  const hasCompletePunch = Boolean(
    record &&
      record.checkInAt &&
      record.checkOutAt &&
      !['INCOMPLETE', 'ABSENT'].includes(record.status)
  );
  const workedMinutesSnapshot = record?.workedMinutes ?? null;

  if (!requireAttendance) {
    return {
      ok: true,
      attendanceVerified: hasCompletePunch,
      workedMinutesSnapshot,
    };
  }

  if (!record) {
    return {
      ok: false,
      status: 400,
      error: `No attendance record found for ${workDateKey}. Comp-Off requires recorded attendance or an HR manual exception.`,
    };
  }

  if (!hasCompletePunch) {
    return {
      ok: false,
      status: 400,
      error: `Attendance record for ${workDateKey} is incomplete or absent. Complete check-in/check-out or request an HR manual exception.`,
    };
  }

  if (minMinutes !== null && (workedMinutesSnapshot ?? 0) < minMinutes) {
    return {
      ok: false,
      status: 400,
      error: `Recorded work duration (${workedMinutesSnapshot ?? 0} mins) is below the required minimum (${minMinutes} mins) for Comp-Off.`,
    };
  }

  return {
    ok: true,
    attendanceVerified: true,
    workedMinutesSnapshot,
  };
}

export async function expireElapsedCompOffCredits(
  { employeeId = null, todayKey = getCompanyTodayKey() } = {},
  db = prisma
) {
  const where = {
    status: 'ACTIVE',
    expiresAtKey: { lt: todayKey },
    daysAvailable: { gt: 0 },
    ...(employeeId ? { employeeId } : {}),
  };

  const candidates = await db.compOffCredit.findMany({ where });
  let expiredCount = 0;

  for (const credit of candidates) {
    const nextStatus = credit.daysPending === 0 ? 'EXPIRED' : 'ACTIVE';
    const updated = await db.compOffCredit.updateMany({
      where: {
        id: credit.id,
        version: credit.version,
        daysAvailable: credit.daysAvailable,
      },
      data: {
        daysExpired: { increment: credit.daysAvailable },
        daysAvailable: 0,
        status: nextStatus,
        version: { increment: 1 },
      },
    });
    if (updated.count === 1) {
      expiredCount += 1;
    }
  }

  return expiredCount;
}

export async function submitCompOffRequest(
  {
    actorId,
    body,
    ipAddress = null,
    todayKey = getCompanyTodayKey(),
  },
  db = prisma,
  notify = createNotification
) {
  const validated = validateCompOffSubmitPayload(body);
  if (validated.error) {
    return { error: validated.error, status: 400 };
  }

  const data = validated.data;
  if (data.workDateKey > todayKey) {
    return { error: 'Comp-Off workDateKey cannot be in the future.', status: 400 };
  }

  try {
    const txResult = await db.$transaction(async (tx) => {
      const [employee, compOffLeaveType] = await Promise.all([
        tx.employee.findUnique({
          where: { id: actorId },
          select: {
            id: true,
            employeeId: true,
            name: true,
            role: true,
            status: true,
            employmentType: true,
            joiningDate: true,
            workLocation: true,
            managerId: true,
          },
        }),
        tx.leaveType.findFirst({
          where: { usesCreditLedger: true, isActive: true },
        }),
      ]);

      if (!employee || employee.status !== 'Active') {
        return { error: 'Active employee account is required.', status: 403 };
      }

      const expiryCheck = resolveCompOffExpiryDays(compOffLeaveType);
      if (!expiryCheck.ok) {
        return { error: expiryCheck.error, status: 400 };
      }

      let hasHrEligibility = false;
      if (compOffLeaveType.eligibilityMode === 'HR_ASSIGNED') {
        const assign = await tx.employeeLeaveEligibility.findUnique({
          where: {
            employeeId_leaveTypeId: {
              employeeId: employee.id,
              leaveTypeId: compOffLeaveType.id,
            },
          },
          select: { id: true },
        });
        hasHrEligibility = Boolean(assign);
      }

      const elig = evaluateLeaveEligibility(employee, compOffLeaveType, {
        todayKey,
        hasHrEligibility,
      });
      if (!elig.eligible) {
        return { error: elig.reason || 'You are not eligible for Comp-Off.', status: 403 };
      }

      const workCheck = await checkWorkDateEligibleForCompOff(tx, {
        employee,
        workDateKey: data.workDateKey,
      });
      if (!workCheck.ok) {
        return { error: workCheck.error, status: workCheck.status };
      }

      const attendanceCheck = await verifyCompOffAttendance(tx, {
        employeeId: employee.id,
        workDateKey: data.workDateKey,
        compOffLeaveType,
      });
      if (!attendanceCheck.ok) {
        return { error: attendanceCheck.error, status: attendanceCheck.status };
      }

      if (data.attachmentAssetId) {
        const asset = await tx.fileAsset.findUnique({
          where: { id: data.attachmentAssetId },
          select: { id: true, ownerEmployeeId: true },
        });
        if (!asset || asset.ownerEmployeeId !== employee.id) {
          return { error: 'Invalid supporting document attachment.', status: 400 };
        }
      }

      let assignedManagerId = null;
      if (employee.managerId && employee.managerId !== employee.id) {
        const manager = await tx.employee.findUnique({
          where: { id: employee.managerId },
          select: { id: true, status: true },
        });
        if (manager && manager.status === 'Active') {
          assignedManagerId = manager.id;
        }
      }

      const created = await tx.compOffRequest.create({
        data: {
          employeeId: employee.id,
          workDateKey: data.workDateKey,
          requestedDays: data.requestedDays,
          reason: data.reason,
          attachmentAssetId: data.attachmentAssetId,
          status: 'PENDING',
          assignedManagerId,
          attendanceVerified: attendanceCheck.attendanceVerified,
          workedMinutesSnapshot: attendanceCheck.workedMinutesSnapshot,
          version: 0,
        },
      });

      await tx.compOffActiveLock.create({
        data: {
          employeeId: employee.id,
          workDateKey: data.workDateKey,
          compOffRequestId: created.id,
        },
      });

      const actorRole = employee.role === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE';
      await tx.workflowHistory.create({
        data: {
          entityType: 'COMPOFF_REQUEST',
          entityId: created.id,
          actorId: employee.id,
          actorRole,
          action: 'SUBMITTED',
          fromStatus: null,
          toStatus: 'PENDING',
          assignedToId: assignedManagerId,
          comment: data.reason,
        },
      });

      if (!assignedManagerId) {
        await tx.workflowHistory.create({
          data: {
            entityType: 'COMPOFF_REQUEST',
            entityId: created.id,
            actorId: null,
            actorRole: 'SYSTEM',
            action: 'ESCALATED_TO_HR',
            fromStatus: 'PENDING',
            toStatus: 'PENDING',
            comment: 'No active manager assigned; routed to HR review.',
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: employee.id,
          action: 'COMP_OFF_REQUEST_SUBMITTED',
          module: 'leave',
          targetType: 'CompOffRequest',
          targetId: created.id,
          metadata: {
            workDateKey: data.workDateKey,
            requestedDays: data.requestedDays,
            assignedManagerId,
          },
          ipAddress,
        },
      });

      const fullRequest = await tx.compOffRequest.findUnique({
        where: { id: created.id },
        include: SAFE_COMP_OFF_REQUEST_INCLUDE,
      });

      return {
        status: 201,
        compOffRequest: fullRequest,
        notifyManagerId: assignedManagerId,
        employeeName: employee.name,
      };
    });

    if (txResult.error) return txResult;

    if (txResult.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txResult.notifyManagerId,
        title: 'New Comp-Off Request',
        message: `${txResult.employeeName} requested ${data.requestedDays} day(s) of Comp-Off for work on ${data.workDateKey}.`,
        type: 'info',
        link: '/employee/leave',
      });
    }

    return { status: 201, compOffRequest: txResult.compOffRequest };
  } catch (err) {
    if (err.code === 'P2002') {
      return {
        error: 'An active or approved Comp-Off claim already exists for this work date.',
        status: 409,
      };
    }
    throw err;
  }
}

export async function withdrawCompOffRequest(
  { requestId, actorId, actorRole, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  try {
    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.compOffRequest.findUnique({
        where: { id: requestId },
      });

      if (!existing) {
        return { error: 'Comp-Off request not found.', status: 404 };
      }
      if (existing.employeeId !== actorId) {
        return { error: 'You may only withdraw your own Comp-Off requests.', status: 403 };
      }
      if (existing.status !== 'PENDING') {
        return { error: 'Only pending Comp-Off requests can be withdrawn.', status: 400 };
      }

      const updated = await tx.compOffRequest.updateMany({
        where: {
          id: existing.id,
          employeeId: actorId,
          status: 'PENDING',
          version: existing.version,
        },
        data: {
          status: 'CANCELLED',
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new CompOffConflictError();

      await tx.compOffActiveLock.deleteMany({
        where: { compOffRequestId: existing.id },
      });

      await tx.workflowHistory.create({
        data: {
          entityType: 'COMPOFF_REQUEST',
          entityId: existing.id,
          actorId,
          actorRole: actorRole === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE',
          action: 'WITHDRAWN',
          fromStatus: 'PENDING',
          toStatus: 'CANCELLED',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'COMP_OFF_REQUEST_WITHDRAWN',
          module: 'leave',
          targetType: 'CompOffRequest',
          targetId: existing.id,
          metadata: { workDateKey: existing.workDateKey, requestedDays: existing.requestedDays },
          ipAddress,
        },
      });

      const refreshed = await tx.compOffRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_COMP_OFF_REQUEST_INCLUDE,
      });

      return {
        status: 200,
        compOffRequest: refreshed,
        notifyManagerId: existing.assignedManagerId,
      };
    });

    if (txResult.error) return txResult;

    if (txResult.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txResult.notifyManagerId,
        title: 'Comp-Off Request Withdrawn',
        message: `A pending Comp-Off request for ${txResult.compOffRequest.workDateKey} was withdrawn.`,
        type: 'info',
        link: '/employee/leave',
      });
    }

    return { status: 200, compOffRequest: txResult.compOffRequest };
  } catch (err) {
    if (err instanceof CompOffConflictError) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function decideCompOffRequest(
  { requestId, actor, decision, comment = null, ipAddress = null, todayKey = getCompanyTodayKey() },
  db = prisma,
  notify = createNotification
) {
  const normalizedDecision = String(decision || '').trim().toUpperCase();
  if (!['APPROVED', 'REJECTED'].includes(normalizedDecision)) {
    return { error: 'decision must be APPROVED or REJECTED.', status: 400 };
  }

  const trimmedComment = comment ? String(comment).trim() : null;
  if (normalizedDecision === 'REJECTED' && (!trimmedComment || trimmedComment.length < 3 || trimmedComment.length > 300)) {
    return { error: 'A rejection comment (3-300 characters) is required.', status: 400 };
  }
  if (trimmedComment && trimmedComment.length > 300) {
    return { error: 'Comment must be 300 characters or fewer.', status: 400 };
  }

  const isHrOrSuper = actor.role === 'HR_ADMIN' || actor.role === 'SUPER_ADMIN';
  const isManager = actor.role === 'MANAGER';
  if (!isHrOrSuper && !isManager) {
    return { error: 'You are not authorized to decide Comp-Off requests.', status: 403 };
  }

  try {
    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.compOffRequest.findUnique({
        where: { id: requestId },
      });

      if (!existing) {
        return { error: 'Comp-Off request not found.', status: 404 };
      }
      if (existing.employeeId === actor.id) {
        return { error: 'Employees cannot approve or reject their own Comp-Off requests.', status: 403 };
      }
      if (existing.status !== 'PENDING') {
        return { error: 'Comp-Off request is not awaiting approval.', status: 409 };
      }
      if (!isHrOrSuper && existing.assignedManagerId !== actor.id) {
        return { error: 'Only the assigned manager or HR may decide this Comp-Off request.', status: 403 };
      }

      let compOffExpiryDays = null;
      if (normalizedDecision === 'APPROVED') {
        const compOffLeaveType = await tx.leaveType.findFirst({
          where: { usesCreditLedger: true, isActive: true },
        });
        const expiryCheck = resolveCompOffExpiryDays(compOffLeaveType);
        if (!expiryCheck.ok) {
          return { error: expiryCheck.error, status: 400 };
        }
        compOffExpiryDays = expiryCheck.days;
      }

      const updated = await tx.compOffRequest.updateMany({
        where: {
          id: existing.id,
          status: 'PENDING',
          version: existing.version,
          ...(!isHrOrSuper ? { assignedManagerId: actor.id } : {}),
        },
        data: {
          status: normalizedDecision,
          decidedById: actor.id,
          decisionComment: trimmedComment,
          decidedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new CompOffConflictError();

      if (normalizedDecision === 'APPROVED') {
        const expiresAtKey = addDaysToDateKey(existing.workDateKey, compOffExpiryDays);
        const alreadyExpired = expiresAtKey < todayKey;

        await tx.compOffCredit.create({
          data: {
            employeeId: existing.employeeId,
            compOffRequestId: existing.id,
            earnedDateKey: existing.workDateKey,
            expiresAtKey,
            daysTotal: existing.requestedDays,
            daysAvailable: alreadyExpired ? 0 : existing.requestedDays,
            daysPending: 0,
            daysUsed: 0,
            daysExpired: alreadyExpired ? existing.requestedDays : 0,
            status: alreadyExpired ? 'EXPIRED' : 'ACTIVE',
            version: 0,
          },
        });
      } else {
        await tx.compOffActiveLock.deleteMany({
          where: { compOffRequestId: existing.id },
        });
      }

      const isHrOverride =
        isHrOrSuper && existing.assignedManagerId !== null && existing.assignedManagerId !== actor.id;
      const historyAction =
        normalizedDecision === 'APPROVED'
          ? isHrOverride
            ? 'HR_OVERRIDE_APPROVED'
            : 'APPROVED'
          : isHrOverride
            ? 'HR_OVERRIDE_REJECTED'
            : 'REJECTED';

      const actorRole = actor.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : isHrOrSuper ? 'HR_ADMIN' : 'MANAGER';

      await tx.workflowHistory.create({
        data: {
          entityType: 'COMPOFF_REQUEST',
          entityId: existing.id,
          actorId: actor.id,
          actorRole,
          action: historyAction,
          fromStatus: 'PENDING',
          toStatus: normalizedDecision,
          comment: trimmedComment,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: `COMP_OFF_REQUEST_${historyAction}`,
          module: 'leave',
          targetType: 'CompOffRequest',
          targetId: existing.id,
          metadata: {
            workDateKey: existing.workDateKey,
            requestedDays: existing.requestedDays,
            decision: normalizedDecision,
            comment: trimmedComment,
          },
          ipAddress,
        },
      });

      const refreshed = await tx.compOffRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_COMP_OFF_REQUEST_INCLUDE,
      });

      return {
        status: 200,
        compOffRequest: refreshed,
        employeeId: existing.employeeId,
      };
    });

    if (txResult.error) return txResult;

    await notifySafe(notify, {
      employeeId: txResult.employeeId,
      title: `Comp-Off Request ${normalizedDecision}`,
      message: `Your Comp-Off request for ${txResult.compOffRequest.workDateKey} (${txResult.compOffRequest.requestedDays} day(s)) was ${normalizedDecision.toLowerCase()}.`,
      type: normalizedDecision === 'APPROVED' ? 'success' : 'info',
      link: '/employee/leave',
    });

    return { status: 200, compOffRequest: txResult.compOffRequest };
  } catch (err) {
    if (err instanceof CompOffConflictError) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function reserveCompOffCreditsFifo(
  tx,
  { employeeId, leaveRequestId, endDateKey, durationDays, todayKey = getCompanyTodayKey() }
) {
  // First lazily expire any elapsed active credits for this employee inside tx
  const elapsed = await tx.compOffCredit.findMany({
    where: {
      employeeId,
      status: 'ACTIVE',
      expiresAtKey: { lt: todayKey },
      daysAvailable: { gt: 0 },
    },
  });
  for (const c of elapsed) {
    const res = await tx.compOffCredit.updateMany({
      where: { id: c.id, version: c.version, daysAvailable: c.daysAvailable },
      data: {
        daysExpired: { increment: c.daysAvailable },
        daysAvailable: 0,
        status: c.daysPending === 0 ? 'EXPIRED' : 'ACTIVE',
        version: { increment: 1 },
      },
    });
    if (res.count === 0) throw new BalanceConflictError();
  }

  const eligibleCredits = await tx.compOffCredit.findMany({
    where: {
      employeeId,
      status: 'ACTIVE',
      expiresAtKey: { gte: endDateKey },
      daysAvailable: { gt: 0 },
    },
    orderBy: [{ expiresAtKey: 'asc' }, { earnedDateKey: 'asc' }, { createdAt: 'asc' }],
  });

  const totalAvailable = eligibleCredits.reduce((acc, c) => acc + c.daysAvailable, 0);
  if (totalAvailable < durationDays) {
    throw new BalanceValidationError(
      `Insufficient unexpired Comp-Off credits valid through ${endDateKey} (available: ${totalAvailable}, requested: ${durationDays}).`,
      400
    );
  }

  let remaining = durationDays;
  for (const credit of eligibleCredits) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, credit.daysAvailable);

    const updated = await tx.compOffCredit.updateMany({
      where: {
        id: credit.id,
        version: credit.version,
        daysAvailable: { gte: take },
      },
      data: {
        daysAvailable: { decrement: take },
        daysPending: { increment: take },
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new BalanceConflictError('Concurrent Comp-Off credit modification detected.');
    }

    await tx.leaveCompOffAllocation.create({
      data: {
        leaveRequestId,
        compOffCreditId: credit.id,
        days: take,
        state: 'RESERVED',
      },
    });

    remaining -= take;
  }
}

export async function consumeCompOffAllocations(tx, { leaveRequestId }) {
  const allocations = await tx.leaveCompOffAllocation.findMany({
    where: { leaveRequestId, state: 'RESERVED' },
  });

  for (const alloc of allocations) {
    const transitioned = await tx.leaveCompOffAllocation.updateMany({
      where: { id: alloc.id, state: 'RESERVED' },
      data: { state: 'CONSUMED' },
    });
    if (transitioned.count !== 1) {
      throw new CompOffConflictError('Comp-Off allocation was already processed.');
    }

    const credit = await tx.compOffCredit.findUnique({ where: { id: alloc.compOffCreditId } });
    if (!credit) throw new CompOffConflictError('Referenced Comp-Off credit not found.');

    const nextPending = credit.daysPending - alloc.days;
    const nextStatus =
      credit.daysAvailable === 0 && nextPending === 0 && credit.daysExpired === 0
        ? 'CONSUMED'
        : credit.status;

    const updated = await tx.compOffCredit.updateMany({
      where: {
        id: credit.id,
        version: credit.version,
        daysPending: { gte: alloc.days },
      },
      data: {
        daysPending: { decrement: alloc.days },
        daysUsed: { increment: alloc.days },
        status: nextStatus,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) throw new BalanceConflictError();
  }
}

export async function restoreCompOffAllocations(
  tx,
  { leaveRequestId, fromState, todayKey = getCompanyTodayKey() }
) {
  const allocations = await tx.leaveCompOffAllocation.findMany({
    where: { leaveRequestId, state: fromState },
  });

  for (const alloc of allocations) {
    const transitioned = await tx.leaveCompOffAllocation.updateMany({
      where: { id: alloc.id, state: fromState },
      data: { state: 'RESTORED' },
    });
    if (transitioned.count !== 1) {
      throw new CompOffConflictError('Comp-Off allocation was already restored.');
    }

    const credit = await tx.compOffCredit.findUnique({ where: { id: alloc.compOffCreditId } });
    if (!credit) throw new CompOffConflictError('Referenced Comp-Off credit not found.');

    const isUnexpired = credit.expiresAtKey >= todayKey;
    const nextPending = fromState === 'RESERVED' ? credit.daysPending - alloc.days : credit.daysPending;
    const nextAvailable = isUnexpired ? credit.daysAvailable + alloc.days : credit.daysAvailable;

    if (nextAvailable > credit.daysTotal) {
      throw new CompOffConflictError('Restoration would exceed original Comp-Off credit total.');
    }

    const nextStatus = isUnexpired
      ? 'ACTIVE'
      : nextAvailable === 0 && nextPending === 0
        ? 'EXPIRED'
        : credit.status;

    const updated = await tx.compOffCredit.updateMany({
      where: {
        id: credit.id,
        version: credit.version,
        ...(fromState === 'RESERVED'
          ? { daysPending: { gte: alloc.days } }
          : { daysUsed: { gte: alloc.days } }),
      },
      data: {
        ...(fromState === 'RESERVED'
          ? { daysPending: { decrement: alloc.days } }
          : { daysUsed: { decrement: alloc.days } }),
        ...(isUnexpired
          ? { daysAvailable: { increment: alloc.days } }
          : { daysExpired: { increment: alloc.days } }),
        status: nextStatus,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) throw new BalanceConflictError();
  }
}

export async function getEmployeeCompOffCredits(employeeId, { todayKey = getCompanyTodayKey() } = {}, db = prisma) {
  await expireElapsedCompOffCredits({ employeeId, todayKey }, db);

  const credits = await db.compOffCredit.findMany({
    where: { employeeId },
    orderBy: [{ expiresAtKey: 'asc' }, { earnedDateKey: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      compOffRequestId: true,
      earnedDateKey: true,
      expiresAtKey: true,
      daysTotal: true,
      daysAvailable: true,
      daysPending: true,
      daysUsed: true,
      daysExpired: true,
      status: true,
      createdAt: true,
    },
  });

  const summary = credits.reduce(
    (acc, c) => {
      acc.daysTotal += c.daysTotal;
      acc.daysAvailable += c.daysAvailable;
      acc.daysPending += c.daysPending;
      acc.daysUsed += c.daysUsed;
      acc.daysExpired += c.daysExpired;
      return acc;
    },
    { daysTotal: 0, daysAvailable: 0, daysPending: 0, daysUsed: 0, daysExpired: 0 }
  );

  return { credits, summary };
}

export async function grantCompOffAttendanceException(
  {
    actorId,
    actorRole,
    body,
    ipAddress = null,
    todayKey = getCompanyTodayKey(),
  },
  db = prisma,
  notify = createNotification
) {
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(actorRole)) {
    return { error: 'Only HR_ADMIN or SUPER_ADMIN can grant Comp-Off attendance exceptions.', status: 403 };
  }

  const employeeId = String(body?.employeeId || '').trim();
  if (!isValidObjectId(employeeId)) {
    return { error: 'Valid employeeId is required.', status: 400 };
  }

  const validated = validateCompOffSubmitPayload(body);
  if (validated.error) {
    return { error: validated.error, status: 400 };
  }

  const hrOverrideReason = String(body?.hrOverrideReason || '').trim();
  if (hrOverrideReason.length < 3 || hrOverrideReason.length > 300) {
    return { error: 'hrOverrideReason is required (3-300 characters).', status: 400 };
  }

  const data = validated.data;
  if (data.workDateKey > todayKey) {
    return { error: 'Comp-Off workDateKey cannot be in the future.', status: 400 };
  }

  try {
    const txResult = await db.$transaction(async (tx) => {
      const [employee, compOffLeaveType] = await Promise.all([
        tx.employee.findUnique({
          where: { id: employeeId },
          select: {
            id: true,
            employeeId: true,
            name: true,
            role: true,
            status: true,
            employmentType: true,
            joiningDate: true,
            workLocation: true,
            managerId: true,
          },
        }),
        tx.leaveType.findFirst({
          where: { usesCreditLedger: true, isActive: true },
        }),
      ]);

      if (!employee || employee.status !== 'Active') {
        return { error: 'Target active employee not found.', status: 404 };
      }

      const expiryCheck = resolveCompOffExpiryDays(compOffLeaveType);
      if (!expiryCheck.ok) {
        return { error: expiryCheck.error, status: 400 };
      }

      const workCheck = await checkWorkDateEligibleForCompOff(tx, {
        employee,
        workDateKey: data.workDateKey,
      });
      if (!workCheck.ok) {
        return { error: workCheck.error, status: workCheck.status };
      }

      const attendanceRec = tx.attendanceRecord?.findUnique
        ? await tx.attendanceRecord.findUnique({
            where: {
              employeeId_attendanceDateKey: {
                employeeId: employee.id,
                attendanceDateKey: data.workDateKey,
              },
            },
            select: { workedMinutes: true },
          })
        : null;

      let assignedManagerId = null;
      if (employee.managerId && employee.managerId !== employee.id) {
        const manager = await tx.employee.findUnique({
          where: { id: employee.managerId },
          select: { id: true, status: true },
        });
        if (manager && manager.status === 'Active') {
          assignedManagerId = manager.id;
        }
      }

      const created = await tx.compOffRequest.create({
        data: {
          employeeId: employee.id,
          workDateKey: data.workDateKey,
          requestedDays: data.requestedDays,
          reason: data.reason,
          attachmentAssetId: null,
          status: 'PENDING',
          assignedManagerId,
          attendanceVerified: false,
          workedMinutesSnapshot: attendanceRec?.workedMinutes ?? null,
          hrOverrideUsed: true,
          hrOverrideReason,
          hrOverrideById: actorId,
          version: 0,
        },
      });

      await tx.compOffActiveLock.create({
        data: {
          employeeId: employee.id,
          workDateKey: data.workDateKey,
          compOffRequestId: created.id,
        },
      });

      await tx.workflowHistory.create({
        data: {
          entityType: 'COMPOFF_REQUEST',
          entityId: created.id,
          actorId,
          actorRole,
          action: 'HR_ATTENDANCE_EXCEPTION_SUBMITTED',
          fromStatus: null,
          toStatus: 'PENDING',
          assignedToId: assignedManagerId,
          comment: hrOverrideReason,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'COMP_OFF_HR_EXCEPTION_CREATED',
          module: 'leave',
          targetType: 'CompOffRequest',
          targetId: created.id,
          metadata: {
            targetEmployeeId: employee.id,
            workDateKey: data.workDateKey,
            requestedDays: data.requestedDays,
            hrOverrideReason,
          },
          ipAddress,
        },
      });

      const full = await tx.compOffRequest.findUnique({
        where: { id: created.id },
        include: SAFE_COMP_OFF_REQUEST_INCLUDE,
      });

      return { status: 201, compOffRequest: full, notifyEmployeeId: employee.id };
    });

    if (txResult.error) return txResult;

    await notifySafe(notify, {
      employeeId: txResult.notifyEmployeeId,
      title: 'Comp-Off Exception Created by HR',
      message: `HR created a Comp-Off request with attendance exception for ${data.workDateKey}.`,
      type: 'info',
      link: '/employee/leave',
    });

    return { status: 201, compOffRequest: txResult.compOffRequest };
  } catch (err) {
    if (err.code === 'P2002') {
      return {
        error: 'An active or approved Comp-Off claim already exists for this work date.',
        status: 409,
      };
    }
    throw err;
  }
}

export async function listEmployeeCompOffRequests({ employeeId, status = null }, db = prisma) {
  return db.compOffRequest.findMany({
    where: { employeeId, ...(status ? { status } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: SAFE_COMP_OFF_REQUEST_INCLUDE,
  });
}

export async function listTeamCompOffRequests({ managerId, status = null }, db = prisma) {
  return db.compOffRequest.findMany({
    where: { assignedManagerId: managerId, ...(status ? { status } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: SAFE_COMP_OFF_REQUEST_INCLUDE,
  });
}

export async function listAdminCompOffRequests({ status = null, employeeId = null } = {}, db = prisma) {
  return db.compOffRequest.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(employeeId ? { employeeId } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: SAFE_COMP_OFF_REQUEST_INCLUDE,
  });
}

export async function listAdminCompOffCredits({ employeeId = null, status = null } = {}, db = prisma) {
  return db.compOffCredit.findMany({
    where: {
      ...(employeeId ? { employeeId } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: [{ expiresAtKey: 'asc' }, { createdAt: 'desc' }],
    take: 200,
    select: {
      id: true,
      employeeId: true,
      compOffRequestId: true,
      earnedDateKey: true,
      expiresAtKey: true,
      daysTotal: true,
      daysAvailable: true,
      daysPending: true,
      daysUsed: true,
      daysExpired: true,
      status: true,
      createdAt: true,
      employee: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
    },
  });
}
