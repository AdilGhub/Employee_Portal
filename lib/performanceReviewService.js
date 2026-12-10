import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';
import { PerfConflictError } from './performanceCycleService.js';

export const REVIEW_STATUSES = [
  'NOT_STARTED',
  'SELF_ASSESSMENT_DRAFT',
  'SELF_ASSESSMENT_SUBMITTED',
  'RETURNED_FOR_CORRECTION',
  'MANAGER_EVALUATION_DRAFT',
  'MANAGER_EVALUATION_SUBMITTED',
  'DISCUSSION_SCHEDULED',
  'DISCUSSION_COMPLETED',
  'FINALIZED',
  'ACKNOWLEDGED',
  'DISAGREED',
];

export const DEV_ACTION_STATUSES = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];

const RELEASED_TO_EMPLOYEE_STATUSES = new Set([
  'DISCUSSION_SCHEDULED',
  'DISCUSSION_COMPLETED',
  'FINALIZED',
  'ACKNOWLEDGED',
  'DISAGREED',
]);

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Performance review notification failed:', err?.message || err);
  }
}

export function isHrOrSuperAdmin(role) {
  return role === 'HR_ADMIN' || role === 'SUPER_ADMIN';
}

export function sanitizeReviewForViewer(review, viewer) {
  if (!review) return null;
  const isHr = isHrOrSuperAdmin(viewer.role);
  const isOwner = review.employeeId === viewer.id;
  const isReviewer = review.reviewerId === viewer.id && !isOwner;

  const clone = { ...review };

  // Strict privacy: hrRestrictedNotes is ONLY visible to HR_ADMIN / SUPER_ADMIN
  if (!isHr) {
    delete clone.hrRestrictedNotes;
  }

  // Hide manager evaluation & calculated score from employee until discussion/finalization release
  const isReleased = RELEASED_TO_EMPLOYEE_STATUSES.has(review.status);
  if (isOwner && !isHr && !isReleased) {
    delete clone.managerGoalEvaluationsJson;
    delete clone.managerCompetencyEvaluationsJson;
    delete clone.managerStrengths;
    delete clone.managerImprovements;
    delete clone.managerKeyAchievements;
    delete clone.managerDevelopmentRecs;
    delete clone.managerOverallComment;
    delete clone.calculatedScore;
    delete clone.overallRatingValue;
    delete clone.overallRatingLabel;
    delete clone.managerSubmittedAt;
  }

  // Reviewers who are not HR also shouldn't see hrRestrictedNotes (already deleted above)
  if (!isHr && !isReviewer && !isOwner) {
    return null;
  }

  return clone;
}

function getValidRatingLevels(ratingScaleSnapshot) {
  const levels = Array.isArray(ratingScaleSnapshot?.levels)
    ? ratingScaleSnapshot.levels
    : [
        { value: 1, label: 'Needs Improvement' },
        { value: 2, label: 'Developing' },
        { value: 3, label: 'Meets Expectations' },
        { value: 4, label: 'Exceeds Expectations' },
        { value: 5, label: 'Outstanding' },
      ];
  return levels
    .map((lvl) => ({ value: Number(lvl.value), label: String(lvl.label || lvl.value) }))
    .filter((lvl) => Number.isFinite(lvl.value))
    .sort((a, b) => a.value - b.value);
}

export function calculateServerScore({
  cycle,
  goalEvaluations = [],
  competencyEvaluations = [],
  goals = [],
}) {
  const levels = getValidRatingLevels(cycle?.ratingScaleSnapshot);
  const validValues = new Set(levels.map((l) => l.value));

  const goalMap = new Map((goals || []).map((g) => [g.id, g]));
  let weightedGoalSum = 0;
  let totalGoalWeight = 0;
  let unweightedGoalSum = 0;
  let goalCount = 0;

  for (const item of goalEvaluations || []) {
    if (!item || typeof item !== 'object') continue;
    const rating = Number(item.rating);
    if (!validValues.has(rating)) {
      return { error: `Invalid goal rating value: ${item.rating}` };
    }
    const goal = goalMap.get(item.goalId);
    const weight = goal?.weightPercent ? Number(goal.weightPercent) : 0;
    if (weight > 0) {
      weightedGoalSum += rating * weight;
      totalGoalWeight += weight;
    }
    unweightedGoalSum += rating;
    goalCount += 1;
  }

  let compSum = 0;
  let compCount = 0;
  for (const item of competencyEvaluations || []) {
    if (!item || typeof item !== 'object') continue;
    const rating = Number(item.rating);
    if (!validValues.has(rating)) {
      return { error: `Invalid competency rating value: ${item.rating}` };
    }
    compSum += rating;
    compCount += 1;
  }

  const goalAvg =
    totalGoalWeight > 0
      ? weightedGoalSum / totalGoalWeight
      : goalCount > 0
        ? unweightedGoalSum / goalCount
        : null;
  const compAvg = compCount > 0 ? compSum / compCount : null;

  let calculatedScore = null;
  if (goalAvg !== null && compAvg !== null) {
    calculatedScore = Number(((goalAvg + compAvg) / 2).toFixed(2));
  } else if (goalAvg !== null) {
    calculatedScore = Number(goalAvg.toFixed(2));
  } else if (compAvg !== null) {
    calculatedScore = Number(compAvg.toFixed(2));
  }

  let overallRatingValue = null;
  let overallRatingLabel = null;
  if (calculatedScore !== null && levels.length > 0) {
    let best = levels[0];
    let minDiff = Math.abs(calculatedScore - best.value);
    for (const lvl of levels) {
      const diff = Math.abs(calculatedScore - lvl.value);
      if (diff < minDiff) {
        minDiff = diff;
        best = lvl;
      }
    }
    overallRatingValue = best.value;
    overallRatingLabel = best.label;
  }

  return {
    calculatedScore,
    overallRatingValue,
    overallRatingLabel,
  };
}

