import { prisma } from './prisma.js';
import { addDaysToDateKey, getCompanyTodayKey, toCompanyDateKey } from './leaveDates.js';

export const ELIGIBILITY_MODES = ['ALL', 'EMPLOYMENT_TYPE', 'TENURE', 'HR_ASSIGNED'];
export const ACCRUAL_FREQUENCIES = ['ANNUAL', 'MONTHLY', 'NONE'];

export const SAFE_ELIGIBILITY_EMPLOYEE_SELECT = {
  id: true,
  employeeId: true,
  name: true,
  department: true,
  designation: true,
  employmentType: true,
  status: true,
};

export const PUBLIC_LEAVE_TYPE_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  isPaid: true,
  tracksBalance: true,
  usesCreditLedger: true,
  allowHalfDay: true,
  maxConsecutiveDays: true,
  countWeekends: true,
  countHolidays: true,
  requiresDocument: true,
  documentThresholdDays: true,
};

export async function readJsonBody(request) {
  try {
    const data = await request.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: 'Request body must be a JSON object.' };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'Malformed JSON payload.' };
  }
}

function isFiniteNonNegative(val) {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

function parseStrictBoolean(value, fieldName, fallback) {
  if (value === undefined) {
    return { ok: true, value: fallback };
  }
  if (typeof value !== 'boolean') {
    return { ok: false, error: `${fieldName} must be a boolean.` };
  }
  return { ok: true, value };
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];
  const unique = new Set();
  for (const item of value) {
    const trimmed = String(item || '').trim();
    if (trimmed) unique.add(trimmed);
  }
  return Array.from(unique);
}

