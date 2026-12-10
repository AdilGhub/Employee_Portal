import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import {
  addDaysToDateKey,
  isValidDateKey,
  parseDateKeyToUtcDate,
  toCompanyDateKey,
} from './leaveDates.js';
import { isValidObjectId } from './security.js';
import {
  bpsOf,
  calculateEmployeePayrollItem,
  computeMonthlyTdsPaise,
  escapeCsvCell,
  getDaysInMonth,
  getIndianFinancialYear,
  inrToPaise,
  isValidFinancialYear,
  maskBankAccount,
  maskPan,
  paiseToInr,
  parsePeriodKey,
} from './payrollCalc.js';

export const SAFE_PAYROLL_EMPLOYEE_SELECT = {
  id: true,
  employeeId: true,
  name: true,
  email: true,
  department: true,
  designation: true,
  role: true,
  status: true,
  joiningDate: true,
  workLocation: true,
};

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
    console.error('Post-commit payroll notification failed:', err?.message || err);
  }
}

function parsePaiseInput(val, fieldName, { required = false, allowZero = true } = {}) {
  if (val === undefined || val === null || val === '') {
    if (required) return { ok: false, error: `${fieldName} is required.` };
    return { ok: true, paise: 0 };
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0 || (!allowZero && num === 0) || num > 100_000_000) {
    return { ok: false, error: `${fieldName} must be a valid non-negative INR amount.` };
  }
  return { ok: true, paise: inrToPaise(num) };
}

export async function getActivePayrollSettings(db = prisma) {
  return db.payrollSettings.findFirst({ where: { isActive: true } });
}

export async function upsertPayrollSettings({ actorId, body, ipAddress = null }, db = prisma) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }
  const name = String(body.name || 'Default Indian Payroll Policy').trim();
  if (name.length < 2 || name.length > 80) {
    return { error: 'Policy name must be 2-80 characters.', status: 400 };
  }

  const pfWage = parsePaiseInput(body.pfWageCeilingInr ?? 15000, 'pfWageCeilingInr');
  if (!pfWage.ok) return { error: pfWage.error, status: 400 };
  const esiWage = parsePaiseInput(body.esiGrossCeilingInr ?? 21000, 'esiGrossCeilingInr');
  if (!esiWage.ok) return { error: esiWage.error, status: 400 };

  const pfEmployeeRateBps = Number(body.pfEmployeeRateBps ?? 1200);
  const pfEmployerRateBps = Number(body.pfEmployerRateBps ?? 1200);
  const esiEmployeeRateBps = Number(body.esiEmployeeRateBps ?? 75);
  const esiEmployerRateBps = Number(body.esiEmployerRateBps ?? 325);
  for (const [label, v] of [
    ['pfEmployeeRateBps', pfEmployeeRateBps],
    ['pfEmployerRateBps', pfEmployerRateBps],
    ['esiEmployeeRateBps', esiEmployeeRateBps],
    ['esiEmployerRateBps', esiEmployerRateBps],
  ]) {
    if (!Number.isInteger(v) || v < 0 || v > 5000) {
      return { error: `${label} must be an integer between 0 and 5000 bps.`, status: 400 };
    }
  }

  const ptSlabs = Array.isArray(body.ptSlabs) ? body.ptSlabs : [];

  const settings = await db.$transaction(async (tx) => {
    await tx.payrollSettings.updateMany({ where: { isActive: true }, data: { isActive: false } });
    const saved = await tx.payrollSettings.upsert({
      where: { name },
      create: {
        name,
        isActive: true,
        currency: 'INR',
        pfEnabled: body.pfEnabled !== false,
        pfEmployeeRateBps,
        pfEmployerRateBps,
        pfWageCeilingPaise: pfWage.paise,
        esiEnabled: body.esiEnabled !== false,
        esiEmployeeRateBps,
        esiEmployerRateBps,
        esiGrossCeilingPaise: esiWage.paise,
        ptEnabled: Boolean(body.ptEnabled),
        ptSlabs,
        updatedById: actorId,
      },
      update: {
        isActive: true,
        pfEnabled: body.pfEnabled !== false,
        pfEmployeeRateBps,
        pfEmployerRateBps,
        pfWageCeilingPaise: pfWage.paise,
        esiEnabled: body.esiEnabled !== false,
        esiEmployeeRateBps,
        esiEmployerRateBps,
        esiGrossCeilingPaise: esiWage.paise,
        ptEnabled: Boolean(body.ptEnabled),
        ptSlabs,
        updatedById: actorId,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_PAYROLL_SETTINGS_UPDATED',
        module: 'payroll',
        targetType: 'PayrollSettings',
        targetId: saved.id,
        metadata: { name: saved.name, ptEnabled: saved.ptEnabled },
        ipAddress,
      },
    });
    return saved;
  });

  return { status: 200, settings };
}

export async function listSalaryComponents(db = prisma) {
  return db.salaryComponent.findMany({ orderBy: { name: 'asc' } });
}