export async function listEmployeeReviews({ employeeId, cycleId }, db = prisma) {
  const where = { employeeId };
  if (cycleId) where.cycleId = cycleId;
  const reviews = await db.performanceReview.findMany({
    where,
    include: {
      cycle: {
        select: {
          id: true,
          name: true,
          cycleType: true,
          status: true,
          periodStartKey: true,
          periodEndKey: true,
          selfAssessmentStartKey: true,
          selfAssessmentDeadlineKey: true,
          managerReviewStartKey: true,
          managerReviewDeadlineKey: true,
          templateSnapshot: true,
          ratingScaleSnapshot: true,
          competenciesSnapshot: true,
        },
      },
      versions: { orderBy: { versionNumber: 'desc' }, take: 5 },
    },
    orderBy: { createdAt: 'desc' },
  });
  return reviews.map((r) => sanitizeReviewForViewer(r, { id: employeeId, role: 'EMPLOYEE' }));
}

export async function listTeamReviews({ managerId, cycleId }, db = prisma) {
  const where = {
    reviewerId: managerId,
    employeeId: { not: managerId },
  };
  if (cycleId) where.cycleId = cycleId;
  const reviews = await db.performanceReview.findMany({
    where,
    include: {
      employee: {
        select: { id: true, employeeId: true, name: true, department: true, designation: true, managerId: true },
      },
      cycle: {
        select: {
          id: true,
          name: true,
          cycleType: true,
          status: true,
          periodStartKey: true,
          periodEndKey: true,
          managerReviewDeadlineKey: true,
          templateSnapshot: true,
          ratingScaleSnapshot: true,
          competenciesSnapshot: true,
        },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });
  return reviews.map((r) => sanitizeReviewForViewer(r, { id: managerId, role: 'MANAGER' }));
}

export async function listAdminReviews({ cycleId, status, department } = {}, db = prisma) {
  const where = {};
  if (cycleId) where.cycleId = cycleId;
  if (status) where.status = status;
  if (department) {
    where.employee = { department };
  }
  return db.performanceReview.findMany({
    where,
    include: {
      employee: {
        select: { id: true, employeeId: true, name: true, department: true, designation: true },
      },
      cycle: {
        select: {
          id: true,
          name: true,
          cycleType: true,
          status: true,
          periodStartKey: true,
          periodEndKey: true,
          templateSnapshot: true,
          ratingScaleSnapshot: true,
          competenciesSnapshot: true,
        },
      },
      versions: { orderBy: { versionNumber: 'desc' } },
    },
    orderBy: { updatedAt: 'desc' },
  });
}

export async function getReviewDetails({ reviewId, viewer }, db = prisma) {
  if (!isValidObjectId(reviewId)) return { error: 'Invalid review ID.', status: 400 };
  const review = await db.performanceReview.findUnique({
    where: { id: reviewId },
    include: {
      employee: {
        select: { id: true, employeeId: true, name: true, department: true, designation: true, managerId: true },
      },
      cycle: true,
      versions: { orderBy: { versionNumber: 'desc' } },
      devActions: { orderBy: { createdAt: 'desc' } },
    },
  });
  if (!review) return { error: 'Performance review not found.', status: 404 };

  const isHr = isHrOrSuperAdmin(viewer.role);
  const isOwner = review.employeeId === viewer.id;
  const isReviewer = review.reviewerId === viewer.id && !isOwner;
  if (!isHr && !isOwner && !isReviewer) {
    return { error: 'Forbidden: you do not have access to this performance review.', status: 403 };
  }

  const goals = await db.performanceGoal.findMany({
    where: { cycleId: review.cycleId, employeeId: review.employeeId, status: { not: 'CANCELLED' } },
    include: { category: { select: { id: true, code: true, name: true } } },
    orderBy: { createdAt: 'asc' },
  });

  return {
    review: sanitizeReviewForViewer(review, viewer),
    goals,
  };
}

export async function saveOrSubmitSelfAssessment(
  { reviewId, actor, body, submit = false, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(reviewId)) return { error: 'Invalid review ID.', status: 400 };
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }

  const review = await db.performanceReview.findUnique({
    where: { id: reviewId },
    include: { cycle: true },
  });
  if (!review) return { error: 'Performance review not found.', status: 404 };
  if (review.employeeId !== actor.id) {
    return { error: 'Only the employee can complete their self-assessment.', status: 403 };
  }
  if (review.isImmutable) {
    return { error: 'Finalized review is immutable.', status: 409 };
  }
  if (!['ACTIVE', 'REVIEW_IN_PROGRESS'].includes(review.cycle.status)) {
    return { error: 'Cycle is not open for self-assessment.', status: 400 };
  }
  if (!['NOT_STARTED', 'SELF_ASSESSMENT_DRAFT', 'RETURNED_FOR_CORRECTION'].includes(review.status)) {
    return { error: `Self-assessment cannot be edited in status ${review.status}.`, status: 400 };
  }

  const selfGoalAssessmentsJson = Array.isArray(body.goalAssessments) ? body.goalAssessments : review.selfGoalAssessmentsJson;
  const selfCompetencyAssessmentsJson = Array.isArray(body.competencyAssessments)
    ? body.competencyAssessments
    : review.selfCompetencyAssessmentsJson;
  const selfKeyAchievements = body.keyAchievements !== undefined ? String(body.keyAchievements || '').trim() : review.selfKeyAchievements;
  const selfChallenges = body.challenges !== undefined ? String(body.challenges || '').trim() : review.selfChallenges;
  const selfDevelopmentNeeds = body.developmentNeeds !== undefined ? String(body.developmentNeeds || '').trim() : review.selfDevelopmentNeeds;
  const selfOverallComment = body.overallComment !== undefined ? String(body.overallComment || '').trim() : review.selfOverallComment;

  if (submit) {
    if (!selfKeyAchievements || selfKeyAchievements.length < 5) {
      return { error: 'Key achievements (at least 5 characters) are required to submit self-assessment.', status: 400 };
    }
    if (!selfOverallComment || selfOverallComment.length < 5) {
      return { error: 'Overall self-assessment comment is required to submit.', status: 400 };
    }
  }

  const nextStatus = submit ? 'SELF_ASSESSMENT_SUBMITTED' : 'SELF_ASSESSMENT_DRAFT';
  const updatedCount = await db.performanceReview.updateMany({
    where: { id: reviewId, version: review.version, isImmutable: false },
    data: {
      status: nextStatus,
      selfGoalAssessmentsJson,
      selfCompetencyAssessmentsJson,
      selfKeyAchievements,
      selfChallenges,
      selfDevelopmentNeeds,
      selfOverallComment,
      selfSubmittedAt: submit ? new Date() : review.selfSubmittedAt,
      version: { increment: 1 },
    },
  });

  if (updatedCount.count !== 1) {
    throw new PerfConflictError();
  }

  const updated = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: submit ? 'PERFORMANCE_SELF_ASSESSMENT_SUBMITTED' : 'PERFORMANCE_SELF_ASSESSMENT_SAVED',
      module: 'performance',
      targetType: 'PerformanceReview',
      targetId: reviewId,
      ipAddress,
      metadata: { cycleId: review.cycleId, status: nextStatus },
    },
  });

  if (submit && review.reviewerId) {
    await notifySafe(notify, {
      employeeId: review.reviewerId,
      title: 'Self-Assessment Submitted',
      message: `An employee submitted their self-assessment for "${review.cycle.name}".`,
      type: 'PERFORMANCE',
      link: '/employee/performance?tab=team',
    });
  }

  return { review: sanitizeReviewForViewer(updated, actor) };
}

