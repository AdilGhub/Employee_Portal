import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { getCompanyTodayKey, isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';
import { EngagementConflictError, isHrEngagementAdmin } from './engagementRouteHelpers.js';
import { isEmployeeEligibleForTarget } from './engagementSurveyService.js';

export const SUGGESTION_STATUSES = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'NEEDS_CLARIFICATION',
  'ACCEPTED',
  'REJECTED',
  'IN_PROGRESS',
  'IMPLEMENTED',
  'CLOSED',
];

export const ACTION_PLAN_STATUSES = [
  'OPEN',
  'PLANNED',
  'IN_PROGRESS',
  'BLOCKED',
  'COMPLETED',
  'CANCELLED',
];

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Engagement community notification failed:', err?.message || err);
  }
}

export function sanitizeSuggestionForViewer(suggestion, viewer) {
  if (!suggestion) return null;
  const clone = { ...suggestion };
  // Never expose submitterId for anonymous suggestions
  if (clone.isAnonymous) {
    delete clone.submitterId;
  }
  if (!isHrEngagementAdmin(viewer.role)) {
    delete clone.internalNotes;
  }
  return clone;
}

export async function submitSuggestion({ actor, body, ipAddress = null }, db = prisma) {
  const title = String(body?.title || '').trim();
  const description = String(body?.description || '').trim();
  const category = String(body?.category || 'Workplace improvements').trim();
  const isAnonymous = Boolean(body?.isAnonymous);

  if (title.length < 4 || title.length > 140) return { error: 'Suggestion title must be 4-140 characters.', status: 400 };
  if (description.length < 10 || description.length > 3000) return { error: 'Description must be 10-3000 characters.', status: 400 };

  const suggestion = await db.engagementSuggestion.create({
    data: {
      submitterId: isAnonymous ? null : actor.id,
      isAnonymous,
      title,
      description,
      category,
      status: 'SUBMITTED',
      priority: 'MEDIUM',
      historyJson: [{ status: 'SUBMITTED', timestamp: new Date().toISOString() }],
    },
  });

  await db.auditLog.create({
    data: {
      actorId: isAnonymous ? null : actor.id,
      action: 'ENGAGEMENT_SUGGESTION_SUBMITTED',
      module: 'engagement',
      targetType: 'EngagementSuggestion',
      targetId: suggestion.id,
      metadata: { category, isAnonymous },
      ipAddress: isAnonymous ? null : ipAddress,
    },
  });

  return { status: 201, suggestion: sanitizeSuggestionForViewer(suggestion, actor) };
}

export async function listSuggestions({ viewer }, db = prisma) {
  const isHr = isHrEngagementAdmin(viewer.role);
  const where = isHr
    ? {}
    : viewer.role === 'MANAGER'
      ? { OR: [{ submitterId: viewer.id }, { assignedToId: viewer.id }] }
      : { submitterId: viewer.id };

  const list = await db.engagementSuggestion.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });
  return list.map((s) => sanitizeSuggestionForViewer(s, viewer));
}