export async function createSalaryComponent({ actorId, body, ipAddress = null }, db = prisma) {
  if (!body || typeof body !== 'object') return { error: 'Invalid payload.', status: 400 };
  const code = String(body.code || '').trim().toUpperCase();
  const name = String(body.name || '').trim();
  const type = String(body.type || '').trim().toUpperCase();
  const calcType = String(body.calcType || 'FIXED').trim().toUpperCase();
  if (!/^[A-Z0-9_]{2,32}$/.test(code)) return { error: 'Invalid component code.', status: 400 };
  if (name.length < 2 || name.length > 80) return { error: 'Invalid component name.', status: 400 };
  if (!['EARNING', 'DEDUCTION', 'EMPLOYER_CONTRIBUTION'].includes(type)) {
    return { error: 'Invalid component type.', status: 400 };
  }
  if (!['FIXED', 'PERCENT_OF_BASIC', 'PERCENT_OF_GROSS'].includes(calcType)) {
    return { error: 'Invalid calculation type.', status: 400 };
  }
  const defaultValue = Number(body.defaultValue || 0);
  if (!Number.isInteger(defaultValue) || defaultValue < 0) {
    return { error: 'defaultValue must be a non-negative integer.', status: 400 };
  }

  try {
    const component = await db.$transaction(async (tx) => {
      const created = await tx.salaryComponent.create({
        data: {
          code,
          name,
          type,
          calcType,
          defaultValue,
          isTaxable: body.isTaxable !== false,
          isActive: body.isActive !== false,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_SALARY_COMPONENT_CREATED',
          module: 'payroll',
          targetType: 'SalaryComponent',
          targetId: created.id,
          metadata: { code, type },
          ipAddress,
        },
      });
      return created;
    });
    return { status: 201, component };
  } catch (err) {
    if (err.code === 'P2002') return { error: 'Component code already exists.', status: 409 };
    throw err;
  }
}

export async function listSalaryStructures({ employeeId = null, currentOnly = true }, db = prisma) {
  const where = {};
  if (employeeId) {
    if (!isValidObjectId(employeeId)) return { error: 'Invalid employeeId.', status: 400 };
    where.employeeId = employeeId;
  }
  if (currentOnly) where.isCurrent = true;

  const structures = await db.salaryStructure.findMany({
    where,
    orderBy: [{ effectiveFromDateKey: 'desc' }, { createdAt: 'desc' }],
    take: 100,
    include: { employee: { select: SAFE_PAYROLL_EMPLOYEE_SELECT } },
  });
  return { status: 200, structures };
}

export async function upsertSalaryStructure({ actorId, body, ipAddress = null }, db = prisma) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }
  const employeeId = String(body.employeeId || '').trim();
  if (!isValidObjectId(employeeId)) return { error: 'Valid employeeId is required.', status: 400 };
  if (employeeId === actorId) {
    return { error: 'You cannot create a payroll adjustment for yourself.', status: 403 };
  }

  const effectiveFromDateKey = String(body.effectiveFromDateKey || '').trim();
  if (!isValidDateKey(effectiveFromDateKey)) {
    return { error: 'effectiveFromDateKey must be YYYY-MM-DD.', status: 400 };
  }

  const basic = parsePaiseInput(body.basicInr, 'basicInr', { required: true, allowZero: false });
  if (!basic.ok) return { error: basic.error, status: 400 };
  const hra = parsePaiseInput(body.hraInr ?? 0, 'hraInr');
  if (!hra.ok) return { error: hra.error, status: 400 };
  const special = parsePaiseInput(body.specialAllowanceInr ?? 0, 'specialAllowanceInr');
  if (!special.ok) return { error: special.error, status: 400 };
  const other = parsePaiseInput(body.otherEarningsInr ?? 0, 'otherEarningsInr');
  if (!other.ok) return { error: other.error, status: 400 };

  const emp = await db.employee.findUnique({ where: { id: employeeId }, select: { id: true, status: true } });
  if (!emp) return { error: 'Employee not found.', status: 404 };

  const settings = await getActivePayrollSettings(db);
  const pfEligible = body.pfEligible !== false;
  const esiEligible = Boolean(body.esiEligible);
  const ptEligible = Boolean(body.ptEligible);

  const monthlyGrossPaise = basic.paise + hra.paise + special.paise + other.paise;
  const employerPfPaise =
    settings?.pfEnabled && pfEligible
      ? bpsOf(Math.min(basic.paise, Number(settings.pfWageCeilingPaise ?? 1500000)), Number(settings.pfEmployerRateBps ?? 1200))
      : 0;
  const employerEsiPaise =
    settings?.esiEnabled && esiEligible && monthlyGrossPaise <= Number(settings.esiGrossCeilingPaise ?? 2100000)
      ? bpsOf(monthlyGrossPaise, Number(settings.esiEmployerRateBps ?? 325))
      : 0;
  const annualCtcPaise = (monthlyGrossPaise + employerPfPaise + employerEsiPaise) * 12;

  const customComponents = Array.isArray(body.customComponents) ? body.customComponents : [];
  const revisionReason = body.revisionReason ? String(body.revisionReason).trim().slice(0, 200) : 'Salary structure update';

  const structure = await runTxWithRetry(db, async (tx) => {
    const prevDayKey = addDaysToDateKey(effectiveFromDateKey, -1);
    await tx.salaryStructure.updateMany({
      where: { employeeId, isCurrent: true },
      data: { isCurrent: false, effectiveToDateKey: prevDayKey },
    });

    const created = await tx.salaryStructure.create({
      data: {
        employeeId,
        effectiveFromDateKey,
        effectiveToDateKey: null,
        isCurrent: true,
        basicPaise: basic.paise,
        hraPaise: hra.paise,
        specialAllowancePaise: special.paise,
        otherEarningsPaise: other.paise,
        customComponents,
        pfEligible,
        esiEligible,
        ptEligible,
        employerPfPaise,
        employerEsiPaise,
        monthlyGrossPaise,
        annualCtcPaise,
        revisionReason,
        createdById: actorId,
        version: 0,
      },
      include: { employee: { select: SAFE_PAYROLL_EMPLOYEE_SELECT } },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_SALARY_STRUCTURE_UPDATED',
        module: 'payroll',
        targetType: 'SalaryStructure',
        targetId: created.id,
        metadata: {
          employeeId,
          effectiveFromDateKey,
          monthlyGrossInr: paiseToInr(monthlyGrossPaise),
          annualCtcInr: paiseToInr(annualCtcPaise),
        },
        ipAddress,
      },
    });

    return created;
  });

  return { status: 201, structure };
}

