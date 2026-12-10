import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { isValidDateKey, toCompanyDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';

export const CYCLE_TYPES = ['QUARTERLY', 'HALF_YEARLY', 'ANNUAL', 'CUSTOM'];
export const CYCLE_STATUSES = [
  'DRAFT',
  'SCHEDULED',
  'ACTIVE',
  'REVIEW_IN_PROGRESS',
  'COMPLETED',
  'ARCHIVED',
];

export const VALID_CYCLE_TRANSITIONS = {
  DRAFT: ['SCHEDULED', 'ACTIVE'],
  SCHEDULED: ['ACTIVE', 'DRAFT'],
  ACTIVE: ['REVIEW_IN_PROGRESS', 'COMPLETED'],
  REVIEW_IN_PROGRESS: ['COMPLETED'],
  COMPLETED: ['ARCHIVED'],
  ARCHIVED: [],
};

export class PerfConflictError extends Error {
  constructor(message = 'Performance record was modified concurrently. Please refresh and retry.') {
    super(message);
    this.status = 409;
  }
}

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Performance notification failed:', err?.message || err);
  }
}

export function validateRatingScalePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const name = String(body.name || '').trim();
  if (name.length < 2 || name.length > 80) {
    return { error: 'Rating scale name must be 2-80 characters.' };
  }
  const description = body.description ? String(body.description).trim() : null;
  if (!Array.isArray(body.levels) || body.levels.length < 2 || body.levels.length > 10) {
    return { error: 'Rating scale must define between 2 and 10 levels.' };
  }

  const seenValues = new Set();
  const levels = [];
  for (let i = 0; i < body.levels.length; i += 1) {
    const lvl = body.levels[i];
    const value = Number(lvl?.value);
    const label = String(lvl?.label || '').trim();
    const desc = lvl?.description ? String(lvl.description).trim() : '';
    if (!Number.isInteger(value) || value < 1 || value > 100) {
      return { error: `Level #${i + 1} value must be an integer between 1 and 100.` };
    }
    if (seenValues.has(value)) {
      return { error: `Duplicate rating value ${value}.` };
    }
    if (label.length < 2 || label.length > 80) {
      return { error: `Level #${i + 1} label must be 2-80 characters.` };
    }
    seenValues.add(value);
    levels.push({ value, label, description: desc, order: i + 1 });
  }
  levels.sort((a, b) => a.value - b.value);

  return {
    data: {
      name,
      description,
      levelsJson: levels,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    },
  };
}

export function validateCompetencyPayload(body, { isUpdate = false, existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  let code = existing?.code;
  if (!isUpdate) {
    code = String(body.code || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]{1,31}$/.test(code)) {
      return { error: 'Competency code must be 2-32 chars (A-Z, 0-9, _).' };
    }
  }
  const name = body.name !== undefined ? String(body.name || '').trim() : existing?.name || '';
  const description =
    body.description !== undefined ? String(body.description || '').trim() : existing?.description || '';
  const category =
    body.category !== undefined ? String(body.category || '').trim() : existing?.category || 'Core';
  if (name.length < 2 || name.length > 80 || description.length < 3 || description.length > 400) {
    return { error: 'Competency name (2-80) and description (3-400) are required.' };
  }
  const applicableRoles = Array.isArray(body.applicableRoles)
    ? body.applicableRoles.map((r) => String(r || '').trim()).filter(Boolean)
    : existing?.applicableRoles ?? [];
  const behavioralIndicators =
    body.behavioralIndicators !== undefined
      ? body.behavioralIndicators
        ? String(body.behavioralIndicators).trim()
        : null
      : existing?.behavioralIndicators ?? null;
  const isActive = body.isActive !== undefined ? Boolean(body.isActive) : existing?.isActive ?? true;

  return {
    data: { code, name, description, category, applicableRoles, behavioralIndicators, isActive },
  };
}

export function validateGoalCategoryPayload(body, { isUpdate = false, existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  let code = existing?.code;
  if (!isUpdate) {
    code = String(body.code || '').trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]{1,31}$/.test(code)) {
      return { error: 'Goal category code must be 2-32 chars (A-Z, 0-9, _).' };
    }
  }
  const name = body.name !== undefined ? String(body.name || '').trim() : existing?.name || '';
  if (name.length < 2 || name.length > 80) {
    return { error: 'Goal category name must be 2-80 characters.' };
  }
  const description =
    body.description !== undefined
      ? body.description
        ? String(body.description).trim()
        : null
      : existing?.description ?? null;
  const isActive = body.isActive !== undefined ? Boolean(body.isActive) : existing?.isActive ?? true;
  return { data: { code, name, description, isActive } };
}