export async function saveOrSubmitManagerEvaluation(
  { reviewId, actor, body, submit = false, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(reviewId)) return { error: 'Invalid review ID.', status: 400 };
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }

  const review = await db.performanceReview.findUnique({
    where: { id: reviewId },
    include: {
      cycle: true,
      employee: { select: { id: true, name: true, managerId: true } },
    },
  });
  if (!review) return { error: 'Performance review not found.', status: 404 };

  if (review.employeeId === actor.id) {
    return { error: 'Self-evaluation by the employee as their own manager is prohibited.', status: 403 };
  }

  const isHr = isHrOrSuperAdmin(actor.role);
  const isAssignedReviewer =
    review.reviewerId === actor.id ||
    (!review.reviewerId && actor.role === 'MANAGER' && review.employee?.managerId === actor.id);
  if (!isHr && !isAssignedReviewer) {
    return { error: 'Forbidden: you are not the assigned reviewer for this review.', status: 403 };
  }
  if (review.isImmutable) {
    return { error: 'Finalized review is immutable. HR Admin must reopen it first.', status: 409 };
  }
  if (!['ACTIVE', 'REVIEW_IN_PROGRESS'].includes(review.cycle.status)) {
    return { error: 'Cycle is not active for manager evaluation.', status: 400 };
  }

  const requireSelf = review.cycle?.templateSnapshot?.requireSelfAssessment !== false;
  const allowedStatuses = requireSelf
    ? ['SELF_ASSESSMENT_SUBMITTED', 'MANAGER_EVALUATION_DRAFT']
    : ['NOT_STARTED', 'SELF_ASSESSMENT_DRAFT', 'SELF_ASSESSMENT_SUBMITTED', 'MANAGER_EVALUATION_DRAFT'];
  if (!allowedStatuses.includes(review.status)) {
    return {
      error: requireSelf
        ? `Manager evaluation requires submitted self-assessment (current status: ${review.status}).`
        : `Cannot evaluate review in status ${review.status}.`,
      status: 400,
    };
  }

  const goals = await db.performanceGoal.findMany({
    where: { cycleId: review.cycleId, employeeId: review.employeeId, status: { not: 'CANCELLED' } },
  });

  const managerGoalEvaluationsJson = Array.isArray(body.goalEvaluations)
    ? body.goalEvaluations
    : review.managerGoalEvaluationsJson || [];
  const managerCompetencyEvaluationsJson = Array.isArray(body.competencyEvaluations)
    ? body.competencyEvaluations
    : review.managerCompetencyEvaluationsJson || [];

  const useNumericScore = review.cycle?.templateSnapshot?.useNumericScore !== false;
  const scoreRes = useNumericScore
    ? calculateServerScore({
        cycle: review.cycle,
        goalEvaluations: managerGoalEvaluationsJson,
        competencyEvaluations: managerCompetencyEvaluationsJson,
        goals,
      })
    : { calculatedScore: null, overallRatingValue: null, overallRatingLabel: null };
  if (scoreRes.error) {
    return { error: scoreRes.error, status: 400 };
  }

  const managerStrengths = body.strengths !== undefined ? String(body.strengths || '').trim() : review.managerStrengths;
  const managerImprovements = body.improvements !== undefined ? String(body.improvements || '').trim() : review.managerImprovements;
  const managerKeyAchievements =
    body.keyAchievements !== undefined ? String(body.keyAchievements || '').trim() : review.managerKeyAchievements;
  const managerDevelopmentRecs =
    body.developmentRecs !== undefined ? String(body.developmentRecs || '').trim() : review.managerDevelopmentRecs;
  const managerOverallComment =
    body.overallComment !== undefined ? String(body.overallComment || '').trim() : review.managerOverallComment;

  // Strictly only HR_ADMIN / SUPER_ADMIN can set hrRestrictedNotes
  const hrRestrictedNotes = isHr && body.hrRestrictedNotes !== undefined
    ? (body.hrRestrictedNotes ? String(body.hrRestrictedNotes).trim() : null)
    : review.hrRestrictedNotes;

  if (submit) {
    if (!managerStrengths || !managerOverallComment) {
      return { error: 'Manager strengths and overall comment are required to submit evaluation.', status: 400 };
    }
    if (useNumericScore && scoreRes.overallRatingValue === null) {
      return { error: 'At least one goal or competency rating is required to submit manager evaluation.', status: 400 };
    }
  }

  const nextStatus = submit ? 'MANAGER_EVALUATION_SUBMITTED' : 'MANAGER_EVALUATION_DRAFT';
  const updatedCount = await db.performanceReview.updateMany({
    where: { id: reviewId, version: review.version, isImmutable: false },
    data: {
      status: nextStatus,
      managerGoalEvaluationsJson,
      managerCompetencyEvaluationsJson,
      managerStrengths,
      managerImprovements,
      managerKeyAchievements,
      managerDevelopmentRecs,
      managerOverallComment,
      hrRestrictedNotes,
      calculatedScore: scoreRes.calculatedScore,
      overallRatingValue: scoreRes.overallRatingValue,
      overallRatingLabel: scoreRes.overallRatingLabel,
      managerSubmittedAt: submit ? new Date() : review.managerSubmittedAt,
      version: { increment: 1 },
    },
  });

  if (updatedCount.count !== 1) {
    throw new PerfConflictError();
  }

  const updated = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: submit ? 'PERFORMANCE_MANAGER_EVALUATION_SUBMITTED' : 'PERFORMANCE_MANAGER_EVALUATION_SAVED',
      module: 'performance',
      targetType: 'PerformanceReview',
      targetId: reviewId,
      ipAddress,
      metadata: {
        cycleId: review.cycleId,
        status: nextStatus,
        calculatedScore: scoreRes.calculatedScore,
        overallRatingValue: scoreRes.overallRatingValue,
      },
    },
  });

  if (submit) {
    await notifySafe(notify, {
      employeeId: review.employeeId,
      title: 'Manager Evaluation Completed',
      message: `Your manager completed the evaluation for "${review.cycle.name}". Review discussion is next.`,
      type: 'PERFORMANCE',
      link: '/employee/performance',
    });
  }

  return { review: sanitizeReviewForViewer(updated, actor) };
}

