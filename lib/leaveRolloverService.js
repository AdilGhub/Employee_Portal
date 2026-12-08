import { randomUUID } from 'node:crypto';
import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { getCompanyTodayKey } from './leaveDates.js';
import {
  evaluateLeaveEligibility,
  SAFE_ELIGIBILITY_EMPLOYEE_SELECT,
} from './leaveTypeService.js';
import {
  BalanceConflictError,
  computeAnnualAllocationForYear,
  parseBalanceYear,
} from './leaveBalanceService.js';

export const ROLLOVER_BATCH_SIZE = 25;
export const ROLLOVER_LEASE_TTL_MS = 60_000;

export class LeaseLostError extends Error {
  constructor(message = 'Rollover run lease was lost to another worker.') {
    super(message);
    this.name = 'LeaseLostError';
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

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Post-commit rollover notification failed:', err?.message || err);
  }
}

async function refreshRunLease({ runId, lockToken, leaseTtlMs = ROLLOVER_LEASE_TTL_MS, now = new Date() }, db) {
  const res = await db.leaveRolloverRun.updateMany({
    where: {
      id: runId,
      lockToken,
      status: 'IN_PROGRESS',
    },
    data: {
      leaseExpiresAt: new Date(now.getTime() + leaseTtlMs),
    },
  });
  if (res.count === 0) {
    throw new LeaseLostError();
  }
}

async function releaseRunOnFailure({ runId, lockToken }, db) {
  try {
    await db.leaveRolloverRun.updateMany({
      where: {
        id: runId,
        lockToken,
        status: 'IN_PROGRESS',
      },
      data: {
        status: 'FAILED',
        lockToken: null,
        leaseExpiresAt: null,
      },
    });
  } catch (releaseErr) {
    console.error('Failed to release rollover run lock after error:', releaseErr?.message || releaseErr);
  }
}

export function validateRolloverYears(sourceYearInput, targetYearInput) {
  const fromRes = parseBalanceYear(sourceYearInput, null);
  if (!fromRes.ok || fromRes.year === null) {
    return { ok: false, error: 'Valid sourceYear (2000-2100) is required.' };
  }
  const toRes = parseBalanceYear(targetYearInput, fromRes.year + 1);
  if (!toRes.ok || toRes.year === null) {
    return { ok: false, error: 'Valid targetYear (2000-2100) is required.' };
  }
  if (toRes.year !== fromRes.year + 1) {
    return { ok: false, error: 'targetYear must be exactly sourceYear + 1.' };
  }
  return { ok: true, fromYear: fromRes.year, toYear: toRes.year };
}

export function calculateRolloverForBalance({
  sourceBalance,
  employee,
  leaveType,
  fromYear,
  toYear,
  todayKey = getCompanyTodayKey(),
  hasHrEligibility = false,
}) {
  if (!employee || employee.status !== 'Active') {
    return { eligible: false, exclusionReason: 'Employee account is inactive.' };
  }
  if (!leaveType || !leaveType.isActive) {
    return { eligible: false, exclusionReason: 'Leave type is inactive.' };
  }
  if (!leaveType.isPaid) {
    return { eligible: false, exclusionReason: 'Unpaid leave is excluded from rollover.' };
  }
  if (leaveType.usesCreditLedger) {
    return {
      eligible: false,
      exclusionReason: 'Comp-Off credit ledger is excluded from annual leave rollover.',
    };
  }
  if (!leaveType.tracksBalance) {
    return { eligible: false, exclusionReason: 'Non-balance-tracked leave type is excluded.' };
  }
  if (!leaveType.carryForwardAllowed) {
    return { eligible: false, exclusionReason: 'Leave type policy does not permit carry-forward.' };
  }

  const elig = evaluateLeaveEligibility(employee, leaveType, { todayKey, hasHrEligibility });
  if (!elig.eligible) {
    return { eligible: false, exclusionReason: elig.reason || 'Employee is ineligible.' };
  }

  const sourceAvailableDays = Number(sourceBalance?.availableDays ?? 0);
  const sourcePendingDays = Number(sourceBalance?.pendingDays ?? 0);
  const eligibleUnusedDays = Math.max(0, sourceAvailableDays);
  const maxCarryForwardDays = Math.max(0, Number(leaveType.maxCarryForwardDays ?? 0));
  const carriedForwardDays = Math.min(eligibleUnusedDays, maxCarryForwardDays);
  const targetAllocatedDays = computeAnnualAllocationForYear(employee, leaveType, toYear);

  return {
    eligible: true,
    exclusionReason: null,
    fromYear,
    toYear,
    sourceAvailableDays,
    sourcePendingDays,
    eligibleUnusedDays,
    maxCarryForwardDays,
    carriedForwardDays,
    targetAllocatedDays,
    expiryDateKey: null, // Not configured in current LeaveType/LeaveBalance schema
  };
}