export async function upsertEmployeeFinancialProfile({ actorId, body, ipAddress = null }, db = prisma) {
  if (!body || typeof body !== 'object') return { error: 'Invalid payload.', status: 400 };
  const employeeId = String(body.employeeId || '').trim();
  if (!isValidObjectId(employeeId)) return { error: 'Valid employeeId is required.', status: 400 };
  if (employeeId === actorId) {
    return { error: 'You cannot create a payroll adjustment for yourself.', status: 403 };
  }

  const panMasked = body.pan ? maskPan(body.pan) : null;
  if (body.pan && !panMasked) return { error: 'Invalid PAN format.', status: 400 };
  const bankAccountMasked = body.bankAccount ? maskBankAccount(body.bankAccount) : null;
  if (body.bankAccount && !bankAccountMasked) {
    return { error: 'Invalid bank account number (6-20 digits).', status: 400 };
  }

  const profile = await db.$transaction(async (tx) => {
    const saved = await tx.employeeFinancialProfile.upsert({
      where: { employeeId },
      create: {
        employeeId,
        panMasked,
        bankAccountMasked,
        bankName: body.bankName ? String(body.bankName).trim().slice(0, 80) : null,
        ifscCode: body.ifscCode ? String(body.ifscCode).trim().toUpperCase().slice(0, 15) : null,
        uanNumber: body.uanNumber ? String(body.uanNumber).trim().slice(0, 20) : null,
        updatedById: actorId,
      },
      update: {
        ...(panMasked ? { panMasked } : {}),
        ...(bankAccountMasked ? { bankAccountMasked } : {}),
        ...(body.bankName !== undefined ? { bankName: body.bankName ? String(body.bankName).trim() : null } : {}),
        ...(body.ifscCode !== undefined ? { ifscCode: body.ifscCode ? String(body.ifscCode).trim().toUpperCase() : null } : {}),
        ...(body.uanNumber !== undefined ? { uanNumber: body.uanNumber ? String(body.uanNumber).trim() : null } : {}),
        updatedById: actorId,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_FINANCIAL_PROFILE_UPDATED',
        module: 'payroll',
        targetType: 'EmployeeFinancialProfile',
        targetId: saved.id,
        metadata: { employeeId, hasPan: Boolean(saved.panMasked), hasBank: Boolean(saved.bankAccountMasked) },
        ipAddress,
      },
    });
    return saved;
  });

  return { status: 200, profile };
}

function resolveEffectiveStructureForPeriod(structures, employeeId, endDateKey) {
  const candidates = structures
    .filter(
      (s) =>
        s.employeeId === employeeId &&
        s.effectiveFromDateKey <= endDateKey &&
        (!s.effectiveToDateKey || s.effectiveToDateKey >= endDateKey)
    )
    .sort((a, b) => b.effectiveFromDateKey.localeCompare(a.effectiveFromDateKey));
  return candidates[0] || null;
}

