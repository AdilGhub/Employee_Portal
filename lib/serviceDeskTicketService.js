import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { getCompanyTodayKey } from './leaveDates.js';
import {
  SERVICE_DEPARTMENTS,
  TICKET_PRIORITIES,
  VALID_STATUS_TRANSITIONS,
  SLA_PAUSE_STATUSES,
  ServiceDeskError,
  assertObjectId,
  sanitizeText,
  canManageDepartment,
  getAuthorizedDepartmentsForRole,
  enforceSdRateLimit,
  generateTicketNumber,
  computeSlaDueDate,
  recordSdAudit,
} from './serviceDeskHelpers.js';

export async function getServiceDeskSettings() {
  const existing = await prisma.serviceDeskSettings.findFirst({ orderBy: { createdAt: 'asc' } });
  if (existing) return existing;
  return {
    id: null,
    maxAttachmentBytes: 5242880,
    allowEmployeePriority: false,
    reopenWindowDays: 7,
    feedbackScaleMax: 5,
    autoCloseResolvedDays: 7,
    backlogAlertThreshold: 50,
  };
}

async function getActiveHolidayDateKeys() {
  try {
    const holidays = await prisma.holiday.findMany({
      where: { isOptional: false },
      select: { dateKey: true },
      take: 200,
    });
    return new Set(holidays.map((h) => h.dateKey));
  } catch {
    return new Set();
  }
}

async function assertAgentCanAccessTicket(actor, ticket) {
  if (actor.role === 'SUPER_ADMIN') return true;
  if (!canManageDepartment(actor.role, ticket.department)) return false;
  if (!ticket.isConfidential && !ticket.isSecurityIncident) return true;
  if (ticket.assignedToId === actor.id) return true;

  const agent = await prisma.serviceAgent.findUnique({
    where: { employeeId_department: { employeeId: actor.id, department: ticket.department } },
    select: { isActive: true, canHandleConfidential: true, canHandleSecurity: true },
  });
  if (!agent || !agent.isActive) return false;
  if (ticket.isConfidential && !agent.canHandleConfidential) return false;
  if (ticket.isSecurityIncident && !agent.canHandleSecurity) return false;
  return true;
}

export async function getEmployeeServiceDeskDashboard(actor) {
  const tickets = await prisma.serviceTicket.findMany({
    where: { requesterId: actor.id, isDemo: false },
    orderBy: [{ updatedAt: 'desc' }],
    take: 100,
    select: {
      id: true,
      ticketNumber: true,
      department: true,
      subject: true,
      priority: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      resolutionDueAt: true,
      slaBreached: true,
    },
  });

  const stats = {
    total: tickets.length,
    open: 0,
    inProgress: 0,
    waitingForEmployee: 0,
    waitingForApproval: 0,
    resolved: 0,
  };
  const statusDistribution = {};

  for (const t of tickets) {
    statusDistribution[t.status] = (statusDistribution[t.status] || 0) + 1;
    if (['SUBMITTED', 'TRIAGED', 'ASSIGNED', 'REOPENED'].includes(t.status)) stats.open += 1;
    if (['IN_PROGRESS', 'ESCALATED', 'ON_HOLD', 'WAITING_FOR_EXTERNAL_PARTY'].includes(t.status)) stats.inProgress += 1;
    if (t.status === 'WAITING_FOR_EMPLOYEE') stats.waitingForEmployee += 1;
    if (t.status === 'WAITING_FOR_APPROVAL') stats.waitingForApproval += 1;
    if (['RESOLVED', 'CLOSED'].includes(t.status)) stats.resolved += 1;
  }

  const [pendingApprovals, notifications] = await Promise.all([
    prisma.ticketApproval.findMany({
      where: {
        status: 'PENDING',
        OR: [{ approverId: actor.id }, { delegatedToId: actor.id }],
      },
      orderBy: [{ createdAt: 'desc' }],
      take: 20,
      include: {
        ticket: {
          select: {
            id: true,
            ticketNumber: true,
            subject: true,
            department: true,
            priority: true,
            requester: { select: { id: true, name: true, employeeId: true } },
          },
        },
      },
    }),
    prisma.notification.findMany({
      where: { employeeId: actor.id, type: 'SERVICE_DESK' },
      orderBy: [{ createdAt: 'desc' }],
      take: 8,
    }),
  ]);

  return {
    stats,
    statusDistribution,
    recentTickets: tickets.slice(0, 8),
    actionRequiredTickets: tickets.filter((t) => t.status === 'WAITING_FOR_EMPLOYEE'),
    pendingApprovals,
    notifications,
  };
}

