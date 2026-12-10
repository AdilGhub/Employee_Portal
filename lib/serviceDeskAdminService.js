import { prisma } from './prisma.js';
import { buildCsvDocument } from './leaveReportService.js';
import {
  SERVICE_DEPARTMENTS,
  TICKET_PRIORITIES,
  ALL_SERVICE_ADMIN_ROLES,
  ServiceDeskError,
  assertObjectId,
  sanitizeText,
  canManageDepartment,
  getAuthorizedDepartmentsForRole,
  enforceSdRateLimit,
  recordSdAudit,
} from './serviceDeskHelpers.js';
import { getServiceDeskSettings } from './serviceDeskTicketService.js';

const ASSET_STATUSES = ['AVAILABLE', 'ASSIGNED', 'UNDER_REPAIR', 'DAMAGED', 'LOST', 'RETIRED'];

function assertDeptAccess(actor, department) {
  const dept = String(department || '').toUpperCase();
  if (!SERVICE_DEPARTMENTS.includes(dept) || !canManageDepartment(actor.role, dept)) {
    throw new ServiceDeskError(`Forbidden: Role ${actor.role} cannot manage ${dept}.`, 403, 'FORBIDDEN');
  }
  return dept;
}

// ---------------------------------------------------------------------------
// CATEGORIES
// ---------------------------------------------------------------------------