export async function returnReviewForCorrection(
  { reviewId, actor, reason, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(reviewId)) return { error: 'Invalid review ID.', status: 400 };
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 5) {
    return { error: 'A reason (at least 5 characters) is required to return a review for correction.', status: 400 };
  }

  const review = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });
  if (!review) return { error: 'Performance review not found.', status: 404 };
  if (review.employeeId === actor.id) {
    return { error: 'You cannot return your own review.', status: 403 };
  }
  const isHr = isHrOrSuperAdmin(actor.role);
  if (!isHr && review.reviewerId !== actor.id) {
    return { error: 'Forbidden: only the assigned reviewer or HR Admin can return a review.', status: 403 };
  }
  if (review.isImmutable) {
    return { error: 'Finalized review cannot be returned without reopening.', status: 409 };
  }
  if (!['SELF_ASSESSMENT_SUBMITTED', 'MANAGER_EVALUATION_DRAFT', 'MANAGER_EVALUATION_SUBMITTED'].includes(review.status)) {
    return { error: `Review cannot be returned in status ${review.status}.`, status: 400 };
  }

  const updatedCount = await db.performanceReview.updateMany({
    where: { id: reviewId, version: review.version, isImmutable: false },
    data: {
      status: 'RETURNED_FOR_CORRECTION',
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new PerfConflictError();

  const updated = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'PERFORMANCE_REVIEW_RETURNED',
      module: 'performance',
      targetType: 'PerformanceReview',
      targetId: reviewId,
      ipAddress,
      metadata: { reason: cleanReason },
    },
  });

  await notifySafe(notify, {
    employeeId: review.employeeId,
    title: 'Self-Assessment Returned for Correction',
    message: `Your self-assessment for "${review.cycle.name}" was returned: ${cleanReason}`,
    type: 'PERFORMANCE',
    link: '/employee/performance',
  });

  return { review: sanitizeReviewForViewer(updated, actor) };
}