export function validateReviewTemplatePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const name = String(body.name || '').trim();
  if (name.length < 2 || name.length > 80) {
    return { error: 'Template name must be 2-80 characters.' };
  }
  const ratingScaleId = String(body.ratingScaleId || '').trim();
  if (!isValidObjectId(ratingScaleId)) {
    return { error: 'Valid ratingScaleId is required.' };
  }
  const targetTotalWeight =
    body.targetTotalWeight !== undefined ? Number(body.targetTotalWeight) : 100;
  if (!Number.isInteger(targetTotalWeight) || targetTotalWeight < 1 || targetTotalWeight > 1000) {
    return { error: 'targetTotalWeight must be a positive integer.' };
  }
  const competencyIds = Array.isArray(body.competencyIds)
    ? body.competencyIds.map((id) => String(id).trim()).filter(isValidObjectId)
    : [];

  return {
    data: {
      name,
      description: body.description ? String(body.description).trim() : null,
      ratingScaleId,
      requireGoalWeights: Boolean(body.requireGoalWeights),
      targetTotalWeight,
      useNumericScore: body.useNumericScore !== undefined ? Boolean(body.useNumericScore) : true,
      requireSelfAssessment:
        body.requireSelfAssessment !== undefined ? Boolean(body.requireSelfAssessment) : true,
      requireDiscussion:
        body.requireDiscussion !== undefined ? Boolean(body.requireDiscussion) : true,
      requireHrSignoff: Boolean(body.requireHrSignoff),
      allowEmployeeGoalCreate:
        body.allowEmployeeGoalCreate !== undefined ? Boolean(body.allowEmployeeGoalCreate) : true,
      allowEmployeeDisagree:
        body.allowEmployeeDisagree !== undefined ? Boolean(body.allowEmployeeDisagree) : true,
      competencyIds,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    },
  };
}

export function validateCyclePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }
  const name = String(body.name || '').trim();
  if (name.length < 3 || name.length > 100) {
    return { error: 'Cycle name must be 3-100 characters.' };
  }
  const cycleType = String(body.cycleType || 'QUARTERLY').trim().toUpperCase();
  if (!CYCLE_TYPES.includes(cycleType)) {
    return { error: `cycleType must be one of: ${CYCLE_TYPES.join(', ')}.` };
  }
  const templateId = String(body.templateId || '').trim();
  if (!isValidObjectId(templateId)) {
    return { error: 'Valid templateId is required.' };
  }

  const requiredDates = [
    ['periodStartKey', body.periodStartKey],
    ['periodEndKey', body.periodEndKey],
    ['goalStartKey', body.goalStartKey],
    ['goalDeadlineKey', body.goalDeadlineKey],
    ['selfAssessmentStartKey', body.selfAssessmentStartKey],
    ['selfAssessmentDeadlineKey', body.selfAssessmentDeadlineKey],
    ['managerReviewStartKey', body.managerReviewStartKey],
    ['managerReviewDeadlineKey', body.managerReviewDeadlineKey],
  ];
  for (const [k, v] of requiredDates) {
    if (!isValidDateKey(String(v || '').trim())) {
      return { error: `${k} must be a valid YYYY-MM-DD date.` };
    }
  }

  const periodStartKey = String(body.periodStartKey).trim();
  const periodEndKey = String(body.periodEndKey).trim();
  const goalStartKey = String(body.goalStartKey).trim();
  const goalDeadlineKey = String(body.goalDeadlineKey).trim();
  const selfAssessmentStartKey = String(body.selfAssessmentStartKey).trim();
  const selfAssessmentDeadlineKey = String(body.selfAssessmentDeadlineKey).trim();
  const managerReviewStartKey = String(body.managerReviewStartKey).trim();
  const managerReviewDeadlineKey = String(body.managerReviewDeadlineKey).trim();

  if (periodStartKey > periodEndKey) {
    return { error: 'periodStartKey must be on or before periodEndKey.' };
  }
  if (goalStartKey > goalDeadlineKey || goalStartKey < periodStartKey || goalDeadlineKey > periodEndKey) {
    return { error: 'Goal window must be valid and within the cycle period.' };
  }
  if (selfAssessmentStartKey > selfAssessmentDeadlineKey || selfAssessmentStartKey < periodStartKey) {
    return { error: 'Self-assessment window dates are invalid.' };
  }
  if (managerReviewStartKey > managerReviewDeadlineKey || managerReviewStartKey < selfAssessmentStartKey) {
    return { error: 'Manager review window dates are invalid.' };
  }

  const optDate = (val, label) => {
    if (!val) return { ok: true, value: null };
    const s = String(val).trim();
    if (!isValidDateKey(s)) return { error: `${label} must be a valid YYYY-MM-DD date.` };
    return { ok: true, value: s };
  };
  const prog = optDate(body.progressDeadlineKey, 'progressDeadlineKey');
  if (prog.error) return { error: prog.error };
  const disc = optDate(body.discussionWindowEndKey, 'discussionWindowEndKey');
  if (disc.error) return { error: disc.error };
  const ack = optDate(body.acknowledgementDeadlineKey, 'acknowledgementDeadlineKey');
  if (ack.error) return { error: ack.error };
  const fin = optDate(body.finalizationDateKey, 'finalizationDateKey');
  if (fin.error) return { error: fin.error };

  const applicableDepartments = Array.isArray(body.applicableDepartments)
    ? body.applicableDepartments.map((d) => String(d || '').trim()).filter(Boolean)
    : [];
  const applicableLocations = Array.isArray(body.applicableLocations)
    ? body.applicableLocations.map((l) => String(l || '').trim()).filter(Boolean)
    : [];

  return {
    data: {
      name,
      description: body.description ? String(body.description).trim() : null,
      cycleType,
      periodStartKey,
      periodEndKey,
      goalStartKey,
      goalDeadlineKey,
      progressDeadlineKey: prog.value,
      selfAssessmentStartKey,
      selfAssessmentDeadlineKey,
      managerReviewStartKey,
      managerReviewDeadlineKey,
      discussionWindowEndKey: disc.value,
      acknowledgementDeadlineKey: ack.value,
      finalizationDateKey: fin.value,
      applicableDepartments,
      applicableLocations,
      allowOverlap: Boolean(body.allowOverlap),
      templateId,
    },
  };
}