export async function listCategories({ department = null, includeInactive = false } = {}) {
  const where = {
    ...(includeInactive ? {} : { isActive: true }),
    ...(department && SERVICE_DEPARTMENTS.includes(department.toUpperCase())
      ? { department: department.toUpperCase() }
      : {}),
  };
  return prisma.serviceCategory.findMany({
    where,
    orderBy: [{ department: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
  });
}

export async function createCategory(actor, input, request = null) {
  const department = assertDeptAccess(actor, input.department);
  const name = sanitizeText(input.name, 100, 'Category name', true);
  const code = sanitizeText(input.code, 40, 'Category code', true).toUpperCase().replace(/\s+/g, '_');
  const defaultPriority = TICKET_PRIORITIES.includes(String(input.defaultPriority || 'MEDIUM').toUpperCase())
    ? String(input.defaultPriority || 'MEDIUM').toUpperCase()
    : 'MEDIUM';

  const created = await prisma.serviceCategory.create({
    data: {
      department,
      name,
      code,
      description: input.description ? sanitizeText(input.description, 400, 'Description') : null,
      subcategoriesJson: Array.isArray(input.subcategories) ? input.subcategories : [],
      defaultPriority,
      isConfidential: Boolean(input.isConfidential),
      isSecurityIncident: Boolean(input.isSecurityIncident),
      isActive: true,
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_CATEGORY_CREATED',
    entityType: 'ServiceCategory',
    entityId: created.id,
    summary: `Created ${department} category ${created.name}`,
    request,
  });

  return created;
}

// ---------------------------------------------------------------------------
// SERVICE CATALOGUE
// ---------------------------------------------------------------------------

export async function listCatalogItems({ department = null, actorRole = 'EMPLOYEE', includeInactive = false } = {}) {
  const where = {
    ...(includeInactive ? {} : { isActive: true }),
    ...(department && SERVICE_DEPARTMENTS.includes(department.toUpperCase())
      ? { department: department.toUpperCase() }
      : {}),
  };
  const items = await prisma.serviceCatalogItem.findMany({
    where,
    orderBy: [{ department: 'asc' }, { name: 'asc' }],
    include: {
      category: { select: { id: true, name: true, code: true } },
      slaPolicy: { select: { id: true, name: true, firstResponseMinutes: true, resolutionMinutes: true } },
    },
  });

  if (ALL_SERVICE_ADMIN_ROLES.includes(actorRole)) return items;

  return items.filter((item) => {
    if (!Array.isArray(item.eligibleRolesJson) || item.eligibleRolesJson.length === 0) return true;
    return item.eligibleRolesJson.includes(actorRole);
  });
}

export async function createCatalogItem(actor, input, request = null) {
  const department = assertDeptAccess(actor, input.department);
  const name = sanitizeText(input.name, 120, 'Service name', true);
  const code = sanitizeText(input.code, 40, 'Service code', true).toUpperCase().replace(/\s+/g, '_');

  if (input.categoryId) assertObjectId(input.categoryId, 'categoryId');
  if (input.slaPolicyId) assertObjectId(input.slaPolicyId, 'slaPolicyId');

  const created = await prisma.serviceCatalogItem.create({
    data: {
      name,
      code,
      description: input.description ? sanitizeText(input.description, 500, 'Description') : null,
      department,
      categoryId: input.categoryId || null,
      subcategory: input.subcategory ? sanitizeText(input.subcategory, 100, 'Subcategory') : null,
      instructions: input.instructions ? sanitizeText(input.instructions, 1500, 'Instructions') : null,
      requiredFieldsJson: Array.isArray(input.requiredFields) ? input.requiredFields : [],
      attachmentRequired: Boolean(input.attachmentRequired),
      requiresApproval: Boolean(input.requiresApproval),
      approvalFlowJson: Array.isArray(input.approvalFlow) ? input.approvalFlow : [],
      defaultPriority: TICKET_PRIORITIES.includes(String(input.defaultPriority || 'MEDIUM').toUpperCase())
        ? String(input.defaultPriority || 'MEDIUM').toUpperCase()
        : 'MEDIUM',
      slaPolicyId: input.slaPolicyId || null,
      eligibleRolesJson: Array.isArray(input.eligibleRoles) ? input.eligibleRoles : [],
      effectiveFromKey: input.effectiveFromKey || null,
      effectiveToKey: input.effectiveToKey || null,
      isActive: true,
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_CATALOG_ITEM_CREATED',
    entityType: 'ServiceCatalogItem',
    entityId: created.id,
    summary: `Created service catalogue item ${created.name} (${department})`,
    request,
  });

  return created;
}

// ---------------------------------------------------------------------------
// SLA POLICIES & SERVICE AGENTS
// ---------------------------------------------------------------------------

export async function listSlaPolicies({ department = null } = {}) {
  return prisma.serviceSlaPolicy.findMany({
    where: {
      isActive: true,
      ...(department && SERVICE_DEPARTMENTS.includes(department.toUpperCase())
        ? { department: department.toUpperCase() }
        : {}),
    },
    orderBy: [{ department: 'asc' }, { priority: 'asc' }],
  });
}

export async function createSlaPolicy(actor, input, request = null) {
  const department = assertDeptAccess(actor, input.department);
  const name = sanitizeText(input.name, 100, 'SLA policy name', true);
  const code = sanitizeText(input.code, 40, 'SLA policy code', true).toUpperCase().replace(/\s+/g, '_');
  const priority = TICKET_PRIORITIES.includes(String(input.priority || 'MEDIUM').toUpperCase())
    ? String(input.priority || 'MEDIUM').toUpperCase()
    : 'MEDIUM';
  const firstResponseMinutes = Math.max(5, Number(input.firstResponseMinutes) || 240);
  const resolutionMinutes = Math.max(15, Number(input.resolutionMinutes) || 1440);

  const created = await prisma.serviceSlaPolicy.create({
    data: {
      name,
      code,
      department,
      priority,
      firstResponseMinutes,
      resolutionMinutes,
      warningPercent: Math.min(99, Math.max(10, Number(input.warningPercent) || 80)),
      useBusinessHours: input.useBusinessHours !== false,
      businessStartHour: Number.isInteger(Number(input.businessStartHour)) ? Number(input.businessStartHour) : 9,
      businessEndHour: Number.isInteger(Number(input.businessEndHour)) ? Number(input.businessEndHour) : 18,
      workingDaysJson: Array.isArray(input.workingDays) ? input.workingDays : [1, 2, 3, 4, 5],
      isActive: true,
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_SLA_POLICY_CREATED',
    entityType: 'ServiceSlaPolicy',
    entityId: created.id,
    summary: `Created SLA policy ${created.name} (${department}/${priority})`,
    request,
  });

  return created;
}

export async function listServiceAgents(actor, department = null) {
  const allowedDepts = getAuthorizedDepartmentsForRole(actor.role);
  const deptFilter = department
    ? [assertDeptAccess(actor, department)]
    : allowedDepts;

  return prisma.serviceAgent.findMany({
    where: { department: { in: deptFilter }, isActive: true },
    include: {
      employee: { select: { id: true, employeeId: true, name: true, email: true, role: true, department: true } },
    },
  });
}

export async function upsertServiceAgent(actor, input, request = null) {
  const department = assertDeptAccess(actor, input.department);
  assertObjectId(input.employeeId, 'employeeId');

  const emp = await prisma.employee.findFirst({
    where: { id: input.employeeId, isDemo: false, status: 'Active' },
    select: { id: true, name: true },
  });
  if (!emp) throw new ServiceDeskError('Employee must exist and be active.', 400, 'INVALID_AGENT');

  const saved = await prisma.serviceAgent.upsert({
    where: { employeeId_department: { employeeId: input.employeeId, department } },
    update: {
      canHandleConfidential: Boolean(input.canHandleConfidential),
      canHandleSecurity: Boolean(input.canHandleSecurity),
      maxOpenTickets: Math.max(1, Math.min(200, Number(input.maxOpenTickets) || 25)),
      isActive: input.isActive !== false,
    },
    create: {
      employeeId: input.employeeId,
      department,
      canHandleConfidential: Boolean(input.canHandleConfidential),
      canHandleSecurity: Boolean(input.canHandleSecurity),
      maxOpenTickets: Math.max(1, Math.min(200, Number(input.maxOpenTickets) || 25)),
      isActive: true,
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_AGENT_SAVED',
    entityType: 'ServiceAgent',
    entityId: saved.id,
    summary: `Configured service agent ${emp.name} for ${department}`,
    request,
  });

  return saved;
}

// ---------------------------------------------------------------------------
// KNOWLEDGE BASE
// ---------------------------------------------------------------------------

export async function listKnowledgeBaseArticles(actor, query = {}) {
  const isAdmin = ALL_SERVICE_ADMIN_ROLES.includes(actor.role);
  const where = {
    ...(isAdmin
      ? { ...(query.status ? { status: String(query.status).toUpperCase() } : {}) }
      : { status: 'PUBLISHED', visibility: 'PUBLIC_EMPLOYEE' }),
    ...(query.department && SERVICE_DEPARTMENTS.includes(query.department.toUpperCase())
      ? { department: query.department.toUpperCase() }
      : {}),
    ...(query.q && String(query.q).trim()
      ? {
          OR: [
            { title: { contains: String(query.q).trim(), mode: 'insensitive' } },
            { summary: { contains: String(query.q).trim(), mode: 'insensitive' } },
            { content: { contains: String(query.q).trim(), mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  return prisma.knowledgeBaseArticle.findMany({
    where,
    orderBy: [{ updatedAt: 'desc' }],
    take: 50,
  });
}

export async function createKnowledgeBaseArticle(actor, input, request = null) {
  const department = assertDeptAccess(actor, input.department);
  const title = sanitizeText(input.title, 180, 'Article title', true);
  const content = sanitizeText(input.content, 15000, 'Article content', true);
  const categoryName = sanitizeText(input.categoryName || 'General', 80, 'Category');
  const slugBase = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const slug = `${slugBase}-${Date.now().toString(36)}`;
  const status = ['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(String(input.status || 'PUBLISHED').toUpperCase())
    ? String(input.status || 'PUBLISHED').toUpperCase()
    : 'PUBLISHED';
  const visibility = input.visibility === 'INTERNAL_AGENT' ? 'INTERNAL_AGENT' : 'PUBLIC_EMPLOYEE';

  const created = await prisma.knowledgeBaseArticle.create({
    data: {
      title,
      slug,
      department,
      categoryName,
      summary: input.summary ? sanitizeText(input.summary, 400, 'Summary') : null,
      content,
      tagsJson: Array.isArray(input.tags) ? input.tags : [],
      visibility,
      status,
      authorId: actor.id,
      publishedAt: status === 'PUBLISHED' ? new Date() : null,
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_KB_ARTICLE_CREATED',
    entityType: 'KnowledgeBaseArticle',
    entityId: created.id,
    summary: `Created KB article "${created.title}" (${visibility}/${status})`,
    request,
  });

  return created;
}

export async function rateKnowledgeBaseArticle(actor, articleId, helpful) {
  assertObjectId(articleId, 'articleId');
  await enforceSdRateLimit(actor.id, `kb_rate_${articleId}`, 1, 3600_000);
  const article = await prisma.knowledgeBaseArticle.findFirst({
    where: { id: articleId, status: 'PUBLISHED', visibility: 'PUBLIC_EMPLOYEE' },
  });
  if (!article) throw new ServiceDeskError('Knowledge base article not found.', 404, 'KB_NOT_FOUND');

  return prisma.knowledgeBaseArticle.update({
    where: { id: articleId },
    data: helpful ? { helpfulCount: { increment: 1 } } : { notHelpfulCount: { increment: 1 } },
  });
}

// ---------------------------------------------------------------------------
// IT ASSET MANAGEMENT (IT_ADMIN / SUPER_ADMIN ONLY)
// ---------------------------------------------------------------------------

function assertItAdmin(actor) {
  if (!['IT_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    throw new ServiceDeskError('Forbidden: Only IT_ADMIN or SUPER_ADMIN can manage IT assets.', 403, 'FORBIDDEN');
  }
}

export async function listITAssets(actor, query = {}) {
  assertItAdmin(actor);
  const where = {
    ...(query.status && ASSET_STATUSES.includes(query.status.toUpperCase())
      ? { status: query.status.toUpperCase() }
      : {}),
    ...(query.assignedToId ? { assignedToId: query.assignedToId } : {}),
    ...(query.q && String(query.q).trim()
      ? {
          OR: [
            { assetTag: { contains: String(query.q).trim(), mode: 'insensitive' } },
            { brand: { contains: String(query.q).trim(), mode: 'insensitive' } },
            { model: { contains: String(query.q).trim(), mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  return prisma.iTAsset.findMany({
    where,
    orderBy: [{ updatedAt: 'desc' }],
    take: 100,
    include: {
      assignedTo: { select: { id: true, employeeId: true, name: true, department: true } },
      history: { orderBy: [{ createdAt: 'desc' }], take: 5 },
    },
  });
}

export async function createITAsset(actor, input, request = null) {
  assertItAdmin(actor);
  const assetTag = sanitizeText(input.assetTag, 40, 'Asset tag', true).toUpperCase();
  const assetType = sanitizeText(input.assetType, 60, 'Asset type', true);
  const brand = sanitizeText(input.brand, 60, 'Brand', true);
  const model = sanitizeText(input.model, 80, 'Model', true);

  const created = await prisma.iTAsset.create({
    data: {
      assetTag,
      assetType,
      brand,
      model,
      serialNumber: input.serialNumber ? sanitizeText(input.serialNumber, 80, 'Serial number') : null,
      purchaseDateKey: input.purchaseDateKey || null,
      warrantyExpiryKey: input.warrantyExpiryKey || null,
      status: 'AVAILABLE',
      locationName: input.locationName ? sanitizeText(input.locationName, 100, 'Location') : null,
      notes: input.notes ? sanitizeText(input.notes, 500, 'Notes') : null,
    },
  });

  await prisma.iTAssetHistory.create({
    data: {
      assetId: created.id,
      eventType: 'REGISTERED',
      actorId: actor.id,
      notes: `Registered ${brand} ${model} (${assetTag})`,
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_IT_ASSET_CREATED',
    entityType: 'ITAsset',
    entityId: created.id,
    summary: `Registered IT asset ${assetTag}`,
    request,
  });

  return created;
}

export async function assignITAsset(actor, assetId, input, request = null) {
  assertItAdmin(actor);
  assertObjectId(assetId, 'assetId');
  assertObjectId(input.employeeId, 'employeeId');

  const asset = await prisma.iTAsset.findUnique({ where: { id: assetId } });
  if (!asset) throw new ServiceDeskError('IT asset not found.', 404, 'ASSET_NOT_FOUND');

  if (asset.status !== 'AVAILABLE') {
    throw new ServiceDeskError(
      `Cannot assign asset ${asset.assetTag} while status is ${asset.status}.`,
      409,
      'ASSET_NOT_AVAILABLE'
    );
  }

  const emp = await prisma.employee.findFirst({
    where: {
      id: input.employeeId,
      isDemo: false,
      status: 'Active',
      employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] },
    },
    select: { id: true, name: true, employeeId: true },
  });
  if (!emp) throw new ServiceDeskError('Target employee must be active.', 400, 'INVALID_EMPLOYEE');

  const allocationDateKey = input.allocationDateKey || new Date().toISOString().slice(0, 10);
  const res = await prisma.iTAsset.updateMany({
    where: { id: asset.id, status: 'AVAILABLE', version: asset.version },
    data: {
      status: 'ASSIGNED',
      assignedToId: emp.id,
      allocationDateKey,
      returnDateKey: null,
      version: { increment: 1 },
    },
  });
  if (res.count === 0) {
    throw new ServiceDeskError('Asset was allocated concurrently.', 409, 'CONCURRENT_ALLOCATION');
  }

  await prisma.iTAssetHistory.create({
    data: {
      assetId: asset.id,
      eventType: 'ASSIGNED',
      employeeId: emp.id,
      actorId: actor.id,
      notes: sanitizeText(input.notes || `Assigned to ${emp.name} (${emp.employeeId})`, 400, 'Notes'),
      ticketId: input.ticketId || null,
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_IT_ASSET_ASSIGNED',
    entityType: 'ITAsset',
    entityId: asset.id,
    summary: `Assigned IT asset ${asset.assetTag} to ${emp.employeeId}`,
    request,
  });

  return prisma.iTAsset.findUnique({ where: { id: asset.id } });
}

export async function returnOrUpdateITAsset(actor, assetId, input, request = null) {
  assertItAdmin(actor);
  assertObjectId(assetId, 'assetId');

  const asset = await prisma.iTAsset.findUnique({ where: { id: assetId } });
  if (!asset) throw new ServiceDeskError('IT asset not found.', 404, 'ASSET_NOT_FOUND');

  const actionType = String(input.action || 'RETURN').toUpperCase();
  const nextStatus = actionType === 'RETURN'
    ? 'AVAILABLE'
    : String(input.status || '').toUpperCase();

  if (!ASSET_STATUSES.includes(nextStatus)) {
    throw new ServiceDeskError(`Invalid asset status. Must be one of: ${ASSET_STATUSES.join(', ')}.`, 400, 'INVALID_ASSET_STATUS');
  }

  const returnDateKey = actionType === 'RETURN' ? input.returnDateKey || new Date().toISOString().slice(0, 10) : asset.returnDateKey;
  const updated = await prisma.iTAsset.update({
    where: { id: asset.id },
    data: {
      status: nextStatus,
      ...(actionType === 'RETURN' ? { assignedToId: null, returnDateKey } : {}),
      version: { increment: 1 },
    },
  });

  await prisma.iTAssetHistory.create({
    data: {
      assetId: asset.id,
      eventType: actionType === 'RETURN' ? 'RETURNED' : 'STATUS_CHANGED',
      employeeId: asset.assignedToId,
      actorId: actor.id,
      notes: sanitizeText(input.notes || `Status updated to ${nextStatus}`, 400, 'Notes'),
    },
  });

  await recordSdAudit({
    actorId: actor.id,
    action: actionType === 'RETURN' ? 'SD_IT_ASSET_RETURNED' : 'SD_IT_ASSET_UPDATED',
    entityType: 'ITAsset',
    entityId: asset.id,
    summary: `Asset ${asset.assetTag} -> ${nextStatus}`,
    request,
  });

  return updated;
}

// ---------------------------------------------------------------------------
// DEPARTMENT & SUPER ADMIN DASHBOARDS + REPORTS
// ---------------------------------------------------------------------------

export async function getServiceDeskDashboard(actor, department = null) {
  const allowedDepts = getAuthorizedDepartmentsForRole(actor.role);
  if (allowedDepts.length === 0) {
    throw new ServiceDeskError('Forbidden: Service Desk administration access required.', 403, 'FORBIDDEN');
  }

  const targetDepts = department ? [assertDeptAccess(actor, department)] : allowedDepts;

  const [tickets, feedbackAgg, assetsCount] = await Promise.all([
    prisma.serviceTicket.findMany({
      where: { department: { in: targetDepts }, isDemo: false },
      select: {
        id: true,
        department: true,
        status: true,
        priority: true,
        assignedToId: true,
        slaBreached: true,
        escalationLevel: true,
        isConfidential: true,
        isSecurityIncident: true,
        locationName: true,
        firstRespondedAt: true,
        resolvedAt: true,
        createdAt: true,
      },
    }),
    prisma.ticketFeedback.aggregate({
      _avg: { rating: true },
      _count: { id: true },
    }),
    targetDepts.includes('IT')
      ? prisma.iTAsset.groupBy({
          by: ['status'],
          _count: { id: true },
        })
      : Promise.resolve([]),
  ]);

  const metrics = {
    total: tickets.length,
    unassigned: 0,
    open: 0,
    inProgress: 0,
    waiting: 0,
    escalated: 0,
    overdue: 0,
    resolved: 0,
    closed: 0,
    criticalIncidents: 0,
    securityIncidents: 0,
    slaBreachCount: 0,
    avgSatisfaction: feedbackAgg?._avg?.rating ? Number(feedbackAgg._avg.rating.toFixed(2)) : null,
    feedbackCount: feedbackAgg?._count?.id || 0,
  };

  const byDepartment = {};
  const byPriority = {};
  const byStatus = {};

  for (const t of tickets) {
    byDepartment[t.department] = (byDepartment[t.department] || 0) + 1;
    byPriority[t.priority] = (byPriority[t.priority] || 0) + 1;
    byStatus[t.status] = (byStatus[t.status] || 0) + 1;

    if (!t.assignedToId && !['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED'].includes(t.status)) metrics.unassigned += 1;
    if (['SUBMITTED', 'TRIAGED', 'ASSIGNED', 'REOPENED'].includes(t.status)) metrics.open += 1;
    if (t.status === 'IN_PROGRESS') metrics.inProgress += 1;
    if (['WAITING_FOR_EMPLOYEE', 'WAITING_FOR_APPROVAL', 'WAITING_FOR_EXTERNAL_PARTY', 'ON_HOLD'].includes(t.status)) metrics.waiting += 1;
    if (t.status === 'ESCALATED' || (t.escalationLevel || 0) > 0) metrics.escalated += 1;
    if (t.slaBreached) {
      metrics.slaBreachCount += 1;
      if (!['RESOLVED', 'CLOSED', 'REJECTED', 'CANCELLED'].includes(t.status)) metrics.overdue += 1;
    }
    if (t.status === 'RESOLVED') metrics.resolved += 1;
    if (t.status === 'CLOSED') metrics.closed += 1;
    if (t.priority === 'CRITICAL') metrics.criticalIncidents += 1;
    if (t.isSecurityIncident) metrics.securityIncidents += 1;
  }

  return {
    authorizedDepartments: allowedDepts,
    metrics,
    byDepartment,
    byPriority,
    byStatus,
    assetSummary: assetsCount,
  };
}

export async function exportServiceDeskReportCsv(actor, query = {}, request = null) {
  const allowedDepts = getAuthorizedDepartmentsForRole(actor.role);
  if (allowedDepts.length === 0) {
    throw new ServiceDeskError('Forbidden: Cannot export Service Desk reports.', 403, 'FORBIDDEN');
  }
  const targetDepts = query.department
    ? [assertDeptAccess(actor, query.department)]
    : allowedDepts;

  const tickets = await prisma.serviceTicket.findMany({
    where: {
      department: { in: targetDepts },
      isDemo: false,
      ...(actor.role === 'SUPER_ADMIN' ? {} : { isConfidential: false, isSecurityIncident: false }),
    },
    orderBy: [{ createdAt: 'desc' }],
    take: 5000,
    select: {
      ticketNumber: true,
      department: true,
      subject: true,
      priority: true,
      status: true,
      slaBreached: true,
      escalationLevel: true,
      createdAt: true,
      resolvedAt: true,
      requester: { select: { employeeId: true, name: true } },
      assignedTo: { select: { employeeId: true, name: true } },
    },
  });

  const columns = [
    { key: 'ticketNumber', label: 'Ticket Number' },
    { key: 'department', label: 'Department' },
    { key: 'subject', label: 'Subject' },
    { key: 'priority', label: 'Priority' },
    { key: 'status', label: 'Status' },
    { key: 'requester', label: 'Requester' },
    { key: 'assignedTo', label: 'Assigned Agent' },
    { key: 'slaBreached', label: 'SLA Breached' },
    { key: 'escalationLevel', label: 'Escalation Level' },
    { key: 'createdAt', label: 'Created At' },
  ];

  const rows = tickets.map((t) => ({
    ticketNumber: t.ticketNumber,
    department: t.department,
    subject: t.subject,
    priority: t.priority,
    status: t.status,
    requester: t.requester ? `${t.requester.name} (${t.requester.employeeId})` : '',
    assignedTo: t.assignedTo ? `${t.assignedTo.name} (${t.assignedTo.employeeId})` : 'Unassigned',
    slaBreached: t.slaBreached ? 'YES' : 'NO',
    escalationLevel: String(t.escalationLevel || 0),
    createdAt: t.createdAt ? new Date(t.createdAt).toISOString() : '',
  }));

  const csv = buildCsvDocument(columns, rows);

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_REPORT_EXPORTED',
    entityType: 'ServiceTicket',
    summary: `Exported Service Desk CSV report (${rows.length} rows)`,
    metadata: { departments: targetDepts, count: rows.length },
    request,
  });

  return { csv, count: rows.length };
}

export async function updateServiceDeskSettings(actor, input, request = null) {
  if (actor.role !== 'SUPER_ADMIN') {
    throw new ServiceDeskError('Forbidden: Only SUPER_ADMIN can update global Service Desk settings.', 403, 'FORBIDDEN');
  }
  const existing = await getServiceDeskSettings();
  const data = {
    maxAttachmentBytes: Math.min(10 * 1024 * 1024, Math.max(512 * 1024, Number(input.maxAttachmentBytes) || existing.maxAttachmentBytes)),
    allowEmployeePriority: input.allowEmployeePriority !== undefined ? Boolean(input.allowEmployeePriority) : existing.allowEmployeePriority,
    reopenWindowDays: Math.min(90, Math.max(0, Number(input.reopenWindowDays ?? existing.reopenWindowDays))),
    feedbackScaleMax: Math.min(10, Math.max(3, Number(input.feedbackScaleMax ?? existing.feedbackScaleMax))),
    autoCloseResolvedDays: Math.min(90, Math.max(1, Number(input.autoCloseResolvedDays ?? existing.autoCloseResolvedDays))),
    backlogAlertThreshold: Math.min(1000, Math.max(5, Number(input.backlogAlertThreshold ?? existing.backlogAlertThreshold))),
    updatedById: actor.id,
  };

  const saved = existing.id
    ? await prisma.serviceDeskSettings.update({ where: { id: existing.id }, data })
    : await prisma.serviceDeskSettings.create({ data });

  await recordSdAudit({
    actorId: actor.id,
    action: 'SD_SETTINGS_UPDATED',
    entityType: 'ServiceDeskSettings',
    entityId: saved.id,
    summary: 'Updated global Service Desk settings',
    metadata: data,
    request,
  });

  return saved;
}
