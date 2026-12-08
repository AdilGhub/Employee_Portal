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
  PUBLIC_LEAVE_TYPE_SELECT,
  SAFE_ELIGIBILITY_EMPLOYEE_SELECT,
} from './leaveTypeService.js';
import {
  BalanceConflictError,
  BalanceValidationError,
  ensureAnnualLeaveBalance,
} from './leaveBalanceService.js';
import {
  CompOffConflictError,
  consumeCompOffAllocations,
  reserveCompOffCreditsFifo,
  restoreCompOffAllocations,
} from './compOffService.js';

export const DAY_MODES = ['FULL_DAY', 'FIRST_HALF', 'SECOND_HALF'];

export const REQUEST_STATUSES = [
  'PENDING_MANAGER',
  'PENDING_HR',
  'APPROVED',
  'CANCELLATION_PENDING',
  'WITHDRAWN',
  'REJECTED',
  'CANCELLED',
  'REVOKED',
];

export function isValidRequestStatus(status) {
  return typeof status === 'string' && REQUEST_STATUSES.includes(status);
}

export const SAFE_LEAVE_REQUEST_INCLUDE = {
  leaveType: { select: PUBLIC_LEAVE_TYPE_SELECT },
  employee: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
  assignedManager: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
  decidedBy: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
  yearSplits: {
    orderBy: { year: 'asc' },
    select: { year: true, days: true },
  },
};

export class RequestConflictError extends Error {
  constructor(message = 'Leave request was modified concurrently. Please refresh and retry.') {
    super(message);
    this.name = 'RequestConflictError';
    this.status = 409;
  }
}

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Post-commit leave notification failed:', err?.message || err);
  }
}

export function validateLeaveSubmitPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const leaveTypeId = String(body.leaveTypeId || '').trim();
  if (!isValidObjectId(leaveTypeId)) {
    return { error: 'Valid leaveTypeId is required.' };
  }

  const startDateKey = String(body.startDateKey || '').trim();
  const endDateKey = String(body.endDateKey || '').trim();
  if (!isValidDateKey(startDateKey) || !isValidDateKey(endDateKey)) {
    return { error: 'startDateKey and endDateKey must be valid YYYY-MM-DD dates.' };
  }
  if (startDateKey > endDateKey) {
    return { error: 'startDateKey must be on or before endDateKey.' };
  }

  const dayMode = String(body.dayMode || 'FULL_DAY').trim().toUpperCase();
  if (!DAY_MODES.includes(dayMode)) {
    return { error: `dayMode must be one of: ${DAY_MODES.join(', ')}.` };
  }
  if (dayMode !== 'FULL_DAY' && startDateKey !== endDateKey) {
    return { error: 'Half-day leave requests must have startDateKey equal to endDateKey.' };
  }

  const reason = String(body.reason || '').trim();
  if (reason.length < 3 || reason.length > 500) {
    return { error: 'Reason is required (3-500 characters).' };
  }

  const attachmentAssetId =
    body.attachmentAssetId === undefined || body.attachmentAssetId === null || body.attachmentAssetId === ''
      ? null
      : String(body.attachmentAssetId).trim();
  if (attachmentAssetId && !isValidObjectId(attachmentAssetId)) {
    return { error: 'Invalid attachmentAssetId.' };
  }

  return {
    data: {
      leaveTypeId,
      startDateKey,
      endDateKey,
      dayMode,
      reason,
      attachmentAssetId,
    },
  };
}

export function calculateLeaveDurationAndSlots({
  startDateKey,
  endDateKey,
  dayMode,
  leaveType,
  weekendDays = [0, 6],
  holidayDateKeys = new Set(),
}) {
  const weekendSet = new Set(weekendDays);
  const yearSplitMap = new Map();
  const slots = [];
  let durationDays = 0;

  let cursor = startDateKey;
  while (cursor <= endDateKey) {
    const utcDay = parseDateKeyToUtcDate(cursor).getUTCDay();
    const isWeekend = weekendSet.has(utcDay);
    const isHoliday = holidayDateKeys.has(cursor);

    const countable =
      (leaveType.countWeekends || !isWeekend) && (leaveType.countHolidays || !isHoliday);

    if (countable) {
      const increment = dayMode === 'FULL_DAY' ? 1 : 0.5;
      durationDays += increment;
      const year = Number(cursor.slice(0, 4));
      yearSplitMap.set(year, (yearSplitMap.get(year) || 0) + increment);

      if (dayMode === 'FULL_DAY') {
        slots.push({ dateKey: cursor, halfSlot: 'AM' });
        slots.push({ dateKey: cursor, halfSlot: 'PM' });
      } else if (dayMode === 'FIRST_HALF') {
        slots.push({ dateKey: cursor, halfSlot: 'AM' });
      } else {
        slots.push({ dateKey: cursor, halfSlot: 'PM' });
      }
    }

    cursor = addDaysToDateKey(cursor, 1);
  }

  const yearSplits = Array.from(yearSplitMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, days]) => ({ year, days }));

  return { durationDays, slots, yearSplits };
}

async function loadWorkScheduleAndHolidays(tx, { employee, startDateKey, endDateKey }) {
  const locationFilters = employee.workLocation ? ['ALL', employee.workLocation] : ['ALL'];

  const [schedules, holidays] = await Promise.all([
    tx.workSchedulePolicy.findMany({
      where: { isActive: true, location: { in: locationFilters } },
    }),
    tx.holiday.findMany({
      where: {
        dateKey: { gte: startDateKey, lte: endDateKey },
        location: { in: locationFilters },
        isOptional: false,
      },
      select: { dateKey: true },
    }),
  ]);

  const specific = employee.workLocation
    ? schedules.find((s) => s.location === employee.workLocation)
    : null;
  const fallbackAll = schedules.find((s) => s.location === 'ALL');
  const activeSchedule = specific || fallbackAll;
  if (!activeSchedule) {
    return { scheduleMissing: true };
  }

  const weekendDays = activeSchedule.weekendDays;
  const holidayDateKeys = new Set(holidays.map((h) => h.dateKey));

  return { scheduleMissing: false, weekendDays, holidayDateKeys };
}