function computeEmployeePeriodLop({
  employee,
  periodKey,
  calendarDays,
  schedules = [],
  holidays = [],
  approvedLeaves = [],
  approvedWfhs = [],
  attendanceRecords = [],
}) {
  const joiningDateKey = toCompanyDateKey(employee.joiningDate);
  const empLocation = employee.workLocation ? String(employee.workLocation).trim().toUpperCase() : null;

  const schedule =
    schedules.find((s) => empLocation && s.location === empLocation) ||
    schedules.find((s) => s.location === 'ALL') ||
    null;
  const weekendDays = new Set(Array.isArray(schedule?.weekendDays) ? schedule.weekendDays : [0, 6]);

  const holidayDates = new Set(
    holidays
      .filter((h) => !h.isOptional && (h.location === 'ALL' || (empLocation && h.location === empLocation)))
      .map((h) => h.dateKey)
  );

  const empLeaves = approvedLeaves.filter((l) => l.employeeId === employee.id);
  const empWfhs = approvedWfhs.filter((w) => w.employeeId === employee.id);
  const attMap = new Map(
    attendanceRecords
      .filter((a) => a.employeeId === employee.id)
      .map((a) => [a.attendanceDateKey, a])
  );

  let unpaidLeaveDays = 0;
  let attendanceAbsentDays = 0;
  let preJoiningDays = 0;

  for (let day = 1; day <= calendarDays; day += 1) {
    const dateKey = `${periodKey}-${String(day).padStart(2, '0')}`;

    if (joiningDateKey && dateKey < joiningDateKey) {
      preJoiningDays += 1;
      continue;
    }

    const dayOfWeek = parseDateKeyToUtcDate(dateKey).getUTCDay();
    if (weekendDays.has(dayOfWeek) || holidayDates.has(dateKey)) {
      continue;
    }

    const coveringLeave = empLeaves.find(
      (l) => l.startDateKey <= dateKey && l.endDateKey >= dateKey
    );
    const coveringWfh = empWfhs.find(
      (w) => w.startDateKey <= dateKey && w.endDateKey >= dateKey
    );
    const att = attMap.get(dateKey);

    if (coveringLeave) {
      const isPaid = coveringLeave.leaveType ? coveringLeave.leaveType.isPaid !== false : true;
      if (coveringLeave.dayMode === 'FULL_DAY') {
        if (!isPaid) {
          unpaidLeaveDays += 1;
        }
        // Full-day leave (paid or unpaid) settles the day; never double-deduct from attendance
        continue;
      }

      // Half-day leave: at most 0.5 unpaid from leave + 0.5 if attendance absent (never > 1.0)
      let dayUnpaid = isPaid ? 0 : 0.5;
      let dayAttAbsent = 0;
      if (att && att.status === 'ABSENT' && !coveringWfh) {
        dayAttAbsent = 0.5;
      }
      unpaidLeaveDays += dayUnpaid;
      attendanceAbsentDays += dayAttAbsent;
      continue;
    }

    if (coveringWfh && coveringWfh.dayMode === 'FULL_DAY') {
      continue;
    }

    if (att) {
      if (att.status === 'ABSENT') {
        attendanceAbsentDays += coveringWfh ? 0.5 : 1;
      } else if (att.status === 'HALF_DAY' && !coveringWfh) {
        attendanceAbsentDays += 0.5;
      }
      // INCOMPLETE attendance is not silently marked ABSENT per payroll policy
    }
  }

  return {
    unpaidLeaveDays,
    attendanceAbsentDays: attendanceAbsentDays + preJoiningDays,
    preJoiningDays,
  };
}

async function gatherPayrollInputsForPeriod({ periodKey, year, month }, db) {
  const calendarDays = getDaysInMonth(year, month);
  const startDateKey = `${periodKey}-01`;
  const endDateKey = `${periodKey}-${String(calendarDays).padStart(2, '0')}`;
  const financialYear = getIndianFinancialYear(year, month);

  const [
    settings,
    taxConfig,
    employees,
    structures,
    approvedLeaves,
    approvedWfhs,
    attendanceRecords,
    schedules,
    holidays,
    taxDeclarations,
  ] = await Promise.all([
    getActivePayrollSettings(db),
    db.taxConfig.findUnique({ where: { financialYear } }),
    db.employee.findMany({
      where: { status: 'Active', isDemo: false },
      select: SAFE_PAYROLL_EMPLOYEE_SELECT,
    }),
    db.salaryStructure.findMany({
      where: { effectiveFromDateKey: { lte: endDateKey } },
    }),
    db.leaveRequest.findMany({
      where: {
        status: 'APPROVED',
        startDateKey: { lte: endDateKey },
        endDateKey: { gte: startDateKey },
      },
      include: { leaveType: { select: { isPaid: true } } },
    }),
    db.wfhRequest?.findMany
      ? db.wfhRequest.findMany({
          where: {
            status: 'APPROVED',
            startDateKey: { lte: endDateKey },
            endDateKey: { gte: startDateKey },
          },
        })
      : Promise.resolve([]),
    db.attendanceRecord.findMany({
      where: {
        attendanceDateKey: { gte: startDateKey, lte: endDateKey },
      },
      select: { employeeId: true, attendanceDateKey: true, status: true },
    }),
    db.workSchedulePolicy?.findMany
      ? db.workSchedulePolicy.findMany({ where: { isActive: true } })
      : Promise.resolve([]),
    db.holiday?.findMany
      ? db.holiday.findMany({
          where: { dateKey: { gte: startDateKey, lte: endDateKey } },
        })
      : Promise.resolve([]),
    db.taxDeclaration.findMany({ where: { financialYear } }),
  ]);

  const declMap = new Map(taxDeclarations.map((d) => [d.employeeId, d]));

  const computedItems = [];
  for (const emp of employees) {
    const structure = resolveEffectiveStructureForPeriod(structures, emp.id, endDateKey);
    if (!structure) continue;

    const lopInfo = computeEmployeePeriodLop({
      employee: emp,
      periodKey,
      calendarDays,
      schedules,
      holidays,
      approvedLeaves,
      approvedWfhs,
      attendanceRecords,
    });

    const declaration = declMap.get(emp.id) || null;
    const monthlyTdsPaise = computeMonthlyTdsPaise({
      annualGrossPaise: Number(structure.monthlyGrossPaise || 0) * 12,
      declaration,
      taxConfig,
    });

    const calc = calculateEmployeePayrollItem({
      structure,
      settings,
      calendarDays,
      unpaidLeaveDays: lopInfo.unpaidLeaveDays,
      attendanceAbsentDays: lopInfo.attendanceAbsentDays,
      monthlyTdsPaise,
    });

    computedItems.push({
      employee: emp,
      structure,
      ...calc,
    });
  }

  return { settings, taxConfig, financialYear, calendarDays, computedItems };
}