async function gatherRolloverCandidates(
  { fromYear, toYear, todayKey = getCompanyTodayKey() },
  db = prisma
) {
  const [employees, leaveTypes, sourceBalances, eligibilities] = await Promise.all([
    db.employee.findMany({
      orderBy: { id: 'asc' },
      select: {
        ...SAFE_ELIGIBILITY_EMPLOYEE_SELECT,
        joiningDate: true,
      },
    }),
    db.leaveType.findMany({
      orderBy: { id: 'asc' },
    }),
    db.leaveBalance.findMany({
      where: { year: fromYear },
    }),
    db.employeeLeaveEligibility.findMany({
      select: { employeeId: true, leaveTypeId: true },
    }),
  ]);

  const balanceMap = new Map(
    sourceBalances.map((b) => [`${b.employeeId}:${b.leaveTypeId}`, b])
  );
  const eligSet = new Set(eligibilities.map((e) => `${e.employeeId}:${e.leaveTypeId}`));

  const eligibleItems = [];
  const excludedItems = [];
  const eligibleEmployeeIds = new Set();

  for (const emp of employees) {
    for (const lt of leaveTypes) {
      const sourceBalance = balanceMap.get(`${emp.id}:${lt.id}`) || null;
      const calc = calculateRolloverForBalance({
        sourceBalance,
        employee: emp,
        leaveType: lt,
        fromYear,
        toYear,
        todayKey,
        hasHrEligibility: eligSet.has(`${emp.id}:${lt.id}`),
      });

      if (calc.eligible) {
        eligibleEmployeeIds.add(emp.id);
        eligibleItems.push({
          employeeId: emp.id,
          employeeCode: emp.employeeId,
          employeeName: emp.name,
          leaveTypeId: lt.id,
          leaveTypeCode: lt.code,
          leaveTypeName: lt.name,
          sourceAvailableDays: calc.sourceAvailableDays,
          sourcePendingDays: calc.sourcePendingDays,
          eligibleUnusedDays: calc.eligibleUnusedDays,
          maxCarryForwardDays: calc.maxCarryForwardDays,
          carriedForwardDays: calc.carriedForwardDays,
          targetAllocatedDays: calc.targetAllocatedDays,
          expiryDateKey: calc.expiryDateKey,
        });
      } else {
        excludedItems.push({
          employeeId: emp.id,
          employeeCode: emp.employeeId,
          leaveTypeId: lt.id,
          leaveTypeCode: lt.code,
          reason: calc.exclusionReason,
        });
      }
    }
  }

  const totalExpectedRolloverDays = eligibleItems.reduce(
    (sum, item) => sum + item.carriedForwardDays,
    0
  );

  return {
    eligibleItems,
    excludedItems,
    summary: {
      fromYear,
      toYear,
      totalEligibleEmployees: eligibleEmployeeIds.size,
      totalEligibleItems: eligibleItems.length,
      totalExcludedItems: excludedItems.length,
      totalExpectedRolloverDays,
    },
  };
}

export async function previewAnnualRollover(
  { sourceYear, targetYear, todayKey = getCompanyTodayKey() },
  db = prisma
) {
  const yearCheck = validateRolloverYears(sourceYear, targetYear);
  if (!yearCheck.ok) {
    return { error: yearCheck.error, status: 400 };
  }

  const { fromYear, toYear } = yearCheck;
  const idempotencyKey = `${fromYear}->${toYear}`;

  const [existingRun, candidates] = await Promise.all([
    db.leaveRolloverRun.findUnique({
      where: { idempotencyKey },
      select: { id: true, status: true, totalItems: true, appliedItems: true, failedItems: true, completedAt: true },
    }),
    gatherRolloverCandidates({ fromYear, toYear, todayKey }, db),
  ]);

  return {
    status: 200,
    preview: {
      idempotencyKey,
      existingRun: existingRun || null,
      summary: candidates.summary,
      eligibleItems: candidates.eligibleItems,
      excludedItems: candidates.excludedItems,
    },
  };
}