export async function recordReviewDiscussion(
  { reviewId, actor, body, complete = false, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(reviewId)) return { error: 'Invalid review ID.', status: 400 };
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }

  const review = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });
  if (!review) return { error: 'Performance review not found.', status: 404 };
  if (review.isImmutable) {
    return { error: 'Finalized review discussion cannot be modified.', status: 409 };
  }

  const isHr = isHrOrSuperAdmin(actor.role);
  const isOwner = review.employeeId === actor.id;
  const isReviewer = review.reviewerId === actor.id && !isOwner;
  if (!isHr && !isOwner && !isReviewer) {
    return { error: 'Forbidden.', status: 403 };
  }

  // Employee can only add discussionEmployeeComment once discussion is scheduled/completed
  if (isOwner && !isHr) {
    if (!['DISCUSSION_SCHEDULED', 'DISCUSSION_COMPLETED'].includes(review.status)) {
      return { error: 'Discussion notes can only be added by the employee once scheduled.', status: 400 };
    }
    const employeeComment = String(body.employeeComment || '').trim();
    const updatedCount = await db.performanceReview.updateMany({
      where: { id: reviewId, version: review.version, isImmutable: false },
      data: {
        discussionEmployeeComment: employeeComment,
        version: { increment: 1 },
      },
    });
    if (updatedCount.count !== 1) throw new PerfConflictError();
    const updated = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });
    return { review: sanitizeReviewForViewer(updated, actor) };
  }

  if (!['MANAGER_EVALUATION_SUBMITTED', 'DISCUSSION_SCHEDULED', 'DISCUSSION_COMPLETED'].includes(review.status)) {
    return { error: `Review discussion is not available in status ${review.status}.`, status: 400 };
  }

  const discussionDateKey = body.discussionDateKey ? String(body.discussionDateKey).trim() : review.discussionDateKey;
  if (discussionDateKey && !isValidDateKey(discussionDateKey)) {
    return { error: 'Invalid discussionDateKey.', status: 400 };
  }
  const discussionFollowUpDateKey = body.followUpDateKey
    ? String(body.followUpDateKey).trim()
    : review.discussionFollowUpDateKey;
  if (discussionFollowUpDateKey && !isValidDateKey(discussionFollowUpDateKey)) {
    return { error: 'Invalid followUpDateKey.', status: 400 };
  }

  const nextStatus = complete ? 'DISCUSSION_COMPLETED' : 'DISCUSSION_SCHEDULED';
  const updatedCount = await db.performanceReview.updateMany({
    where: { id: reviewId, version: review.version, isImmutable: false },
    data: {
      status: nextStatus,
      discussionDateKey,
      discussionStatus: nextStatus,
      discussionMeetingNotes:
        body.meetingNotes !== undefined ? String(body.meetingNotes || '').trim() : review.discussionMeetingNotes,
      discussionAgreedAchievements:
        body.agreedAchievements !== undefined
          ? String(body.agreedAchievements || '').trim()
          : review.discussionAgreedAchievements,
      discussionAgreedImprovements:
        body.agreedImprovements !== undefined
          ? String(body.agreedImprovements || '').trim()
          : review.discussionAgreedImprovements,
      discussionFollowUpDateKey,
      discussionWaived: body.waived === true && isHr ? true : review.discussionWaived,
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new PerfConflictError();

  const updated = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: complete ? 'PERFORMANCE_DISCUSSION_COMPLETED' : 'PERFORMANCE_DISCUSSION_SCHEDULED',
      module: 'performance',
      targetType: 'PerformanceReview',
      targetId: reviewId,
      ipAddress,
      metadata: { status: nextStatus, discussionDateKey },
    },
  });

  await notifySafe(notify, {
    employeeId: review.employeeId,
    title: complete ? 'Review Discussion Completed' : 'Review Discussion Scheduled',
    message: `Your review discussion for "${review.cycle.name}" was ${complete ? 'marked completed' : 'scheduled'}.`,
    type: 'PERFORMANCE',
    link: '/employee/performance',
  });

  return { review: sanitizeReviewForViewer(updated, actor) };
}

