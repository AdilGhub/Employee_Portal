import { prisma } from './prisma.js';
import { getCompanyTodayKey, isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';
import { EngagementConflictError, isHrEngagementAdmin } from './engagementRouteHelpers.js';

export const SURVEY_KINDS = ['SURVEY', 'POLL', 'ENPS', 'PULSE'];
export const SURVEY_STATUSES = ['DRAFT', 'SCHEDULED', 'ACTIVE', 'PAUSED', 'COMPLETED', 'ARCHIVED'];

export function classifyEnpsScore(score) {
  const n = Number(score);
  if (!Number.isInteger(n) || n < 0 || n > 10) return null;
  if (n >= 9) return 'PROMOTER';
  if (n >= 7) return 'PASSIVE';
  return 'DETRACTOR';
}

export function isEmployeeEligibleForTarget(targetAudienceJson, employee) {
  if (!targetAudienceJson || typeof targetAudienceJson !== 'object') return true;
  if (Array.isArray(targetAudienceJson.departments) && targetAudienceJson.departments.length > 0) {
    if (!targetAudienceJson.departments.includes(employee.department)) return false;
  }
  if (Array.isArray(targetAudienceJson.designations) && targetAudienceJson.designations.length > 0) {
    if (!targetAudienceJson.designations.includes(employee.designation)) return false;
  }
  if (Array.isArray(targetAudienceJson.employeeIds) && targetAudienceJson.employeeIds.length > 0) {
    if (!targetAudienceJson.employeeIds.includes(employee.id)) return false;
  }
  return true;
}

export async function createSurveyOrPoll({ actor, body, ipAddress = null }, db = prisma) {
  const isHr = isHrEngagementAdmin(actor.role);
  const surveyKind = String(body?.surveyKind || 'SURVEY').toUpperCase();
  if (!SURVEY_KINDS.includes(surveyKind)) {
    return { error: `surveyKind must be one of: ${SURVEY_KINDS.join(', ')}.`, status: 400 };
  }
  if (!isHr && !(actor.role === 'MANAGER' && surveyKind === 'POLL')) {
    return { error: 'Forbidden: only HR Admin/Super Admin (or Manager for team polls) can create this.', status: 403 };
  }

  const title = String(body?.title || '').trim();
  const startDateKey = String(body?.startDateKey || '').trim();
  const endDateKey = String(body?.endDateKey || '').trim();
  if (title.length < 3 || title.length > 140) return { error: 'Title must be 3-140 characters.', status: 400 };
  if (!isValidDateKey(startDateKey) || !isValidDateKey(endDateKey) || endDateKey < startDateKey) {
    return { error: 'Valid startDateKey and endDateKey (YYYY-MM-DD) are required.', status: 400 };
  }

  const questionsJson = Array.isArray(body?.questionsJson) ? body.questionsJson : [];
  if (surveyKind !== 'ENPS' && questionsJson.length === 0) {
    return { error: 'At least one question or poll option set is required.', status: 400 };
  }

  const survey = await db.engagementSurvey.create({
    data: {
      title,
      description: body?.description ? String(body.description).trim() : null,
      surveyKind,
      category: String(body?.category || 'General').trim(),
      status: 'DRAFT',
      isAnonymous: body?.isAnonymous !== undefined ? Boolean(body.isAnonymous) : true,
      allowMultipleChoice: Boolean(body?.allowMultipleChoice),
      maxSelections: Math.max(1, Number(body?.maxSelections || 1)),
      minReportingThreshold: Math.max(3, Number(body?.minReportingThreshold || 5)),
      targetAudienceJson: body?.targetAudienceJson || null,
      questionsJson,
      pulseFrequency: surveyKind === 'PULSE' ? String(body?.pulseFrequency || 'MONTHLY').toUpperCase() : null,
      startDateKey,
      endDateKey,
      createdById: actor.id,
    },
  });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'ENGAGEMENT_SURVEY_CREATED',
      module: 'engagement',
      targetType: 'EngagementSurvey',
      targetId: survey.id,
      metadata: { surveyKind, title, isAnonymous: survey.isAnonymous },
      ipAddress,
    },
  });

  return { status: 201, survey };
}

