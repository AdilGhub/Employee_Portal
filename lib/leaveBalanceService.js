import { prisma } from './prisma.js';
import { getCompanyCurrentYear, getCompanyTodayKey, toCompanyDateKey } from './leaveDates.js';
import {
  evaluateLeaveEligibility,
  PUBLIC_LEAVE_TYPE_SELECT,
  SAFE_ELIGIBILITY_EMPLOYEE_SELECT,
} from './leaveTypeService.js';

export const PUBLIC_BALANCE_SELECT = {
  id: true,
  leaveTypeId: true,
  year: true,
  allocatedDays: true,
  carriedForwardDays: true,
  adjustedDays: true,
  usedDays: true,
  pendingDays: true,
  availableDays: true,
  updatedAt: true,
  leaveType: {
    select: PUBLIC_LEAVE_TYPE_SELECT,
  },
};

export class BalanceConflictError extends Error {
  constructor(message = 'Concurrent leave balance modification detected. Please retry.') {
    super(message);
    this.name = 'BalanceConflictError';
    this.status = 409;
  }
}

export class BalanceValidationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'BalanceValidationError';
    this.status = status;
  }
}

export function parseBalanceYear(yearInput, fallbackYear = getCompanyCurrentYear()) {
  if (yearInput === undefined || yearInput === null || yearInput === '') {
    return { ok: true, year: fallbackYear };
  }
  const year = Number(yearInput);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return { ok: false, error: 'year must be an integer between 2000 and 2100.' };
  }
  return { ok: true, year };
}

export function validateBalanceAdjustmentPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const employeeId = String(body.employeeId || '').trim();
  const leaveTypeId = String(body.leaveTypeId || '').trim();
  const yearRes = parseBalanceYear(body.year);
  if (!yearRes.ok) {
    return { error: yearRes.error };
  }

  const deltaDays = Number(body.deltaDays);
  if (typeof body.deltaDays !== 'number' || !Number.isFinite(deltaDays) || deltaDays === 0 || Math.abs(deltaDays) > 365) {
    return { error: 'deltaDays must be a non-zero number between -365 and 365.' };
  }

  const reason = String(body.reason || '').trim();
  if (reason.length < 3 || reason.length > 300) {
    return { error: 'Adjustment reason is required (3-300 characters).' };
  }

  return {
    data: {
      employeeId,
      leaveTypeId,
      year: yearRes.year,
      deltaDays,
      reason,
    },
  };
}

export function computeAnnualAllocationForYear(employee, leaveType, year) {
  if (leaveType?.accrualFrequency === 'MONTHLY' || leaveType?.accrualFrequency === 'NONE') {
    return 0;
  }
  const baseAllocation = Number(leaveType?.annualAllocation || 0);
  if (baseAllocation <= 0) return 0;

  const joiningDateKey = toCompanyDateKey(employee?.joiningDate);
  if (!joiningDateKey) {
    return baseAllocation;
  }

  const joiningYear = Number(joiningDateKey.slice(0, 4));
  const joiningMonth = Number(joiningDateKey.slice(5, 7));
  const joiningDay = Number(joiningDateKey.slice(8, 10));

  if (year < joiningYear) {
    return 0;
  }
  if (year > joiningYear) {
    return baseAllocation;
  }

  const lastDayOfJoiningMonth = new Date(Date.UTC(joiningYear, joiningMonth, 0)).getUTCDate();
  const eligibleRemainingMonths =
    joiningDay < lastDayOfJoiningMonth ? 12 - joiningMonth + 1 : 12 - joiningMonth;

  if (eligibleRemainingMonths <= 0) {
    return 0;
  }

  return Math.floor((baseAllocation * eligibleRemainingMonths) / 12);
}

export async function ensureAnnualLeaveBalance(tx, { employeeId, employee = null, leaveType, year }) {
  if (!leaveType.isPaid || !leaveType.tracksBalance || leaveType.usesCreditLedger) {
    throw new BalanceValidationError(
      'Leave balances are only tracked for paid, balance-tracked leave types.',
      400
    );
  }

  const targetEmployeeId = employee?.id || employeeId;
  const existing = await tx.leaveBalance.findUnique({
    where: {
      employeeId_leaveTypeId_year: {
        employeeId: targetEmployeeId,
        leaveTypeId: leaveType.id,
        year,
      },
    },
  });

  if (existing) {
    return { balance: existing, created: false };
  }

  const empRecord =
    employee ||
    (await tx.employee.findUnique({
      where: { id: targetEmployeeId },
      select: { id: true, joiningDate: true },
    }));
  const allocatedDays = computeAnnualAllocationForYear(empRecord, leaveType, year);

  try {
    const created = await tx.leaveBalance.upsert({
      where: {
        employeeId_leaveTypeId_year: {
          employeeId: targetEmployeeId,
          leaveTypeId: leaveType.id,
          year,
        },
      },
      create: {
        employeeId: targetEmployeeId,
        leaveTypeId: leaveType.id,
        year,
        allocatedDays,
        carriedForwardDays: 0,
        adjustedDays: 0,
        usedDays: 0,
        pendingDays: 0,
        availableDays: allocatedDays,
        version: 0,
      },
      update: {},
    });
    return { balance: created, created: true };
  } catch (err) {
    if (err.code === 'P2002') {
      const concurrent = await tx.leaveBalance.findUnique({
        where: {
          employeeId_leaveTypeId_year: {
            employeeId: targetEmployeeId,
            leaveTypeId: leaveType.id,
            year,
          },
        },
      });
      if (concurrent) {
        return { balance: concurrent, created: false };
      }
    }
    throw err;
  }
}