export async function finalizeReview(
  { reviewId, actor, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(reviewId)) return { error: 'Invalid review ID.', status: 400 };
  const review = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });
  if (!review) return { error: 'Performance review not found.', status: 404 };

  if (review.employeeId === actor.id) {
    return { error: 'You cannot finalize your own performance review.', status: 403 };
  }

  const isHr = isHrOrSuperAdmin(actor.role);
  const requireHrSignoff = Boolean(review.cycle?.templateSnapshot?.requireHrSignoff);
  if (requireHrSignoff && !isHr) {
    return { error: 'This review template requires HR Admin sign-off to finalize.', status: 403 };
  }
  if (!isHr && review.reviewerId !== actor.id) {
    return { error: 'Forbidden: only the assigned reviewer or HR Admin can finalize.', status: 403 };
  }
  if (review.isImmutable || ['FINALIZED', 'ACKNOWLEDGED', 'DISAGREED'].includes(review.status)) {
    return { error: 'Review is already finalized.', status: 409 };
  }

  const requireDiscussion = review.cycle?.templateSnapshot?.requireDiscussion !== false;
  const allowed = requireDiscussion && !review.discussionWaived
    ? ['DISCUSSION_COMPLETED']
    : ['MANAGER_EVALUATION_SUBMITTED', 'DISCUSSION_SCHEDULED', 'DISCUSSION_COMPLETED'];
  if (!allowed.includes(review.status)) {
    return {
      error: `Review cannot be finalized in status ${review.status}. Complete discussion first.`,
      status: 400,
    };
  }

  const finalizedAt = new Date();
  const updatedCount = await db.performanceReview.updateMany({
    where: { id: reviewId, version: review.version, isImmutable: false },
    data: {
      status: 'FINALIZED',
      isImmutable: true,
      finalizedById: actor.id,
      finalizedAt,
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new PerfConflictError();

  const updated = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });

  await db.performanceReviewVersion.create({
    data: {
      reviewId,
      versionNumber: review.currentVersionNumber,
      action: 'FINALIZED',
      snapshotJson: {
        status: 'FINALIZED',
        selfKeyAchievements: updated.selfKeyAchievements,
        managerStrengths: updated.managerStrengths,
        managerImprovements: updated.managerImprovements,
        managerKeyAchievements: updated.managerKeyAchievements,
        managerDevelopmentRecs: updated.managerDevelopmentRecs,
        calculatedScore: updated.calculatedScore,
        overallRatingValue: updated.overallRatingValue,
        overallRatingLabel: updated.overallRatingLabel,
        managerOverallComment: updated.managerOverallComment,
        discussionMeetingNotes: updated.discussionMeetingNotes,
        finalizedAt: finalizedAt.toISOString(),
      },
      actorId: actor.id,
    },
  });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'PERFORMANCE_REVIEW_FINALIZED',
      module: 'performance',
      targetType: 'PerformanceReview',
      targetId: reviewId,
      ipAddress,
      metadata: {
        cycleId: review.cycleId,
        versionNumber: review.currentVersionNumber,
        overallRatingValue: updated.overallRatingValue,
      },
    },
  });

  await notifySafe(notify, {
    employeeId: review.employeeId,
    title: 'Performance Review Finalized',
    message: `Your review for "${review.cycle.name}" is finalized. Please acknowledge it.`,
    type: 'PERFORMANCE',
    link: '/employee/performance',
  });

  return { review: sanitizeReviewForViewer(updated, actor) };
}