export async function createOrPreviewPayrollRun(
  { periodKey: rawPeriod, actorId, previewOnly = false, ipAddress = null },
  db = prisma
) {
  const periodCheck = parsePeriodKey(rawPeriod);
  if (!periodCheck.ok) return { error: periodCheck.error, status: 400 };
  const { periodKey, year, month } = periodCheck;

  const existing = await db.payrollRun.findUnique({ where: { periodKey } });
  if (existing && !previewOnly && existing.status === 'FINALIZED') {
    return {
      error: `Payroll run for ${periodKey} is already FINALIZED and immutable.`,
      status: 409,
    };
  }

  const { settings, taxConfig, financialYear, computedItems } = await gatherPayrollInputsForPeriod(
    { periodKey, year, month },
    db
  );

  if (computedItems.length === 0) {
    return { error: 'No eligible active employees with active salary structures found.', status: 400 };
  }

  const totals = {
    totalEmployees: computedItems.length,
    totalGrossPaise: computedItems.reduce((s, i) => s + i.grossEarningsPaise, 0),
    totalDeductionsPaise: computedItems.reduce((s, i) => s + i.totalDeductionsPaise, 0),
    totalNetPayPaise: computedItems.reduce((s, i) => s + i.netPayPaise, 0),
    totalLopDays: computedItems.reduce((s, i) => s + i.lopDays, 0),
  };

  if (previewOnly) {
    return {
      status: 200,
      preview: { periodKey, financialYear, settings, totals, items: computedItems },
    };
  }

  try {
    const run = await runTxWithRetry(db, async (tx) => {
      let targetRun = await tx.payrollRun.findUnique({ where: { periodKey } });
      if (targetRun && targetRun.status === 'FINALIZED') {
        throw new Error('ALREADY_FINALIZED');
      }

      if (targetRun) {
        await tx.payrollRunItem.deleteMany({ where: { payrollRunId: targetRun.id } });
        targetRun = await tx.payrollRun.update({
          where: { id: targetRun.id },
          data: {
            status: 'DRAFT',
            ...totals,
            settingsSnapshot: { settings: settings || null, taxConfig: taxConfig || null },
            version: { increment: 1 },
          },
        });
      } else {
        targetRun = await tx.payrollRun.create({
          data: {
            periodKey,
            year,
            month,
            financialYear,
            status: 'DRAFT',
            ...totals,
            settingsSnapshot: { settings: settings || null, taxConfig: taxConfig || null },
            createdById: actorId,
            version: 0,
          },
        });
      }

      await tx.payrollRunItem.createMany({
        data: computedItems.map((i) => ({
          payrollRunId: targetRun.id,
          employeeId: i.employee.id,
          salaryStructureId: i.structure.id,
          calendarDays: i.calendarDays,
          payableDays: i.payableDays,
          unpaidLeaveDays: i.unpaidLeaveDays,
          attendanceAbsentDays: i.attendanceAbsentDays,
          lopDays: i.lopDays,
          lopDeductionPaise: i.lopDeductionPaise,
          basicPaise: i.basicPaise,
          hraPaise: i.hraPaise,
          specialAllowancePaise: i.specialAllowancePaise,
          otherEarningsPaise: i.otherEarningsPaise,
          grossEarningsPaise: i.grossEarningsPaise,
          pfEmployeePaise: i.pfEmployeePaise,
          esiEmployeePaise: i.esiEmployeePaise,
          professionalTaxPaise: i.professionalTaxPaise,
          tdsPaise: i.tdsPaise,
          otherDeductionsPaise: i.otherDeductionsPaise,
          totalDeductionsPaise: i.totalDeductionsPaise,
          netPayPaise: i.netPayPaise,
          employerPfPaise: i.employerPfPaise,
          employerEsiPaise: i.employerEsiPaise,
        })),
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_PAYROLL_RUN_COMPUTED',
          module: 'payroll',
          targetType: 'PayrollRun',
          targetId: targetRun.id,
          metadata: { periodKey, totalEmployees: totals.totalEmployees },
          ipAddress,
        },
      });

      return targetRun;
    });

    return { status: 201, payrollRun: run };
  } catch (err) {
    if (err.code === 'P2002' || err.message === 'ALREADY_FINALIZED') {
      return { error: `Payroll run for ${periodKey} conflict or already finalized.`, status: 409 };
    }
    throw err;
  }
}