export async function initializeAnnualBalances(
  {
    year: rawYear,
    employeeId = null,
    leaveTypeId = null,
    actorId,
    ipAddress = null,
    todayKey = getCompanyTodayKey(),
  },
  db = prisma
) {
  const yearRes = parseBalanceYear(rawYear);
  if (!yearRes.ok) {
    return { error: yearRes.error, status: 400 };
  }
  const year = yearRes.year;

  return db.$transaction(async (tx) => {
    const employees = await tx.employee.findMany({
      where: employeeId ? { id: employeeId } : { status: 'Active' },
      select: {
        id: true,
        employeeId: true,
        name: true,
        status: true,
        employmentType: true,
        joiningDate: true,
      },
    });

    if (employeeId) {
      if (employees.length === 0) {
        return { error: 'Target employee not found.', status: 404 };
      }
      if (employees[0].status !== 'Active') {
        return { error: 'Cannot initialize leave balances for an inactive employee.', status: 400 };
      }
    }

    const leaveTypes = await tx.leaveType.findMany({
      where: leaveTypeId ? { id: leaveTypeId } : { isActive: true },
      orderBy: { name: 'asc' },
    });

    if (leaveTypeId) {
      if (leaveTypes.length === 0) {
        return { error: 'Leave type not found.', status: 404 };
      }
      const lt = leaveTypes[0];
      if (!lt.isActive) {
        return { error: 'Cannot initialize balances for an inactive leave type.', status: 400 };
      }
      if (!lt.isPaid || !lt.tracksBalance || lt.usesCreditLedger) {
        return {
          error: 'Annual balances cannot be initialized for unpaid or Comp-Off credit-ledger leave types.',
          status: 400,
        };
      }
    }

    const trackableTypes = leaveTypes.filter(
      (lt) => lt.isActive && lt.isPaid && lt.tracksBalance && !lt.usesCreditLedger
    );

    const hrAssignedTypeIds = trackableTypes
      .filter((lt) => lt.eligibilityMode === 'HR_ASSIGNED')
      .map((lt) => lt.id);

    const eligibilities = hrAssignedTypeIds.length
      ? await tx.employeeLeaveEligibility.findMany({
          where: { leaveTypeId: { in: hrAssignedTypeIds } },
          select: { employeeId: true, leaveTypeId: true },
        })
      : [];

    const eligSet = new Set(eligibilities.map((e) => `${e.employeeId}:${e.leaveTypeId}`));

    let createdCount = 0;
    let skippedExistingCount = 0;
    let ineligibleCount = 0;

    for (const emp of employees) {
      for (const lt of trackableTypes) {
        const hasHrEligibility = eligSet.has(`${emp.id}:${lt.id}`);
        const elig = evaluateLeaveEligibility(emp, lt, { todayKey, hasHrEligibility });
        if (!elig.eligible) {
          ineligibleCount += 1;
          continue;
        }

        const res = await ensureAnnualLeaveBalance(tx, {
          employeeId: emp.id,
          employee: emp,
          leaveType: lt,
          year,
        });

        if (res.created) {
          createdCount += 1;
        } else {
          skippedExistingCount += 1;
        }
      }
    }

    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_LEAVE_BALANCES_INITIALIZED',
        module: 'leave',
        targetType: 'LeaveBalance',
        targetId: String(year),
        metadata: {
          year,
          targetEmployeeId: employeeId,
          targetLeaveTypeId: leaveTypeId,
          createdCount,
          skippedExistingCount,
          ineligibleCount,
        },
        ipAddress,
      },
    });

    return {
      status: 200,
      result: {
        year,
        createdCount,
        skippedExistingCount,
        ineligibleCount,
      },
    };
  });
}