export async function updateSuggestionWorkflow(
  { suggestionId, actor, body, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(suggestionId)) return { error: 'Invalid suggestionId.', status: 400 };
  const existing = await db.engagementSuggestion.findUnique({ where: { id: suggestionId } });
  if (!existing) return { error: 'Suggestion not found.', status: 404 };

  const isHr = isHrEngagementAdmin(actor.role);
  const isAssignedMgr = actor.role === 'MANAGER' && existing.assignedToId === actor.id;
  if (!isHr && !isAssignedMgr) {
    return { error: 'Forbidden: only HR Admin or the assigned manager can review this suggestion.', status: 403 };
  }

  const nextStatus = body?.status ? String(body.status).toUpperCase() : existing.status;
  if (!SUGGESTION_STATUSES.includes(nextStatus)) {
    return { error: 'Invalid suggestion status.', status: 400 };
  }
  if (nextStatus === 'REJECTED' && !String(body?.publicUpdate || '').trim()) {
    return { error: 'A publicUpdate reason is required when rejecting a suggestion.', status: 400 };
  }

  const history = Array.isArray(existing.historyJson) ? [...existing.historyJson] : [];
  history.push({ status: nextStatus, actorId: actor.id, timestamp: new Date().toISOString() });

  const updatedCount = await db.engagementSuggestion.updateMany({
    where: { id: suggestionId, version: existing.version },
    data: {
      status: nextStatus,
      assignedToId:
        isHr && body?.assignedToId !== undefined
          ? body.assignedToId && isValidObjectId(body.assignedToId)
            ? body.assignedToId
            : null
          : existing.assignedToId,
      priority: isHr && body?.priority ? String(body.priority).toUpperCase() : existing.priority,
      internalNotes: isHr && body?.internalNotes !== undefined ? String(body.internalNotes || '') : existing.internalNotes,
      publicUpdate: body?.publicUpdate !== undefined ? String(body.publicUpdate || '').trim() : existing.publicUpdate,
      historyJson: history.slice(-20),
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new EngagementConflictError();

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'ENGAGEMENT_SUGGESTION_UPDATED',
      module: 'engagement',
      targetType: 'EngagementSuggestion',
      targetId: suggestionId,
      metadata: { status: nextStatus },
      ipAddress,
    },
  });

  if (!existing.isAnonymous && existing.submitterId) {
    await notifySafe(notify, {
      employeeId: existing.submitterId,
      title: 'Suggestion Status Updated',
      message: `Your suggestion "${existing.title}" is now ${nextStatus}.`,
      type: 'info',
      link: '/employee/engagement',
    });
  }

  const updated = await db.engagementSuggestion.findUnique({ where: { id: suggestionId } });
  return { status: 200, suggestion: sanitizeSuggestionForViewer(updated, actor) };
}

export async function createAnnouncement({ actor, body, ipAddress = null }, db = prisma) {
  if (!isHrEngagementAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  const title = String(body?.title || '').trim();
  const summary = String(body?.summary || '').trim();
  const content = String(body?.content || '').trim();
  const category = String(body?.category || 'Company news').trim();
  if (title.length < 3 || summary.length < 5 || content.length < 10) {
    return { error: 'Announcement title, summary, and content are required.', status: 400 };
  }

  const status = ['DRAFT', 'SCHEDULED', 'PUBLISHED'].includes(body?.status) ? body.status : 'PUBLISHED';
  const announcement = await db.engagementAnnouncement.create({
    data: {
      title,
      summary,
      content,
      category,
      priority: ['NORMAL', 'HIGH', 'URGENT'].includes(body?.priority) ? body.priority : 'NORMAL',
      isPinned: Boolean(body?.isPinned),
      requiresAcknowledgement: Boolean(body?.requiresAcknowledgement),
      allowReactions: body?.allowReactions !== undefined ? Boolean(body.allowReactions) : true,
      allowComments: body?.allowComments !== undefined ? Boolean(body.allowComments) : true,
      targetAudienceJson: body?.targetAudienceJson || null,
      status,
      publishDateKey: body?.publishDateKey && isValidDateKey(body.publishDateKey) ? body.publishDateKey : getCompanyTodayKey(),
      expiryDateKey: body?.expiryDateKey && isValidDateKey(body.expiryDateKey) ? body.expiryDateKey : null,
      reactionsJson: {},
      commentsJson: [],
      createdById: actor.id,
    },
  });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'ENGAGEMENT_ANNOUNCEMENT_CREATED',
      module: 'engagement',
      targetType: 'EngagementAnnouncement',
      targetId: announcement.id,
      metadata: { title, status },
      ipAddress,
    },
  });

  return { status: 201, announcement };
}