export async function acknowledgeReview(
  { reviewId, actor, status, comment, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(reviewId)) return { error: 'Invalid review ID.', status: 400 };
  if (!['ACKNOWLEDGED', 'DISAGREED'].includes(status)) {
    return { error: 'Status must be ACKNOWLEDGED or DISAGREED.', status: 400 };
  }

  const review = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });
  if (!review) return { error: 'Performance review not found.', status: 404 };
  if (review.employeeId !== actor.id) {
    return { error: 'Only the employee can acknowledge their own review.', status: 403 };
  }
  if (review.status !== 'FINALIZED') {
    return { error: 'Only a finalized review can be acknowledged.', status: 400 };
  }

  const cleanComment = comment ? String(comment).trim() : null;
  if (status === 'DISAGREED') {
    if (review.cycle?.templateSnapshot?.allowEmployeeDisagree === false) {
      return { error: 'This review template does not allow disagreement status.', status: 400 };
    }
    if (!cleanComment || cleanComment.length < 5) {
      return { error: 'Please provide a comment (at least 5 characters) explaining your disagreement.', status: 400 };
    }
  }

  const updatedCount = await db.performanceReview.updateMany({
    where: { id: reviewId, version: review.version, status: 'FINALIZED' },
    data: {
      status,
      acknowledgementStatus: status,
      acknowledgementComment: cleanComment,
      acknowledgedAt: new Date(),
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new PerfConflictError();

  const updated = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: `PERFORMANCE_REVIEW_${status}`,
      module: 'performance',
      targetType: 'PerformanceReview',
      targetId: reviewId,
      ipAddress,
      metadata: { comment: cleanComment },
    },
  });

  if (review.reviewerId) {
    await notifySafe(notify, {
      employeeId: review.reviewerId,
      title: `Review ${status === 'ACKNOWLEDGED' ? 'Acknowledged' : 'Disagreed'}`,
      message: `Employee marked their review for "${review.cycle.name}" as ${status}.`,
      type: 'PERFORMANCE',
      link: '/employee/performance?tab=team',
    });
  }

  return { review: sanitizeReviewForViewer(updated, actor) };
}

export async function reopenFinalizedReview(
  { reviewId, actor, reason, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isHrOrSuperAdmin(actor.role)) {
    return { error: 'Only HR Admin or Super Admin can reopen a finalized review.', status: 403 };
  }
  if (!isValidObjectId(reviewId)) return { error: 'Invalid review ID.', status: 400 };
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 10) {
    return { error: 'Reopening a finalized review requires an audit reason of at least 10 characters.', status: 400 };
  }

  const review = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });
  if (!review) return { error: 'Performance review not found.', status: 404 };
  if (!review.isImmutable && !['FINALIZED', 'ACKNOWLEDGED', 'DISAGREED'].includes(review.status)) {
    return { error: 'Only finalized/acknowledged/disagreed reviews can be reopened.', status: 400 };
  }

  const updatedCount = await db.performanceReview.updateMany({
    where: { id: reviewId, version: review.version, isImmutable: true },
    data: {
      status: 'MANAGER_EVALUATION_DRAFT',
      isImmutable: false,
      finalizedById: null,
      finalizedAt: null,
      acknowledgementStatus: null,
      acknowledgementComment: null,
      acknowledgedAt: null,
      currentVersionNumber: { increment: 1 },
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new PerfConflictError();

  await db.performanceReviewVersion.create({
    data: {
      reviewId,
      versionNumber: review.currentVersionNumber,
      action: 'REOPENED',
      reason: cleanReason,
      snapshotJson: {
        previousStatus: review.status,
        selfKeyAchievements: review.selfKeyAchievements,
        managerStrengths: review.managerStrengths,
        managerImprovements: review.managerImprovements,
        managerOverallComment: review.managerOverallComment,
        calculatedScore: review.calculatedScore,
        overallRatingValue: review.overallRatingValue,
        overallRatingLabel: review.overallRatingLabel,
        reopenedAt: new Date().toISOString(),
      },
      actorId: actor.id,
    },
  });

  const updated = await db.performanceReview.findUnique({ where: { id: reviewId }, include: { cycle: true } });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'PERFORMANCE_REVIEW_REOPENED',
      module: 'performance',
      targetType: 'PerformanceReview',
      targetId: reviewId,
      ipAddress,
      metadata: { reason: cleanReason, previousStatus: review.status },
    },
  });

  await notifySafe(notify, {
    employeeId: review.employeeId,
    title: 'Performance Review Reopened',
    message: `HR reopened your review for "${review.cycle.name}". Reason: ${cleanReason}`,
    type: 'PERFORMANCE',
    link: '/employee/performance',
  });

  return { review: sanitizeReviewForViewer(updated, actor) };
}

