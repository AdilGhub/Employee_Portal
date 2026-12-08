import { prisma } from './prisma.js';
import { getCompanyTodayKey, toCompanyDateKey } from './leaveDates.js';
import { evaluateLeaveEligibility, SAFE_ELIGIBILITY_EMPLOYEE_SELECT } from './leaveTypeService.js';
import { BalanceConflictError, ensureAnnualLeaveBalance } from './leaveBalanceService.js';

export function parseAccrualPeriod(yearInput, monthInput) {
  const todayKey = getCompanyTodayKey();
  const defaultYear = Number(todayKey.slice(0, 4));
  const defaultMonth = Number(todayKey.slice(5, 7));

  const year = yearInput === undefined || yearInput === null || yearInput === '' ? defaultYear : Number(yearInput);
  const month = monthInput === undefined || monthInput === null || monthInput === '' ? defaultMonth : Number(monthInput);

  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return { ok: false, error: 'year must be an integer between 2000 and 2100.' };
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return { ok: false, error: 'month must be an integer between 1 and 12.' };
  }

  const periodKey = `${year}-${String(month).padStart(2, '0')}`;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const periodEndDateKey = `${periodKey}-${String(lastDay).padStart(2, '0')}`;

  return { ok: true, year, month, periodKey, lastDay, periodEndDateKey };
}

export function computeMonthlyAccrualDays(
  employee,
  leaveType,
  { year, month, lastDay, periodEndDateKey, hasHrEligibility = false }
) {
  if (
    !leaveType ||
    !leaveType.isActive ||
    !leaveType.isPaid ||
    !leaveType.tracksBalance ||
    leaveType.usesCreditLedger ||
    leaveType.accrualFrequency !== 'MONTHLY'
  ) {
    return { eligible: false, days: 0, reason: 'Leave type is not configured for monthly accrual.' };
  }

  const annual = Number(leaveType.annualAllocation || 0);
  if (annual <= 0) {
    return { eligible: false, days: 0, reason: 'Annual allocation must be positive.' };
  }

  const elig = evaluateLeaveEligibility(employee, leaveType, {
    todayKey: periodEndDateKey,
    hasHrEligibility,
  });
  if (!elig.eligible) {
    return { eligible: false, days: 0, reason: elig.reason || 'Employee is not eligible.' };
  }

  const joiningDateKey = toCompanyDateKey(employee?.joiningDate);
  if (joiningDateKey) {
    const joiningYear = Number(joiningDateKey.slice(0, 4));
    const joiningMonth = Number(joiningDateKey.slice(5, 7));
    const joiningDay = Number(joiningDateKey.slice(8, 10));

    if (year < joiningYear || (year === joiningYear && month < joiningMonth)) {
      return { eligible: false, days: 0, reason: 'Employee had not joined in this accrual period.' };
    }
    if (year === joiningYear && month === joiningMonth && joiningDay >= lastDay) {
      return {
        eligible: false,
        days: 0,
        reason: 'Joined on the last calendar day of the month; excluded per joining-month policy.',
      };
    }
  }

  const days = Math.round((annual / 12 + Number.EPSILON) * 100) / 100;
  return { eligible: true, days, reason: null };
}

export async function previewMonthlyAccrual({ year: rawYear, month: rawMonth } = {}, db = prisma) {
  const parsed = parseAccrualPeriod(rawYear, rawMonth);
  if (!parsed.ok) {
    return { error: parsed.error, status: 400 };
  }
  const { year, month, periodKey, lastDay, periodEndDateKey } = parsed;

  const [employees, leaveTypes, existingEntries, eligibilities] = await Promise.all([
    db.employee.findMany({
      where: { status: 'Active' },
      select: { ...SAFE_ELIGIBILITY_EMPLOYEE_SELECT, joiningDate: true },
    }),
    db.leaveType.findMany({
      where: {
        isActive: true,
        isPaid: true,
        tracksBalance: true,
        usesCreditLedger: false,
        accrualFrequency: 'MONTHLY',
      },
      orderBy: { code: 'asc' },
    }),
    db.leaveAccrualEntry.findMany({
      where: { periodKey },
      select: { employeeId: true, leaveTypeId: true, accruedDays: true },
    }),
    db.employeeLeaveEligibility.findMany({
      select: { employeeId: true, leaveTypeId: true },
    }),
  ]);

  const accruedSet = new Set(existingEntries.map((e) => `${e.employeeId}:${e.leaveTypeId}`));
  const hrEligSet = new Set(eligibilities.map((e) => `${e.employeeId}:${e.leaveTypeId}`));

  const items = [];
  let alreadyAccruedCount = 0;
  let skippedIneligibleCount = 0;
  let totalDaysToAccrue = 0;

  for (const employee of employees) {
    for (const leaveType of leaveTypes) {
      const key = `${employee.id}:${leaveType.id}`;
      if (accruedSet.has(key)) {
        alreadyAccruedCount += 1;
        continue;
      }

      const calc = computeMonthlyAccrualDays(employee, leaveType, {
        year,
        month,
        lastDay,
        periodEndDateKey,
        hasHrEligibility: hrEligSet.has(key),
      });

      if (!calc.eligible || calc.days <= 0) {
        skippedIneligibleCount += 1;
        continue;
      }

      totalDaysToAccrue = Math.round((totalDaysToAccrue + calc.days) * 100) / 100;
      items.push({
        employeeId: employee.id,
        employeeCode: employee.employeeId,
        employeeName: employee.name,
        leaveTypeId: leaveType.id,
        leaveTypeCode: leaveType.code,
        leaveTypeName: leaveType.name,
        periodKey,
        accruedDays: calc.days,
      });
    }
  }

  return {
    status: 200,
    preview: {
      year,
      month,
      periodKey,
      monthlyLeaveTypesCount: leaveTypes.length,
      eligibleToAccrueCount: items.length,
      alreadyAccruedCount,
      skippedIneligibleCount,
      totalDaysToAccrue,
      items,
    },
  };
}