export async function listAnnouncementsForEmployee({ employee }, db = prisma) {
  const todayKey = getCompanyTodayKey();
  const list = await db.engagementAnnouncement.findMany({
    where: {
      status: 'PUBLISHED',
      OR: [{ expiryDateKey: null }, { expiryDateKey: { gte: todayKey } }],
    },
    orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
    take: 50,
  });

  const acks = await db.announcementAcknowledgement.findMany({
    where: { employeeId: employee.id },
    select: { announcementId: true, acknowledgedAt: true },
  });
  const ackMap = new Map(acks.map((a) => [a.announcementId, a.acknowledgedAt]));

  return list
    .filter((a) => isEmployeeEligibleForTarget(a.targetAudienceJson, employee))
    .map((a) => ({
      ...a,
      acknowledged: ackMap.has(a.id),
      acknowledgedAt: ackMap.get(a.id) || null,
    }));
}

export async function acknowledgeAnnouncement({ announcementId, employee, ipAddress = null }, db = prisma) {
  if (!isValidObjectId(announcementId)) return { error: 'Invalid announcementId.', status: 400 };
  const ann = await db.engagementAnnouncement.findUnique({ where: { id: announcementId } });
  if (!ann || ann.status !== 'PUBLISHED') {
    return { error: 'Published announcement not found.', status: 404 };
  }
  try {
    const ack = await db.announcementAcknowledgement.create({
      data: { announcementId, employeeId: employee.id },
    });
    await db.auditLog.create({
      data: {
        actorId: employee.id,
        action: 'ENGAGEMENT_ANNOUNCEMENT_ACKNOWLEDGED',
        module: 'engagement',
        targetType: 'AnnouncementAcknowledgement',
        targetId: ack.id,
        metadata: { announcementId },
        ipAddress,
      },
    });
    return { status: 201, acknowledged: true };
  } catch (err) {
    if (err?.code === 'P2002') return { error: 'Announcement already acknowledged.', status: 409 };
    throw err;
  }
}

export async function createEvent({ actor, body, ipAddress = null }, db = prisma) {
  if (!isHrEngagementAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  const title = String(body?.title || '').trim();
  const description = String(body?.description || '').trim();
  const eventDateKey = String(body?.eventDateKey || '').trim();
  if (title.length < 3 || description.length < 5 || !isValidDateKey(eventDateKey)) {
    return { error: 'Event title, description, and valid eventDateKey are required.', status: 400 };
  }

  const event = await db.engagementEvent.create({
    data: {
      title,
      description,
      category: String(body?.category || 'Company event').trim(),
      venue: body?.venue ? String(body.venue).trim() : null,
      meetingLink: body?.meetingLink ? String(body.meetingLink).trim() : null,
      eventDateKey,
      startTime: body?.startTime ? String(body.startTime).trim() : null,
      endTime: body?.endTime ? String(body.endTime).trim() : null,
      registrationDeadlineKey:
        body?.registrationDeadlineKey && isValidDateKey(body.registrationDeadlineKey)
          ? body.registrationDeadlineKey
          : null,
      capacity: Math.max(0, Number(body?.capacity || 0)),
      targetAudienceJson: body?.targetAudienceJson || null,
      status: body?.status === 'DRAFT' ? 'DRAFT' : 'PUBLISHED',
      organizerId: actor.id,
    },
  });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'ENGAGEMENT_EVENT_CREATED',
      module: 'engagement',
      targetType: 'EngagementEvent',
      targetId: event.id,
      metadata: { title, eventDateKey, capacity: event.capacity },
      ipAddress,
    },
  });

  return { status: 201, event };
}