async function applySingleRolloverItem({ item, run, actorId, ipAddress, lockToken }, db) {
  return runTransactionWithRetry(db, async (tx) => {
    const ownership = await tx.leaveRolloverRun.updateMany({
      where: {
        id: run.id,
        lockToken,
        status: 'IN_PROGRESS',
      },
      data: {
        updatedAt: new Date(),
      },
    });
    if (ownership.count === 0) {
      throw new LeaseLostError('Rollover run lease was lost during item processing.');
    }

    const claimed = await tx.leaveRolloverItem.updateMany({
      where: {
        id: item.id,
        status: { in: ['PENDING', 'FAILED'] },
      },
      data: {
        status: 'APPLIED',
        errorMessage: null,
        appliedAt: new Date(),
      },
    });
    if (claimed.count === 0) {
      return { skipped: true };
    }

    let targetBalance = await tx.leaveBalance.findUnique({
      where: {
        employeeId_leaveTypeId_year: {
          employeeId: item.employeeId,
          leaveTypeId: item.leaveTypeId,
          year: run.toYear,
        },
      },
    });

    let createdTargetBalance = false;
    if (!targetBalance) {
      try {
        targetBalance = await tx.leaveBalance.create({
          data: {
            employeeId: item.employeeId,
            leaveTypeId: item.leaveTypeId,
            year: run.toYear,
            allocatedDays: item.allocatedDays,
            carriedForwardDays: item.carriedForwardDays,
            adjustedDays: 0,
            usedDays: 0,
            pendingDays: 0,
            availableDays: item.allocatedDays + item.carriedForwardDays,
            version: 0,
          },
        });
        createdTargetBalance = true;
      } catch (err) {
        if (err.code === 'P2002') {
          targetBalance = await tx.leaveBalance.findUnique({
            where: {
              employeeId_leaveTypeId_year: {
                employeeId: item.employeeId,
                leaveTypeId: item.leaveTypeId,
                year: run.toYear,
              },
            },
          });
          if (!targetBalance) {
            throw new BalanceConflictError(
              'Concurrent target-year balance creation could not be recovered.'
            );
          }
        } else {
          throw err;
        }
      }
    }

    if (!createdTargetBalance && item.carriedForwardDays > 0) {
      const updated = await tx.leaveBalance.updateMany({
        where: {
          id: targetBalance.id,
          version: targetBalance.version,
        },
        data: {
          carriedForwardDays: { increment: item.carriedForwardDays },
          availableDays: { increment: item.carriedForwardDays },
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) {
        throw new BalanceConflictError('Concurrent target-year balance modification detected.');
      }
    }

    if (item.carriedForwardDays > 0) {
      await tx.leaveBalanceAdjustment.create({
        data: {
          leaveBalanceId: targetBalance.id,
          adjustedById: actorId,
          deltaDays: item.carriedForwardDays,
          reason: `Annual rollover ${run.fromYear} -> ${run.toYear}`,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_LEAVE_ROLLOVER_ITEM_APPLIED',
        module: 'leave',
        targetType: 'LeaveRolloverItem',
        targetId: item.id,
        metadata: {
          rolloverRunId: run.id,
          fromYear: run.fromYear,
          toYear: run.toYear,
          employeeId: item.employeeId,
          leaveTypeId: item.leaveTypeId,
          carriedForwardDays: item.carriedForwardDays,
          allocatedDays: item.allocatedDays,
          targetBalanceId: targetBalance.id,
        },
        ipAddress,
      },
    });

    return { applied: true };
  });
}

async function initializeRolloverItemsInBatches(
  {
    run,
    candidates,
    lockToken,
    batchSize = ROLLOVER_BATCH_SIZE,
    leaseTtlMs = ROLLOVER_LEASE_TTL_MS,
    nowFn = () => new Date(),
  },
  db
) {
  const existingItems = await db.leaveRolloverItem.findMany({
    where: { rolloverRunId: run.id },
    select: { employeeId: true, leaveTypeId: true },
  });
  const existingKeys = new Set(
    existingItems.map((i) => `${i.employeeId}:${i.leaveTypeId}`)
  );

  const missingItems = candidates.eligibleItems.filter(
    (item) => !existingKeys.has(`${item.employeeId}:${item.leaveTypeId}`)
  );

  for (let offset = 0; offset < missingItems.length; offset += batchSize) {
    await refreshRunLease(
      { runId: run.id, lockToken, leaseTtlMs, now: nowFn() },
      db
    );
    const chunk = missingItems.slice(offset, offset + batchSize);
    const payload = chunk.map((item) => ({
      rolloverRunId: run.id,
      employeeId: item.employeeId,
      leaveTypeId: item.leaveTypeId,
      carriedForwardDays: item.carriedForwardDays,
      allocatedDays: item.targetAllocatedDays,
      status: 'PENDING',
    }));

    try {
      await db.leaveRolloverItem.createMany({ data: payload });
    } catch (err) {
      if (err.code === 'P2002') {
        for (const row of payload) {
          try {
            await db.leaveRolloverItem.create({ data: row });
          } catch (itemErr) {
            if (itemErr.code !== 'P2002') throw itemErr;
          }
        }
      } else {
        throw err;
      }
    }
  }

  const marked = await db.leaveRolloverRun.updateMany({
    where: {
      id: run.id,
      lockToken,
      status: 'IN_PROGRESS',
    },
    data: {
      itemsInitialized: true,
      totalItems: candidates.eligibleItems.length,
      leaseExpiresAt: new Date(nowFn().getTime() + leaseTtlMs),
    },
  });
  if (marked.count === 0) {
    throw new LeaseLostError();
  }
}

async function processRolloverRunItems(
  {
    run,
    actorId,
    ipAddress,
    lockToken,
    batchSize = ROLLOVER_BATCH_SIZE,
    leaseTtlMs = ROLLOVER_LEASE_TTL_MS,
    nowFn = () => new Date(),
  },
  db
) {
  let cursorId = null;

  while (true) {
    await refreshRunLease(
      { runId: run.id, lockToken, leaseTtlMs, now: nowFn() },
      db
    );

    const batch = await db.leaveRolloverItem.findMany({
      where: {
        rolloverRunId: run.id,
        status: { in: ['PENDING', 'FAILED'] },
        ...(cursorId ? { id: { gt: cursorId } } : {}),
      },
      orderBy: { id: 'asc' },
      take: batchSize,
    });

    if (batch.length === 0) break;

    for (const item of batch) {
      cursorId = item.id;
      try {
        await applySingleRolloverItem({ item, run, actorId, ipAddress, lockToken }, db);
      } catch (err) {
        if (err instanceof LeaseLostError || err?.name === 'LeaseLostError') {
          throw err;
        }
        await refreshRunLease(
          { runId: run.id, lockToken, leaseTtlMs, now: nowFn() },
          db
        );
        await db.leaveRolloverItem.updateMany({
          where: { id: item.id, status: { in: ['PENDING', 'FAILED'] } },
          data: {
            status: 'FAILED',
            errorMessage: String(err?.message || 'Rollover item failed.').slice(0, 300),
          },
        });
      }
    }
  }

  const currentRun = await db.leaveRolloverRun.findUnique({ where: { id: run.id } });
  if (!currentRun || currentRun.lockToken !== lockToken || currentRun.status !== 'IN_PROGRESS') {
    throw new LeaseLostError('Rollover run lease was lost before finalization.');
  }

  const [appliedItems, failedItems, pendingItems] = await Promise.all([
    db.leaveRolloverItem.count({ where: { rolloverRunId: run.id, status: 'APPLIED' } }),
    db.leaveRolloverItem.count({ where: { rolloverRunId: run.id, status: 'FAILED' } }),
    db.leaveRolloverItem.count({ where: { rolloverRunId: run.id, status: 'PENDING' } }),
  ]);

  const finalStatus =
    currentRun.itemsInitialized && failedItems === 0 && pendingItems === 0
      ? 'COMPLETED'
      : 'FAILED';

  const finalized = await db.leaveRolloverRun.updateMany({
    where: {
      id: run.id,
      lockToken,
      status: 'IN_PROGRESS',
    },
    data: {
      status: finalStatus,
      appliedItems,
      failedItems,
      completedAt: finalStatus === 'COMPLETED' ? nowFn() : null,
      lockToken: null,
      leaseExpiresAt: null,
    },
  });
  if (finalized.count === 0) {
    throw new LeaseLostError('Rollover run lease was lost before finalization.');
  }

  const updatedRun = await db.leaveRolloverRun.findUnique({ where: { id: run.id } });

  await db.auditLog.create({
    data: {
      actorId,
      action: 'ADMIN_LEAVE_ROLLOVER_EXECUTED',
      module: 'leave',
      targetType: 'LeaveRolloverRun',
      targetId: run.id,
      metadata: {
        idempotencyKey: run.idempotencyKey,
        status: finalStatus,
        totalItems: updatedRun.totalItems,
        appliedItems,
        failedItems,
      },
      ipAddress,
    },
  });

  return updatedRun;
}

export async function executeAnnualRollover(
  {
    sourceYear,
    targetYear,
    confirm,
    actorId,
    ipAddress = null,
    todayKey = getCompanyTodayKey(),
    batchSize = ROLLOVER_BATCH_SIZE,
    leaseTtlMs = ROLLOVER_LEASE_TTL_MS,
    nowFn = () => new Date(),
  },
  db = prisma,
  notify = createNotification
) {
  if (confirm !== true) {
    return { error: 'Explicit confirmation (confirm: true) is required to execute rollover.', status: 400 };
  }

  const yearCheck = validateRolloverYears(sourceYear, targetYear);
  if (!yearCheck.ok) {
    return { error: yearCheck.error, status: 400 };
  }

  const { fromYear, toYear } = yearCheck;
  const idempotencyKey = `${fromYear}->${toYear}`;
  const now = nowFn();
  const lockToken = randomUUID();
  const leaseExpiresAt = new Date(now.getTime() + leaseTtlMs);

  let run;
  let candidates;
  try {
    const existing = await db.leaveRolloverRun.findUnique({ where: { idempotencyKey } });
    if (existing) {
      if (existing.status === 'COMPLETED') {
        return { error: `Annual rollover ${idempotencyKey} has already completed.`, status: 409 };
      }
      if (existing.status === 'IN_PROGRESS') {
        const hasValidLease = existing.leaseExpiresAt && new Date(existing.leaseExpiresAt) > now;
        return {
          error: hasValidLease
            ? `Annual rollover ${idempotencyKey} is currently owned by an active worker.`
            : `Annual rollover ${idempotencyKey} is in progress with an expired lease. Use resume endpoint.`,
          status: 409,
        };
      }
      return {
        error: `Rollover run ${idempotencyKey} already exists with status ${existing.status}. Use resume endpoint.`,
        status: 409,
      };
    }

    candidates = await gatherRolloverCandidates({ fromYear, toYear, todayKey }, db);

    run = await db.leaveRolloverRun.create({
      data: {
        idempotencyKey,
        fromYear,
        toYear,
        status: 'IN_PROGRESS',
        executedById: actorId,
        totalItems: candidates.eligibleItems.length,
        appliedItems: 0,
        failedItems: 0,
        previewSummary: candidates.summary,
        itemsInitialized: false,
        lockToken,
        leaseExpiresAt,
      },
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: `Annual rollover ${idempotencyKey} was already started concurrently.`, status: 409 };
    }
    throw err;
  }

  let finalRun;
  try {
    await initializeRolloverItemsInBatches(
      { run, candidates, lockToken, batchSize, leaseTtlMs, nowFn },
      db
    );
    finalRun = await processRolloverRunItems(
      { run, actorId, ipAddress, lockToken, batchSize, leaseTtlMs, nowFn },
      db
    );
  } catch (err) {
    if (err instanceof LeaseLostError || err?.name === 'LeaseLostError') {
      return { error: err.message, status: 409 };
    }
    await releaseRunOnFailure({ runId: run.id, lockToken }, db);
    throw err;
  }

  await notifySafe(notify, {
    employeeId: actorId,
    title: `Annual Rollover ${finalRun.status}`,
    message: `Rollover ${idempotencyKey}: ${finalRun.appliedItems}/${finalRun.totalItems} applied, ${finalRun.failedItems} failed.`,
    type: finalRun.status === 'COMPLETED' ? 'success' : 'warning',
    link: '/admin/leave',
  });

  return { status: 200, rolloverRun: finalRun };
}

export async function resumeAnnualRollover(
  {
    runId,
    actorId,
    ipAddress = null,
    todayKey = getCompanyTodayKey(),
    batchSize = ROLLOVER_BATCH_SIZE,
    leaseTtlMs = ROLLOVER_LEASE_TTL_MS,
    nowFn = () => new Date(),
  },
  db = prisma,
  notify = createNotification
) {
  const existing = await db.leaveRolloverRun.findUnique({ where: { id: runId } });
  if (!existing) {
    return { error: 'Rollover run not found.', status: 404 };
  }
  if (existing.status === 'COMPLETED') {
    return { error: 'Rollover run is already completed.', status: 409 };
  }

  const now = nowFn();
  const lockToken = randomUUID();
  const leaseExpiresAt = new Date(now.getTime() + leaseTtlMs);

  const claimed = await db.leaveRolloverRun.updateMany({
    where: {
      id: existing.id,
      OR: [
        { status: { in: ['FAILED', 'PREVIEW'] } },
        { status: 'IN_PROGRESS', leaseExpiresAt: null },
        { status: 'IN_PROGRESS', leaseExpiresAt: { lte: now } },
      ],
    },
    data: {
      status: 'IN_PROGRESS',
      executedById: actorId,
      lockToken,
      leaseExpiresAt,
    },
  });
  if (claimed.count === 0) {
    return {
      error: 'Rollover run is currently owned by another active worker with a valid lease.',
      status: 409,
    };
  }

  let finalRun;
  try {
    const claimedRun = { ...existing, status: 'IN_PROGRESS', lockToken, leaseExpiresAt };
    if (!claimedRun.itemsInitialized) {
      const candidates = await gatherRolloverCandidates(
        { fromYear: existing.fromYear, toYear: existing.toYear, todayKey },
        db
      );
      await initializeRolloverItemsInBatches(
        { run: claimedRun, candidates, lockToken, batchSize, leaseTtlMs, nowFn },
        db
      );
    }

    finalRun = await processRolloverRunItems(
      {
        run: claimedRun,
        actorId,
        ipAddress,
        lockToken,
        batchSize,
        leaseTtlMs,
        nowFn,
      },
      db
    );
  } catch (err) {
    if (err instanceof LeaseLostError || err?.name === 'LeaseLostError') {
      return { error: err.message, status: 409 };
    }
    await releaseRunOnFailure({ runId: existing.id, lockToken }, db);
    throw err;
  }

  await notifySafe(notify, {
    employeeId: actorId,
    title: `Annual Rollover ${finalRun.status}`,
    message: `Resumed rollover ${existing.idempotencyKey}: ${finalRun.appliedItems}/${finalRun.totalItems} applied, ${finalRun.failedItems} failed.`,
    type: finalRun.status === 'COMPLETED' ? 'success' : 'warning',
    link: '/admin/leave',
  });

  return { status: 200, rolloverRun: finalRun };
}

export async function listRolloverRuns(db = prisma) {
  return db.leaveRolloverRun.findMany({
    orderBy: [{ fromYear: 'desc' }, { createdAt: 'desc' }],
    take: 50,
    include: {
      executedBy: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
    },
  });
}

export async function getRolloverRunDetails({ runId, status = null, take = 50, skip = 0 }, db = prisma) {
  const run = await db.leaveRolloverRun.findUnique({
    where: { id: runId },
    include: {
      executedBy: { select: SAFE_ELIGIBILITY_EMPLOYEE_SELECT },
    },
  });
  if (!run) return { error: 'Rollover run not found.', status: 404 };

  const items = await db.leaveRolloverItem.findMany({
    where: {
      rolloverRunId: runId,
      ...(status ? { status } : {}),
    },
    orderBy: { id: 'asc' },
    take: Math.min(Math.max(1, Number(take) || 50), 200),
    skip: Math.max(0, Number(skip) || 0),
    include: {
      leaveType: { select: { id: true, code: true, name: true } },
    },
  });

  return { status: 200, rolloverRun: run, items };
}