export async function listPerformanceSetup(db = prisma) {
  const [scales, competencies, categories, templates] = await Promise.all([
    db.performanceRatingScale.findMany({ orderBy: [{ name: 'asc' }] }),
    db.performanceCompetency.findMany({ orderBy: [{ code: 'asc' }] }),
    db.performanceGoalCategory.findMany({ orderBy: [{ code: 'asc' }] }),
    db.performanceReviewTemplate.findMany({
      include: { ratingScale: true },
      orderBy: [{ name: 'asc' }],
    }),
  ]);
  return { status: 200, scales, competencies, categories, templates };
}

export async function createRatingScale({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateRatingScalePayload(body);
  if (validated.error) return { error: validated.error, status: 400 };
  try {
    const scale = await db.$transaction(async (tx) => {
      const created = await tx.performanceRatingScale.create({
        data: { ...validated.data, createdById: actorId },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'PERF_RATING_SCALE_CREATED',
          module: 'performance',
          targetType: 'PerformanceRatingScale',
          targetId: created.id,
          metadata: { name: created.name },
          ipAddress,
        },
      });
      return created;
    });
    return { status: 201, scale };
  } catch (err) {
    if (err.code === 'P2002') return { error: 'A rating scale with this name already exists.', status: 409 };
    throw err;
  }
}

export async function createCompetency({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateCompetencyPayload(body);
  if (validated.error) return { error: validated.error, status: 400 };
  try {
    const competency = await db.$transaction(async (tx) => {
      const created = await tx.performanceCompetency.create({
        data: { ...validated.data, createdById: actorId },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'PERF_COMPETENCY_CREATED',
          module: 'performance',
          targetType: 'PerformanceCompetency',
          targetId: created.id,
          metadata: { code: created.code, name: created.name },
          ipAddress,
        },
      });
      return created;
    });
    return { status: 201, competency };
  } catch (err) {
    if (err.code === 'P2002') return { error: 'A competency with this code already exists.', status: 409 };
    throw err;
  }
}

