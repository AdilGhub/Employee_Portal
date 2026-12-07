import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { isValidObjectId } from './security.js';
import {
  addDaysToDateKey,
  getCompanyTodayKey,
  isValidDateKey,
  parseDateKeyToUtcDate,
} from './leaveDates.js';
import { SAFE_ELIGIBILITY_EMPLOYEE_SELECT } from './leaveTypeService.js';
import {
  DAY_MODES,
  isValidRequestStatus,
  RequestConflictError,
} from './leaveRequestService.js';

export const ACTIVE_WFH_POLICY_LOCK_KEY = 'ACTIVE_WFH_POLICY';

export class QuotaConflictError extends Error {
  constructor(message = 'Monthly WFH quota conflict detected. Please retry.') {
    super(message);
    this.name = 'QuotaConflictError';
    this.status = 409;
  }
}

function isTransientTransactionError(err) {
  if (!err) return false;
  if (err.code === 'P2034') return true;
  if (Array.isArray(err.errorLabels) && err.errorLabels.includes('TransientTransactionError')) return true;
  return /WriteConflict/i.test(String(err.message || ''));
}

async function runTransactionWithRetry(db, fn, maxRetries = 2) {
  let attempt = 0;
  while (true) {
    try {
      return await db.$transaction(fn);
    } catch (err) {
      if (attempt < maxRetries && isTransientTransactionError(err)) {
        attempt += 1;
        continue;
      }
      throw err;
    }
  }
}

export const SAFE_WFH_REQUEST_INCLUDE = {
  employee: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
  assignedManager: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
  decidedBy: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
};

export const PUBLIC_WFH_POLICY_SELECT = {
  id: true,
  name: true,
  isActive: true,
  maxDaysPerMonth: true,
  maxConsecutiveDays: true,
  allowHalfDay: true,
  requiresApproval: true,
  allowExceptionWithApproval: true,
  blackoutDateKeys: true,
};

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Post-commit WFH notification failed:', err?.message || err);
  }
}

function parseStrictBoolean(value, fieldName, fallback) {
  if (value === undefined) return { ok: true, value: fallback };
  if (typeof value !== 'boolean') return { ok: false, error: `${fieldName} must be a boolean.` };
  return { ok: true, value };
}