export async function registerForEvent(
  { eventId, employee, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(eventId)) return { error: 'Invalid eventId.', status: 400 };
  const ev = await db.engagementEvent.findUnique({ where: { id: eventId } });
  if (!ev || ev.status !== 'PUBLISHED') {
    return { error: 'Event is not open for registration.', status: 404 };
  }
  const todayKey = getCompanyTodayKey();
  if (ev.registrationDeadlineKey && todayKey > ev.registrationDeadlineKey) {
    return { error: 'Event registration deadline has passed.', status: 400 };
  }
  if (!isEmployeeEligibleForTarget(ev.targetAudienceJson, employee)) {
    return { error: 'Forbidden: you are not eligible for this event.', status: 403 };
  }

  const existing = await db.eventRegistration.findUnique({
    where: { eventId_employeeId: { eventId, employeeId: employee.id } },
  });
  if (existing && existing.status !== 'CANCELLED') {
    return { error: 'You are already registered or waitlisted for this event.', status: 409 };
  }

  let regStatus = 'REGISTERED';
  if (ev.capacity > 0) {
    const activeCount = await db.eventRegistration.count({
      where: { eventId, status: 'REGISTERED' },
    });
    if (activeCount >= ev.capacity) {
      regStatus = 'WAITLISTED';
    }
  }

  try {
    const reg = existing
      ? await db.eventRegistration.update({
          where: { id: existing.id },
          data: { status: regStatus, registeredAt: new Date() },
        })
      : await db.eventRegistration.create({
          data: { eventId, employeeId: employee.id, status: regStatus },
        });

    await notifySafe(notify, {
      employeeId: employee.id,
      title: regStatus === 'REGISTERED' ? 'Event Registration Confirmed' : 'Added to Event Waitlist',
      message: `You are ${regStatus.toLowerCase()} for "${ev.title}" on ${ev.eventDateKey}.`,
      type: 'info',
      link: '/employee/engagement',
    });

    return { status: 201, registration: reg };
  } catch (err) {
    if (err?.code === 'P2002') return { error: 'Duplicate registration prevented.', status: 409 };
    throw err;
  }
}

export async function cancelEventRegistration(
  { eventId, employee, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(eventId)) return { error: 'Invalid eventId.', status: 400 };
  const reg = await db.eventRegistration.findUnique({
    where: { eventId_employeeId: { eventId, employeeId: employee.id } },
    include: { event: true },
  });
  if (!reg || reg.status === 'CANCELLED') {
    return { error: 'Active registration not found.', status: 404 };
  }

  const wasRegistered = reg.status === 'REGISTERED';
  await db.eventRegistration.update({
    where: { id: reg.id },
    data: { status: 'CANCELLED' },
  });

  // Auto-promote earliest waitlisted employee if a seat freed up
  let promotedEmployeeId = null;
  if (wasRegistered) {
    const nextWaitlisted = await db.eventRegistration.findFirst({
      where: { eventId, status: 'WAITLISTED' },
      orderBy: { registeredAt: 'asc' },
    });
    if (nextWaitlisted) {
      await db.eventRegistration.update({
        where: { id: nextWaitlisted.id },
        data: { status: 'REGISTERED' },
      });
      promotedEmployeeId = nextWaitlisted.employeeId;
      await notifySafe(notify, {
        employeeId: promotedEmployeeId,
        title: 'Event Seat Confirmed (Promoted from Waitlist)',
        message: `A seat opened up! You are now registered for "${reg.event?.title}".`,
        type: 'success',
        link: '/employee/engagement',
      });
    }
  }

  await db.auditLog.create({
    data: {
      actorId: employee.id,
      action: 'ENGAGEMENT_EVENT_REGISTRATION_CANCELLED',
      module: 'engagement',
      targetType: 'EventRegistration',
      targetId: reg.id,
      metadata: { eventId, promotedEmployeeId },
      ipAddress,
    },
  });

  return { status: 200, cancelled: true, promotedEmployeeId };
}

export async function markEventAttendance({ eventId, employeeId, actor, attended, ipAddress = null }, db = prisma) {
  if (!isHrEngagementAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  const reg = await db.eventRegistration.findUnique({
    where: { eventId_employeeId: { eventId, employeeId } },
  });
  if (!reg || reg.status !== 'REGISTERED') {
    return { error: 'Confirmed event registration not found.', status: 404 };
  }
  const updated = await db.eventRegistration.update({
    where: { id: reg.id },
    data: { attended: Boolean(attended) },
  });
  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'ENGAGEMENT_EVENT_ATTENDANCE_MARKED',
      module: 'engagement',
      targetType: 'EventRegistration',
      targetId: reg.id,
      metadata: { eventId, employeeId, attended: Boolean(attended) },
      ipAddress,
    },
  });
  return { status: 200, registration: updated };
}