export async function createGoalCategory({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateGoalCategoryPayload(body);
  if (validated.error) return { error: validated.error, status: 400 };
  try {
    const category = await db.$transaction(async (tx) => {
      const created = await tx.performanceGoalCategory.create({
        data: { ...validated.data, createdById: actorId },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'PERF_GOAL_CATEGORY_CREATED',
          module: 'performance',
          targetType: 'PerformanceGoalCategory',
          targetId: created.id,
          metadata: { code: created.code, name: created.name },
          ipAddress,
        },
      });
      return created;
    });
    return { status: 201, category };
  } catch (err) {
    if (err.code === 'P2002') return { error: 'A goal category with this code already exists.', status: 409 };
    throw err;
  }
}

export async function createReviewTemplate({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateReviewTemplatePayload(body);
  if (validated.error) return { error: validated.error, status: 400 };
  const scale = await db.performanceRatingScale.findUnique({ where: { id: validated.data.ratingScaleId } });
  if (!scale || !scale.isActive) {
    return { error: 'Selected rating scale is unavailable.', status: 400 };
  }
  try {
    const template = await db.$transaction(async (tx) => {
      const created = await tx.performanceReviewTemplate.create({
        data: { ...validated.data, createdById: actorId },
        include: { ratingScale: true },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'PERF_TEMPLATE_CREATED',
          module: 'performance',
          targetType: 'PerformanceReviewTemplate',
          targetId: created.id,
          metadata: { name: created.name },
          ipAddress,
        },
      });
      return created;
    });
    return { status: 201, template };
  } catch (err) {
    if (err.code === 'P2002') return { error: 'A review template with this name already exists.', status: 409 };
    throw err;
  }
}

export async function createPerformanceCycle({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateCyclePayload(body);
  if (validated.error) return { error: validated.error, status: 400 };
  const data = validated.data;

  const template = await db.performanceReviewTemplate.findUnique({
    where: { id: data.templateId },
    include: { ratingScale: true },
  });
  if (!template || !template.isActive) {
    return { error: 'Selected review template is unavailable.', status: 400 };
  }

  if (!data.allowOverlap) {
    const overlapping = await db.performanceCycle.findFirst({
      where: {
        status: { in: ['SCHEDULED', 'ACTIVE', 'REVIEW_IN_PROGRESS'] },
        periodStartKey: { lte: data.periodEndKey },
        periodEndKey: { gte: data.periodStartKey },
      },
      select: { id: true, name: true },
    });
    if (overlapping) {
      return {
        error: `Cycle dates overlap with active cycle "${overlapping.name}". Enable allowOverlap to permit concurrent cycles.`,
        status: 409,
      };
    }
  }

  try {
    const cycle = await db.$transaction(async (tx) => {
      const created = await tx.performanceCycle.create({
        data: {
          ...data,
          status: 'DRAFT',
          version: 0,
          createdById: actorId,
        },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'PERF_CYCLE_CREATED',
          module: 'performance',
          targetType: 'PerformanceCycle',
          targetId: created.id,
          metadata: { name: created.name, cycleType: created.cycleType },
          ipAddress,
        },
      });
      return created;
    });
    return { status: 201, cycle };
  } catch (err) {
    if (err.code === 'P2002') return { error: 'A cycle with this name already exists.', status: 409 };
    throw err;
  }
}

export async function previewCycleParticipants(cycleId, db = prisma) {
  const cycle = await db.performanceCycle.findUnique({ where: { id: cycleId } });
  if (!cycle) return { error: 'Performance cycle not found.', status: 404 };

  const employees = await db.employee.findMany({
    where: { status: 'Active', isDemo: false },
    select: {
      id: true,
      employeeId: true,
      name: true,
      department: true,
      workLocation: true,
      joiningDate: true,
      managerId: true,
      role: true,
    },
    orderBy: [{ name: 'asc' }],
  });

  const eligible = employees.filter((e) => {
    const deptOk =
      !cycle.applicableDepartments?.length ||
      (e.department && cycle.applicableDepartments.includes(e.department));
    const locOk =
      !cycle.applicableLocations?.length ||
      (e.workLocation && cycle.applicableLocations.includes(e.workLocation));
    return deptOk && locOk;
  });

  const missingManagerCount = eligible.filter((e) => !e.managerId).length;
  const midCycleCount = eligible.filter((e) => {
    const jk = toCompanyDateKey(e.joiningDate);
    return jk && jk > cycle.periodStartKey;
  }).length;

  return {
    status: 200,
    eligibleCount: eligible.length,
    missingManagerCount,
    midCycleCount,
    employees: eligible,
  };
}