async function adjustBalancesForSplits(tx, { employee, leaveType, yearSplits, mode }) {
  if (!leaveType.isPaid || !leaveType.tracksBalance) {
    return;
  }

  for (const split of yearSplits) {
    const { balance } = await ensureAnnualLeaveBalance(tx, {
      employeeId: employee.id,
      employee,
      leaveType,
      year: split.year,
    });

    const minAllowed = leaveType.allowNegativeBalance ? -leaveType.maxNegativeDays : 0;

    if (mode === 'RESERVE') {
      if (balance.availableDays - split.days < minAllowed) {
        throw new BalanceValidationError(
          `Insufficient ${leaveType.name} balance for ${split.year} (available: ${balance.availableDays}, requested: ${split.days}).`,
          400
        );
      }

      const res = await tx.leaveBalance.updateMany({
        where: {
          id: balance.id,
          version: balance.version,
          availableDays: { gte: minAllowed + split.days },
        },
        data: {
          pendingDays: { increment: split.days },
          availableDays: { decrement: split.days },
          version: { increment: 1 },
        },
      });
      if (res.count === 0) throw new BalanceConflictError();
    } else if (mode === 'APPROVE') {
      const res = await tx.leaveBalance.updateMany({
        where: {
          id: balance.id,
          version: balance.version,
          pendingDays: { gte: split.days },
        },
        data: {
          pendingDays: { decrement: split.days },
          usedDays: { increment: split.days },
          version: { increment: 1 },
        },
      });
      if (res.count === 0) throw new BalanceConflictError();
    } else if (mode === 'RELEASE_PENDING') {
      const res = await tx.leaveBalance.updateMany({
        where: {
          id: balance.id,
          version: balance.version,
          pendingDays: { gte: split.days },
        },
        data: {
          pendingDays: { decrement: split.days },
          availableDays: { increment: split.days },
          version: { increment: 1 },
        },
      });
      if (res.count === 0) throw new BalanceConflictError();
    } else if (mode === 'RESTORE_USED') {
      const res = await tx.leaveBalance.updateMany({
        where: {
          id: balance.id,
          version: balance.version,
          usedDays: { gte: split.days },
        },
        data: {
          usedDays: { decrement: split.days },
          availableDays: { increment: split.days },
          version: { increment: 1 },
        },
      });
      if (res.count === 0) throw new BalanceConflictError();
    }
  }
}