export async function executeMonthlyAccrual(
  { actorId, year: rawYear, month: rawMonth, ipAddress = null },
  db = prisma
) {
  const parsed = parseAccrualPeriod(rawYear, rawMonth);
  if (!parsed.ok) {
    return { error: parsed.error, status: 400 };
  }
  const { year, month, periodKey, lastDay, periodEndDateKey } = parsed;

  const [employees, leaveTypes, eligibilities] = await Promise.all([
    db.employee.findMany({
      where: { status: 'Active' },
      select: { ...SAFE_ELIGIBILITY_EMPLOYEE_SELECT, joiningDate: true },
    }),
    db.leaveType.findMany({
      where: {
        isActive: true,
        isPaid: true,
        tracksBalance: true,
        usesCreditLedger: false,
        accrualFrequency: 'MONTHLY',
      },
      orderBy: { code: 'asc' },
    }),
    db.employeeLeaveEligibility.findMany({
      select: { employeeId: true, leaveTypeId: true },
    }),
  ]);

  const hrEligSet = new Set(eligibilities.map((e) => `${e.employeeId}:${e.leaveTypeId}`));

  let accruedCount = 0;
  let skippedExistingCount = 0;
  let skippedIneligibleCount = 0;
  let totalDaysAccrued = 0;

  for (const employee of employees) {
    for (const leaveType of leaveTypes) {
      const calc = computeMonthlyAccrualDays(employee, leaveType, {
        year,
        month,
        lastDay,
        periodEndDateKey,
        hasHrEligibility: hrEligSet.has(`${employee.id}:${leaveType.id}`),
      });

      if (!calc.eligible || calc.days <= 0) {
        skippedIneligibleCount += 1;
        continue;
      }

      const outcome = await db.$transaction(async (tx) => {
        const existingEntry = await tx.leaveAccrualEntry.findUnique({
          where: {
            employeeId_leaveTypeId_periodKey: {
              employeeId: employee.id,
              leaveTypeId: leaveType.id,
              periodKey,
            },
          },
          select: { id: true },
        });
        if (existingEntry) {
          return { skippedExisting: true };
        }

        const { balance } = await ensureAnnualLeaveBalance(tx, {
          employeeId: employee.id,
          employee,
          leaveType,
          year,
        });

        try {
          await tx.leaveAccrualEntry.create({
            data: {
              employeeId: employee.id,
              leaveTypeId: leaveType.id,
              leaveBalanceId: balance.id,
              year,
              month,
              periodKey,
              accruedDays: calc.days,
              triggeredById: actorId || null,
            },
          });
        } catch (err) {
          if (err.code === 'P2002') {
            return { skippedExisting: true };
          }
          throw err;
        }

        const updated = await tx.leaveBalance.updateMany({
          where: { id: balance.id, version: balance.version },
          data: {
            allocatedDays: { increment: calc.days },
            availableDays: { increment: calc.days },
            version: { increment: 1 },
          },
        });
        if (updated.count === 0) {
          throw new BalanceConflictError('Concurrent balance modification during monthly accrual.');
        }

        if (actorId) {
          await tx.leaveBalanceAdjustment.create({
            data: {
              leaveBalanceId: balance.id,
              adjustedById: actorId,
              deltaDays: calc.days,
              reason: `Monthly accrual for ${periodKey} (${leaveType.code})`,
            },
          });
        }

        return { skippedExisting: false, days: calc.days };
      });

      if (outcome.skippedExisting) {
        skippedExistingCount += 1;
      } else {
        accruedCount += 1;
        totalDaysAccrued = Math.round((totalDaysAccrued + outcome.days) * 100) / 100;
      }
    }
  }

  await db.auditLog.create({
    data: {
      actorId: actorId || null,
      action: 'ADMIN_LEAVE_MONTHLY_ACCRUAL_EXECUTED',
      module: 'leave',
      targetType: 'LeaveAccrualEntry',
      targetId: periodKey,
      metadata: {
        year,
        month,
        periodKey,
        accruedCount,
        skippedExistingCount,
        skippedIneligibleCount,
        totalDaysAccrued,
      },
      ipAddress,
    },
  });

  return {
    status: 200,
    result: {
      year,
      month,
      periodKey,
      accruedCount,
      skippedExistingCount,
      skippedIneligibleCount,
      totalDaysAccrued,
    },
  };
}

export async function listMonthlyAccrualEntries({ periodKey = null, year: rawYear = null } = {}, db = prisma) {
  const where = {};
  if (periodKey) {
    where.periodKey = String(periodKey).trim();
  } else if (rawYear) {
    where.year = Number(rawYear);
  }

  const entries = await db.leaveAccrualEntry.findMany({
    where,
    orderBy: [{ periodKey: 'desc' }, { createdAt: 'desc' }],
    take: 200,
    include: {
      leaveType: { select: { id: true, code: true, name: true } },
    },
  });

  return { status: 200, entries };
}