export async function transitionPerformanceCycleStatus(
  { cycleId, actorId, nextStatus, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  const targetStatus = String(nextStatus || '').trim().toUpperCase();
  if (!CYCLE_STATUSES.includes(targetStatus)) {
    return { error: `Invalid cycle status: ${targetStatus}`, status: 400 };
  }

  try {
    const txRes = await db.$transaction(async (tx) => {
      const cycle = await tx.performanceCycle.findUnique({
        where: { id: cycleId },
        include: {
          template: { include: { ratingScale: true } },
        },
      });
      if (!cycle) return { error: 'Performance cycle not found.', status: 404 };

      const allowedNext = VALID_CYCLE_TRANSITIONS[cycle.status] || [];
      if (!allowedNext.includes(targetStatus)) {
        return {
          error: `Cannot transition cycle from ${cycle.status} to ${targetStatus}.`,
          status: 409,
        };
      }

      let snapshotUpdates = {};
      const shouldInitializeParticipants =
        cycle.status === 'DRAFT' && (targetStatus === 'SCHEDULED' || targetStatus === 'ACTIVE');

      let notifyEmployeeIds = [];

      if (shouldInitializeParticipants) {
        const competencies = cycle.template?.competencyIds?.length
          ? await tx.performanceCompetency.findMany({
              where: { id: { in: cycle.template.competencyIds }, isActive: true },
            })
          : [];

        snapshotUpdates = {
          templateSnapshot: cycle.template
            ? {
                id: cycle.template.id,
                name: cycle.template.name,
                requireGoalWeights: cycle.template.requireGoalWeights,
                targetTotalWeight: cycle.template.targetTotalWeight,
                useNumericScore: cycle.template.useNumericScore,
                requireSelfAssessment: cycle.template.requireSelfAssessment,
                requireDiscussion: cycle.template.requireDiscussion,
                requireHrSignoff: cycle.template.requireHrSignoff,
                allowEmployeeGoalCreate: cycle.template.allowEmployeeGoalCreate,
                allowEmployeeDisagree: cycle.template.allowEmployeeDisagree,
              }
            : null,
          ratingScaleSnapshot: cycle.template?.ratingScale
            ? {
                id: cycle.template.ratingScale.id,
                name: cycle.template.ratingScale.name,
                levels: cycle.template.ratingScale.levelsJson,
              }
            : null,
          competenciesSnapshot: competencies.map((c) => ({
            id: c.id,
            code: c.code,
            name: c.name,
            category: c.category,
          })),
          launchedAt: new Date(),
        };

        const employees = await tx.employee.findMany({
          where: { status: 'Active', isDemo: false },
          select: {
            id: true,
            department: true,
            workLocation: true,
            joiningDate: true,
            managerId: true,
          },
        });

        const eligible = employees.filter((e) => {
          const deptOk =
            !cycle.applicableDepartments?.length ||
            (e.department && cycle.applicableDepartments.includes(e.department));
          const locOk =
            !cycle.applicableLocations?.length ||
            (e.workLocation && cycle.applicableLocations.includes(e.workLocation));
          return deptOk && locOk;
        });

        for (const emp of eligible) {
          const jk = toCompanyDateKey(emp.joiningDate);
          const joinedMidCycle = Boolean(jk && jk > cycle.periodStartKey);
          const reviewerId = emp.managerId && emp.managerId !== emp.id ? emp.managerId : null;

          await tx.performanceCycleParticipant.upsert({
            where: { cycleId_employeeId: { cycleId: cycle.id, employeeId: emp.id } },
            create: {
              cycleId: cycle.id,
              employeeId: emp.id,
              reviewerId,
              reviewerAssignmentBasis: reviewerId
                ? 'Reporting manager at cycle launch'
                : 'No active manager assigned (HR assignment required)',
              status: 'INCLUDED',
              joinedMidCycle,
            },
            update: {},
          });

          await tx.performanceReview.upsert({
            where: { cycleId_employeeId: { cycleId: cycle.id, employeeId: emp.id } },
            create: {
              cycleId: cycle.id,
              employeeId: emp.id,
              reviewerId,
              status: 'NOT_STARTED',
              version: 0,
            },
            update: {},
          });

          notifyEmployeeIds.push(emp.id);
        }
      }

      if (targetStatus === 'COMPLETED') {
        snapshotUpdates.completedAt = new Date();
      }

      const updated = await tx.performanceCycle.updateMany({
        where: { id: cycle.id, status: cycle.status, version: cycle.version },
        data: {
          status: targetStatus,
          ...snapshotUpdates,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new PerfConflictError();

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'PERF_CYCLE_STATUS_CHANGED',
          module: 'performance',
          targetType: 'PerformanceCycle',
          targetId: cycle.id,
          metadata: {
            fromStatus: cycle.status,
            toStatus: targetStatus,
            participantsInitialized: notifyEmployeeIds.length,
          },
          ipAddress,
        },
      });

      const refreshed = await tx.performanceCycle.findUnique({
        where: { id: cycle.id },
        include: {
          _count: { select: { participants: true, goals: true, reviews: true } },
        },
      });

      return { status: 200, cycle: refreshed, notifyEmployeeIds };
    });

    if (txRes.error) return txRes;

    for (const empId of txRes.notifyEmployeeIds) {
      await notifySafe(notify, {
        employeeId: empId,
        title: 'Performance Cycle Assigned',
        message: `You have been included in performance cycle "${txRes.cycle.name}" (${txRes.cycle.periodStartKey} to ${txRes.cycle.periodEndKey}).`,
        type: 'info',
        link: '/employee/performance',
      });
    }

    return { status: 200, cycle: txRes.cycle };
  } catch (err) {
    if (err instanceof PerfConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function updateCycleParticipant(
  { cycleId, employeeId, actorId, status, exclusionReason = null, reviewerId = undefined, basis = null, ipAddress = null },
  db = prisma
) {
  const participant = await db.performanceCycleParticipant.findUnique({
    where: { cycleId_employeeId: { cycleId, employeeId } },
  });
  if (!participant) {
    return { error: 'Cycle participant not found.', status: 404 };
  }

  if (status && !['INCLUDED', 'EXCLUDED'].includes(status)) {
    return { error: 'Participant status must be INCLUDED or EXCLUDED.', status: 400 };
  }
  if (status === 'EXCLUDED' && (!exclusionReason || String(exclusionReason).trim().length < 3)) {
    return { error: 'An exclusion reason (3+ chars) is required.', status: 400 };
  }
  if (reviewerId !== undefined && reviewerId !== null) {
    if (!isValidObjectId(reviewerId) || reviewerId === employeeId) {
      return { error: 'Invalid reviewerId (cannot self-assign).', status: 400 };
    }
  }

  const updated = await db.$transaction(async (tx) => {
    const res = await tx.performanceCycleParticipant.update({
      where: { id: participant.id },
      data: {
        ...(status ? { status, exclusionReason: status === 'EXCLUDED' ? String(exclusionReason).trim() : null } : {}),
        ...(reviewerId !== undefined
          ? {
              reviewerId: reviewerId || null,
              reviewerAssignmentBasis: basis ? String(basis).trim() : 'HR reassignment',
            }
          : {}),
      },
    });

    if (reviewerId !== undefined) {
      await tx.performanceReview.updateMany({
        where: { cycleId, employeeId, isImmutable: false },
        data: { reviewerId: reviewerId || null },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId,
        action: 'PERF_PARTICIPANT_UPDATED',
        module: 'performance',
        targetType: 'PerformanceCycleParticipant',
        targetId: res.id,
        metadata: { cycleId, employeeId, status: res.status, reviewerId: res.reviewerId },
        ipAddress,
      },
    });

    return res;
  });

  return { status: 200, participant: updated };
}

export async function listPerformanceCycles({ forEmployeeId = null } = {}, db = prisma) {
  if (forEmployeeId) {
    const participations = await db.performanceCycleParticipant.findMany({
      where: {
        employeeId: forEmployeeId,
        status: 'INCLUDED',
        cycle: { status: { in: ['ACTIVE', 'REVIEW_IN_PROGRESS', 'COMPLETED'] } },
      },
      include: {
        cycle: true,
      },
      orderBy: [{ createdAt: 'desc' }],
    });
    return { status: 200, cycles: participations.map((p) => ({ ...p.cycle, participant: p })) };
  }

  const cycles = await db.performanceCycle.findMany({
    orderBy: [{ createdAt: 'desc' }],
    include: {
      template: { select: { id: true, name: true } },
      _count: { select: { participants: true, goals: true, reviews: true } },
    },
  });
  return { status: 200, cycles };
}