export async function transitionPayrollRunStatus(
  { runId, actorId, targetStatus, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(runId)) return { error: 'Invalid payroll run id.', status: 400 };
  const nextStatus = String(targetStatus || '').trim().toUpperCase();
  const ALLOWED_PREV = {
    IN_REVIEW: ['DRAFT'],
    APPROVED: ['DRAFT', 'IN_REVIEW'],
    FINALIZED: ['APPROVED'],
  };
  if (!ALLOWED_PREV[nextStatus]) {
    return { error: 'Invalid target payroll status.', status: 400 };
  }

  const existing = await db.payrollRun.findUnique({
    where: { id: runId },
    include: {
      items: {
        include: { employee: { select: SAFE_PAYROLL_EMPLOYEE_SELECT } },
      },
    },
  });
  if (!existing) return { error: 'Payroll run not found.', status: 404 };
  if (existing.status === 'FINALIZED') {
    return { error: 'Payroll run is already FINALIZED and immutable.', status: 409 };
  }
  if (!ALLOWED_PREV[nextStatus].includes(existing.status)) {
    return {
      error: `Cannot transition payroll run from ${existing.status} to ${nextStatus}.`,
      status: 409,
    };
  }
  if (nextStatus === 'FINALIZED' && (!existing.items || existing.items.length === 0)) {
    return { error: 'Cannot finalize an empty payroll run.', status: 400 };
  }

  try {
    const updatedRun = await runTxWithRetry(db, async (tx) => {
      const claim = await tx.payrollRun.updateMany({
        where: { id: existing.id, status: existing.status, version: existing.version },
        data: {
          status: nextStatus,
          ...(nextStatus === 'APPROVED' ? { approvedById: actorId } : {}),
          ...(nextStatus === 'FINALIZED' ? { finalizedById: actorId, finalizedAt: new Date() } : {}),
          version: { increment: 1 },
        },
      });
      if (claim.count === 0) throw new Error('CONFLICT');

      if (nextStatus === 'FINALIZED') {
        const profiles = await tx.employeeFinancialProfile.findMany({
          where: { employeeId: { in: existing.items.map((i) => i.employeeId) } },
        });
        const profMap = new Map(profiles.map((p) => [p.employeeId, p]));

        await tx.payslip.createMany({
          data: existing.items.map((item) => {
            const prof = profMap.get(item.employeeId);
            return {
              payrollRunId: existing.id,
              employeeId: item.employeeId,
              periodKey: existing.periodKey,
              financialYear: existing.financialYear,
              employeeCodeSnapshot: item.employee?.employeeId || '',
              employeeNameSnapshot: item.employee?.name || '',
              departmentSnapshot: item.employee?.department || '',
              designationSnapshot: item.employee?.designation || null,
              panMaskedSnapshot: prof?.panMasked || null,
              bankAccountMaskedSnapshot: prof?.bankAccountMasked || null,
              grossEarningsPaise: item.grossEarningsPaise,
              totalDeductionsPaise: item.totalDeductionsPaise,
              netPayPaise: item.netPayPaise,
              lopDays: item.lopDays,
              earningsBreakdown: {
                basicPaise: item.basicPaise,
                hraPaise: item.hraPaise,
                specialAllowancePaise: item.specialAllowancePaise,
                otherEarningsPaise: item.otherEarningsPaise,
              },
              deductionsBreakdown: {
                pfEmployeePaise: item.pfEmployeePaise,
                esiEmployeePaise: item.esiEmployeePaise,
                professionalTaxPaise: item.professionalTaxPaise,
                tdsPaise: item.tdsPaise,
                otherDeductionsPaise: item.otherDeductionsPaise,
                lopDeductionPaise: item.lopDeductionPaise,
              },
            };
          }),
        });
      }

      await tx.auditLog.create({
        data: {
          actorId,
          action: `ADMIN_PAYROLL_RUN_${nextStatus}`,
          module: 'payroll',
          targetType: 'PayrollRun',
          targetId: existing.id,
          metadata: { periodKey: existing.periodKey, totalEmployees: existing.totalEmployees },
          ipAddress,
        },
      });

      return tx.payrollRun.findUnique({ where: { id: existing.id } });
    });

    if (nextStatus === 'FINALIZED') {
      for (const item of existing.items) {
        await notifySafe(notify, {
          employeeId: item.employeeId,
          title: `Payslip Available (${existing.periodKey})`,
          message: `Your payslip for ${existing.periodKey} has been finalized and is ready to view.`,
          type: 'success',
          link: '/employee/payroll',
        });
      }
    }

    return { status: 200, payrollRun: updatedRun };
  } catch (err) {
    if (err.message === 'CONFLICT' || err.code === 'P2002') {
      return { error: 'Concurrent payroll transition or duplicate payslip detected.', status: 409 };
    }
    throw err;
  }
}

export async function createPayrollAdjustment({ runId, actorId, body, ipAddress = null }, db = prisma) {
  if (!isValidObjectId(runId)) return { error: 'Invalid payroll run id.', status: 400 };
  const employeeId = String(body?.employeeId || '').trim();
  if (!isValidObjectId(employeeId)) return { error: 'Valid employeeId is required.', status: 400 };
  if (employeeId === actorId) {
    return { error: 'You cannot create a payroll adjustment for yourself.', status: 403 };
  }

  const type = String(body?.type || 'OTHER').trim().toUpperCase();
  if (!['ARREARS', 'BONUS', 'RECOVERY', 'STATUTORY_CORRECTION', 'OTHER'].includes(type)) {
    return { error: 'Invalid adjustment type.', status: 400 };
  }
  const deltaInr = Number(body?.deltaNetInr);
  if (!Number.isFinite(deltaInr) || deltaInr === 0 || Math.abs(deltaInr) > 10_000_000) {
    return { error: 'deltaNetInr must be a non-zero finite amount.', status: 400 };
  }
  const reason = String(body?.reason || '').trim();
  if (reason.length < 3 || reason.length > 300) {
    return { error: 'Adjustment reason is required (3-300 characters).', status: 400 };
  }

  const run = await db.payrollRun.findUnique({ where: { id: runId } });
  if (!run) return { error: 'Payroll run not found.', status: 404 };
  if (run.status !== 'FINALIZED') {
    return { error: 'Adjustments can only be added to FINALIZED payroll runs.', status: 409 };
  }

  const deltaNetPaise = inrToPaise(deltaInr);
  const adjustment = await db.$transaction(async (tx) => {
    const created = await tx.payrollAdjustment.create({
      data: {
        payrollRunId: run.id,
        employeeId,
        type,
        deltaNetPaise,
        reason,
        createdById: actorId,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_PAYROLL_ADJUSTMENT_CREATED',
        module: 'payroll',
        targetType: 'PayrollAdjustment',
        targetId: created.id,
        metadata: { payrollRunId: run.id, employeeId, type, deltaNetInr: deltaInr },
        ipAddress,
      },
    });
    return created;
  });

  return { status: 201, adjustment };
}