export function validateLeaveTypePayload(body, { isUpdate = false, existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const merged = isUpdate && existing ? { ...existing, ...body } : { ...body };

  let code = existing?.code;
  if (!isUpdate) {
    code = String(body.code || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]{1,31}$/.test(code)) {
      return {
        error: 'Leave type code must be 2-32 characters, start with A-Z, and contain only A-Z, 0-9, or _.',
      };
    }
  } else if (body.code !== undefined && String(body.code).trim().toUpperCase() !== existing.code) {
    return { error: 'Leave type code cannot be changed after creation.' };
  }

  const name = String(merged.name || '').trim();
  if (name.length < 2 || name.length > 80) {
    return { error: 'Leave type name must be between 2 and 80 characters.' };
  }

  const description =
    merged.description === null || merged.description === undefined || merged.description === ''
      ? null
      : String(merged.description).trim();
  if (description && description.length > 300) {
    return { error: 'Description must be 300 characters or fewer.' };
  }

  const isPaidRes = parseStrictBoolean(body.isPaid, 'isPaid', existing?.isPaid ?? true);
  if (!isPaidRes.ok) return { error: isPaidRes.error };
  const isPaid = isPaidRes.value;

  const isActiveRes = parseStrictBoolean(body.isActive, 'isActive', existing?.isActive ?? true);
  if (!isActiveRes.ok) return { error: isActiveRes.error };
  const isActive = isActiveRes.value;

  const usesCreditLedgerRes = parseStrictBoolean(
    body.usesCreditLedger,
    'usesCreditLedger',
    existing?.usesCreditLedger ?? false
  );
  if (!usesCreditLedgerRes.ok) return { error: usesCreditLedgerRes.error };
  const usesCreditLedger = usesCreditLedgerRes.value;

  const tracksBalanceRes = parseStrictBoolean(
    body.tracksBalance,
    'tracksBalance',
    isUpdate && body.isPaid === false ? false : existing?.tracksBalance ?? (isPaid && !usesCreditLedger)
  );
  if (!tracksBalanceRes.ok) return { error: tracksBalanceRes.error };
  let tracksBalance = tracksBalanceRes.value;

  const allowHalfDayRes = parseStrictBoolean(body.allowHalfDay, 'allowHalfDay', existing?.allowHalfDay ?? true);
  if (!allowHalfDayRes.ok) return { error: allowHalfDayRes.error };
  const allowHalfDay = allowHalfDayRes.value;

  const allowNegativeRes = parseStrictBoolean(
    body.allowNegativeBalance,
    'allowNegativeBalance',
    isUpdate && body.isPaid === false ? false : existing?.allowNegativeBalance ?? false
  );
  if (!allowNegativeRes.ok) return { error: allowNegativeRes.error };
  let allowNegativeBalance = allowNegativeRes.value;

  const carryForwardRes = parseStrictBoolean(
    body.carryForwardAllowed,
    'carryForwardAllowed',
    isUpdate && body.isPaid === false ? false : existing?.carryForwardAllowed ?? false
  );
  if (!carryForwardRes.ok) return { error: carryForwardRes.error };
  let carryForwardAllowed = carryForwardRes.value;

  const countWeekendsRes = parseStrictBoolean(body.countWeekends, 'countWeekends', existing?.countWeekends ?? false);
  if (!countWeekendsRes.ok) return { error: countWeekendsRes.error };
  const countWeekends = countWeekendsRes.value;

  const countHolidaysRes = parseStrictBoolean(body.countHolidays, 'countHolidays', existing?.countHolidays ?? false);
  if (!countHolidaysRes.ok) return { error: countHolidaysRes.error };
  const countHolidays = countHolidaysRes.value;

  const requiresDocRes = parseStrictBoolean(
    body.requiresDocument,
    'requiresDocument',
    existing?.requiresDocument ?? false
  );
  if (!requiresDocRes.ok) return { error: requiresDocRes.error };
  const requiresDocument = requiresDocRes.value;

  const switchingPaidToUnpaid = isUpdate && existing?.isPaid === true && body.isPaid === false;

  let annualAllocation =
    body.annualAllocation !== undefined
      ? Number(body.annualAllocation)
      : switchingPaidToUnpaid
        ? 0
        : existing?.annualAllocation ?? 0;

  let accrualFrequency =
    body.accrualFrequency !== undefined
      ? String(body.accrualFrequency).trim().toUpperCase()
      : switchingPaidToUnpaid
        ? 'NONE'
        : existing?.accrualFrequency ?? (isPaid && !usesCreditLedger ? 'ANNUAL' : 'NONE');

  let maxNegativeDays =
    body.maxNegativeDays !== undefined
      ? Number(body.maxNegativeDays)
      : switchingPaidToUnpaid
        ? 0
        : existing?.maxNegativeDays ?? 0;

  let maxCarryForwardDays =
    body.maxCarryForwardDays !== undefined
      ? Number(body.maxCarryForwardDays)
      : switchingPaidToUnpaid
        ? 0
        : existing?.maxCarryForwardDays ?? 0;

  const maxConsecutiveDays =
    merged.maxConsecutiveDays === null || merged.maxConsecutiveDays === undefined || merged.maxConsecutiveDays === ''
      ? null
      : Number(merged.maxConsecutiveDays);

  const documentThresholdDays =
    merged.documentThresholdDays === null ||
    merged.documentThresholdDays === undefined ||
    merged.documentThresholdDays === ''
      ? null
      : Number(merged.documentThresholdDays);

  const compOffExpiryDays =
    merged.compOffExpiryDays !== undefined ? merged.compOffExpiryDays : 90;

  const compOffRequireAttendanceRes = parseStrictBoolean(
    body.compOffRequireAttendance,
    'compOffRequireAttendance',
    existing?.compOffRequireAttendance ?? false
  );
  if (!compOffRequireAttendanceRes.ok) return { error: compOffRequireAttendanceRes.error };
  const compOffRequireAttendance = compOffRequireAttendanceRes.value;

  const compOffMinWorkMinutes =
    merged.compOffMinWorkMinutes === null ||
    merged.compOffMinWorkMinutes === undefined ||
    merged.compOffMinWorkMinutes === ''
      ? null
      : Number(merged.compOffMinWorkMinutes);

  const eligibilityMode = String(merged.eligibilityMode || 'ALL').trim().toUpperCase();
  const eligibleEmploymentTypes = normalizeStringArray(merged.eligibleEmploymentTypes);
  const minTenureDays = merged.minTenureDays !== undefined ? Number(merged.minTenureDays) : 0;

  if (!ACCRUAL_FREQUENCIES.includes(accrualFrequency)) {
    return { error: `accrualFrequency must be one of: ${ACCRUAL_FREQUENCIES.join(', ')}.` };
  }
  if (!ELIGIBILITY_MODES.includes(eligibilityMode)) {
    return { error: `eligibilityMode must be one of: ${ELIGIBILITY_MODES.join(', ')}.` };
  }
  if (!isFiniteNonNegative(annualAllocation) || annualAllocation > 365) {
    return { error: 'annualAllocation must be a number between 0 and 365.' };
  }
  if (!isFiniteNonNegative(maxNegativeDays) || maxNegativeDays > 365) {
    return { error: 'maxNegativeDays must be a number between 0 and 365.' };
  }
  if (!isFiniteNonNegative(maxCarryForwardDays) || maxCarryForwardDays > 365) {
    return { error: 'maxCarryForwardDays must be a number between 0 and 365.' };
  }
  if (
    maxConsecutiveDays !== null &&
    (!Number.isInteger(maxConsecutiveDays) || maxConsecutiveDays < 1 || maxConsecutiveDays > 365)
  ) {
    return { error: 'maxConsecutiveDays must be null or an integer between 1 and 365.' };
  }
  if (
    documentThresholdDays !== null &&
    (!isFiniteNonNegative(documentThresholdDays) || documentThresholdDays > 365)
  ) {
    return { error: 'documentThresholdDays must be null or a non-negative number.' };
  }
  if (typeof compOffExpiryDays !== 'number' || !Number.isInteger(compOffExpiryDays) || compOffExpiryDays < 1 || compOffExpiryDays > 365) {
    return { error: 'compOffExpiryDays must be a positive whole number between 1 and 365.' };
  }
  if (
    compOffMinWorkMinutes !== null &&
    (!Number.isInteger(compOffMinWorkMinutes) || compOffMinWorkMinutes < 1 || compOffMinWorkMinutes > 1440)
  ) {
    return { error: 'compOffMinWorkMinutes must be null or an integer between 1 and 1440.' };
  }
  if (!Number.isInteger(minTenureDays) || minTenureDays < 0 || minTenureDays > 3650) {
    return { error: 'minTenureDays must be an integer between 0 and 3650.' };
  }

  if (!isPaid) {
    if (body.tracksBalance === true) {
      return { error: 'Unpaid leave cannot enable tracksBalance.' };
    }
    if (body.usesCreditLedger === true || (usesCreditLedger && body.usesCreditLedger !== false)) {
      return { error: 'Unpaid leave cannot use Comp-Off credit ledger.' };
    }
    if (body.carryForwardAllowed === true || maxCarryForwardDays > 0) {
      return { error: 'Unpaid leave cannot enable carry-forward.' };
    }
    if (body.allowNegativeBalance === true || maxNegativeDays > 0) {
      return { error: 'Unpaid leave cannot enable negative balance tracking.' };
    }
    if (body.annualAllocation !== undefined && annualAllocation > 0) {
      return { error: 'Unpaid leave must have annualAllocation of 0.' };
    }
    tracksBalance = false;
    allowNegativeBalance = false;
    maxNegativeDays = 0;
    carryForwardAllowed = false;
    maxCarryForwardDays = 0;
    annualAllocation = 0;
    accrualFrequency = 'NONE';
  } else if (usesCreditLedger) {
    if (body.tracksBalance === true) {
      return { error: 'Credit-ledger leave (Comp-Off) cannot enable LeaveBalance tracking.' };
    }
    if (allowNegativeBalance || maxNegativeDays > 0) {
      return { error: 'Credit-ledger leave cannot allow negative balances.' };
    }
    if (carryForwardAllowed || maxCarryForwardDays > 0) {
      return { error: 'Credit-ledger leave cannot enable annual carry-forward.' };
    }
    if (annualAllocation > 0) {
      return { error: 'Credit-ledger leave must have annualAllocation of 0.' };
    }
    tracksBalance = false;
    accrualFrequency = 'NONE';
  } else if (!tracksBalance) {
    if (allowNegativeBalance || maxNegativeDays > 0 || carryForwardAllowed || maxCarryForwardDays > 0 || annualAllocation > 0) {
      return {
        error: 'Leave types with tracksBalance=false cannot configure allocations, carry-forward, or negative balances.',
      };
    }
  } else {
    if (!allowNegativeBalance && maxNegativeDays > 0) {
      return { error: 'maxNegativeDays must be 0 when allowNegativeBalance is false.' };
    }
    if (!carryForwardAllowed && maxCarryForwardDays > 0) {
      return { error: 'maxCarryForwardDays must be 0 when carryForwardAllowed is false.' };
    }
  }

  if (eligibilityMode === 'EMPLOYMENT_TYPE' && eligibleEmploymentTypes.length === 0) {
    return { error: 'eligibleEmploymentTypes must contain at least one employment type for EMPLOYMENT_TYPE mode.' };
  }

  return {
    data: {
      code,
      name,
      description,
      isPaid,
      isActive,
      tracksBalance,
      usesCreditLedger,
      annualAllocation,
      accrualFrequency,
      allowHalfDay,
      allowNegativeBalance,
      maxNegativeDays,
      maxConsecutiveDays,
      carryForwardAllowed,
      maxCarryForwardDays,
      countWeekends,
      countHolidays,
      requiresDocument,
      documentThresholdDays,
      compOffExpiryDays,
      compOffRequireAttendance,
      compOffMinWorkMinutes,
      eligibilityMode,
      eligibleEmploymentTypes: eligibilityMode === 'EMPLOYMENT_TYPE' ? eligibleEmploymentTypes : [],
      minTenureDays: eligibilityMode === 'TENURE' ? minTenureDays : 0,
    },
  };
}