export async function transitionSurveyStatus({ surveyId, actor, status, ipAddress = null }, db = prisma) {
  if (!isHrEngagementAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  if (!isValidObjectId(surveyId)) return { error: 'Invalid surveyId.', status: 400 };
  const nextStatus = String(status || '').toUpperCase();
  if (!SURVEY_STATUSES.includes(nextStatus)) {
    return { error: 'Invalid survey status.', status: 400 };
  }

  const existing = await db.engagementSurvey.findUnique({ where: { id: surveyId } });
  if (!existing) return { error: 'Survey not found.', status: 404 };

  const updatedCount = await db.engagementSurvey.updateMany({
    where: { id: surveyId, version: existing.version },
    data: { status: nextStatus, version: { increment: 1 } },
  });
  if (updatedCount.count !== 1) throw new EngagementConflictError();

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'ENGAGEMENT_SURVEY_STATUS_CHANGED',
      module: 'engagement',
      targetType: 'EngagementSurvey',
      targetId: surveyId,
      metadata: { from: existing.status, to: nextStatus },
      ipAddress,
    },
  });

  return { status: 200, survey: await db.engagementSurvey.findUnique({ where: { id: surveyId } }) };
}

export async function listEligibleSurveysForEmployee({ employee, periodKey = 'DEFAULT' }, db = prisma) {
  const todayKey = getCompanyTodayKey();
  const active = await db.engagementSurvey.findMany({
    where: {
      status: 'ACTIVE',
      startDateKey: { lte: todayKey },
      endDateKey: { gte: todayKey },
    },
    orderBy: { endDateKey: 'asc' },
  });

  const eligible = active.filter((s) => isEmployeeEligibleForTarget(s.targetAudienceJson, employee));
  const participations = await db.engagementSurveyParticipation.findMany({
    where: { employeeId: employee.id, periodKey },
    select: { surveyId: true },
  });
  const doneSet = new Set(participations.map((p) => p.surveyId));

  return eligible.map((s) => ({
    ...s,
    alreadySubmitted: doneSet.has(s.id),
  }));
}

export async function submitSurveyOrPollResponse(
  { surveyId, employee, body, ipAddress = null },
  db = prisma
) {
  if (['EXITED', 'ARCHIVED'].includes(employee?.employmentStatus)) {
    return { error: 'Forbidden: exited or archived employees cannot submit survey responses.', status: 403 };
  }
  if (!isValidObjectId(surveyId)) return { error: 'Invalid surveyId.', status: 400 };
  const survey = await db.engagementSurvey.findUnique({ where: { id: surveyId } });
  if (!survey) return { error: 'Survey or poll not found.', status: 404 };
  if (survey.status !== 'ACTIVE') {
    return { error: `Survey/poll is not active (status: ${survey.status}).`, status: 400 };
  }

  const todayKey = getCompanyTodayKey();
  if (todayKey < survey.startDateKey || todayKey > survey.endDateKey) {
    return { error: 'Submission window for this survey/poll is closed.', status: 400 };
  }
  if (!isEmployeeEligibleForTarget(survey.targetAudienceJson, employee)) {
    return { error: 'Forbidden: you are not in the target audience for this survey.', status: 403 };
  }

  const periodKey = body?.periodKey ? String(body.periodKey).trim() : 'DEFAULT';
  let enpsScore = null;
  let enpsCategory = null;
  if (survey.surveyKind === 'ENPS') {
    enpsScore = Number(body?.enpsScore);
    enpsCategory = classifyEnpsScore(enpsScore);
    if (!enpsCategory) {
      return { error: 'eNPS score must be an integer between 0 and 10.', status: 400 };
    }
  }

  if (survey.surveyKind === 'POLL') {
    const selected = Array.isArray(body?.answersJson?.selectedOptions)
      ? body.answersJson.selectedOptions
      : body?.selectedOptions || [];
    if (!Array.isArray(selected) || selected.length === 0) {
      return { error: 'Please select at least one poll option.', status: 400 };
    }
    const maxSel = survey.allowMultipleChoice ? Number(survey.maxSelections || 1) : 1;
    if (selected.length > maxSel) {
      return { error: `You may select at most ${maxSel} option(s).`, status: 400 };
    }
  }

  try {
    await db.$transaction(async (tx) => {
      // 1. Atomic participation record (enforces 1 vote/response per employee per period)
      await tx.engagementSurveyParticipation.create({
        data: {
          surveyId,
          employeeId: employee.id,
          periodKey,
        },
      });

      // 2. Response stored WITHOUT respondentId when isAnonymous === true,
      // and with day-bucketed submittedAt to prevent millisecond timestamp correlation.
      const now = new Date();
      const responseSubmittedAt = survey.isAnonymous
        ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
        : now;
      await tx.engagementSurveyResponse.create({
        data: {
          surveyId,
          periodKey,
          respondentId: survey.isAnonymous ? null : employee.id,
          departmentSnapshot: employee.department || null,
          answersJson: body?.answersJson || (body?.selectedOptions ? { selectedOptions: body.selectedOptions } : null),
          enpsScore,
          enpsCategory,
          submittedAt: responseSubmittedAt,
        },
      });
    });

    await db.auditLog.create({
      data: {
        actorId: survey.isAnonymous ? null : employee.id,
        action: `ENGAGEMENT_${survey.surveyKind}_SUBMITTED`,
        module: 'engagement',
        targetType: 'EngagementSurvey',
        targetId: surveyId,
        metadata: { periodKey, isAnonymous: survey.isAnonymous },
        ipAddress: survey.isAnonymous ? null : ipAddress,
      },
    });

    return { status: 201, submitted: true };
  } catch (err) {
    if (err?.code === 'P2002') {
      return { error: 'You have already submitted a response for this survey/poll.', status: 409 };
    }
    throw err;
  }
}