export async function previewLeaveRequest(
  { actorId, body, todayKey = getCompanyTodayKey() },
  db = prisma
) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }

  const leaveTypeId = String(body.leaveTypeId || '').trim();
  if (!isValidObjectId(leaveTypeId)) {
    return { error: 'Valid leaveTypeId is required.', status: 400 };
  }

  const startDateKey = String(body.startDateKey || '').trim();
  const endDateKey = String(body.endDateKey || '').trim();
  if (!isValidDateKey(startDateKey) || !isValidDateKey(endDateKey)) {
    return { error: 'startDateKey and endDateKey must be valid YYYY-MM-DD dates.', status: 400 };
  }
  if (startDateKey > endDateKey) {
    return { error: 'startDateKey must be on or before endDateKey.', status: 400 };
  }

  const dayMode = String(body.dayMode || 'FULL_DAY').trim().toUpperCase();
  if (!DAY_MODES.includes(dayMode)) {
    return { error: `dayMode must be one of: ${DAY_MODES.join(', ')}.`, status: 400 };
  }
  if (dayMode !== 'FULL_DAY' && startDateKey !== endDateKey) {
    return { error: 'Half-day leave requests must have startDateKey equal to endDateKey.', status: 400 };
  }

  const [employee, leaveType] = await Promise.all([
    db.employee.findUnique({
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
    db.leaveType.findUnique({ where: { id: leaveTypeId } }),
  ]);

  if (!employee || employee.status !== 'Active') {
    return { error: 'Active employee account is required.', status: 403 };
  }
  if (!leaveType || !leaveType.isActive) {
    return { error: 'Selected leave type is unavailable.', status: 404 };
  }

  const errors = [];
  const warnings = [];

  if (startDateKey < todayKey) {
    errors.push('Cannot submit leave requests for past dates.');
  }
  if (dayMode !== 'FULL_DAY' && !leaveType.allowHalfDay) {
    errors.push('Half-day requests are not allowed for this leave type.');
  }

  let hasHrEligibility = false;
  if (leaveType.eligibilityMode === 'HR_ASSIGNED') {
    const assign = await db.employeeLeaveEligibility.findUnique({
      where: {
        employeeId_leaveTypeId: { employeeId: employee.id, leaveTypeId: leaveType.id },
      },
      select: { id: true },
    });
    hasHrEligibility = Boolean(assign);
  }

  const elig = evaluateLeaveEligibility(employee, leaveType, { todayKey, hasHrEligibility });
  if (!elig.eligible) {
    errors.push(elig.reason || 'You are not eligible for this leave type.');
  }

  const scheduleInfo = await loadWorkScheduleAndHolidays(db, {
    employee,
    startDateKey,
    endDateKey,
  });

  if (scheduleInfo.scheduleMissing) {
    errors.push('No active work schedule policy is configured for your location. Please contact HR.');
    return {
      status: 200,
      preview: {
        valid: false,
        errors,
        warnings,
        durationDays: 0,
        dayMode,
        dayBreakdown: [],
        excludedWeekends: 0,
        excludedHolidays: 0,
        yearSplits: [],
        requiresDocument: Boolean(leaveType.requiresDocument),
        documentThresholdDays: leaveType.documentThresholdDays ?? null,
        balances: [],
        compOffSummary: null,
        conflicts: [],
      },
    };
  }

  const { weekendDays, holidayDateKeys } = scheduleInfo;
  const weekendSet = new Set(weekendDays);
  const { durationDays, slots, yearSplits } = calculateLeaveDurationAndSlots({
    startDateKey,
    endDateKey,
    dayMode,
    leaveType,
    weekendDays,
    holidayDateKeys,
  });

  const dayBreakdown = [];
  let excludedWeekends = 0;
  let excludedHolidays = 0;
  let cursor = startDateKey;
  while (cursor <= endDateKey) {
    const utcDay = parseDateKeyToUtcDate(cursor).getUTCDay();
    const isWeekend = weekendSet.has(utcDay);
    const isHoliday = holidayDateKeys.has(cursor);
    const countable =
      (leaveType.countWeekends || !isWeekend) && (leaveType.countHolidays || !isHoliday);
    if (!countable) {
      if (isWeekend && !leaveType.countWeekends) excludedWeekends += 1;
      else if (isHoliday && !leaveType.countHolidays) excludedHolidays += 1;
    }
    dayBreakdown.push({
      dateKey: cursor,
      dayOfWeek: utcDay,
      isWeekend,
      isHoliday,
      countable,
      dayValue: countable ? (dayMode === 'FULL_DAY' ? 1 : 0.5) : 0,
      statusLabel: countable
        ? dayMode === 'FULL_DAY'
          ? 'Working Day (1.0)'
          : `Half Day (${dayMode === 'FIRST_HALF' ? 'AM' : 'PM'} 0.5)`
        : isHoliday
          ? 'Excluded (Holiday)'
          : 'Excluded (Weekend)',
    });
    cursor = addDaysToDateKey(cursor, 1);
  }

  if (durationDays <= 0 || slots.length === 0) {
    errors.push('Selected date range contains no countable working days.');
  }

  if (leaveType.maxConsecutiveDays !== null && durationDays > leaveType.maxConsecutiveDays) {
    errors.push(
      `Requested duration (${durationDays} days) exceeds maximum consecutive limit (${leaveType.maxConsecutiveDays} days).`
    );
  }

  const requiresDocument = Boolean(
    leaveType.requiresDocument ||
      (leaveType.documentThresholdDays !== null && durationDays > leaveType.documentThresholdDays)
  );
  if (requiresDocument && !body.attachmentAssetId) {
    warnings.push('A supporting document attachment is required before final submission.');
  }

  let conflicts = [];
  if (slots.length > 0) {
    conflicts = await db.employeeTimeSlot.findMany({
      where: {
        employeeId: employee.id,
        OR: slots.map((s) => ({ dateKey: s.dateKey, halfSlot: s.halfSlot })),
      },
      select: { dateKey: true, halfSlot: true, ownerType: true, ownerId: true },
    });
    if (conflicts.length > 0) {
      errors.push('Selected dates/half-days overlap with an existing leave or WFH request.');
    }
  }

  const balances = [];
  let compOffSummary = null;

  if (leaveType.usesCreditLedger) {
    const credits = await db.compOffCredit.findMany({
      where: {
        employeeId: employee.id,
        status: 'ACTIVE',
        expiresAtKey: { gte: endDateKey },
        daysAvailable: { gt: 0 },
      },
      select: { daysAvailable: true },
    });
    const totalAvailable = credits.reduce((acc, c) => acc + c.daysAvailable, 0);
    compOffSummary = {
      availableDays: totalAvailable,
      requestedDays: durationDays,
      projectedAvailableDays: totalAvailable - durationDays,
    };
    if (totalAvailable < durationDays) {
      errors.push(
        `Insufficient unexpired Comp-Off credits valid through ${endDateKey} (available: ${totalAvailable}, requested: ${durationDays}).`
      );
    }
  } else if (leaveType.isPaid && leaveType.tracksBalance) {
    const years = yearSplits.map((ys) => ys.year);
    const existingBalances = years.length
      ? await db.leaveBalance.findMany({
          where: {
            employeeId: employee.id,
            leaveTypeId: leaveType.id,
            year: { in: years },
          },
        })
      : [];

    const balByYear = new Map(existingBalances.map((b) => [b.year, b]));
    const minAllowed = leaveType.allowNegativeBalance ? -leaveType.maxNegativeDays : 0;

    for (const split of yearSplits) {
      const existingBal = balByYear.get(split.year);
      const currentAvailable = existingBal
        ? existingBal.availableDays
        : leaveType.accrualFrequency === 'MONTHLY'
          ? 0
          : computeAnnualAllocationForYear(employee, leaveType, split.year);
      const currentPending = existingBal ? existingBal.pendingDays : 0;
      const projectedAvailable = currentAvailable - split.days;

      balances.push({
        year: split.year,
        requestedDays: split.days,
        availableDays: currentAvailable,
        pendingDays: currentPending,
        projectedAvailableDays: projectedAvailable,
        initialized: Boolean(existingBal),
      });

      if (projectedAvailable < minAllowed) {
        errors.push(
          `Insufficient ${leaveType.name} balance for ${split.year} (available: ${currentAvailable}, requested: ${split.days}).`
        );
      } else if (projectedAvailable < 0) {
        warnings.push(
          `This request will place your ${split.year} ${leaveType.name} balance into negative (${projectedAvailable} days).`
        );
      }
    }
  }

  return {
    status: 200,
    preview: {
      valid: errors.length === 0,
      errors,
      warnings,
      durationDays,
      dayMode,
      dayBreakdown,
      excludedWeekends,
      excludedHolidays,
      yearSplits,
      requiresDocument,
      documentThresholdDays: leaveType.documentThresholdDays ?? null,
      balances,
      compOffSummary,
      conflicts,
    },
  };
}

export async function submitLeaveRequest(
  {
    actorId,
    body,
    ipAddress = null,
    todayKey = getCompanyTodayKey(),
  },
  db = prisma,
  notify = createNotification
) {
  const validated = validateLeaveSubmitPayload(body);
  if (validated.error) {
    return { error: validated.error, status: 400 };
  }

  const data = validated.data;
  if (data.startDateKey < todayKey) {
    return { error: 'Cannot submit leave requests for past dates.', status: 400 };
  }

  try {
    const txResult = await db.$transaction(async (tx) => {
      const [employee, leaveType] = await Promise.all([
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
        tx.leaveType.findUnique({ where: { id: data.leaveTypeId } }),
      ]);

      if (!employee || employee.status !== 'Active') {
        return { error: 'Active employee account is required.', status: 403 };
      }
      if (!leaveType || !leaveType.isActive) {
        return { error: 'Selected leave type is unavailable.', status: 404 };
      }
      if (data.dayMode !== 'FULL_DAY' && !leaveType.allowHalfDay) {
        return { error: 'Half-day requests are not allowed for this leave type.', status: 400 };
      }

      let hasHrEligibility = false;
      if (leaveType.eligibilityMode === 'HR_ASSIGNED') {
        const assign = await tx.employeeLeaveEligibility.findUnique({
          where: {
            employeeId_leaveTypeId: { employeeId: employee.id, leaveTypeId: leaveType.id },
          },
          select: { id: true },
        });
        hasHrEligibility = Boolean(assign);
      }

      const elig = evaluateLeaveEligibility(employee, leaveType, { todayKey, hasHrEligibility });
      if (!elig.eligible) {
        return { error: elig.reason || 'You are not eligible for this leave type.', status: 403 };
      }

      const scheduleInfo = await loadWorkScheduleAndHolidays(tx, {
        employee,
        startDateKey: data.startDateKey,
        endDateKey: data.endDateKey,
      });

      if (scheduleInfo.scheduleMissing) {
        return {
          error: 'No active work schedule policy is configured for your location. Please contact HR.',
          status: 400,
        };
      }

      const { weekendDays, holidayDateKeys } = scheduleInfo;

      const { durationDays, slots, yearSplits } = calculateLeaveDurationAndSlots({
        startDateKey: data.startDateKey,
        endDateKey: data.endDateKey,
        dayMode: data.dayMode,
        leaveType,
        weekendDays,
        holidayDateKeys,
      });

      if (durationDays <= 0 || slots.length === 0) {
        return { error: 'Selected date range contains no countable working days.', status: 400 };
      }

      if (leaveType.maxConsecutiveDays !== null && durationDays > leaveType.maxConsecutiveDays) {
        return {
          error: `Requested duration (${durationDays} days) exceeds maximum consecutive limit (${leaveType.maxConsecutiveDays} days).`,
          status: 400,
        };
      }

      const needsDoc =
        leaveType.requiresDocument ||
        (leaveType.documentThresholdDays !== null && durationDays > leaveType.documentThresholdDays);
      if (needsDoc && !data.attachmentAssetId) {
        return { error: 'A supporting document attachment is required for this request.', status: 400 };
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
      let initialStatus = 'PENDING_HR';
      if (employee.managerId && employee.managerId !== employee.id) {
        const manager = await tx.employee.findUnique({
          where: { id: employee.managerId },
          select: { id: true, status: true },
        });
        if (manager && manager.status === 'Active') {
          assignedManagerId = manager.id;
          initialStatus = 'PENDING_MANAGER';
        }
      }

      const created = await tx.leaveRequest.create({
        data: {
          employeeId: employee.id,
          leaveTypeId: leaveType.id,
          startDateKey: data.startDateKey,
          endDateKey: data.endDateKey,
          dayMode: data.dayMode,
          durationDays,
          reason: data.reason,
          attachmentAssetId: data.attachmentAssetId,
          status: initialStatus,
          assignedManagerId,
          version: 0,
        },
      });

      await tx.employeeTimeSlot.createMany({
        data: slots.map((s) => ({
          employeeId: employee.id,
          dateKey: s.dateKey,
          halfSlot: s.halfSlot,
          ownerType: 'LEAVE_REQUEST',
          ownerId: created.id,
        })),
      });

      await tx.leaveRequestYearSplit.createMany({
        data: yearSplits.map((ys) => ({
          leaveRequestId: created.id,
          year: ys.year,
          days: ys.days,
        })),
      });

      if (leaveType.usesCreditLedger) {
        await reserveCompOffCreditsFifo(tx, {
          employeeId: employee.id,
          leaveRequestId: created.id,
          endDateKey: data.endDateKey,
          durationDays,
          todayKey,
        });
      } else {
        await adjustBalancesForSplits(tx, {
          employee,
          leaveType,
          yearSplits,
          mode: 'RESERVE',
        });
      }

      const actorRole = employee.role === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE';
      await tx.workflowHistory.create({
        data: {
          entityType: 'LEAVE_REQUEST',
          entityId: created.id,
          actorId: employee.id,
          actorRole,
          action: 'SUBMITTED',
          fromStatus: null,
          toStatus: initialStatus,
          assignedToId: assignedManagerId,
          comment: data.reason,
        },
      });

      if (initialStatus === 'PENDING_HR') {
        await tx.workflowHistory.create({
          data: {
            entityType: 'LEAVE_REQUEST',
            entityId: created.id,
            actorId: null,
            actorRole: 'SYSTEM',
            action: 'ESCALATED_TO_HR',
            fromStatus: 'PENDING_MANAGER',
            toStatus: 'PENDING_HR',
            comment: 'No active manager assigned; routed to HR review.',
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: employee.id,
          action: 'LEAVE_REQUEST_SUBMITTED',
          module: 'leave',
          targetType: 'LeaveRequest',
          targetId: created.id,
          metadata: {
            leaveTypeCode: leaveType.code,
            isPaid: leaveType.isPaid,
            startDateKey: data.startDateKey,
            endDateKey: data.endDateKey,
            dayMode: data.dayMode,
            durationDays,
            status: initialStatus,
            yearSplits,
          },
          ipAddress,
        },
      });

      const fullRequest = await tx.leaveRequest.findUnique({
        where: { id: created.id },
        include: SAFE_LEAVE_REQUEST_INCLUDE,
      });

      return {
        status: 201,
        leaveRequest: fullRequest,
        notifyManagerId: assignedManagerId,
        employeeName: employee.name,
        leaveTypeName: leaveType.name,
      };
    });

    if (txResult.error) {
      return txResult;
    }

    if (txResult.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txResult.notifyManagerId,
        title: 'New Leave Request',
        message: `${txResult.employeeName} requested ${txResult.leaveRequest.durationDays} day(s) of ${txResult.leaveTypeName} (${data.startDateKey} to ${data.endDateKey}).`,
        type: 'info',
        link: '/employee/leave',
      });
    }

    return { status: 201, leaveRequest: txResult.leaveRequest };
  } catch (err) {
    if (err.code === 'P2002') {
      return {
        error: 'An overlapping leave or WFH request already exists for one or more selected dates/half-days.',
        status: 409,
      };
    }
    if (
      err instanceof BalanceValidationError ||
      err instanceof BalanceConflictError ||
      err instanceof CompOffConflictError ||
      err instanceof RequestConflictError
    ) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function withdrawLeaveRequest(
  { requestId, actorId, actorRole, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  try {
    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.leaveRequest.findUnique({
        where: { id: requestId },
        include: {
          leaveType: true,
          employee: { select: { id: true, joiningDate: true } },
          yearSplits: true,
        },
      });

      if (!existing) {
        return { error: 'Leave request not found.', status: 404 };
      }
      if (existing.employeeId !== actorId) {
        return { error: 'You may only withdraw your own leave requests.', status: 403 };
      }
      if (!['PENDING_MANAGER', 'PENDING_HR'].includes(existing.status)) {
        return { error: 'Only pending leave requests can be withdrawn.', status: 400 };
      }

      const updated = await tx.leaveRequest.updateMany({
        where: {
          id: existing.id,
          employeeId: actorId,
          status: existing.status,
          version: existing.version,
        },
        data: {
          status: 'WITHDRAWN',
          cancelledAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new RequestConflictError();

      await tx.employeeTimeSlot.deleteMany({
        where: { ownerType: 'LEAVE_REQUEST', ownerId: existing.id },
      });

      if (existing.leaveType.usesCreditLedger) {
        await restoreCompOffAllocations(tx, {
          leaveRequestId: existing.id,
          fromState: 'RESERVED',
        });
      } else {
        await adjustBalancesForSplits(tx, {
          employee: existing.employee,
          leaveType: existing.leaveType,
          yearSplits: existing.yearSplits,
          mode: 'RELEASE_PENDING',
        });
      }

      await tx.workflowHistory.create({
        data: {
          entityType: 'LEAVE_REQUEST',
          entityId: existing.id,
          actorId,
          actorRole: actorRole === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE',
          action: 'WITHDRAWN',
          fromStatus: existing.status,
          toStatus: 'WITHDRAWN',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'LEAVE_REQUEST_WITHDRAWN',
          module: 'leave',
          targetType: 'LeaveRequest',
          targetId: existing.id,
          metadata: { fromStatus: existing.status, durationDays: existing.durationDays },
          ipAddress,
        },
      });

      const refreshed = await tx.leaveRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_LEAVE_REQUEST_INCLUDE,
      });

      return {
        status: 200,
        leaveRequest: refreshed,
        notifyManagerId: existing.assignedManagerId,
      };
    });

    if (txResult.error) return txResult;

    if (txResult.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txResult.notifyManagerId,
        title: 'Leave Request Withdrawn',
        message: `A pending leave request (${txResult.leaveRequest.startDateKey} to ${txResult.leaveRequest.endDateKey}) was withdrawn.`,
        type: 'info',
        link: '/employee/leave',
      });
    }

    return { status: 200, leaveRequest: txResult.leaveRequest };
  } catch (err) {
    if (
      err instanceof BalanceConflictError ||
      err instanceof CompOffConflictError ||
      err instanceof RequestConflictError
    ) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function requestLeaveCancellation(
  { requestId, actorId, actorRole, comment = null, ipAddress = null, todayKey = getCompanyTodayKey() },
  db = prisma,
  notify = createNotification
) {
  if (comment !== undefined && comment !== null && typeof comment !== 'string') {
    return { error: 'Cancellation comment must be a string.', status: 400 };
  }
  const trimmedComment = comment ? comment.trim() : null;
  if (trimmedComment && trimmedComment.length > 300) {
    return { error: 'Cancellation comment must be 300 characters or fewer.', status: 400 };
  }

  try {
    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.leaveRequest.findUnique({
        where: { id: requestId },
      });

      if (!existing) {
        return { error: 'Leave request not found.', status: 404 };
      }
      if (existing.employeeId !== actorId) {
        return { error: 'You may only request cancellation for your own leave requests.', status: 403 };
      }
      if (existing.status !== 'APPROVED') {
        return { error: 'Only approved leave requests can request cancellation.', status: 400 };
      }
      if (existing.startDateKey <= todayKey) {
        return {
          error: 'Past or in-progress approved leave cannot be self-cancelled; contact HR for revocation.',
          status: 400,
        };
      }

      const updated = await tx.leaveRequest.updateMany({
        where: {
          id: existing.id,
          employeeId: actorId,
          status: 'APPROVED',
          version: existing.version,
        },
        data: {
          status: 'CANCELLATION_PENDING',
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new RequestConflictError();

      await tx.workflowHistory.create({
        data: {
          entityType: 'LEAVE_REQUEST',
          entityId: existing.id,
          actorId,
          actorRole: actorRole === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE',
          action: 'CANCELLATION_REQUESTED',
          fromStatus: 'APPROVED',
          toStatus: 'CANCELLATION_PENDING',
          comment: trimmedComment,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'LEAVE_CANCELLATION_REQUESTED',
          module: 'leave',
          targetType: 'LeaveRequest',
          targetId: existing.id,
          metadata: { startDateKey: existing.startDateKey, endDateKey: existing.endDateKey },
          ipAddress,
        },
      });

      const refreshed = await tx.leaveRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_LEAVE_REQUEST_INCLUDE,
      });

      return {
        status: 200,
        leaveRequest: refreshed,
        notifyManagerId: existing.assignedManagerId,
      };
    });

    if (txResult.error) return txResult;

    if (txResult.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txResult.notifyManagerId,
        title: 'Leave Cancellation Requested',
        message: `Cancellation requested for approved leave (${txResult.leaveRequest.startDateKey} to ${txResult.leaveRequest.endDateKey}).`,
        type: 'warning',
        link: '/employee/leave',
      });
    }

    return { status: 200, leaveRequest: txResult.leaveRequest };
  } catch (err) {
    if (err instanceof RequestConflictError) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function decideLeaveRequest(
  { requestId, actor, decision, comment = null, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  const normalizedDecision = String(decision || '').trim().toUpperCase();
  const validDecisions = ['APPROVED', 'REJECTED', 'APPROVE_CANCELLATION', 'REJECT_CANCELLATION'];
  if (!validDecisions.includes(normalizedDecision)) {
    return { error: `decision must be one of: ${validDecisions.join(', ')}.`, status: 400 };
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
    return { error: 'You are not authorized to decide leave requests.', status: 403 };
  }

  try {
    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.leaveRequest.findUnique({
        where: { id: requestId },
        include: {
          leaveType: true,
          employee: { select: { id: true, joiningDate: true } },
          yearSplits: true,
        },
      });

      if (!existing) {
        return { error: 'Leave request not found.', status: 404 };
      }
      if (existing.employeeId === actor.id) {
        return { error: 'Employees cannot approve or reject their own leave requests.', status: 403 };
      }

      if (!isHrOrSuper && existing.assignedManagerId !== actor.id) {
        return { error: 'Only the assigned manager or HR may decide this request.', status: 403 };
      }

      const isPendingDecision = ['APPROVED', 'REJECTED'].includes(normalizedDecision);
      if (isPendingDecision) {
        if (!['PENDING_MANAGER', 'PENDING_HR'].includes(existing.status)) {
          return { error: 'Request is not awaiting approval.', status: 409 };
        }
        if (existing.status === 'PENDING_HR' && !isHrOrSuper) {
          return { error: 'HR review is required for this request.', status: 403 };
        }
      } else {
        if (existing.status !== 'CANCELLATION_PENDING') {
          return { error: 'Request is not awaiting cancellation approval.', status: 409 };
        }
      }

      const nextStatus =
        normalizedDecision === 'APPROVED' || normalizedDecision === 'REJECT_CANCELLATION'
          ? 'APPROVED'
          : normalizedDecision === 'REJECTED'
            ? 'REJECTED'
            : 'CANCELLED';

      const updated = await tx.leaveRequest.updateMany({
        where: {
          id: existing.id,
          status: existing.status,
          version: existing.version,
          ...(!isHrOrSuper ? { assignedManagerId: actor.id } : {}),
        },
        data: {
          status: nextStatus,
          decidedById: actor.id,
          decisionComment: trimmedComment,
          decidedAt: new Date(),
          ...(nextStatus === 'CANCELLED' ? { cancelledAt: new Date() } : {}),
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new RequestConflictError();

      if (normalizedDecision === 'APPROVED') {
        if (existing.leaveType.usesCreditLedger) {
          await consumeCompOffAllocations(tx, { leaveRequestId: existing.id });
        } else {
          await adjustBalancesForSplits(tx, {
            employee: existing.employee,
            leaveType: existing.leaveType,
            yearSplits: existing.yearSplits,
            mode: 'APPROVE',
          });
        }
      } else if (normalizedDecision === 'REJECTED') {
        await tx.employeeTimeSlot.deleteMany({
          where: { ownerType: 'LEAVE_REQUEST', ownerId: existing.id },
        });
        if (existing.leaveType.usesCreditLedger) {
          await restoreCompOffAllocations(tx, {
            leaveRequestId: existing.id,
            fromState: 'RESERVED',
          });
        } else {
          await adjustBalancesForSplits(tx, {
            employee: existing.employee,
            leaveType: existing.leaveType,
            yearSplits: existing.yearSplits,
            mode: 'RELEASE_PENDING',
          });
        }
      } else if (normalizedDecision === 'APPROVE_CANCELLATION') {
        await tx.employeeTimeSlot.deleteMany({
          where: { ownerType: 'LEAVE_REQUEST', ownerId: existing.id },
        });
        if (existing.leaveType.usesCreditLedger) {
          await restoreCompOffAllocations(tx, {
            leaveRequestId: existing.id,
            fromState: 'CONSUMED',
          });
        } else {
          await adjustBalancesForSplits(tx, {
            employee: existing.employee,
            leaveType: existing.leaveType,
            yearSplits: existing.yearSplits,
            mode: 'RESTORE_USED',
          });
        }
      }

      const isHrOverride =
        isHrOrSuper && existing.status === 'PENDING_MANAGER' && existing.assignedManagerId !== actor.id;
      const historyAction =
        normalizedDecision === 'APPROVED'
          ? isHrOverride
            ? 'HR_OVERRIDE_APPROVED'
            : 'APPROVED'
          : normalizedDecision === 'REJECTED'
            ? isHrOverride
              ? 'HR_OVERRIDE_REJECTED'
              : 'REJECTED'
            : normalizedDecision === 'APPROVE_CANCELLATION'
              ? 'CANCELLATION_APPROVED'
              : 'CANCELLATION_REJECTED';

      const actorRole = actor.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : isHrOrSuper ? 'HR_ADMIN' : 'MANAGER';

      await tx.workflowHistory.create({
        data: {
          entityType: 'LEAVE_REQUEST',
          entityId: existing.id,
          actorId: actor.id,
          actorRole,
          action: historyAction,
          fromStatus: existing.status,
          toStatus: nextStatus,
          comment: trimmedComment,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: `LEAVE_REQUEST_${historyAction}`,
          module: 'leave',
          targetType: 'LeaveRequest',
          targetId: existing.id,
          metadata: {
            fromStatus: existing.status,
            toStatus: nextStatus,
            durationDays: existing.durationDays,
            comment: trimmedComment,
          },
          ipAddress,
        },
      });

      const refreshed = await tx.leaveRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_LEAVE_REQUEST_INCLUDE,
      });

      return {
        status: 200,
        leaveRequest: refreshed,
        nextStatus,
        employeeId: existing.employeeId,
      };
    });

    if (txResult.error) return txResult;

    await notifySafe(notify, {
      employeeId: txResult.employeeId,
      title: `Leave Request ${txResult.nextStatus}`,
      message: `Your leave request (${txResult.leaveRequest.startDateKey} to ${txResult.leaveRequest.endDateKey}) is now ${txResult.nextStatus}.`,
      type: txResult.nextStatus === 'APPROVED' ? 'success' : 'info',
      link: '/employee/leave',
    });

    return { status: 200, leaveRequest: txResult.leaveRequest };
  } catch (err) {
    if (
      err instanceof BalanceConflictError ||
      err instanceof CompOffConflictError ||
      err instanceof RequestConflictError
    ) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function revokeApprovedLeaveRequest(
  { requestId, actor, comment, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    return { error: 'Only HR_ADMIN or SUPER_ADMIN can revoke approved leave requests.', status: 403 };
  }

  const trimmedComment = String(comment || '').trim();
  if (trimmedComment.length < 3 || trimmedComment.length > 300) {
    return { error: 'Revocation reason is required (3-300 characters).', status: 400 };
  }

  try {
    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.leaveRequest.findUnique({
        where: { id: requestId },
        include: {
          leaveType: true,
          employee: { select: { id: true, joiningDate: true } },
          yearSplits: true,
        },
      });

      if (!existing) {
        return { error: 'Leave request not found.', status: 404 };
      }
      if (!['APPROVED', 'CANCELLATION_PENDING'].includes(existing.status)) {
        return { error: 'Only approved or cancellation-pending leave requests can be revoked.', status: 409 };
      }

      const updated = await tx.leaveRequest.updateMany({
        where: {
          id: existing.id,
          status: existing.status,
          version: existing.version,
        },
        data: {
          status: 'REVOKED',
          cancelledAt: new Date(),
          decidedById: actor.id,
          decisionComment: trimmedComment,
          decidedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new RequestConflictError();

      await tx.employeeTimeSlot.deleteMany({
        where: { ownerType: 'LEAVE_REQUEST', ownerId: existing.id },
      });

      if (existing.leaveType.usesCreditLedger) {
        await restoreCompOffAllocations(tx, {
          leaveRequestId: existing.id,
          fromState: 'CONSUMED',
        });
      } else {
        await adjustBalancesForSplits(tx, {
          employee: existing.employee,
          leaveType: existing.leaveType,
          yearSplits: existing.yearSplits,
          mode: 'RESTORE_USED',
        });
      }

      await tx.workflowHistory.create({
        data: {
          entityType: 'LEAVE_REQUEST',
          entityId: existing.id,
          actorId: actor.id,
          actorRole: actor.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'HR_ADMIN',
          action: 'HR_REVOKED',
          fromStatus: existing.status,
          toStatus: 'REVOKED',
          comment: trimmedComment,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'ADMIN_LEAVE_REQUEST_REVOKED',
          module: 'leave',
          targetType: 'LeaveRequest',
          targetId: existing.id,
          metadata: {
            fromStatus: existing.status,
            durationDays: existing.durationDays,
            comment: trimmedComment,
          },
          ipAddress,
        },
      });

      const refreshed = await tx.leaveRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_LEAVE_REQUEST_INCLUDE,
      });

      return { status: 200, leaveRequest: refreshed, employeeId: existing.employeeId };
    });

    if (txResult.error) return txResult;

    await notifySafe(notify, {
      employeeId: txResult.employeeId,
      title: 'Approved Leave Revoked by HR',
      message: `Your leave (${txResult.leaveRequest.startDateKey} to ${txResult.leaveRequest.endDateKey}) was revoked by HR.`,
      type: 'warning',
      link: '/employee/leave',
    });

    return { status: 200, leaveRequest: txResult.leaveRequest };
  } catch (err) {
    if (
      err instanceof BalanceConflictError ||
      err instanceof CompOffConflictError ||
      err instanceof RequestConflictError
    ) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function getLeaveRequestDetails({ requestId, actor }, db = prisma) {
  const leaveRequest = await db.leaveRequest.findUnique({
    where: { id: requestId },
    include: SAFE_LEAVE_REQUEST_INCLUDE,
  });
  if (!leaveRequest) {
    return { error: 'Leave request not found.', status: 404 };
  }

  const isHrOrSuper = actor.role === 'HR_ADMIN' || actor.role === 'SUPER_ADMIN';
  const isOwner = leaveRequest.employeeId === actor.id;
  const isAssignedManager =
    actor.role === 'MANAGER' && leaveRequest.assignedManagerId === actor.id;

  if (!isOwner && !isAssignedManager && !isHrOrSuper) {
    return { error: 'You are not authorized to view this leave request.', status: 403 };
  }

  const history = await db.workflowHistory.findMany({
    where: { entityType: 'LEAVE_REQUEST', entityId: leaveRequest.id },
    orderBy: { createdAt: 'asc' },
    include: {
      actor: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
      assignedTo: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
    },
  });

  return { status: 200, leaveRequest, history };
}

export async function listEmployeeOwnRequests({ employeeId, status = null }, db = prisma) {
  const where = {
    employeeId,
    ...(status ? { status } : {}),
  };
  return db.leaveRequest.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: SAFE_LEAVE_REQUEST_INCLUDE,
  });
}

export async function listTeamRequests({ managerId, status = null }, db = prisma) {
  const where = {
    assignedManagerId: managerId,
    ...(status ? { status } : {}),
  };
  return db.leaveRequest.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: SAFE_LEAVE_REQUEST_INCLUDE,
  });
}

export async function listAdminLeaveRequests(
  { status = null, employeeId = null, leaveTypeId = null } = {},
  db = prisma
) {
  const where = {
    ...(status ? { status } : {}),
    ...(employeeId ? { employeeId } : {}),
    ...(leaveTypeId ? { leaveTypeId } : {}),
  };
  return db.leaveRequest.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: SAFE_LEAVE_REQUEST_INCLUDE,
  });
}