export function evaluateLeaveEligibility(
  employee,
  leaveType,
  { todayKey = getCompanyTodayKey(), hasHrEligibility = false } = {}
) {
  if (!employee || employee.status !== 'Active') {
    return { eligible: false, reason: 'Employee account is not active.' };
  }
  if (!leaveType || !leaveType.isActive) {
    return { eligible: false, reason: 'Leave type is inactive.' };
  }

  switch (leaveType.eligibilityMode) {
    case 'ALL':
      return { eligible: true, reason: null };

    case 'EMPLOYMENT_TYPE': {
      const allowed = Array.isArray(leaveType.eligibleEmploymentTypes)
        ? leaveType.eligibleEmploymentTypes
        : [];
      const empType = String(employee.employmentType || '').trim();
      if (empType && allowed.includes(empType)) {
        return { eligible: true, reason: null };
      }
      return { eligible: false, reason: 'Employment type is not eligible for this leave type.' };
    }

    case 'TENURE': {
      const minDays = Number(leaveType.minTenureDays || 0);
      if (minDays <= 0) {
        return { eligible: true, reason: null };
      }
      const joiningDateKey = toCompanyDateKey(employee.joiningDate);
      if (!joiningDateKey) {
        return { eligible: false, reason: 'Joining date is required for tenure-based eligibility.' };
      }
      const cutoffDateKey = addDaysToDateKey(todayKey, -minDays);
      if (joiningDateKey <= cutoffDateKey) {
        return { eligible: true, reason: null };
      }
      return {
        eligible: false,
        reason: `Requires at least ${minDays} days of tenure (eligible from joining date on or before ${cutoffDateKey}).`,
      };
    }

    case 'HR_ASSIGNED':
      return hasHrEligibility
        ? { eligible: true, reason: null }
        : { eligible: false, reason: 'Requires explicit HR eligibility assignment.' };

    default:
      return { eligible: false, reason: 'Unsupported eligibility mode.' };
  }
}