export async function adjustLeaveBalance(
  { employeeId, leaveTypeId, year: rawYear, deltaDays, reason, actorId, ipAddress = null },
  db = prisma
) {
  const validated = validateBalanceAdjustmentPayload({
    employeeId,
    leaveTypeId,
    year: rawYear,
    deltaDays,
    reason,
  });
  if (validated.error) {
    return { error: validated.error, status: 400 };
  }

  const data = validated.data;

  try {
    return await db.$transaction(async (tx) => {
      const [employee, leaveType] = await Promise.all([
        tx.employee.findUnique({
          where: { id: data.employeeId },
          select: { ...SAFE_ELIGIBILITY_EMPLOYEE_SELECT, joiningDate: true },
        }),
        tx.leaveType.findUnique({ where: { id: data.leaveTypeId } }),
      ]);

      if (!employee) {
        return { error: 'Target employee not found.', status: 404 };
      }
      if (employee.status !== 'Active') {
        return { error: 'Cannot adjust leave balance for an inactive employee.', status: 400 };
      }
      if (!leaveType) {
        return { error: 'Leave type not found.', status: 404 };
      }
      if (!leaveType.isPaid || !leaveType.tracksBalance || leaveType.usesCreditLedger) {
        return {
          error: 'Balance adjustments are not permitted for unpaid or Comp-Off credit-ledger leave types.',
          status: 400,
        };
      }

      const { balance } = await ensureAnnualLeaveBalance(tx, {
        employeeId: employee.id,
        employee,
        leaveType,
        year: data.year,
      });

      const minAllowed = leaveType.allowNegativeBalance ? -leaveType.maxNegativeDays : 0;
      const previousBalance = balance.availableDays;
      const resultingBalance = previousBalance + data.deltaDays;

      if (resultingBalance < minAllowed) {
        return {
          error: `Adjustment would reduce available balance (${resultingBalance}) below permitted minimum (${minAllowed}).`,
          status: 400,
        };
      }

      const updated = await tx.leaveBalance.updateMany({
        where: {
          id: balance.id,
          version: balance.version,
          availableDays: { gte: minAllowed - data.deltaDays },
        },
        data: {
          adjustedDays: { increment: data.deltaDays },
          availableDays: { increment: data.deltaDays },
          version: { increment: 1 },
        },
      });

      if (updated.count === 0) {
        throw new BalanceConflictError();
      }

      const adjustment = await tx.leaveBalanceAdjustment.create({
        data: {
          leaveBalanceId: balance.id,
          adjustedById: actorId,
          deltaDays: data.deltaDays,
          reason: data.reason,
        },
      });

      const refreshedBalance = await tx.leaveBalance.findUnique({
        where: { id: balance.id },
        select: PUBLIC_BALANCE_SELECT,
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_LEAVE_BALANCE_ADJUSTED',
          module: 'leave',
          targetType: 'LeaveBalance',
          targetId: balance.id,
          metadata: {
            employeeId: employee.employeeId,
            employeeObjectId: employee.id,
            leaveTypeId: leaveType.id,
            leaveTypeCode: leaveType.code,
            year: data.year,
            previousBalance,
            deltaDays: data.deltaDays,
            resultingBalance,
            reason: data.reason,
            adjustmentId: adjustment.id,
          },
          ipAddress,
        },
      });

      return {
        status: 200,
        balance: refreshedBalance,
        adjustment: {
          id: adjustment.id,
          leaveBalanceId: adjustment.leaveBalanceId,
          employeeId: employee.id,
          leaveTypeId: leaveType.id,
          year: data.year,
          previousBalance,
          deltaDays: data.deltaDays,
          resultingBalance,
          reason: adjustment.reason,
          adjustedById: adjustment.adjustedById,
          createdAt: adjustment.createdAt,
        },
      };
    });
  } catch (err) {
    if (err instanceof BalanceConflictError || err instanceof BalanceValidationError) {
      return { error: err.message, status: err.status };
    }
    throw err;
  }
}

export async function getEmployeeOwnBalances(employee, { year: rawYear } = {}, db = prisma) {
  const yearRes = parseBalanceYear(rawYear);
  if (!yearRes.ok) {
    return { error: yearRes.error, status: 400 };
  }

  const balances = await db.leaveBalance.findMany({
    where: {
      employeeId: employee.id,
      year: yearRes.year,
      leaveType: {
        isActive: true,
        isPaid: true,
        tracksBalance: true,
        usesCreditLedger: false,
      },
    },
    orderBy: { leaveType: { name: 'asc' } },
    select: PUBLIC_BALANCE_SELECT,
  });

  return { status: 200, year: yearRes.year, balances };
}

export async function listAdminBalances(
  { employeeId = null, leaveTypeId = null, year: rawYear } = {},
  db = prisma
) {
  const yearRes = parseBalanceYear(rawYear);
  if (!yearRes.ok) {
    return { error: yearRes.error, status: 400 };
  }

  const where = {
    year: yearRes.year,
    ...(employeeId ? { employeeId } : {}),
    ...(leaveTypeId ? { leaveTypeId } : {}),
  };

  const balances = await db.leaveBalance.findMany({
    where,
    orderBy: [{ employee: { name: 'asc' } }, { leaveType: { name: 'asc' } }],
    take: 200,
    select: {
      id: true,
      employeeId: true,
      leaveTypeId: true,
      year: true,
      allocatedDays: true,
      carriedForwardDays: true,
      adjustedDays: true,
      usedDays: true,
      pendingDays: true,
      availableDays: true,
      updatedAt: true,
      employee: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
      leaveType: { select: PUBLIC_LEAVE_TYPE_SELECT },
      adjustments: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          deltaDays: true,
          reason: true,
          adjustedById: true,
          createdAt: true,
        },
      },
    },
  });

  return { status: 200, year: yearRes.year, balances };
}
