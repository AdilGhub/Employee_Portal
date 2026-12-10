import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { getCompanyTodayKey, isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';
import { PerfConflictError } from './performanceCycleService.js';

export const GOAL_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'CHANGES_REQUESTED',
  'APPROVED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
];
export const GOAL_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export const SAFE_GOAL_INCLUDE = {
  employee: { select: { id: true, employeeId: true, name: true, department: true, managerId: true } },
  category: { select: { id: true, code: true, name: true } },
  cycle: { select: { id: true, name: true, status: true, templateSnapshot: true } },
  progressLogs: { orderBy: [{ createdAt: 'desc' }], take: 10 },
};

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Goal notification failed:', err?.message || err);
  }
}

export function validateGoalPayload(body, { isUpdate = false, existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const cycleId = isUpdate ? existing.cycleId : String(body.cycleId || '').trim();
  if (!isValidObjectId(cycleId)) return { error: 'Valid cycleId is required.' };

  const categoryId =
    body.categoryId !== undefined ? String(body.categoryId || '').trim() : existing?.categoryId || '';
  if (!isValidObjectId(categoryId)) return { error: 'Valid categoryId is required.' };

  const title = body.title !== undefined ? String(body.title || '').trim() : existing?.title || '';
  if (title.length < 3 || title.length > 150) {
    return { error: 'Goal title must be 3-150 characters.' };
  }

  const description =
    body.description !== undefined ? String(body.description || '').trim() : existing?.description || '';
  if (description.length < 5 || description.length > 1000) {
    return { error: 'Goal description must be 5-1000 characters.' };
  }

  const startDateKey =
    body.startDateKey !== undefined ? String(body.startDateKey || '').trim() : existing?.startDateKey || '';
  const dueDateKey =
    body.dueDateKey !== undefined ? String(body.dueDateKey || '').trim() : existing?.dueDateKey || '';
  if (!isValidDateKey(startDateKey) || !isValidDateKey(dueDateKey) || startDateKey > dueDateKey) {
    return { error: 'Valid startDateKey and dueDateKey (start <= due) are required.' };
  }

  const priority =
    body.priority !== undefined
      ? String(body.priority || 'MEDIUM').trim().toUpperCase()
      : existing?.priority || 'MEDIUM';
  if (!GOAL_PRIORITIES.includes(priority)) {
    return { error: `priority must be one of: ${GOAL_PRIORITIES.join(', ')}.` };
  }

  const weightPercent =
    body.weightPercent === undefined || body.weightPercent === null || body.weightPercent === ''
      ? existing?.weightPercent ?? null
      : Number(body.weightPercent);
  if (weightPercent !== null && (!Number.isInteger(weightPercent) || weightPercent < 1 || weightPercent > 100)) {
    return { error: 'weightPercent must be an integer between 1 and 100.' };
  }

  return {
    data: {
      cycleId,
      categoryId,
      title,
      description,
      businessPurpose: body.businessPurpose !== undefined ? (body.businessPurpose ? String(body.businessPurpose).trim() : null) : existing?.businessPurpose ?? null,
      measurementMethod: body.measurementMethod !== undefined ? (body.measurementMethod ? String(body.measurementMethod).trim() : null) : existing?.measurementMethod ?? null,
      baselineValue: body.baselineValue !== undefined ? (body.baselineValue ? String(body.baselineValue).trim() : null) : existing?.baselineValue ?? null,
      targetValue: body.targetValue !== undefined ? (body.targetValue ? String(body.targetValue).trim() : null) : existing?.targetValue ?? null,
      unitOfMeasurement: body.unitOfMeasurement !== undefined ? (body.unitOfMeasurement ? String(body.unitOfMeasurement).trim() : null) : existing?.unitOfMeasurement ?? null,
      startDateKey,
      dueDateKey,
      priority,
      weightPercent,
    },
  };
}

export async function createPerformanceGoal(
  { actor, body, submit = false, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  const validated = validateGoalPayload(body);
  if (validated.error) return { error: validated.error, status: 400 };
  const data = validated.data;

  const targetEmployeeId = body.employeeId ? String(body.employeeId).trim() : actor.id;
  if (!isValidObjectId(targetEmployeeId)) {
    return { error: 'Invalid target employeeId.', status: 400 };
  }

  try {
    const txRes = await db.$transaction(async (tx) => {
      const [cycle, participant, category, targetEmp] = await Promise.all([
        tx.performanceCycle.findUnique({ where: { id: data.cycleId } }),
        tx.performanceCycleParticipant.findUnique({
          where: { cycleId_employeeId: { cycleId: data.cycleId, employeeId: targetEmployeeId } },
        }),
        tx.performanceGoalCategory.findUnique({ where: { id: data.categoryId } }),
        tx.employee.findUnique({
          where: { id: targetEmployeeId },
          select: { id: true, name: true, managerId: true, status: true, employmentStatus: true },
        }),
      ]);

      if (!cycle || !['ACTIVE', 'SCHEDULED'].includes(cycle.status)) {
        return { error: 'Goals can only be created in an ACTIVE or SCHEDULED cycle.', status: 400 };
      }
      if (!participant || participant.status !== 'INCLUDED') {
        return { error: 'Employee is not an active participant in this cycle.', status: 403 };
      }
      if (!category || !category.isActive) {
        return { error: 'Selected goal category is unavailable.', status: 400 };
      }
      if (!targetEmp || targetEmp.status !== 'Active' || ['EXITED', 'ARCHIVED'].includes(targetEmp.employmentStatus)) {
        return { error: 'Target employee is not active.', status: 404 };
      }

      const tpl = cycle.templateSnapshot || {};
      const isSelfCreate = targetEmployeeId === actor.id;
      const isHrOrSuper = ['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role);
      const isCurrentMgr =
        actor.role === 'MANAGER' &&
        (participant.reviewerId === actor.id || targetEmp.managerId === actor.id);

      if (!isSelfCreate && !isHrOrSuper && !isCurrentMgr) {
        return { error: 'You are not authorized to create goals for this employee.', status: 403 };
      }
      if (isSelfCreate && tpl.allowEmployeeGoalCreate === false) {
        return { error: 'This review cycle does not allow employee-created goals.', status: 403 };
      }
      if (tpl.requireGoalWeights && data.weightPercent === null) {
        return { error: 'Goal weightPercent is required by this cycle template.', status: 400 };
      }

      const reviewerId =
        participant.reviewerId ||
        (targetEmp.managerId && targetEmp.managerId !== targetEmp.id ? targetEmp.managerId : null);

      if (submit && tpl.requireGoalWeights) {
        const existingGoals = await tx.performanceGoal.findMany({
          where: {
            cycleId: cycle.id,
            employeeId: targetEmployeeId,
            status: { notIn: ['CANCELLED'] },
          },
          select: { weightPercent: true },
        });
        const totalWeight =
          existingGoals.reduce((sum, g) => sum + Number(g.weightPercent || 0), 0) +
          Number(data.weightPercent || 0);
        const targetWeight = Number(tpl.targetTotalWeight || 100);
        if (totalWeight > targetWeight) {
          return {
            error: `Total goal weight (${totalWeight}%) exceeds template target (${targetWeight}%).`,
            status: 400,
          };
        }
      }

      const initialStatus = submit ? 'SUBMITTED' : 'DRAFT';
      const created = await tx.performanceGoal.create({
        data: {
          ...data,
          employeeId: targetEmployeeId,
          createdById: actor.id,
          reviewerId,
          status: initialStatus,
          version: 0,
        },
        include: SAFE_GOAL_INCLUDE,
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: submit ? 'PERF_GOAL_SUBMITTED' : 'PERF_GOAL_CREATED',
          module: 'performance',
          targetType: 'PerformanceGoal',
          targetId: created.id,
          metadata: { cycleId: cycle.id, employeeId: targetEmployeeId, status: initialStatus },
          ipAddress,
        },
      });

      return {
        status: 201,
        goal: created,
        notifyReviewerId: submit ? reviewerId : null,
        employeeName: targetEmp.name,
      };
    });

    if (txRes.error) return txRes;

    if (txRes.notifyReviewerId && txRes.notifyReviewerId !== actor.id) {
      await notifySafe(notify, {
        employeeId: txRes.notifyReviewerId,
        title: 'Goal Submitted for Approval',
        message: `${txRes.employeeName} submitted goal "${txRes.goal.title}" for your review.`,
        type: 'info',
        link: '/employee/performance',
      });
    }

    return { status: 201, goal: txRes.goal };
  } catch (err) {
    if (err instanceof PerfConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function decidePerformanceGoal(
  { goalId, actor, decision, comment = null, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  const act = String(decision || '').trim().toUpperCase();
  if (!['APPROVE', 'REQUEST_CHANGES', 'REJECT', 'SUBMIT', 'CANCEL'].includes(act)) {
    return { error: 'decision must be APPROVE, REQUEST_CHANGES, REJECT, SUBMIT, or CANCEL.', status: 400 };
  }
  const cleanComment = comment ? String(comment).trim() : null;
  if (['REQUEST_CHANGES', 'REJECT'].includes(act) && (!cleanComment || cleanComment.length < 3)) {
    return { error: 'A comment (3+ chars) is required when requesting changes or rejecting.', status: 400 };
  }

  try {
    const txRes = await db.$transaction(async (tx) => {
      const goal = await tx.performanceGoal.findUnique({
        where: { id: goalId },
        include: {
          cycle: true,
          employee: { select: { id: true, name: true, managerId: true } },
        },
      });
      if (!goal) return { error: 'Goal not found.', status: 404 };

      if (act === 'SUBMIT') {
        if (goal.employeeId !== actor.id && !['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
          return { error: 'Only the goal owner or HR may submit this goal.', status: 403 };
        }
        if (!['DRAFT', 'CHANGES_REQUESTED'].includes(goal.status)) {
          return { error: `Cannot submit goal in ${goal.status} status.`, status: 409 };
        }
        const tpl = goal.cycle.templateSnapshot || {};
        if (tpl.requireGoalWeights) {
          const allGoals = await tx.performanceGoal.findMany({
            where: {
              cycleId: goal.cycleId,
              employeeId: goal.employeeId,
              status: { notIn: ['CANCELLED'] },
            },
            select: { weightPercent: true },
          });
          const totalWeight = allGoals.reduce((s, g) => s + Number(g.weightPercent || 0), 0);
          const target = Number(tpl.targetTotalWeight || 100);
          if (totalWeight > target) {
            return { error: `Total goal weight (${totalWeight}%) exceeds ${target}%.`, status: 400 };
          }
        }

        const updated = await tx.performanceGoal.updateMany({
          where: { id: goal.id, status: goal.status, version: goal.version },
          data: { status: 'SUBMITTED', version: { increment: 1 } },
        });
        if (updated.count === 0) throw new PerfConflictError();

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'PERF_GOAL_SUBMITTED',
            module: 'performance',
            targetType: 'PerformanceGoal',
            targetId: goal.id,
            metadata: { fromStatus: goal.status, toStatus: 'SUBMITTED' },
            ipAddress,
          },
        });

        const refreshed = await tx.performanceGoal.findUnique({ where: { id: goal.id }, include: SAFE_GOAL_INCLUDE });
        return { status: 200, goal: refreshed, notifyUserId: goal.reviewerId, nextStatus: 'SUBMITTED' };
      }

      if (act === 'CANCEL') {
        const isOwner = goal.employeeId === actor.id;
        const isHrOrSuper = ['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role);
        if (!isOwner && !isHrOrSuper) {
          return { error: 'Only the goal owner or HR Admin may cancel this goal.', status: 403 };
        }
        if (isOwner && !['DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED'].includes(goal.status)) {
          return { error: `Employees cannot cancel goals in ${goal.status} status.`, status: 409 };
        }
        if (goal.status === 'CANCELLED') {
          return { error: 'Goal is already cancelled.', status: 409 };
        }
        const updated = await tx.performanceGoal.updateMany({
          where: { id: goal.id, status: goal.status, version: goal.version },
          data: { status: 'CANCELLED', version: { increment: 1 } },
        });
        if (updated.count === 0) throw new PerfConflictError();
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'PERF_GOAL_CANCELLED',
            module: 'performance',
            targetType: 'PerformanceGoal',
            targetId: goal.id,
            metadata: { fromStatus: goal.status, toStatus: 'CANCELLED', comment: cleanComment },
            ipAddress,
          },
        });
        const refreshed = await tx.performanceGoal.findUnique({ where: { id: goal.id }, include: SAFE_GOAL_INCLUDE });
        return { status: 200, goal: refreshed, notifyUserId: null, nextStatus: 'CANCELLED' };
      }

      // Manager/HR decision (APPROVE / REQUEST_CHANGES / REJECT)
      if (goal.employeeId === actor.id) {
        return { error: 'Employees and managers cannot approve or decide their own goals.', status: 403 };
      }
      if (goal.status !== 'SUBMITTED') {
        return { error: 'Only SUBMITTED goals can be reviewed.', status: 409 };
      }

      const isHrOrSuper = ['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role);
      const isAuthorizedMgr =
        actor.role === 'MANAGER' &&
        (goal.reviewerId === actor.id || goal.employee.managerId === actor.id);
      if (!isHrOrSuper && !isAuthorizedMgr) {
        return { error: 'You are not the authorized reviewer for this goal.', status: 403 };
      }

      const nextStatus =
        act === 'APPROVE' ? 'APPROVED' : act === 'REQUEST_CHANGES' ? 'CHANGES_REQUESTED' : 'CANCELLED';

      const updated = await tx.performanceGoal.updateMany({
        where: { id: goal.id, status: 'SUBMITTED', version: goal.version },
        data: {
          status: nextStatus,
          managerComment: cleanComment,
          decidedById: actor.id,
          decidedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new PerfConflictError();

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: `PERF_GOAL_${act}`,
          module: 'performance',
          targetType: 'PerformanceGoal',
          targetId: goal.id,
          metadata: { fromStatus: 'SUBMITTED', toStatus: nextStatus, comment: cleanComment },
          ipAddress,
        },
      });

      const refreshed = await tx.performanceGoal.findUnique({ where: { id: goal.id }, include: SAFE_GOAL_INCLUDE });
      return { status: 200, goal: refreshed, notifyUserId: goal.employeeId, nextStatus };
    });

    if (txRes.error) return txRes;

    if (txRes.notifyUserId) {
      await notifySafe(notify, {
        employeeId: txRes.notifyUserId,
        title: `Goal ${txRes.nextStatus}`,
        message: `Goal "${txRes.goal.title}" is now ${txRes.nextStatus}.`,
        type: txRes.nextStatus === 'APPROVED' ? 'success' : 'info',
        link: '/employee/performance',
      });
    }

    return { status: 200, goal: txRes.goal };
  } catch (err) {
    if (err instanceof PerfConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function addGoalProgressUpdate(
  { goalId, actor, body, todayKey = getCompanyTodayKey(), ipAddress = null },
  db = prisma
) {
  const progressPercent = Number(body?.progressPercent);
  if (!Number.isInteger(progressPercent) || progressPercent < 0 || progressPercent > 100) {
    return { error: 'progressPercent must be an integer between 0 and 100.', status: 400 };
  }
  const progressNote = String(body?.progressNote || '').trim();
  if (progressNote.length < 3 || progressNote.length > 500) {
    return { error: 'progressNote (3-500 chars) is required.', status: 400 };
  }
  const actualValue = body?.actualValue ? String(body.actualValue).trim() : null;
  const blockers = body?.blockers ? String(body.blockers).trim() : null;
  const managerFeedback = body?.managerFeedback ? String(body.managerFeedback).trim() : null;

  try {
    return await db.$transaction(async (tx) => {
      const goal = await tx.performanceGoal.findUnique({
        where: { id: goalId },
        include: { employee: { select: { id: true, managerId: true } } },
      });
      if (!goal) return { error: 'Goal not found.', status: 404 };
      if (!['APPROVED', 'IN_PROGRESS', 'COMPLETED'].includes(goal.status)) {
        return { error: 'Progress updates are only permitted on approved or active goals.', status: 409 };
      }

      const isOwner = goal.employeeId === actor.id;
      const isHrOrSuper = ['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role);
      const isMgr =
        actor.role === 'MANAGER' &&
        (goal.reviewerId === actor.id || goal.employee.managerId === actor.id);
      if (!isOwner && !isHrOrSuper && !isMgr) {
        return { error: 'You are not authorized to update this goal.', status: 403 };
      }

      const nextStatus = progressPercent === 100 ? 'COMPLETED' : 'IN_PROGRESS';
      const updated = await tx.performanceGoal.updateMany({
        where: { id: goal.id, status: goal.status, version: goal.version },
        data: {
          progressPercent,
          ...(actualValue !== null ? { actualValue } : {}),
          status: nextStatus,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new PerfConflictError();

      const log = await tx.performanceGoalProgress.create({
        data: {
          goalId: goal.id,
          actorId: actor.id,
          actorRole: actor.role,
          progressPercent,
          actualValue,
          updateDateKey: todayKey,
          progressNote,
          blockers,
          managerFeedback: isOwner ? null : managerFeedback,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'PERF_GOAL_PROGRESS_UPDATED',
          module: 'performance',
          targetType: 'PerformanceGoal',
          targetId: goal.id,
          metadata: { progressPercent, nextStatus },
          ipAddress,
        },
      });

      const refreshed = await tx.performanceGoal.findUnique({ where: { id: goal.id }, include: SAFE_GOAL_INCLUDE });
      return { status: 200, goal: refreshed, progressLog: log };
    });
  } catch (err) {
    if (err instanceof PerfConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function listEmployeeGoals({ employeeId, cycleId = null }, db = prisma) {
  const goals = await db.performanceGoal.findMany({
    where: {
      employeeId,
      ...(cycleId && isValidObjectId(cycleId) ? { cycleId } : {}),
    },
    orderBy: [{ createdAt: 'desc' }],
    include: SAFE_GOAL_INCLUDE,
  });
  return { status: 200, goals };
}

export async function listTeamGoals({ managerId, cycleId = null }, db = prisma) {
  const goals = await db.performanceGoal.findMany({
    where: {
      employeeId: { not: managerId },
      OR: [{ reviewerId: managerId }, { employee: { managerId } }],
      ...(cycleId && isValidObjectId(cycleId) ? { cycleId } : {}),
      status: { not: 'DRAFT' },
    },
    orderBy: [{ createdAt: 'desc' }],
    include: SAFE_GOAL_INCLUDE,
  });
  return { status: 200, goals };
}