export async function listDevelopmentActions({ viewer, scope = 'own', employeeId, cycleId }, db = prisma) {
  const where = {};
  if (cycleId) where.cycleId = cycleId;

  if (scope === 'admin' && isHrOrSuperAdmin(viewer.role)) {
    if (employeeId) where.employeeId = employeeId;
  } else if (scope === 'team' && (viewer.role === 'MANAGER' || isHrOrSuperAdmin(viewer.role))) {
    const reports = await db.employee.findMany({
      where: { managerId: viewer.id },
      select: { id: true },
    });
    const reportIds = reports.map((r) => r.id);
    where.employeeId = { in: reportIds };
  } else {
    where.employeeId = viewer.id;
  }

  return db.performanceDevelopmentAction.findMany({
    where,
    include: {
      employee: { select: { id: true, employeeId: true, name: true, department: true } },
      cycle: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createDevelopmentAction({ actor, body, ipAddress = null }, db = prisma, notify = createNotification) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }

  const targetEmployeeId = body.employeeId ? String(body.employeeId).trim() : actor.id;
  if (!isValidObjectId(targetEmployeeId)) return { error: 'Invalid employeeId.', status: 400 };

  if (targetEmployeeId !== actor.id && !isHrOrSuperAdmin(actor.role)) {
    if (actor.role !== 'MANAGER') {
      return { error: 'Forbidden.', status: 403 };
    }
    const emp = await db.employee.findUnique({ where: { id: targetEmployeeId }, select: { managerId: true } });
    if (!emp || emp.managerId !== actor.id) {
      return { error: 'Forbidden: you can only create development actions for direct reports.', status: 403 };
    }
  }

  const objective = String(body.objective || '').trim();
  const actionDescription = String(body.actionDescription || '').trim();
  const targetDateKey = String(body.targetDateKey || '').trim();
  if (objective.length < 3) return { error: 'Objective must be at least 3 characters.', status: 400 };
  if (actionDescription.length < 5) return { error: 'Action description must be at least 5 characters.', status: 400 };
  if (!isValidDateKey(targetDateKey)) return { error: 'Valid targetDateKey (YYYY-MM-DD) is required.', status: 400 };

  const priority = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(body.priority) ? body.priority : 'MEDIUM';

  const action = await db.performanceDevelopmentAction.create({
    data: {
      reviewId: body.reviewId && isValidObjectId(body.reviewId) ? body.reviewId : null,
      cycleId: body.cycleId && isValidObjectId(body.cycleId) ? body.cycleId : null,
      employeeId: targetEmployeeId,
      createdById: actor.id,
      objective,
      competencyName: body.competencyName ? String(body.competencyName).trim() : null,
      actionDescription,
      trainingRecommendation: body.trainingRecommendation ? String(body.trainingRecommendation).trim() : null,
      responsiblePerson: body.responsiblePerson ? String(body.responsiblePerson).trim() : null,
      targetDateKey,
      priority,
      status: 'NOT_STARTED',
    },
  });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'PERFORMANCE_DEV_ACTION_CREATED',
      module: 'performance',
      targetType: 'PerformanceDevelopmentAction',
      targetId: action.id,
      ipAddress,
      metadata: { employeeId: targetEmployeeId, objective },
    },
  });

  if (targetEmployeeId !== actor.id) {
    await notifySafe(notify, {
      employeeId: targetEmployeeId,
      title: 'New Development Action Added',
      message: `A development action "${objective}" was added to your plan.`,
      type: 'PERFORMANCE',
      link: '/employee/performance',
    });
  }

  return { action };
}

export async function updateDevelopmentAction({ actionId, actor, body, ipAddress = null }, db = prisma) {
  if (!isValidObjectId(actionId)) return { error: 'Invalid development action ID.', status: 400 };
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.', status: 400 };
  }

  const existing = await db.performanceDevelopmentAction.findUnique({
    where: { id: actionId },
    include: { employee: { select: { managerId: true } } },
  });
  if (!existing) return { error: 'Development action not found.', status: 404 };

  const isHr = isHrOrSuperAdmin(actor.role);
  const isOwner = existing.employeeId === actor.id;
  const isManager = actor.role === 'MANAGER' && existing.employee?.managerId === actor.id;
  if (!isHr && !isOwner && !isManager) {
    return { error: 'Forbidden.', status: 403 };
  }

  const nextStatus = body.status !== undefined ? String(body.status) : existing.status;
  if (!DEV_ACTION_STATUSES.includes(nextStatus)) {
    return { error: 'Invalid development action status.', status: 400 };
  }

  const updatedCount = await db.performanceDevelopmentAction.updateMany({
    where: { id: actionId, version: existing.version },
    data: {
      status: nextStatus,
      employeeComment:
        isOwner && body.employeeComment !== undefined
          ? String(body.employeeComment || '').trim()
          : existing.employeeComment,
      managerComment:
        (isManager || isHr) && body.managerComment !== undefined
          ? String(body.managerComment || '').trim()
          : existing.managerComment,
      completionEvidence:
        body.completionEvidence !== undefined
          ? String(body.completionEvidence || '').trim()
          : existing.completionEvidence,
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new PerfConflictError();

  const updated = await db.performanceDevelopmentAction.findUnique({ where: { id: actionId } });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'PERFORMANCE_DEV_ACTION_UPDATED',
      module: 'performance',
      targetType: 'PerformanceDevelopmentAction',
      targetId: actionId,
      ipAddress,
      metadata: { status: nextStatus },
    },
  });

  return { action: updated };
}