export function validateWfhPolicyPayload(body, { isUpdate = false, existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const name =
    body.name !== undefined
      ? String(body.name || '').trim()
      : existing?.name || 'Default WFH Policy';
  if (name.length < 2 || name.length > 80) {
    return { error: 'Policy name must be between 2 and 80 characters.' };
  }

  const isActiveRes = parseStrictBoolean(body.isActive, 'isActive', existing?.isActive ?? true);
  if (!isActiveRes.ok) return { error: isActiveRes.error };

  const allowHalfDayRes = parseStrictBoolean(
    body.allowHalfDay,
    'allowHalfDay',
    existing?.allowHalfDay ?? true
  );
  if (!allowHalfDayRes.ok) return { error: allowHalfDayRes.error };

  const requiresApprovalRes = parseStrictBoolean(
    body.requiresApproval,
    'requiresApproval',
    existing?.requiresApproval ?? true
  );
  if (!requiresApprovalRes.ok) return { error: requiresApprovalRes.error };

  const allowExceptionRes = parseStrictBoolean(
    body.allowExceptionWithApproval,
    'allowExceptionWithApproval',
    existing?.allowExceptionWithApproval ?? false
  );
  if (!allowExceptionRes.ok) return { error: allowExceptionRes.error };

  const maxDaysPerMonth =
    body.maxDaysPerMonth !== undefined ? body.maxDaysPerMonth : existing?.maxDaysPerMonth ?? 4;
  if (
    typeof maxDaysPerMonth !== 'number' ||
    !Number.isInteger(maxDaysPerMonth) ||
    maxDaysPerMonth < 1 ||
    maxDaysPerMonth > 31
  ) {
    return { error: 'maxDaysPerMonth must be an integer between 1 and 31.' };
  }

  const maxConsecutiveDays =
    body.maxConsecutiveDays !== undefined
      ? body.maxConsecutiveDays
      : existing?.maxConsecutiveDays ?? 2;
  if (
    typeof maxConsecutiveDays !== 'number' ||
    !Number.isInteger(maxConsecutiveDays) ||
    maxConsecutiveDays < 1 ||
    maxConsecutiveDays > 31
  ) {
    return { error: 'maxConsecutiveDays must be an integer between 1 and 31.' };
  }
  if (maxConsecutiveDays > maxDaysPerMonth) {
    return { error: 'maxConsecutiveDays cannot exceed maxDaysPerMonth.' };
  }

  const rawBlackout =
    body.blackoutDateKeys !== undefined
      ? body.blackoutDateKeys
      : existing?.blackoutDateKeys ?? [];
  if (!Array.isArray(rawBlackout)) {
    return { error: 'blackoutDateKeys must be an array of YYYY-MM-DD strings.' };
  }
  const blackoutSet = new Set();
  for (const dk of rawBlackout) {
    const trimmed = String(dk || '').trim();
    if (!isValidDateKey(trimmed)) {
      return { error: `Invalid blackout date key: ${String(dk)}` };
    }
    blackoutSet.add(trimmed);
  }

  return {
    data: {
      name,
      isActive: isActiveRes.value,
      maxDaysPerMonth,
      maxConsecutiveDays,
      allowHalfDay: allowHalfDayRes.value,
      requiresApproval: requiresApprovalRes.value,
      allowExceptionWithApproval: allowExceptionRes.value,
      blackoutDateKeys: Array.from(blackoutSet).sort(),
    },
  };
}

export function validateWfhSubmitPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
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
    return { error: 'Half-day WFH requests must have startDateKey equal to endDateKey.' };
  }

  const reason = String(body.reason || '').trim();
  if (reason.length < 3 || reason.length > 500) {
    return { error: 'Reason is required (3-500 characters).' };
  }

  return {
    data: {
      startDateKey,
      endDateKey,
      dayMode,
      reason,
    },
  };
}

export async function listAdminWfhPolicies(db = prisma) {
  return db.wfhPolicy.findMany({
    orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
  });
}

export async function getActiveWfhPolicyForEmployee(db = prisma) {
  const policy = await db.wfhPolicy.findFirst({
    where: { isActive: true },
    select: PUBLIC_WFH_POLICY_SELECT,
  });
  return policy;
}

export async function createWfhPolicy({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateWfhPolicyPayload(body, { isUpdate: false });
  if (validated.error) {
    return { error: validated.error, status: 400 };
  }

  try {
    return await db.$transaction(async (tx) => {
      const policy = await tx.wfhPolicy.create({ data: validated.data });
      if (validated.data.isActive) {
        await tx.wfhActivePolicyLock.create({
          data: {
            lockKey: ACTIVE_WFH_POLICY_LOCK_KEY,
            policyId: policy.id,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_WFH_POLICY_CREATED',
          module: 'leave',
          targetType: 'WfhPolicy',
          targetId: policy.id,
          metadata: validated.data,
          ipAddress,
        },
      });

      return { status: 201, policy };
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return {
        error: 'Another active WFH policy already exists. Deactivate it before activating a new one.',
        status: 409,
      };
    }
    throw err;
  }
}

export async function updateWfhPolicy({ id, actorId, body, ipAddress = null }, db = prisma) {
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.wfhPolicy.findUnique({ where: { id } });
      if (!existing) {
        return { error: 'WFH policy not found.', status: 404 };
      }

      const validated = validateWfhPolicyPayload(body, { isUpdate: true, existing });
      if (validated.error) {
        return { error: validated.error, status: 400 };
      }

      if (validated.data.isActive && !existing.isActive) {
        await tx.wfhActivePolicyLock.create({
          data: {
            lockKey: ACTIVE_WFH_POLICY_LOCK_KEY,
            policyId: id,
          },
        });
      } else if (!validated.data.isActive && existing.isActive) {
        await tx.wfhActivePolicyLock.deleteMany({
          where: { policyId: id },
        });
      }

      const policy = await tx.wfhPolicy.update({
        where: { id },
        data: validated.data,
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_WFH_POLICY_UPDATED',
          module: 'leave',
          targetType: 'WfhPolicy',
          targetId: policy.id,
          metadata: validated.data,
          ipAddress,
        },
      });

      return { status: 200, policy };
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return {
        error: 'Another active WFH policy already exists. Deactivate it before activating this one.',
        status: 409,
      };
    }
    throw err;
  }
}