export async function listAdminLeaveTypes({ includeInactive = true } = {}, db = prisma) {
  return db.leaveType.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
  });
}

export async function createLeaveType({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateLeaveTypePayload(body, { isUpdate: false });
  if (validated.error) {
    return { error: validated.error, status: 400 };
  }

  try {
    const leaveType = await db.$transaction(async (tx) => {
      const created = await tx.leaveType.create({
        data: validated.data,
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_LEAVE_TYPE_CREATED',
          module: 'leave',
          targetType: 'LeaveType',
          targetId: created.id,
          metadata: {
            code: created.code,
            isPaid: created.isPaid,
            tracksBalance: created.tracksBalance,
            usesCreditLedger: created.usesCreditLedger,
            annualAllocation: created.annualAllocation,
            eligibilityMode: created.eligibilityMode,
          },
          ipAddress,
        },
      });

      return created;
    });

    return { leaveType, status: 201 };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'A leave type with this code already exists.', status: 409 };
    }
    throw err;
  }
}

export async function updateLeaveType({ id, actorId, body, ipAddress = null }, db = prisma) {
  return db.$transaction(async (tx) => {
    const existing = await tx.leaveType.findUnique({ where: { id } });
    if (!existing) {
      return { error: 'Leave type not found.', status: 404 };
    }

    const validated = validateLeaveTypePayload(body, { isUpdate: true, existing });
    if (validated.error) {
      return { error: validated.error, status: 400 };
    }

    const { code: _ignoredCode, ...updateData } = validated.data;
    const changedFields = {};
    for (const [key, nextVal] of Object.entries(updateData)) {
      const prevVal = existing[key];
      if (JSON.stringify(prevVal) !== JSON.stringify(nextVal)) {
        changedFields[key] = { from: prevVal, to: nextVal };
      }
    }

    const leaveType = await tx.leaveType.update({
      where: { id },
      data: updateData,
    });

    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_LEAVE_TYPE_UPDATED',
        module: 'leave',
        targetType: 'LeaveType',
        targetId: leaveType.id,
        metadata: {
          code: leaveType.code,
          changedFields,
        },
        ipAddress,
      },
    });

    return { leaveType, status: 200 };
  });
}