export async function getSurveyResultsAnalytics({ surveyId, viewer }, db = prisma) {
  if (!isHrEngagementAdmin(viewer.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required for survey analytics.', status: 403 };
  }
  if (!isValidObjectId(surveyId)) return { error: 'Invalid surveyId.', status: 400 };

  const survey = await db.engagementSurvey.findUnique({ where: { id: surveyId } });
  if (!survey) return { error: 'Survey not found.', status: 404 };

  const responses = await db.engagementSurveyResponse.findMany({
    where: { surveyId },
    select: {
      periodKey: true,
      departmentSnapshot: true,
      answersJson: true,
      enpsScore: true,
      enpsCategory: true,
      submittedAt: true,
      // Explicitly omit respondentId when anonymous
      ...(survey.isAnonymous ? {} : { respondentId: true }),
    },
  });

  const totalResponses = responses.length;
  const threshold = Number(survey.minReportingThreshold || 5);

  // Anonymous privacy protection: suppress small-group breakdowns below threshold
  if (survey.isAnonymous && totalResponses > 0 && totalResponses < threshold) {
    return {
      status: 200,
      survey: { id: survey.id, title: survey.title, surveyKind: survey.surveyKind, isAnonymous: true },
      totalResponses,
      privacySuppressed: true,
      message: `Results are withheld until at least ${threshold} responses are collected to protect anonymity.`,
    };
  }

  let enpsSummary = null;
  if (survey.surveyKind === 'ENPS') {
    let promoters = 0;
    let passives = 0;
    let detractors = 0;
    for (const r of responses) {
      if (r.enpsCategory === 'PROMOTER') promoters += 1;
      else if (r.enpsCategory === 'PASSIVE') passives += 1;
      else if (r.enpsCategory === 'DETRACTOR') detractors += 1;
    }
    const denom = totalResponses || 1;
    const promoterPct = Number(((promoters / denom) * 100).toFixed(1));
    const passivePct = Number(((passives / denom) * 100).toFixed(1));
    const detractorPct = Number(((detractors / denom) * 100).toFixed(1));
    const enps = totalResponses > 0 ? Math.round(promoterPct - detractorPct) : 0;
    enpsSummary = { enps, promoters, passives, detractors, promoterPct, passivePct, detractorPct };
  }

  let pollBreakdown = null;
  if (survey.surveyKind === 'POLL') {
    const counts = {};
    for (const r of responses) {
      const opts = r.answersJson?.selectedOptions || [];
      for (const opt of opts) {
        counts[opt] = (counts[opt] || 0) + 1;
      }
    }
    pollBreakdown = Object.entries(counts).map(([option, count]) => ({
      option,
      count,
      percentage: totalResponses > 0 ? Number(((count / totalResponses) * 100).toFixed(1)) : 0,
    }));
  }

  // Department breakdown only for groups >= threshold
  const deptCounts = {};
  for (const r of responses) {
    const dept = r.departmentSnapshot || 'Unassigned';
    deptCounts[dept] = (deptCounts[dept] || 0) + 1;
  }
  const safeDepartmentBreakdown = Object.entries(deptCounts)
    .filter(([, count]) => !survey.isAnonymous || count >= threshold)
    .map(([department, count]) => ({ department, count }));

  return {
    status: 200,
    survey: { id: survey.id, title: survey.title, surveyKind: survey.surveyKind, isAnonymous: survey.isAnonymous },
    totalResponses,
    privacySuppressed: false,
    enpsSummary,
    pollBreakdown,
    departmentBreakdown: safeDepartmentBreakdown,
  };
}