export async function listEmployeePayslips({ employeeId, financialYear = null }, db = prisma) {
  const where = { employeeId };
  if (financialYear && isValidFinancialYear(financialYear)) {
    where.financialYear = financialYear;
  }
  return db.payslip.findMany({
    where,
    orderBy: { periodKey: 'desc' },
    take: 36,
  });
}

export async function getAuthorizedPayslip({ payslipId, viewer }, db = prisma) {
  if (!isValidObjectId(payslipId)) return { error: 'Invalid payslip id.', status: 400 };
  const payslip = await db.payslip.findUnique({ where: { id: payslipId } });
  if (!payslip) return { error: 'Payslip not found.', status: 404 };

  const isFinanceOrSuper = viewer.role === 'FINANCE_ADMIN' || viewer.role === 'SUPER_ADMIN';
  const isOwner = payslip.employeeId === viewer.id;
  if (!isFinanceOrSuper && !isOwner) {
    return { error: 'You are not authorized to access this payslip.', status: 403 };
  }
  return { status: 200, payslip };
}

export async function upsertTaxConfig({ actorId, body, ipAddress = null }, db = prisma) {
  const financialYear = String(body?.financialYear || '').trim();
  if (!isValidFinancialYear(financialYear)) {
    return { error: 'financialYear must be in YYYY-YY format (e.g. 2026-27).', status: 400 };
  }
  if (!Array.isArray(body?.newRegimeSlabs) || !Array.isArray(body?.oldRegimeSlabs)) {
    return { error: 'newRegimeSlabs and oldRegimeSlabs arrays are required.', status: 400 };
  }
  const stdNew = parsePaiseInput(body.standardDeductionNewInr ?? 75000, 'standardDeductionNewInr');
  if (!stdNew.ok) return { error: stdNew.error, status: 400 };
  const stdOld = parsePaiseInput(body.standardDeductionOldInr ?? 50000, 'standardDeductionOldInr');
  if (!stdOld.ok) return { error: stdOld.error, status: 400 };
  const cessRateBps = Number(body.cessRateBps ?? 400);
  if (!Number.isInteger(cessRateBps) || cessRateBps < 0 || cessRateBps > 2000) {
    return { error: 'cessRateBps must be 0-2000.', status: 400 };
  }

  const config = await db.$transaction(async (tx) => {
    const saved = await tx.taxConfig.upsert({
      where: { financialYear },
      create: {
        financialYear,
        newRegimeSlabs: body.newRegimeSlabs,
        oldRegimeSlabs: body.oldRegimeSlabs,
        standardDeductionNewPaise: stdNew.paise,
        standardDeductionOldPaise: stdOld.paise,
        cessRateBps,
        isActive: body.isActive !== false,
        updatedById: actorId,
      },
      update: {
        newRegimeSlabs: body.newRegimeSlabs,
        oldRegimeSlabs: body.oldRegimeSlabs,
        standardDeductionNewPaise: stdNew.paise,
        standardDeductionOldPaise: stdOld.paise,
        cessRateBps,
        isActive: body.isActive !== false,
        updatedById: actorId,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_TAX_CONFIG_UPDATED',
        module: 'payroll',
        targetType: 'TaxConfig',
        targetId: saved.id,
        metadata: { financialYear },
        ipAddress,
      },
    });
    return saved;
  });

  return { status: 200, taxConfig: config };
}

export async function submitEmployeeTaxDeclaration({ employeeId, body, ipAddress = null }, db = prisma) {
  const financialYear = String(body?.financialYear || '').trim();
  if (!isValidFinancialYear(financialYear)) {
    return { error: 'financialYear must be YYYY-YY.', status: 400 };
  }
  const regime = String(body?.regime || 'NEW').trim().toUpperCase();
  if (regime !== 'NEW' && regime !== 'OLD') {
    return { error: 'regime must be NEW or OLD.', status: 400 };
  }

  const sec80c = parsePaiseInput(body?.section80CInr ?? 0, 'section80CInr');
  if (!sec80c.ok) return { error: sec80c.error, status: 400 };
  const sec80d = parsePaiseInput(body?.section80DInr ?? 0, 'section80DInr');
  if (!sec80d.ok) return { error: sec80d.error, status: 400 };
  const hra = parsePaiseInput(body?.hraExemptionInr ?? 0, 'hraExemptionInr');
  if (!hra.ok) return { error: hra.error, status: 400 };
  const other = parsePaiseInput(body?.otherExemptionsInr ?? 0, 'otherExemptionsInr');
  if (!other.ok) return { error: other.error, status: 400 };

  const declaration = await db.$transaction(async (tx) => {
    const saved = await tx.taxDeclaration.upsert({
      where: { employeeId_financialYear: { employeeId, financialYear } },
      create: {
        employeeId,
        financialYear,
        regime,
        section80CPaise: sec80c.paise,
        section80DPaise: sec80d.paise,
        hraExemptionPaise: hra.paise,
        otherExemptionsPaise: other.paise,
        status: 'SUBMITTED',
        version: 0,
      },
      update: {
        regime,
        section80CPaise: sec80c.paise,
        section80DPaise: sec80d.paise,
        hraExemptionPaise: hra.paise,
        otherExemptionsPaise: other.paise,
        status: 'SUBMITTED',
        version: { increment: 1 },
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: employeeId,
        action: 'EMPLOYEE_TAX_DECLARATION_SUBMITTED',
        module: 'payroll',
        targetType: 'TaxDeclaration',
        targetId: saved.id,
        metadata: { financialYear, regime },
        ipAddress,
      },
    });
    return saved;
  });

  return { status: 200, declaration };
}