export async function listLeaveTypeEligibility({ leaveTypeId }, db = prisma) {
  const leaveType = await db.leaveType.findUnique({ where: { id: leaveTypeId } });
  if (!leaveType) {
    return { error: 'Leave type not found.', status: 404 };
  }

  const records = await db.employeeLeaveEligibility.findMany({
    where: { leaveTypeId },
    orderBy: { createdAt: 'desc' },
    include: {
      employee: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
    },
  });

  return { leaveType, records, status: 200 };
}

export async function grantLeaveTypeEligibility(
  { leaveTypeId, employeeId, actorId, ipAddress = null },
  db = prisma
) {
  try {
    return await db.$transaction(async (tx) => {
      const leaveType = await tx.leaveType.findUnique({ where: { id: leaveTypeId } });
      if (!leaveType) {
        return { error: 'Leave type not found.', status: 404 };
      }
      if (leaveType.eligibilityMode !== 'HR_ASSIGNED') {
        return {
          error: 'Eligibility assignments can only be managed for HR_ASSIGNED leave types.',
          status: 400,
        };
      }

      const employee = await tx.employee.findUnique({
        where: { id: employeeId },
        select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT,
      });
      if (!employee) {
        return { error: 'Target employee not found.', status: 404 };
      }
      if (employee.status !== 'Active') {
        return { error: 'Cannot assign leave eligibility to an inactive employee.', status: 400 };
      }

      const eligibility = await tx.employeeLeaveEligibility.create({
        data: {
          employeeId,
          leaveTypeId,
          grantedById: actorId,
        },
        include: {
          employee: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_LEAVE_ELIGIBILITY_GRANTED',
          module: 'leave',
          targetType: 'EmployeeLeaveEligibility',
          targetId: eligibility.id,
          metadata: { leaveTypeCode: leaveType.code, employeeId: employee.employeeId },
          ipAddress,
        },
      });

      return { eligibility, status: 201 };
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'Employee is already assigned eligibility for this leave type.', status: 409 };
    }
    throw err;
  }
}

export async function revokeLeaveTypeEligibility(
  { leaveTypeId, employeeId, actorId, ipAddress = null },
  db = prisma
) {
  return db.$transaction(async (tx) => {
    const leaveType = await tx.leaveType.findUnique({ where: { id: leaveTypeId } });
    if (!leaveType) {
      return { error: 'Leave type not found.', status: 404 };
    }

    const deleted = await tx.employeeLeaveEligibility.deleteMany({
      where: { leaveTypeId, employeeId },
    });

    if (deleted.count === 0) {
      return { error: 'Eligibility assignment not found.', status: 404 };
    }

    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_LEAVE_ELIGIBILITY_REVOKED',
        module: 'leave',
        targetType: 'EmployeeLeaveEligibility',
        targetId: `${leaveTypeId}:${employeeId}`,
        metadata: { leaveTypeCode: leaveType.code, targetEmployeeObjectId: employeeId },
        ipAddress,
      },
    });

    return { removed: true, status: 200 };
  });
}

function projectPublicLeaveType(lt) {
  return {
    id: lt.id,
    code: lt.code,
    name: lt.name,
    description: lt.description ?? null,
    isPaid: lt.isPaid,
    tracksBalance: lt.tracksBalance,
    usesCreditLedger: lt.usesCreditLedger,
    allowHalfDay: lt.allowHalfDay,
    maxConsecutiveDays: lt.maxConsecutiveDays ?? null,
    countWeekends: lt.countWeekends,
    countHolidays: lt.countHolidays,
    requiresDocument: lt.requiresDocument,
    documentThresholdDays: lt.documentThresholdDays ?? null,
  };
}

export async function listEligibleLeaveTypesForEmployee(
  employee,
  { todayKey = getCompanyTodayKey() } = {},
  db = prisma
) {
  const [activeTypes, assignments] = await Promise.all([
    db.leaveType.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    }),
    db.employeeLeaveEligibility.findMany({
      where: { employeeId: employee.id },
      select: { leaveTypeId: true },
    }),
  ]);

  const assignedIds = new Set(assignments.map((a) => a.leaveTypeId));
  return activeTypes
    .filter((lt) =>
      evaluateLeaveEligibility(employee, lt, {
        todayKey,
        hasHrEligibility: assignedIds.has(lt.id),
      }).eligible
    )
    .map(projectPublicLeaveType);
}