async function computeWfhWorkingSlots(tx, { employee, startDateKey, endDateKey, dayMode }) {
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
    return {
      error: 'No active work schedule policy is configured for your location. Please contact HR.',
      status: 400,
    };
  }

  const weekendSet = new Set(activeSchedule.weekendDays);
  const holidaySet = new Set(holidays.map((h) => h.dateKey));
  const slots = [];
  const countableDateKeys = [];
  const monthDaysMap = new Map();
  let durationDays = 0;

  let cursor = startDateKey;
  while (cursor <= endDateKey) {
    const utcDay = parseDateKeyToUtcDate(cursor).getUTCDay();
    const isWeekend = weekendSet.has(utcDay);
    const isHoliday = holidaySet.has(cursor);

    if (!isWeekend && !isHoliday) {
      const increment = dayMode === 'FULL_DAY' ? 1 : 0.5;
      durationDays += increment;
      countableDateKeys.push(cursor);
      const monthKey = cursor.slice(0, 7);
      monthDaysMap.set(monthKey, (monthDaysMap.get(monthKey) || 0) + increment);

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

  if (durationDays <= 0 || slots.length === 0) {
    return { error: 'Selected date range contains no countable working days.', status: 400 };
  }

  return { durationDays, slots, countableDateKeys, monthDaysMap };
}

export async function submitWfhRequest(
  { actorId, body, ipAddress = null, todayKey = getCompanyTodayKey() },
  db = prisma,
  notify = createNotification
) {
  const validated = validateWfhSubmitPayload(body);
  if (validated.error) {
    return { error: validated.error, status: 400 };
  }

  const data = validated.data;
  if (data.startDateKey < todayKey) {
    return { error: 'Cannot submit WFH requests for past dates.', status: 400 };
  }

  try {
    const txResult = await runTransactionWithRetry(db, async (tx) => {
      const [employee, policy] = await Promise.all([
        tx.employee.findUnique({
          where: { id: actorId },
          select: {
            id: true,
            employeeId: true,
            name: true,
            role: true,
            status: true,
            workLocation: true,
            managerId: true,
          },
        }),
        tx.wfhPolicy.findFirst({ where: { isActive: true } }),
      ]);

      if (!employee || employee.status !== 'Active') {
        return { error: 'Active employee account is required.', status: 403 };
      }
      if (!policy) {
        return { error: 'No active WFH policy is configured. Please contact HR.', status: 400 };
      }
      if (data.dayMode !== 'FULL_DAY' && !policy.allowHalfDay) {
        return { error: 'Half-day WFH requests are not allowed by the active policy.', status: 400 };
      }

      const calc = await computeWfhWorkingSlots(tx, {
        employee,
        startDateKey: data.startDateKey,
        endDateKey: data.endDateKey,
        dayMode: data.dayMode,
      });
      if (calc.error) {
        return { error: calc.error, status: calc.status };
      }

      const { durationDays, slots, countableDateKeys, monthDaysMap } = calc;

      const blackoutSet = new Set(policy.blackoutDateKeys || []);
      const blackoutHit = countableDateKeys.find((dk) => blackoutSet.has(dk));
      const exceedsConsecutive = durationDays > policy.maxConsecutiveDays;

      const sortedMonths = Array.from(monthDaysMap.entries()).sort((a, b) =>
        a[0].localeCompare(b[0])
      );
      const quotaRecords = [];
      let exceedsMonthly = false;
      let monthlyReason = null;

      for (const [monthKey, reqDays] of sortedMonths) {
        let quota;
        try {
          quota = await tx.wfhMonthlyQuota.upsert({
            where: {
              employeeId_monthKey: { employeeId: employee.id, monthKey },
            },
            create: {
              employeeId: employee.id,
              monthKey,
              usedDays: 0,
              version: 0,
            },
            update: {},
          });
        } catch (err) {
          if (err.code === 'P2002') {
            quota = await tx.wfhMonthlyQuota.findUnique({
              where: {
                employeeId_monthKey: { employeeId: employee.id, monthKey },
              },
            });
          } else {
            throw err;
          }
        }

        if (quota.usedDays + reqDays > policy.maxDaysPerMonth) {
          exceedsMonthly = true;
          monthlyReason = `Monthly WFH limit (${policy.maxDaysPerMonth} days) exceeded for ${monthKey} (existing: ${quota.usedDays}, requested: ${reqDays}).`;
          break;
        }
        quotaRecords.push({ quota, reqDays });
      }

      const exceptionReasons = [];
      if (blackoutHit) exceptionReasons.push(`Date ${blackoutHit} is a WFH blackout date.`);
      if (exceedsConsecutive) {
        exceptionReasons.push(
          `Requested duration (${durationDays} days) exceeds consecutive limit (${policy.maxConsecutiveDays} days).`
        );
      }
      if (exceedsMonthly) exceptionReasons.push(monthlyReason);

      const isException = exceptionReasons.length > 0;
      if (isException && !policy.allowExceptionWithApproval) {
        return { error: exceptionReasons[0], status: 400 };
      }

      // Reserve monthly quota atomically on WfhMonthlyQuota (if exception allowed, ensure rows exist for all months)
      for (const [monthKey, reqDays] of sortedMonths) {
        const existingEntry = quotaRecords.find((q) => q.quota.monthKey === monthKey);
        const quota =
          existingEntry?.quota ||
          (await tx.wfhMonthlyQuota.upsert({
            where: { employeeId_monthKey: { employeeId: employee.id, monthKey } },
            create: { employeeId: employee.id, monthKey, usedDays: 0, version: 0 },
            update: {},
          }));

        const updatedQuota = await tx.wfhMonthlyQuota.updateMany({
          where: {
            id: quota.id,
            version: quota.version,
            ...(!policy.allowExceptionWithApproval
              ? { usedDays: { lte: policy.maxDaysPerMonth - reqDays } }
              : {}),
          },
          data: {
            usedDays: { increment: reqDays },
            version: { increment: 1 },
          },
        });
        if (updatedQuota.count === 0) {
          throw new QuotaConflictError();
        }
      }

      let activeManagerId = null;
      if (employee.managerId && employee.managerId !== employee.id) {
        const manager = await tx.employee.findUnique({
          where: { id: employee.managerId },
          select: { id: true, status: true },
        });
        if (manager && manager.status === 'Active') {
          activeManagerId = manager.id;
        }
      }

      const autoApprove = !isException && policy.requiresApproval === false;
      const initialStatus = autoApprove
        ? 'APPROVED'
        : activeManagerId
          ? 'PENDING_MANAGER'
          : 'PENDING_HR';
      const assignedManagerId = activeManagerId;

      const created = await tx.wfhRequest.create({
        data: {
          employeeId: employee.id,
          startDateKey: data.startDateKey,
          endDateKey: data.endDateKey,
          dayMode: data.dayMode,
          durationDays,
          reason: data.reason,
          status: initialStatus,
          assignedManagerId,
          decidedById: null,
          decisionComment: autoApprove ? 'Auto-approved per active WFH policy.' : null,
          decidedAt: autoApprove ? new Date() : null,
          version: 0,
        },
      });

      await tx.employeeTimeSlot.createMany({
        data: slots.map((s) => ({
          employeeId: employee.id,
          dateKey: s.dateKey,
          halfSlot: s.halfSlot,
          ownerType: 'WFH_REQUEST',
          ownerId: created.id,
        })),
      });

      const actorRole = employee.role === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE';
      await tx.workflowHistory.create({
        data: {
          entityType: 'WFH_REQUEST',
          entityId: created.id,
          actorId: employee.id,
          actorRole,
          action: 'SUBMITTED',
          fromStatus: null,
          toStatus: autoApprove ? 'PENDING_MANAGER' : initialStatus,
          assignedToId: assignedManagerId,
          comment: data.reason,
        },
      });

      if (autoApprove) {
        await tx.workflowHistory.create({
          data: {
            entityType: 'WFH_REQUEST',
            entityId: created.id,
            actorId: null,
            actorRole: 'SYSTEM',
            action: 'APPROVED',
            fromStatus: 'PENDING_MANAGER',
            toStatus: 'APPROVED',
            comment: `Auto-approved under WFH policy "${policy.name}" (requiresApproval=false).`,
          },
        });
      } else if (initialStatus === 'PENDING_HR') {
        await tx.workflowHistory.create({
          data: {
            entityType: 'WFH_REQUEST',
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
          action: autoApprove ? 'WFH_REQUEST_AUTO_APPROVED' : 'WFH_REQUEST_SUBMITTED',
          module: 'leave',
          targetType: 'WfhRequest',
          targetId: created.id,
          metadata: {
            startDateKey: data.startDateKey,
            endDateKey: data.endDateKey,
            dayMode: data.dayMode,
            durationDays,
            status: initialStatus,
            autoApproved: autoApprove,
            policyId: policy.id,
            isException,
          },
          ipAddress,
        },
      });

      const fullRequest = await tx.wfhRequest.findUnique({
        where: { id: created.id },
        include: SAFE_WFH_REQUEST_INCLUDE,
      });

      return {
        status: 201,
        wfhRequest: fullRequest,
        autoApprove,
        notifyManagerId: activeManagerId,
        employeeId: employee.id,
        employeeName: employee.name,
      };
    });

    if (txResult.error) return txResult;

    if (txResult.autoApprove) {
      if (txResult.notifyManagerId) {
        await notifySafe(notify, {
          employeeId: txResult.notifyManagerId,
          title: 'WFH Auto-Approved',
          message: `${txResult.employeeName}'s WFH request (${data.startDateKey} to ${data.endDateKey}) was auto-approved per policy.`,
          type: 'info',
          link: '/employee/leave',
        });
      }
    } else if (txResult.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txResult.notifyManagerId,
        title: 'New WFH Request',
        message: `${txResult.employeeName} requested ${txResult.wfhRequest.durationDays} day(s) of WFH (${data.startDateKey} to ${data.endDateKey}).`,
        type: 'info',
        link: '/employee/leave',
      });
    }

    return { status: 201, wfhRequest: txResult.wfhRequest };
  } catch (err) {
    if (err.code === 'P2002') {
      return {
        error: 'An overlapping leave or WFH request already exists for one or more selected dates/half-days.',
        status: 409,
      };
    }
    if (err instanceof RequestConflictError || err instanceof QuotaConflictError) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

async function releaseWfhSlotsAndQuota(tx, { employeeId, wfhRequestId }) {
  const slots = await tx.employeeTimeSlot.findMany({
    where: { ownerType: 'WFH_REQUEST', ownerId: wfhRequestId },
    select: { dateKey: true },
  });

  if (slots.length === 0) return;

  const monthReleaseMap = new Map();
  for (const s of slots) {
    const monthKey = s.dateKey.slice(0, 7);
    monthReleaseMap.set(monthKey, (monthReleaseMap.get(monthKey) || 0) + 0.5);
  }

  await tx.employeeTimeSlot.deleteMany({
    where: { ownerType: 'WFH_REQUEST', ownerId: wfhRequestId },
  });

  const sortedMonths = Array.from(monthReleaseMap.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  );
  for (const [monthKey, releaseDays] of sortedMonths) {
    const quota = await tx.wfhMonthlyQuota.findUnique({
      where: { employeeId_monthKey: { employeeId, monthKey } },
    });
    if (!quota) continue;

    const res = await tx.wfhMonthlyQuota.updateMany({
      where: {
        id: quota.id,
        version: quota.version,
        usedDays: { gte: releaseDays },
      },
      data: {
        usedDays: { decrement: releaseDays },
        version: { increment: 1 },
      },
    });
    if (res.count === 0) {
      throw new QuotaConflictError();
    }
  }
}

export async function withdrawWfhRequest(
  { requestId, actorId, actorRole, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  try {
    const txResult = await runTransactionWithRetry(db, async (tx) => {
      const existing = await tx.wfhRequest.findUnique({ where: { id: requestId } });
      if (!existing) return { error: 'WFH request not found.', status: 404 };
      if (existing.employeeId !== actorId) {
        return { error: 'You may only withdraw your own WFH requests.', status: 403 };
      }
      if (!['PENDING_MANAGER', 'PENDING_HR'].includes(existing.status)) {
        return { error: 'Only pending WFH requests can be withdrawn.', status: 400 };
      }

      const updated = await tx.wfhRequest.updateMany({
        where: {
          id: existing.id,
          employeeId: actorId,
          status: existing.status,
          version: existing.version,
        },
        data: {
          status: 'WITHDRAWN',
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new RequestConflictError();

      await releaseWfhSlotsAndQuota(tx, {
        employeeId: existing.employeeId,
        wfhRequestId: existing.id,
      });

      await tx.workflowHistory.create({
        data: {
          entityType: 'WFH_REQUEST',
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
          action: 'WFH_REQUEST_WITHDRAWN',
          module: 'leave',
          targetType: 'WfhRequest',
          targetId: existing.id,
          metadata: { fromStatus: existing.status, durationDays: existing.durationDays },
          ipAddress,
        },
      });

      const refreshed = await tx.wfhRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_WFH_REQUEST_INCLUDE,
      });

      return {
        status: 200,
        wfhRequest: refreshed,
        notifyManagerId: existing.assignedManagerId,
      };
    });

    if (txResult.error) return txResult;

    if (txResult.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txResult.notifyManagerId,
        title: 'WFH Request Withdrawn',
        message: `A pending WFH request (${txResult.wfhRequest.startDateKey} to ${txResult.wfhRequest.endDateKey}) was withdrawn.`,
        type: 'info',
        link: '/employee/leave',
      });
    }

    return { status: 200, wfhRequest: txResult.wfhRequest };
  } catch (err) {
    if (err instanceof RequestConflictError || err instanceof QuotaConflictError) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function requestWfhCancellation(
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
    const txResult = await runTransactionWithRetry(db, async (tx) => {
      const existing = await tx.wfhRequest.findUnique({ where: { id: requestId } });
      if (!existing) return { error: 'WFH request not found.', status: 404 };
      if (existing.employeeId !== actorId) {
        return { error: 'You may only request cancellation for your own WFH requests.', status: 403 };
      }
      if (existing.status !== 'APPROVED') {
        return { error: 'Only approved WFH requests can request cancellation.', status: 400 };
      }
      if (existing.startDateKey <= todayKey) {
        return {
          error: 'Past or in-progress approved WFH cannot be self-cancelled; contact HR for revocation.',
          status: 400,
        };
      }

      const updated = await tx.wfhRequest.updateMany({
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
          entityType: 'WFH_REQUEST',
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
          action: 'WFH_CANCELLATION_REQUESTED',
          module: 'leave',
          targetType: 'WfhRequest',
          targetId: existing.id,
          metadata: { startDateKey: existing.startDateKey, endDateKey: existing.endDateKey },
          ipAddress,
        },
      });

      const refreshed = await tx.wfhRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_WFH_REQUEST_INCLUDE,
      });

      return {
        status: 200,
        wfhRequest: refreshed,
        notifyManagerId: existing.assignedManagerId,
      };
    });

    if (txResult.error) return txResult;

    if (txResult.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txResult.notifyManagerId,
        title: 'WFH Cancellation Requested',
        message: `Cancellation requested for approved WFH (${txResult.wfhRequest.startDateKey} to ${txResult.wfhRequest.endDateKey}).`,
        type: 'warning',
        link: '/employee/leave',
      });
    }

    return { status: 200, wfhRequest: txResult.wfhRequest };
  } catch (err) {
    if (err instanceof RequestConflictError || err instanceof QuotaConflictError) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function decideWfhRequest(
  { requestId, actor, decision, comment = null, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  const normalizedDecision = String(decision || '').trim().toUpperCase();
  const validDecisions = ['APPROVED', 'REJECTED', 'APPROVE_CANCELLATION', 'REJECT_CANCELLATION'];
  if (!validDecisions.includes(normalizedDecision)) {
    return { error: `decision must be one of: ${validDecisions.join(', ')}.`, status: 400 };
  }

  if (comment !== undefined && comment !== null && typeof comment !== 'string') {
    return { error: 'Comment must be a string.', status: 400 };
  }
  const trimmedComment = comment ? comment.trim() : null;
  if (normalizedDecision === 'REJECTED' && (!trimmedComment || trimmedComment.length < 3 || trimmedComment.length > 300)) {
    return { error: 'A rejection comment (3-300 characters) is required.', status: 400 };
  }
  if (trimmedComment && trimmedComment.length > 300) {
    return { error: 'Comment must be 300 characters or fewer.', status: 400 };
  }

  const isHrOrSuper = actor.role === 'HR_ADMIN' || actor.role === 'SUPER_ADMIN';
  const isManager = actor.role === 'MANAGER';
  if (!isHrOrSuper && !isManager) {
    return { error: 'You are not authorized to decide WFH requests.', status: 403 };
  }

  try {
    const txResult = await runTransactionWithRetry(db, async (tx) => {
      const existing = await tx.wfhRequest.findUnique({ where: { id: requestId } });
      if (!existing) return { error: 'WFH request not found.', status: 404 };
      if (existing.employeeId === actor.id) {
        return { error: 'Employees cannot approve or reject their own WFH requests.', status: 403 };
      }
      if (!isHrOrSuper && existing.assignedManagerId !== actor.id) {
        return { error: 'Only the assigned manager or HR may decide this WFH request.', status: 403 };
      }

      const isPendingDecision = ['APPROVED', 'REJECTED'].includes(normalizedDecision);
      if (isPendingDecision) {
        if (!['PENDING_MANAGER', 'PENDING_HR'].includes(existing.status)) {
          return { error: 'WFH request is not awaiting approval.', status: 409 };
        }
        if (existing.status === 'PENDING_HR' && !isHrOrSuper) {
          return { error: 'HR review is required for this WFH request.', status: 403 };
        }
      } else if (existing.status !== 'CANCELLATION_PENDING') {
        return { error: 'WFH request is not awaiting cancellation approval.', status: 409 };
      }

      const nextStatus =
        normalizedDecision === 'APPROVED' || normalizedDecision === 'REJECT_CANCELLATION'
          ? 'APPROVED'
          : normalizedDecision === 'REJECTED'
            ? 'REJECTED'
            : 'CANCELLED';

      const updated = await tx.wfhRequest.updateMany({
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
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new RequestConflictError();

      if (normalizedDecision === 'REJECTED' || normalizedDecision === 'APPROVE_CANCELLATION') {
        await releaseWfhSlotsAndQuota(tx, {
          employeeId: existing.employeeId,
          wfhRequestId: existing.id,
        });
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
          entityType: 'WFH_REQUEST',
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
          action: `WFH_REQUEST_${historyAction}`,
          module: 'leave',
          targetType: 'WfhRequest',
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

      const refreshed = await tx.wfhRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_WFH_REQUEST_INCLUDE,
      });

      return {
        status: 200,
        wfhRequest: refreshed,
        nextStatus,
        employeeId: existing.employeeId,
      };
    });

    if (txResult.error) return txResult;

    await notifySafe(notify, {
      employeeId: txResult.employeeId,
      title: `WFH Request ${txResult.nextStatus}`,
      message: `Your WFH request (${txResult.wfhRequest.startDateKey} to ${txResult.wfhRequest.endDateKey}) is now ${txResult.nextStatus}.`,
      type: txResult.nextStatus === 'APPROVED' ? 'success' : 'info',
      link: '/employee/leave',
    });

    return { status: 200, wfhRequest: txResult.wfhRequest };
  } catch (err) {
    if (err instanceof RequestConflictError || err instanceof QuotaConflictError) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function revokeApprovedWfhRequest(
  { requestId, actor, comment, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    return { error: 'Only HR_ADMIN or SUPER_ADMIN can revoke approved WFH requests.', status: 403 };
  }

  const trimmedComment = String(comment || '').trim();
  if (trimmedComment.length < 3 || trimmedComment.length > 300) {
    return { error: 'Revocation reason is required (3-300 characters).', status: 400 };
  }

  try {
    const txResult = await runTransactionWithRetry(db, async (tx) => {
      const existing = await tx.wfhRequest.findUnique({ where: { id: requestId } });
      if (!existing) return { error: 'WFH request not found.', status: 404 };
      if (!['APPROVED', 'CANCELLATION_PENDING'].includes(existing.status)) {
        return { error: 'Only approved or cancellation-pending WFH requests can be revoked.', status: 409 };
      }

      const updated = await tx.wfhRequest.updateMany({
        where: {
          id: existing.id,
          status: existing.status,
          version: existing.version,
        },
        data: {
          status: 'REVOKED',
          decidedById: actor.id,
          decisionComment: trimmedComment,
          decidedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new RequestConflictError();

      await releaseWfhSlotsAndQuota(tx, {
        employeeId: existing.employeeId,
        wfhRequestId: existing.id,
      });

      await tx.workflowHistory.create({
        data: {
          entityType: 'WFH_REQUEST',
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
          action: 'ADMIN_WFH_REQUEST_REVOKED',
          module: 'leave',
          targetType: 'WfhRequest',
          targetId: existing.id,
          metadata: {
            fromStatus: existing.status,
            durationDays: existing.durationDays,
            comment: trimmedComment,
          },
          ipAddress,
        },
      });

      const refreshed = await tx.wfhRequest.findUnique({
        where: { id: existing.id },
        include: SAFE_WFH_REQUEST_INCLUDE,
      });

      return { status: 200, wfhRequest: refreshed, employeeId: existing.employeeId };
    });

    if (txResult.error) return txResult;

    await notifySafe(notify, {
      employeeId: txResult.employeeId,
      title: 'Approved WFH Revoked by HR',
      message: `Your WFH (${txResult.wfhRequest.startDateKey} to ${txResult.wfhRequest.endDateKey}) was revoked by HR.`,
      type: 'warning',
      link: '/employee/leave',
    });

    return { status: 200, wfhRequest: txResult.wfhRequest };
  } catch (err) {
    if (err instanceof RequestConflictError || err instanceof QuotaConflictError) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function getWfhRequestDetails({ requestId, actor }, db = prisma) {
  const wfhRequest = await db.wfhRequest.findUnique({
    where: { id: requestId },
    include: SAFE_WFH_REQUEST_INCLUDE,
  });
  if (!wfhRequest) return { error: 'WFH request not found.', status: 404 };

  const isHrOrSuper = actor.role === 'HR_ADMIN' || actor.role === 'SUPER_ADMIN';
  const isOwner = wfhRequest.employeeId === actor.id;
  const isAssignedManager = actor.role === 'MANAGER' && wfhRequest.assignedManagerId === actor.id;

  if (!isOwner && !isAssignedManager && !isHrOrSuper) {
    return { error: 'You are not authorized to view this WFH request.', status: 403 };
  }

  const history = await db.workflowHistory.findMany({
    where: { entityType: 'WFH_REQUEST', entityId: wfhRequest.id },
    orderBy: { createdAt: 'asc' },
    include: {
      actor: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
      assignedTo: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
    },
  });

  return { status: 200, wfhRequest, history };
}

export async function listEmployeeOwnWfhRequests({ employeeId, status = null }, db = prisma) {
  return db.wfhRequest.findMany({
    where: { employeeId, ...(status ? { status } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: SAFE_WFH_REQUEST_INCLUDE,
  });
}

export async function listTeamWfhRequests({ managerId, status = null }, db = prisma) {
  return db.wfhRequest.findMany({
    where: { assignedManagerId: managerId, ...(status ? { status } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: SAFE_WFH_REQUEST_INCLUDE,
  });
}

export async function listAdminWfhRequests({ status = null, employeeId = null } = {}, db = prisma) {
  return db.wfhRequest.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(employeeId ? { employeeId } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: SAFE_WFH_REQUEST_INCLUDE,
  });
}

export { isValidRequestStatus };