export async function getUpcomingCelebrations(db = prisma) {
  const employees = await db.employee.findMany({
    where: {
      status: 'Active',
      employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] },
      isDemo: false,
      joiningDate: { not: null },
    },
    select: { id: true, name: true, department: true, joiningDate: true },
    take: 200,
  });
  const now = new Date();
  const currentMonth = now.getUTCMonth();
  const currentYear = now.getUTCFullYear();

  const anniversaries = employees
    .map((e) => {
      const jd = new Date(e.joiningDate);
      const years = currentYear - jd.getUTCFullYear();
      if (years < 1 || jd.getUTCMonth() !== currentMonth) return null;
      return {
        employeeId: e.id,
        name: e.name,
        department: e.department,
        milestoneType: 'WORK_ANNIVERSARY',
        years,
        day: jd.getUTCDate(),
      };
    })
    .filter(Boolean);

  return { anniversaries };
}

export async function createActionPlan({ actor, body, ipAddress = null }, db = prisma) {
  if (!isHrEngagementAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  const title = String(body?.title || '').trim();
  const description = String(body?.description || '').trim();
  const dueDateKey = String(body?.dueDateKey || '').trim();
  if (title.length < 3 || description.length < 5 || !isValidDateKey(dueDateKey)) {
    return { error: 'Action plan title, description, and valid dueDateKey are required.', status: 400 };
  }

  const plan = await db.engagementActionPlan.create({
    data: {
      title,
      description,
      sourceSurveyId: body?.sourceSurveyId && isValidObjectId(body.sourceSurveyId) ? body.sourceSurveyId : null,
      category: String(body?.category || 'Culture').trim(),
      ownerId: body?.ownerId && isValidObjectId(body.ownerId) ? body.ownerId : null,
      department: body?.department ? String(body.department).trim() : null,
      priority: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(body?.priority) ? body.priority : 'MEDIUM',
      dueDateKey,
      expectedOutcome: body?.expectedOutcome ? String(body.expectedOutcome).trim() : null,
      status: 'OPEN',
      createdById: actor.id,
    },
  });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'ENGAGEMENT_ACTION_PLAN_CREATED',
      module: 'engagement',
      targetType: 'EngagementActionPlan',
      targetId: plan.id,
      metadata: { title, dueDateKey },
      ipAddress,
    },
  });

  return { status: 201, plan };
}

export async function updateActionPlan({ planId, actor, body, ipAddress = null }, db = prisma) {
  if (!isValidObjectId(planId)) return { error: 'Invalid planId.', status: 400 };
  const existing = await db.engagementActionPlan.findUnique({ where: { id: planId } });
  if (!existing) return { error: 'Action plan not found.', status: 404 };

  const isHr = isHrEngagementAdmin(actor.role);
  const isOwner = existing.ownerId === actor.id;
  if (!isHr && !isOwner) {
    return { error: 'Forbidden: only HR Admin or the assigned owner can update this action plan.', status: 403 };
  }

  const nextStatus = body?.status ? String(body.status).toUpperCase() : existing.status;
  if (!ACTION_PLAN_STATUSES.includes(nextStatus)) {
    return { error: 'Invalid action plan status.', status: 400 };
  }

  const updatedCount = await db.engagementActionPlan.updateMany({
    where: { id: planId, version: existing.version },
    data: {
      status: nextStatus,
      progressNotes: body?.progressNotes !== undefined ? String(body.progressNotes || '').trim() : existing.progressNotes,
      completionEvidence:
        body?.completionEvidence !== undefined ? String(body.completionEvidence || '').trim() : existing.completionEvidence,
      completedAt: nextStatus === 'COMPLETED' ? existing.completedAt || new Date() : existing.completedAt,
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new EngagementConflictError();

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'ENGAGEMENT_ACTION_PLAN_UPDATED',
      module: 'engagement',
      targetType: 'EngagementActionPlan',
      targetId: planId,
      metadata: { status: nextStatus },
      ipAddress,
    },
  });

  return { status: 200, plan: await db.engagementActionPlan.findUnique({ where: { id: planId } }) };
}