export async function reviewTaxDeclaration(
  { declarationId, actorId, status, comment = null, ipAddress = null },
  db = prisma
) {
  if (!isValidObjectId(declarationId)) return { error: 'Invalid declaration id.', status: 400 };
  const nextStatus = String(status || '').trim().toUpperCase();
  if (nextStatus !== 'VERIFIED' && nextStatus !== 'REJECTED') {
    return { error: 'status must be VERIFIED or REJECTED.', status: 400 };
  }
  const existing = await db.taxDeclaration.findUnique({ where: { id: declarationId } });
  if (!existing) return { error: 'Tax declaration not found.', status: 404 };
  if (existing.employeeId === actorId) {
    return { error: 'Self-verification of tax declaration is not permitted.', status: 403 };
  }

  const updated = await db.$transaction(async (tx) => {
    const saved = await tx.taxDeclaration.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        reviewerComment: comment ? String(comment).trim() : null,
        reviewedById: actorId,
        reviewedAt: new Date(),
        version: { increment: 1 },
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: `ADMIN_TAX_DECLARATION_${nextStatus}`,
        module: 'payroll',
        targetType: 'TaxDeclaration',
        targetId: existing.id,
        metadata: { employeeId: existing.employeeId, financialYear: existing.financialYear },
        ipAddress,
      },
    });
    return saved;
  });

  return { status: 200, declaration: updated };
}

export async function generatePayrollReport(
  { periodKey = null, financialYear = null, format = 'json' },
  db = prisma
) {
  const where = {};
  if (periodKey) {
    const p = parsePeriodKey(periodKey);
    if (!p.ok) return { error: p.error, status: 400 };
    where.periodKey = p.periodKey;
  } else if (financialYear && isValidFinancialYear(financialYear)) {
    where.financialYear = financialYear;
  }

  const runs = await db.payrollRun.findMany({
    where,
    orderBy: { periodKey: 'desc' },
    take: 24,
    include: {
      items: {
        include: { employee: { select: SAFE_PAYROLL_EMPLOYEE_SELECT } },
      },
    },
  });

  const deptTotals = {};
  let totalGrossPaise = 0;
  let totalDeductionsPaise = 0;
  let totalNetPayPaise = 0;
  let totalLopDays = 0;

  const flatRows = [];
  for (const run of runs) {
    for (const item of run.items || []) {
      const dept = item.employee?.department || 'Unassigned';
      deptTotals[dept] = (deptTotals[dept] || 0) + item.grossEarningsPaise;
      totalGrossPaise += item.grossEarningsPaise;
      totalDeductionsPaise += item.totalDeductionsPaise;
      totalNetPayPaise += item.netPayPaise;
      totalLopDays += item.lopDays;

      flatRows.push({
        periodKey: run.periodKey,
        status: run.status,
        employeeCode: item.employee?.employeeId || '',
        employeeName: item.employee?.name || '',
        department: dept,
        grossInr: paiseToInr(item.grossEarningsPaise),
        deductionsInr: paiseToInr(item.totalDeductionsPaise),
        netPayInr: paiseToInr(item.netPayPaise),
        lopDays: item.lopDays,
      });
    }
  }

  const summary = {
    runCount: runs.length,
    totalGrossInr: paiseToInr(totalGrossPaise),
    totalDeductionsInr: paiseToInr(totalDeductionsPaise),
    totalNetPayInr: paiseToInr(totalNetPayPaise),
    totalLopDays,
    departmentCostsInr: Object.fromEntries(
      Object.entries(deptTotals).map(([k, v]) => [k, paiseToInr(v)])
    ),
  };

  if (format === 'csv') {
    const header = [
      'Period',
      'Run Status',
      'Employee Code',
      'Employee Name',
      'Department',
      'Gross (INR)',
      'Deductions (INR)',
      'Net Pay (INR)',
      'LOP Days',
    ]
      .map(escapeCsvCell)
      .join(',');
    const lines = flatRows.map((r) =>
      [
        r.periodKey,
        r.status,
        r.employeeCode,
        r.employeeName,
        r.department,
        r.grossInr,
        r.deductionsInr,
        r.netPayInr,
        r.lopDays,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    return { status: 200, format: 'csv', csv: [header, ...lines].join('\n'), summary };
  }

  return { status: 200, format: 'json', summary, rows: flatRows, runs };
}