export async function reassignLeaveRequestManager(
  { requestId, actor, newManagerId, comment = null, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    return { error: 'Only HR_ADMIN or SUPER_ADMIN can reassign leave requests.', status: 403 };
  }
  if (!isValidObjectId(newManagerId)) {
    return { error: 'Valid newManagerId is required.', status: 400 };
  }
  if (comment !== undefined && comment !== null && typeof comment !== 'string') {
    return { error: 'Reassignment comment must be a string.', status: 400 };
  }
  const trimmedComment = comment ? comment.trim() : null;
  if (trimmedComment && trimmedComment.length > 300) {
    return { error: 'Comment must be 300 characters or fewer.', status: 400 };
  }

  try {
    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.leaveRequest.findUnique({
        where: { id: requestId },
      });
      if (!existing) {
        return { error: 'Leave request not found.', status: 404 };
      }
      if (existing.status !== 'PENDING_MANAGER') {
        return {
          error: 'Only requests in PENDING_MANAGER status can be reassigned to a manager.',
          status: 409,
        };
      }

      const newManager = await tx.employee.findUnique({
        where: { id: newManagerId },
        select: { id: true, name: true, role: true, status: true },
      });
      if (!newManager) {
        return { error: 'Target manager not found.', status: 404 };
      }
      if (newManager.status !== 'Active') {
        return { error: 'Target manager account must be active.', status: 400 };
      }
      if (newManager.role !== 'MANAGER') {
        return { error: 'Target employee must have the MANAGER role.', status: 400 };
      }
      if (newManager.id === existing.employeeId) {
        return { error: 'Cannot assign the requesting employee as their own manager.', status: 400 };
      }
      if (newManager.id === existing.assignedManagerId) {
        return { error: 'Request is already assigned to this manager.', status: 400 };
      }

      const updated = await tx.leaveRequest.updateMany({
        where: {
          id: existing.id,
          status: 'PENDING_MANAGER',
          version: existing.version,
        },
        data: {
          assignedManagerId: newManager.id,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new RequestConflictError();

      await tx.workflowHistory.create({
        data: {
          entityType: 'LEAVE_REQUEST',
          entityId: existing.id,
          actorId: actor.id,
          actorRole: actor.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'HR_ADMIN',
          action: 'REASSIGNED',
          fromStatus: 'PENDING_MANAGER',
          toStatus: 'PENDING_MANAGER',
          assignedToId: newManager.id,
          comment: trimmedComment || `Reassigned to ${newManager.name}.`,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'ADMIN_LEAVE_REQUEST_REASSIGNED',
          module: 'leave',
          targetType: 'LeaveRequest',
          targetId: existing.id,
          metadata: {
            previousManagerId: existing.assignedManagerId,
            newManagerId: newManager.id,
            comment: trimmedComment,
          },
          ipAddress,
        },
      });

      const refreshed = await tx.leaveRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_LEAVE_REQUEST_INCLUDE,
      });

      return { status: 200, leaveRequest: refreshed, newManagerId: newManager.id };
    });

    if (txResult.error) return txResult;

    await notifySafe(notify, {
      employeeId: txResult.newManagerId,
      title: 'Leave Request Assigned',
      message: `A leave request (${txResult.leaveRequest.startDateKey} to ${txResult.leaveRequest.endDateKey}) was assigned to you for review.`,
      type: 'info',
      link: '/employee/leave',
    });

    return { status: 200, leaveRequest: txResult.leaveRequest };
  } catch (err) {
    if (err instanceof RequestConflictError) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}