export async function listMyTickets(actor, query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(query.pageSize, 10) || 15));
  const skip = (page - 1) * pageSize;

  const where = {
    requesterId: actor.id,
    isDemo: false,
    ...(query.department && SERVICE_DEPARTMENTS.includes(query.department.toUpperCase())
      ? { department: query.department.toUpperCase() }
      : {}),
    ...(query.status ? { status: String(query.status).toUpperCase() } : {}),
    ...(query.priority && TICKET_PRIORITIES.includes(query.priority.toUpperCase())
      ? { priority: query.priority.toUpperCase() }
      : {}),
    ...(query.q && String(query.q).trim()
      ? {
          OR: [
            { ticketNumber: { contains: String(query.q).trim(), mode: 'insensitive' } },
            { subject: { contains: String(query.q).trim(), mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const sortField = query.sortBy === 'createdAt' ? 'createdAt' : 'updatedAt';
  const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';

  const [total, items] = await Promise.all([
    prisma.serviceTicket.count({ where }),
    prisma.serviceTicket.findMany({
      where,
      orderBy: [{ [sortField]: sortOrder }],
      skip,
      take: pageSize,
      select: {
        id: true,
        ticketNumber: true,
        department: true,
        categoryId: true,
        category: { select: { id: true, name: true, code: true } },
        subcategory: true,
        subject: true,
        requestType: true,
        priority: true,
        status: true,
        assignedTo: { select: { id: true, name: true, employeeId: true } },
        firstResponseDueAt: true,
        resolutionDueAt: true,
        slaBreached: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
  ]);

  return {
    items,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}

export async function createServiceTicket(actor, input, request = null) {
  if (['EXITED', 'ARCHIVED'].includes(actor?.employmentStatus)) {
    throw new ServiceDeskError('Exited or archived employees cannot create service desk tickets.', 403, 'FORBIDDEN');
  }
  await enforceSdRateLimit(actor.id, 'ticket_create', 15, 60_000);
  const settings = await getServiceDeskSettings();

  const subject = sanitizeText(input.subject, 200, 'Subject', true);
  const description = sanitizeText(input.description, 4000, 'Description', true);
  const requestType = ['REQUEST', 'INCIDENT', 'QUERY', 'COMPLAINT'].includes(
    String(input.requestType || 'REQUEST').toUpperCase()
  )
    ? String(input.requestType || 'REQUEST').toUpperCase()
    : 'REQUEST';

  const submissionKey = input.submissionKey ? sanitizeText(input.submissionKey, 80, 'Submission key') : null;
  if (submissionKey) {
    const duplicate = await prisma.serviceTicket.findFirst({
      where: { requesterId: actor.id, submissionKey, isDemo: false },
      select: { id: true, ticketNumber: true },
    });
    if (duplicate) {
      throw new ServiceDeskError(
        `Duplicate ticket submission prevented (existing reference: ${duplicate.ticketNumber}).`,
        409,
        'DUPLICATE_SUBMISSION'
      );
    }
  }

  let catalogItem = null;
  let department = input.department ? String(input.department).trim().toUpperCase() : '';
  let categoryId = input.categoryId || null;
  let subcategory = input.subcategory ? sanitizeText(input.subcategory, 100, 'Subcategory') : null;

  if (input.catalogItemId) {
    assertObjectId(input.catalogItemId, 'catalogItemId');
    catalogItem = await prisma.serviceCatalogItem.findFirst({
      where: { id: input.catalogItemId, isActive: true },
      include: { category: true, slaPolicy: true },
    });
    if (!catalogItem) {
      throw new ServiceDeskError('Selected service catalogue item is unavailable.', 400, 'INVALID_CATALOG_ITEM');
    }
    const todayKey = getCompanyTodayKey();
    if (
      (catalogItem.effectiveFromKey && todayKey < catalogItem.effectiveFromKey) ||
      (catalogItem.effectiveToKey && todayKey > catalogItem.effectiveToKey)
    ) {
      throw new ServiceDeskError('Selected service catalogue item is outside its effective dates.', 400, 'SERVICE_UNAVAILABLE');
    }
    if (Array.isArray(catalogItem.eligibleRolesJson) && catalogItem.eligibleRolesJson.length > 0) {
      if (!catalogItem.eligibleRolesJson.includes(actor.role)) {
        throw new ServiceDeskError('You are not eligible for this service catalogue item.', 403, 'INELIGIBLE_SERVICE');
      }
    }
    department = catalogItem.department;
    categoryId = catalogItem.categoryId || categoryId;
    subcategory = catalogItem.subcategory || subcategory;
  }

  if (!SERVICE_DEPARTMENTS.includes(department)) {
    throw new ServiceDeskError(`department must be one of: ${SERVICE_DEPARTMENTS.join(', ')}.`, 400, 'INVALID_DEPARTMENT');
  }

  let category = null;
  if (categoryId) {
    assertObjectId(categoryId, 'categoryId');
    category = await prisma.serviceCategory.findFirst({
      where: { id: categoryId, department, isActive: true },
    });
    if (!category) {
      throw new ServiceDeskError('Selected service category is invalid or inactive for this department.', 400, 'INVALID_CATEGORY');
    }
  }

  // Server-side validation of dynamic required fields from catalogue
  const formDataJson = input.formData && typeof input.formData === 'object' && !Array.isArray(input.formData)
    ? input.formData
    : {};
  if (catalogItem && Array.isArray(catalogItem.requiredFieldsJson)) {
    for (const fieldDef of catalogItem.requiredFieldsJson) {
      if (fieldDef?.required && !String(formDataJson[fieldDef.key] ?? '').trim()) {
        throw new ServiceDeskError(`Required service field "${fieldDef.label || fieldDef.key}" is missing.`, 400, 'MISSING_CATALOG_FIELD');
      }
    }
  }

  // Validate attachments ownership
  const attachmentIds = Array.isArray(input.attachmentIds) ? input.attachmentIds : [];
  if (catalogItem?.attachmentRequired && attachmentIds.length === 0) {
    throw new ServiceDeskError('At least one supporting attachment is required for this service.', 400, 'ATTACHMENT_REQUIRED');
  }
  const verifiedAssets = [];
  for (const assetId of attachmentIds) {
    assertObjectId(assetId, 'attachmentId');
    const asset = await prisma.fileAsset.findUnique({
      where: { id: assetId },
      select: { id: true, ownerEmployeeId: true, module: true },
    });
    if (!asset || asset.ownerEmployeeId !== actor.id || asset.module !== 'SERVICE_DESK') {
      throw new ServiceDeskError('Invalid or unauthorized attachment reference.', 403, 'INVALID_ATTACHMENT');
    }
    verifiedAssets.push(asset.id);
  }

  // Priority validation (never blindly trust employee priority unless policy allows)
  let priority = catalogItem?.defaultPriority || category?.defaultPriority || 'MEDIUM';
  if (settings.allowEmployeePriority && input.priority) {
    const reqPrio = String(input.priority).toUpperCase();
    if (TICKET_PRIORITIES.includes(reqPrio)) {
      priority = reqPrio;
    }
  }

  // SLA calculation
  const slaPolicy =
    catalogItem?.slaPolicy ||
    (await prisma.serviceSlaPolicy.findFirst({
      where: { department, priority, isActive: true },
      orderBy: [{ createdAt: 'asc' }],
    }));

  const now = new Date();
  const holidays = await getActiveHolidayDateKeys();
  const firstResponseDueAt = computeSlaDueDate(
    now,
    slaPolicy?.firstResponseMinutes || 240,
    slaPolicy,
    holidays
  );
  const resolutionDueAt = computeSlaDueDate(
    now,
    slaPolicy?.resolutionMinutes || 1440,
    slaPolicy,
    holidays
  );

  // Determine initial status & approval workflow
  const requiresApproval = Boolean(catalogItem?.requiresApproval);
  const initialStatus = requiresApproval ? 'WAITING_FOR_APPROVAL' : 'SUBMITTED';
  const ticketNumber = await generateTicketNumber(department, now);

  // Optional cross-module link (read-only reference only)
  const linkedModule = input.linkedModule ? sanitizeText(input.linkedModule, 40, 'linkedModule') : null;
  const linkedRecordId = input.linkedRecordId ? sanitizeText(input.linkedRecordId, 60, 'linkedRecordId') : null;

  const ticket = await prisma.serviceTicket.create({
    data: {
      ticketNumber,
      requesterId: actor.id,
      department,
      categoryId: category?.id || null,
      subcategory,
      catalogItemId: catalogItem?.id || null,
      subject,
      description,
      requestType,
      priority,
      status: initialStatus,
      locationName: input.locationName ? sanitizeText(input.locationName, 120, 'locationName') : null,
      isConfidential: Boolean(category?.isConfidential),
      isSecurityIncident: Boolean(category?.isSecurityIncident),
      formDataJson,
      linkedModule,
      linkedRecordId,
      firstResponseDueAt,
      resolutionDueAt,
      submissionKey,
      isDemo: false,
    },
  });

  await prisma.ticketStatusHistory.create({
    data: {
      ticketId: ticket.id,
      fromStatus: null,
      toStatus: initialStatus,
      actorId: actor.id,
      reason: 'Ticket submitted',
    },
  });

  if (verifiedAssets.length > 0) {
    await prisma.ticketAttachment.createMany({
      data: verifiedAssets.map((fileAssetId) => ({
        ticketId: ticket.id,
        fileAssetId,
        uploadedById: actor.id,
        isInternal: false,
      })),
    });
  }

  // Create approval step(s) if required
  if (requiresApproval) {
    const requesterRecord = await prisma.employee.findUnique({
      where: { id: actor.id },
      select: { managerId: true },
    });
    const steps = Array.isArray(catalogItem?.approvalFlowJson) && catalogItem.approvalFlowJson.length > 0
      ? catalogItem.approvalFlowJson
      : [{ stepOrder: 1, approverRole: 'MANAGER' }];

    for (const step of steps) {
      const approverId =
        step.approverRole === 'MANAGER'
          ? requesterRecord?.managerId || null
          : step.approverId || null;

      await prisma.ticketApproval.create({
        data: {
          ticketId: ticket.id,
          stepOrder: step.stepOrder || 1,
          approverRole: step.approverRole || 'MANAGER',
          approverId,
          status: 'PENDING',
        },
      });

      if (approverId && approverId !== actor.id) {
        try {
          await createNotification({
            employeeId: approverId,
            title: `Service Ticket Approval Required (${ticket.ticketNumber})`,
            message: `A ${department} service request requires your approval.`,
            type: 'SERVICE_DESK',
            link: '/employee/service-desk',
          });
        } catch {
          // non-blocking
        }
      }
    }
  }

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_TICKET_CREATED',
    entityType: 'ServiceTicket',
    entityId: ticket.id,
    summary: `Created ticket ${ticket.ticketNumber} (${department})`,
    metadata: { department, priority, status: initialStatus, isConfidential: ticket.isConfidential },
    request,
  });

  try {
    await createNotification({
      employeeId: actor.id,
      title: `Ticket Created: ${ticket.ticketNumber}`,
      message: `Your ${department} request has been logged under reference ${ticket.ticketNumber}.`,
      type: 'SERVICE_DESK',
      link: '/employee/service-desk',
    });
  } catch {
    // non-blocking
  }

  return ticket;
}

export async function getAuthorizedTicketDetail(actor, ticketId) {
  assertObjectId(ticketId, 'ticketId');
  const ticket = await prisma.serviceTicket.findFirst({
    where: { id: ticketId, isDemo: false },
    include: {
      requester: { select: { id: true, employeeId: true, name: true, department: true, managerId: true } },
      assignedTo: { select: { id: true, employeeId: true, name: true } },
      category: { select: { id: true, name: true, code: true } },
      catalogItem: { select: { id: true, name: true, code: true } },
      approvals: { orderBy: [{ stepOrder: 'asc' }] },
      statusHistory: { orderBy: [{ createdAt: 'asc' }] },
      escalations: { orderBy: [{ createdAt: 'desc' }] },
      feedback: true,
    },
  });

  if (!ticket) {
    throw new ServiceDeskError('Ticket not found.', 404, 'TICKET_NOT_FOUND');
  }

  const isRequester = ticket.requesterId === actor.id;
  const isApprover = ticket.approvals.some(
    (a) => a.approverId === actor.id || a.delegatedToId === actor.id
  );
  const isDeptAgent = await assertAgentCanAccessTicket(actor, ticket);

  if (!isRequester && !isApprover && !isDeptAgent) {
    throw new ServiceDeskError('You are not authorized to view this ticket.', 403, 'FORBIDDEN');
  }

  // Critical security rule: internal notes & internal attachments NEVER reach non-agents!
  const includeInternal = isDeptAgent && !isRequester ? true : isDeptAgent;

  const [messages, attachments] = await Promise.all([
    prisma.ticketMessage.findMany({
      where: {
        ticketId: ticket.id,
        ...(includeInternal ? {} : { isInternal: false }),
      },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.ticketAttachment.findMany({
      where: {
        ticketId: ticket.id,
        ...(includeInternal ? {} : { isInternal: false }),
      },
      include: {
        fileAsset: {
          select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true },
        },
      },
    }),
  ]);

  return {
    ...ticket,
    messages,
    attachments,
    viewerCapabilities: {
      isRequester,
      isApprover,
      isDeptAgent,
      canAddInternalNote: isDeptAgent,
    },
  };
}

export async function addTicketMessage(actor, ticketId, input, request = null) {
  assertObjectId(ticketId, 'ticketId');
  const ticket = await prisma.serviceTicket.findFirst({
    where: { id: ticketId, isDemo: false },
  });
  if (!ticket) throw new ServiceDeskError('Ticket not found.', 404, 'TICKET_NOT_FOUND');

  const isRequester = ticket.requesterId === actor.id;
  const isDeptAgent = await assertAgentCanAccessTicket(actor, ticket);
  if (!isRequester && !isDeptAgent) {
    throw new ServiceDeskError('You are not authorized to comment on this ticket.', 403, 'FORBIDDEN');
  }

  const body = sanitizeText(input.body, 4000, 'Message body', true);
  const requestedInternal = Boolean(input.isInternal);
  if (requestedInternal && !isDeptAgent) {
    throw new ServiceDeskError('Only authorized department agents can add internal notes.', 403, 'FORBIDDEN');
  }

  let messageType = 'COMMENT';
  if (requestedInternal) {
    messageType = 'INTERNAL_NOTE';
  } else if (isDeptAgent && !isRequester) {
    messageType = input.requestClarification ? 'CLARIFICATION_REQUEST' : 'AGENT_REPLY';
  } else if (ticket.status === 'WAITING_FOR_EMPLOYEE') {
    messageType = 'CLARIFICATION_RESPONSE';
  }

  const msg = await prisma.ticketMessage.create({
    data: {
      ticketId: ticket.id,
      authorId: actor.id,
      body,
      messageType,
      isInternal: requestedInternal,
    },
  });

  // Track first response and clarification state transitions
  const updates = {};
  if (isDeptAgent && !isRequester && !requestedInternal && !ticket.firstRespondedAt) {
    updates.firstRespondedAt = new Date();
  }
  if (messageType === 'CLARIFICATION_REQUEST' && ticket.status !== 'WAITING_FOR_EMPLOYEE') {
    updates.status = 'WAITING_FOR_EMPLOYEE';
    updates.slaPausedAt = new Date();
    updates.version = { increment: 1 };
    await prisma.ticketStatusHistory.create({
      data: {
        ticketId: ticket.id,
        fromStatus: ticket.status,
        toStatus: 'WAITING_FOR_EMPLOYEE',
        actorId: actor.id,
        reason: 'Clarification requested from employee',
      },
    });
  } else if (messageType === 'CLARIFICATION_RESPONSE' && ticket.status === 'WAITING_FOR_EMPLOYEE') {
    const pausedMs = ticket.slaPausedAt ? Math.max(0, Date.now() - new Date(ticket.slaPausedAt).getTime()) : 0;
    updates.status = 'IN_PROGRESS';
    updates.slaPausedAt = null;
    updates.slaTotalPausedMs = { increment: pausedMs };
    if (pausedMs > 0 && ticket.resolutionDueAt) {
      updates.resolutionDueAt = new Date(new Date(ticket.resolutionDueAt).getTime() + pausedMs);
    }
    updates.version = { increment: 1 };
    await prisma.ticketStatusHistory.create({
      data: {
        ticketId: ticket.id,
        fromStatus: 'WAITING_FOR_EMPLOYEE',
        toStatus: 'IN_PROGRESS',
        actorId: actor.id,
        reason: 'Employee provided clarification',
      },
    });
  }

  if (Object.keys(updates).length > 0) {
    await prisma.serviceTicket.update({ where: { id: ticket.id }, data: updates });
  }

  await recordSdAudit({
    actorId: actor.id,
    action: requestedInternal ? 'SD_INTERNAL_NOTE_ADDED' : 'SD_MESSAGE_ADDED',
    entityType: 'ServiceTicket',
    entityId: ticket.id,
    summary: `Added ${messageType} on ${ticket.ticketNumber}`,
    request,
  });

  if (!requestedInternal) {
    const recipientId = isDeptAgent && !isRequester ? ticket.requesterId : ticket.assignedToId;
    if (recipientId && recipientId !== actor.id) {
      try {
        await createNotification({
          employeeId: recipientId,
          title: `Update on Ticket ${ticket.ticketNumber}`,
          message: `A new update was posted on ticket ${ticket.ticketNumber}.`,
          type: 'SERVICE_DESK',
          link: isDeptAgent ? '/employee/service-desk' : '/admin/tickets',
        });
      } catch {
        // non-blocking
      }
    }
  }

  return msg;
}

export async function transitionTicketStatus(actor, ticketId, input, request = null) {
  assertObjectId(ticketId, 'ticketId');
  const ticket = await prisma.serviceTicket.findFirst({
    where: { id: ticketId, isDemo: false },
  });
  if (!ticket) throw new ServiceDeskError('Ticket not found.', 404, 'TICKET_NOT_FOUND');

  const toStatus = String(input.toStatus || '').trim().toUpperCase();
  const reason = sanitizeText(input.reason || '', 500, 'Reason');

  const isRequester = ticket.requesterId === actor.id;
  const isDeptAgent = await assertAgentCanAccessTicket(actor, ticket);

  if (!isRequester && !isDeptAgent) {
    throw new ServiceDeskError('You are not authorized to update this ticket.', 403, 'FORBIDDEN');
  }

  // Employees may only CANCEL (when SUBMITTED/TRIAGED/WAITING_FOR_APPROVAL) or REOPEN (when RESOLVED within window)
  if (!isDeptAgent) {
    if (toStatus === 'CANCELLED') {
      if (!['SUBMITTED', 'TRIAGED', 'WAITING_FOR_APPROVAL'].includes(ticket.status)) {
        throw new ServiceDeskError('Ticket cannot be cancelled once work has started.', 409, 'INVALID_TRANSITION');
      }
    } else if (toStatus === 'REOPENED') {
      if (ticket.status !== 'RESOLVED') {
        throw new ServiceDeskError('Only resolved tickets can be reopened.', 409, 'INVALID_TRANSITION');
      }
      const settings = await getServiceDeskSettings();
      const resolvedMs = ticket.resolvedAt ? new Date(ticket.resolvedAt).getTime() : 0;
      const windowMs = (settings.reopenWindowDays || 7) * 86_400_000;
      if (resolvedMs && Date.now() - resolvedMs > windowMs) {
        throw new ServiceDeskError('Reopen window has expired for this ticket.', 409, 'REOPEN_WINDOW_EXPIRED');
      }
    } else {
      throw new ServiceDeskError('Employees cannot perform this status transition.', 403, 'FORBIDDEN');
    }
  }

  const allowed = VALID_STATUS_TRANSITIONS[ticket.status] || [];
  if (!allowed.includes(toStatus)) {
    throw new ServiceDeskError(
      `Invalid status transition from ${ticket.status} to ${toStatus}.`,
      409,
      'INVALID_TRANSITION'
    );
  }

  if (['REJECTED', 'RESOLVED', 'REOPENED'].includes(toStatus) && reason.length < 3) {
    throw new ServiceDeskError(`A reason or summary (min 3 chars) is required when moving to ${toStatus}.`, 400, 'REASON_REQUIRED');
  }

  const now = new Date();
  const updateData = {
    status: toStatus,
    version: { increment: 1 },
  };

  if (toStatus === 'RESOLVED') {
    updateData.resolvedAt = now;
    updateData.resolutionSummary = reason;
  } else if (toStatus === 'CLOSED') {
    updateData.closedAt = now;
  } else if (toStatus === 'REJECTED') {
    updateData.rejectionReason = reason;
  }

  // SLA pause/resume
  const wasPaused = SLA_PAUSE_STATUSES.has(ticket.status);
  const willPause = SLA_PAUSE_STATUSES.has(toStatus);
  if (!wasPaused && willPause) {
    updateData.slaPausedAt = now;
  } else if (wasPaused && !willPause && ticket.slaPausedAt) {
    const pausedMs = Math.max(0, now.getTime() - new Date(ticket.slaPausedAt).getTime());
    updateData.slaPausedAt = null;
    updateData.slaTotalPausedMs = { increment: pausedMs };
    if (ticket.resolutionDueAt) {
      updateData.resolutionDueAt = new Date(new Date(ticket.resolutionDueAt).getTime() + pausedMs);
    }
  }

  // Optimistic concurrency guard
  const res = await prisma.serviceTicket.updateMany({
    where: { id: ticket.id, version: ticket.version },
    data: updateData,
  });
  if (res.count === 0) {
    throw new ServiceDeskError('Ticket was modified concurrently. Please refresh and retry.', 409, 'CONCURRENT_MODIFICATION');
  }

  await prisma.ticketStatusHistory.create({
    data: {
      ticketId: ticket.id,
      fromStatus: ticket.status,
      toStatus,
      actorId: actor.id,
      reason: reason || `Moved to ${toStatus}`,
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_TICKET_STATUS_CHANGED',
    entityType: 'ServiceTicket',
    entityId: ticket.id,
    summary: `${ticket.ticketNumber}: ${ticket.status} -> ${toStatus}`,
    metadata: { fromStatus: ticket.status, toStatus, reason },
    request,
  });

  if (ticket.requesterId !== actor.id) {
    try {
      await createNotification({
        employeeId: ticket.requesterId,
        title: `Ticket ${ticket.ticketNumber} ${toStatus.replace(/_/g, ' ')}`,
        message: `Your ticket ${ticket.ticketNumber} status is now ${toStatus.replace(/_/g, ' ')}.`,
        type: 'SERVICE_DESK',
        link: '/employee/service-desk',
      });
    } catch {
      // non-blocking
    }
  }

  return prisma.serviceTicket.findUnique({ where: { id: ticket.id } });
}

export async function assignTicket(actor, ticketId, input, request = null) {
  assertObjectId(ticketId, 'ticketId');
  const ticket = await prisma.serviceTicket.findFirst({ where: { id: ticketId, isDemo: false } });
  if (!ticket) throw new ServiceDeskError('Ticket not found.', 404, 'TICKET_NOT_FOUND');

  if (!(await assertAgentCanAccessTicket(actor, ticket))) {
    throw new ServiceDeskError('Forbidden: Cannot assign ticket in this queue.', 403, 'FORBIDDEN');
  }
  if (['CLOSED', 'REJECTED', 'CANCELLED'].includes(ticket.status)) {
    throw new ServiceDeskError('Cannot assign a closed, rejected, or cancelled ticket.', 409, 'INVALID_STATE');
  }

  const assigneeId = input.assignedToId || null;
  if (assigneeId) {
    assertObjectId(assigneeId, 'assignedToId');
    const emp = await prisma.employee.findFirst({
      where: {
        id: assigneeId,
        isDemo: false,
        status: 'Active',
        employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] },
      },
      select: { id: true, role: true, name: true },
    });
    if (!emp) throw new ServiceDeskError('Target assignee must be an active employee.', 400, 'INVALID_ASSIGNEE');

    const isRoleEligible = canManageDepartment(emp.role, ticket.department);
    const agentRec = await prisma.serviceAgent.findUnique({
      where: { employeeId_department: { employeeId: assigneeId, department: ticket.department } },
      select: { isActive: true, canHandleConfidential: true, canHandleSecurity: true },
    });
    if (!isRoleEligible && (!agentRec || !agentRec.isActive)) {
      throw new ServiceDeskError('Assignee is not an authorized agent for this department.', 400, 'UNAUTHORIZED_ASSIGNEE');
    }
    if (ticket.isConfidential && emp.role !== 'SUPER_ADMIN' && !agentRec?.canHandleConfidential) {
      throw new ServiceDeskError('Assignee does not have confidential HR case clearance.', 403, 'CLEARANCE_REQUIRED');
    }
    if (ticket.isSecurityIncident && emp.role !== 'SUPER_ADMIN' && !agentRec?.canHandleSecurity) {
      throw new ServiceDeskError('Assignee does not have security incident clearance.', 403, 'CLEARANCE_REQUIRED');
    }
  }

  const nextStatus = assigneeId && ['SUBMITTED', 'TRIAGED'].includes(ticket.status) ? 'ASSIGNED' : ticket.status;
  // Note: Do NOT reset SLA timers on reassignment!
  const raceGuard = await prisma.serviceTicket.updateMany({
    where: { id: ticket.id, version: ticket.version },
    data: {
      assignedToId: assigneeId,
      status: nextStatus,
      version: { increment: 1 },
    },
  });
  if (raceGuard.count === 0) {
    throw new ServiceDeskError('Ticket was modified concurrently. Please refresh and retry.', 409, 'CONCURRENT_MODIFICATION');
  }
  const updated = await prisma.serviceTicket.findUnique({ where: { id: ticket.id } });

  await prisma.ticketStatusHistory.create({
    data: {
      ticketId: ticket.id,
      fromStatus: ticket.status,
      toStatus: nextStatus,
      actorId: actor.id,
      reason: sanitizeText(input.reason || 'Ticket assigned/reassigned', 300, 'Assignment reason'),
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_TICKET_ASSIGNED',
    entityType: 'ServiceTicket',
    entityId: ticket.id,
    summary: `Assigned ${ticket.ticketNumber}`,
    metadata: { previousAssigneeId: ticket.assignedToId, assignedToId: assigneeId },
    request,
  });

  if (assigneeId && assigneeId !== actor.id) {
    try {
      await createNotification({
        employeeId: assigneeId,
        title: `Ticket Assigned: ${ticket.ticketNumber}`,
        message: `You have been assigned ${ticket.department} ticket ${ticket.ticketNumber}.`,
        type: 'SERVICE_DESK',
        link: '/admin/tickets',
      });
    } catch {
      // non-blocking
    }
  }

  return updated;
}

export async function changeTicketPriority(actor, ticketId, input, request = null) {
  assertObjectId(ticketId, 'ticketId');
  const ticket = await prisma.serviceTicket.findFirst({ where: { id: ticketId, isDemo: false } });
  if (!ticket) throw new ServiceDeskError('Ticket not found.', 404, 'TICKET_NOT_FOUND');
  if (!(await assertAgentCanAccessTicket(actor, ticket))) {
    throw new ServiceDeskError('Forbidden: Cannot change priority.', 403, 'FORBIDDEN');
  }

  const nextPriority = String(input.priority || '').toUpperCase();
  if (!TICKET_PRIORITIES.includes(nextPriority)) {
    throw new ServiceDeskError(`Priority must be one of: ${TICKET_PRIORITIES.join(', ')}.`, 400, 'INVALID_PRIORITY');
  }
  const reason = sanitizeText(input.reason || '', 300, 'Priority change reason', true);

  const updated = await prisma.serviceTicket.update({
    where: { id: ticket.id },
    data: { priority: nextPriority, version: { increment: 1 } },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_TICKET_PRIORITY_CHANGED',
    entityType: 'ServiceTicket',
    entityId: ticket.id,
    summary: `${ticket.ticketNumber} priority: ${ticket.priority} -> ${nextPriority}`,
    metadata: { from: ticket.priority, to: nextPriority, reason },
    request,
  });

  return updated;
}

export async function escalateTicket(actor, ticketId, input, request = null) {
  assertObjectId(ticketId, 'ticketId');
  const ticket = await prisma.serviceTicket.findFirst({ where: { id: ticketId, isDemo: false } });
  if (!ticket) throw new ServiceDeskError('Ticket not found.', 404, 'TICKET_NOT_FOUND');
  if (!(await assertAgentCanAccessTicket(actor, ticket))) {
    throw new ServiceDeskError('Forbidden: Cannot escalate this ticket.', 403, 'FORBIDDEN');
  }
  if (['CLOSED', 'REJECTED', 'CANCELLED'].includes(ticket.status)) {
    throw new ServiceDeskError('Cannot escalate a closed/rejected/cancelled ticket.', 409, 'INVALID_STATE');
  }

  const nextLevel = (ticket.escalationLevel || 0) + 1;
  const reason = sanitizeText(input.reason || '', 400, 'Escalation reason', true);
  const escalatedToId = input.escalatedToId || null;
  if (escalatedToId) assertObjectId(escalatedToId, 'escalatedToId');

  await prisma.ticketEscalation.create({
    data: {
      ticketId: ticket.id,
      level: nextLevel,
      escalatedToId,
      reason,
      triggerType: 'MANUAL',
      actorId: actor.id,
    },
  });

  const updated = await prisma.serviceTicket.update({
    where: { id: ticket.id },
    data: {
      escalationLevel: nextLevel,
      escalatedAt: new Date(),
      status: 'ESCALATED',
      ...(escalatedToId ? { assignedToId: escalatedToId } : {}),
      version: { increment: 1 },
    },
  });

  await prisma.ticketStatusHistory.create({
    data: {
      ticketId: ticket.id,
      fromStatus: ticket.status,
      toStatus: 'ESCALATED',
      actorId: actor.id,
      reason: `Escalated to level ${nextLevel}: ${reason}`,
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_TICKET_ESCALATED',
    entityType: 'ServiceTicket',
    entityId: ticket.id,
    summary: `Escalated ${ticket.ticketNumber} to level ${nextLevel}`,
    metadata: { level: nextLevel, reason, escalatedToId },
    request,
  });

  return updated;
}

export async function decideTicketApproval(actor, approvalId, input, request = null) {
  assertObjectId(approvalId, 'approvalId');
  const approval = await prisma.ticketApproval.findUnique({
    where: { id: approvalId },
    include: { ticket: true },
  });
  if (!approval) throw new ServiceDeskError('Approval task not found.', 404, 'APPROVAL_NOT_FOUND');

  if (approval.ticket.requesterId === actor.id) {
    throw new ServiceDeskError('Self-approval is strictly prohibited.', 403, 'SELF_APPROVAL_BLOCKED');
  }

  const isDesignatedApprover =
    approval.approverId === actor.id ||
    approval.delegatedToId === actor.id ||
    canManageDepartment(actor.role, approval.ticket.department);
  if (!isDesignatedApprover) {
    throw new ServiceDeskError('You are not authorized to decide this approval.', 403, 'FORBIDDEN');
  }

  if (approval.status !== 'PENDING') {
    throw new ServiceDeskError('This approval step has already been decided.', 409, 'ALREADY_DECIDED');
  }

  const decision = String(input.decision || '').toUpperCase();
  if (!['APPROVED', 'REJECTED'].includes(decision)) {
    throw new ServiceDeskError('decision must be APPROVED or REJECTED.', 400, 'INVALID_DECISION');
  }
  const comment = sanitizeText(input.comment || '', 500, 'Comment', decision === 'REJECTED');

  const res = await prisma.ticketApproval.updateMany({
    where: { id: approval.id, version: approval.version, status: 'PENDING' },
    data: {
      status: decision,
      comment,
      decidedById: actor.id,
      decidedAt: new Date(),
      version: { increment: 1 },
    },
  });
  if (res.count === 0) {
    throw new ServiceDeskError('Approval was decided concurrently.', 409, 'CONCURRENT_DECISION');
  }

  if (decision === 'REJECTED') {
    await prisma.serviceTicket.update({
      where: { id: approval.ticketId },
      data: { status: 'REJECTED', rejectionReason: comment, version: { increment: 1 } },
    });
    await prisma.ticketStatusHistory.create({
      data: {
        ticketId: approval.ticketId,
        fromStatus: approval.ticket.status,
        toStatus: 'REJECTED',
        actorId: actor.id,
        reason: `Approval rejected: ${comment}`,
      },
    });
  } else {
    const remainingPending = await prisma.ticketApproval.count({
      where: { ticketId: approval.ticketId, status: 'PENDING' },
    });
    if (remainingPending === 0 && approval.ticket.status === 'WAITING_FOR_APPROVAL') {
      await prisma.serviceTicket.update({
        where: { id: approval.ticketId },
        data: { status: 'IN_PROGRESS', version: { increment: 1 } },
      });
      await prisma.ticketStatusHistory.create({
        data: {
          ticketId: approval.ticketId,
          fromStatus: 'WAITING_FOR_APPROVAL',
          toStatus: 'IN_PROGRESS',
          actorId: actor.id,
          reason: 'All required approvals completed',
        },
      });
    }
  }

  await recordSdAudit({
    actorId: actor.id,
    action: `SD_APPROVAL_${decision}`,
    entityType: 'TicketApproval',
    entityId: approval.id,
    summary: `${decision} approval for ${approval.ticket.ticketNumber}`,
    metadata: { comment },
    request,
  });

  return prisma.ticketApproval.findUnique({ where: { id: approval.id } });
}

export async function submitTicketFeedback(actor, ticketId, input, request = null) {
  assertObjectId(ticketId, 'ticketId');
  const ticket = await prisma.serviceTicket.findFirst({ where: { id: ticketId, isDemo: false } });
  if (!ticket) throw new ServiceDeskError('Ticket not found.', 404, 'TICKET_NOT_FOUND');
  if (ticket.requesterId !== actor.id) {
    throw new ServiceDeskError('Only the ticket requester can submit feedback.', 403, 'FORBIDDEN');
  }
  if (!['RESOLVED', 'CLOSED'].includes(ticket.status)) {
    throw new ServiceDeskError('Feedback can only be submitted after ticket resolution.', 409, 'INVALID_STATE');
  }

  const settings = await getServiceDeskSettings();
  const maxScale = settings.feedbackScaleMax || 5;
  const rating = Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > maxScale) {
    throw new ServiceDeskError(`rating must be an integer between 1 and ${maxScale}.`, 400, 'INVALID_RATING');
  }

  const existing = await prisma.ticketFeedback.findUnique({ where: { ticketId: ticket.id } });
  if (existing) {
    throw new ServiceDeskError('Feedback has already been submitted for this ticket.', 409, 'DUPLICATE_FEEDBACK');
  }

  const feedback = await prisma.ticketFeedback.create({
    data: {
      ticketId: ticket.id,
      employeeId: actor.id,
      rating,
      serviceQuality: input.serviceQuality ? Number(input.serviceQuality) : null,
      comment: input.comment ? sanitizeText(input.comment, 1000, 'Feedback comment') : null,
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_FEEDBACK_SUBMITTED',
    entityType: 'TicketFeedback',
    entityId: feedback.id,
    summary: `Submitted ${rating}/${maxScale} feedback for ${ticket.ticketNumber}`,
    request,
  });

  return feedback;
}

export async function listDepartmentQueue(actor, department, query = {}) {
  const dept = String(department || '').toUpperCase();
  if (!SERVICE_DEPARTMENTS.includes(dept) || !canManageDepartment(actor.role, dept)) {
    throw new ServiceDeskError(`Forbidden: Role ${actor.role} cannot access ${dept} queue.`, 403, 'FORBIDDEN');
  }

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(query.pageSize, 10) || 20));
  const skip = (page - 1) * pageSize;

  let hasConfidentialClearance = actor.role === 'SUPER_ADMIN';
  let hasSecurityClearance = actor.role === 'SUPER_ADMIN';
  if (actor.role !== 'SUPER_ADMIN') {
    const agent = await prisma.serviceAgent.findUnique({
      where: { employeeId_department: { employeeId: actor.id, department: dept } },
      select: { isActive: true, canHandleConfidential: true, canHandleSecurity: true },
    });
    if (agent?.isActive) {
      hasConfidentialClearance = Boolean(agent.canHandleConfidential);
      hasSecurityClearance = Boolean(agent.canHandleSecurity);
    }
  }

  const where = {
    department: dept,
    isDemo: false,
    ...(hasConfidentialClearance ? {} : { OR: [{ isConfidential: false }, { assignedToId: actor.id }] }),
    ...(hasSecurityClearance ? {} : { isSecurityIncident: false }),
    ...(query.queue === 'unassigned' ? { assignedToId: null, status: { notIn: ['CLOSED', 'REJECTED', 'CANCELLED', 'RESOLVED'] } } : {}),
    ...(query.queue === 'mine' ? { assignedToId: actor.id } : {}),
    ...(query.queue === 'escalated' ? { status: 'ESCALATED' } : {}),
    ...(query.queue === 'overdue' ? { slaBreached: true, status: { notIn: ['CLOSED', 'REJECTED', 'CANCELLED', 'RESOLVED'] } } : {}),
    ...(query.status ? { status: String(query.status).toUpperCase() } : {}),
    ...(query.priority && TICKET_PRIORITIES.includes(query.priority.toUpperCase())
      ? { priority: query.priority.toUpperCase() }
      : {}),
    ...(query.q && String(query.q).trim()
      ? {
          AND: [
            {
              OR: [
                { ticketNumber: { contains: String(query.q).trim(), mode: 'insensitive' } },
                { subject: { contains: String(query.q).trim(), mode: 'insensitive' } },
              ],
            },
          ],
        }
      : {}),
  };

  const [total, items] = await Promise.all([
    prisma.serviceTicket.count({ where }),
    prisma.serviceTicket.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }],
      skip,
      take: pageSize,
      select: {
        id: true,
        ticketNumber: true,
        department: true,
        subject: true,
        priority: true,
        status: true,
        isConfidential: true,
        isSecurityIncident: true,
        locationName: true,
        slaBreached: true,
        escalationLevel: true,
        firstResponseDueAt: true,
        resolutionDueAt: true,
        createdAt: true,
        updatedAt: true,
        requester: { select: { id: true, employeeId: true, name: true, department: true } },
        assignedTo: { select: { id: true, employeeId: true, name: true } },
        category: { select: { id: true, name: true } },
      },
    }),
  ]);

  return {
    department: dept,
    items,
    pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
  };
}

export async function runServiceDeskScheduler(actor = null) {
  const now = new Date();
  const settings = await getServiceDeskSettings();

  // 1. Idempotent Approaching-SLA Warning detection (within 2 hours of due date)
  const warnCutoff = new Date(now.getTime() + 2 * 3600_000);
  const warningTickets = await prisma.serviceTicket.findMany({
    where: {
      isDemo: false,
      slaWarningSent: false,
      slaBreached: false,
      status: { notIn: ['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED', 'WAITING_FOR_EMPLOYEE', 'WAITING_FOR_APPROVAL', 'ON_HOLD'] },
      resolutionDueAt: { gte: now, lte: warnCutoff },
    },
    take: 100,
    select: { id: true, ticketNumber: true, department: true, assignedToId: true },
  });

  let warningCount = 0;
  for (const wt of warningTickets) {
    const marked = await prisma.serviceTicket.updateMany({
      where: { id: wt.id, slaWarningSent: false },
      data: { slaWarningSent: true },
    });
    if (marked.count > 0) {
      warningCount += 1;
      if (wt.assignedToId) {
        try {
          await createNotification({
            employeeId: wt.assignedToId,
            title: `SLA Warning: ${wt.ticketNumber}`,
            message: `${wt.department} ticket ${wt.ticketNumber} is approaching its resolution SLA deadline.`,
            type: 'SERVICE_DESK',
            link: '/admin/tickets',
          });
        } catch {
          // non-blocking
        }
      }
    }
  }

  // 2. Idempotent SLA Breach detection
  const overdueTickets = await prisma.serviceTicket.findMany({
    where: {
      isDemo: false,
      slaBreached: false,
      status: { notIn: ['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED', 'WAITING_FOR_EMPLOYEE', 'WAITING_FOR_APPROVAL', 'ON_HOLD'] },
      resolutionDueAt: { lt: now },
    },
    take: 100,
    select: { id: true, ticketNumber: true, department: true, assignedToId: true, escalationLevel: true },
  });

  let breachedCount = 0;
  for (const t of overdueTickets) {
    const updated = await prisma.serviceTicket.updateMany({
      where: { id: t.id, slaBreached: false },
      data: { slaBreached: true, escalatedAt: now, escalationLevel: { increment: 1 } },
    });
    if (updated.count > 0) {
      breachedCount += 1;
      await prisma.ticketEscalation.create({
        data: {
          ticketId: t.id,
          level: (t.escalationLevel || 0) + 1,
          reason: 'Automatic SLA resolution breach escalation',
          triggerType: 'SLA_BREACH',
          actorId: actor?.id || null,
        },
      });
    }
  }

  // 3. Idempotent Auto-close resolved tickets past window
  const cutoff = new Date(now.getTime() - (settings.autoCloseResolvedDays || 7) * 86_400_000);
  const autoClosed = await prisma.serviceTicket.updateMany({
    where: {
      isDemo: false,
      status: 'RESOLVED',
      resolvedAt: { lt: cutoff },
    },
    data: { status: 'CLOSED', closedAt: now },
  });

  return {
    warningCount,
    breachedCount,
    autoClosedCount: autoClosed.count,
    executedAt: now.toISOString(),
  };
}

export { getAuthorizedDepartmentsForRole };
