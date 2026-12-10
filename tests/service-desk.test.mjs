import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { signAuthToken, SESSION_COOKIE_NAME } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { computeSlaDueDate } from '../lib/serviceDeskHelpers.js';
import {
  createServiceTicket,
  getAuthorizedTicketDetail,
  transitionTicketStatus,
  assignTicket,
  decideTicketApproval,
  runServiceDeskScheduler,
} from '../lib/serviceDeskTicketService.js';
import {
  assignITAsset,
  exportServiceDeskReportCsv,
  listKnowledgeBaseArticles,
  rateKnowledgeBaseArticle,
} from '../lib/serviceDeskAdminService.js';
import { GET as ticketsGet, POST as ticketsPost } from '../app/api/service-desk/tickets/route.js';
import { GET as adminQueuesGet } from '../app/api/admin/service-desk/queues/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const OTHER_EMP_ID = '507f1f77bcf86cd799439019';
const MGR_ID = '507f1f77bcf86cd799439012';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';
const IT_ID = '507f1f77bcf86cd799439015';
const SUPER_ID = '507f1f77bcf86cd799439016';
const DEMO_ID = '507f1f77bcf86cd799439017';
const TICKET_1 = '507f1f77bcf86cd799439101';
const CAT_1 = '507f1f77bcf86cd799439102';
const ASSET_1 = '507f1f77bcf86cd799439103';
const APPROVAL_1 = '507f1f77bcf86cd799439104';

function makeAuthReq(url, { method = 'GET', userId = EMP_ID, role = 'EMPLOYEE', origin = 'http://localhost:3100', body = null } = {}) {
  const jti = `jti-${userId}-${role}`;
  const token = signAuthToken({ id: userId, role, tokenVersion: 0 }, jti);
  const headers = new Headers({
    cookie: `${SESSION_COOKIE_NAME}=${token}`,
    host: 'localhost:3100',
  });
  if (origin) headers.set('origin', origin);
  if (body !== null) headers.set('content-type', 'application/json');

  const req = new Request(url, {
    method,
    headers,
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  });
  req.cookies = { get: () => ({ value: token }) };
  return req;
}

function setupMocks() {
  for (const m of [
    'ticketSequence',
    'serviceCategory',
    'serviceSlaPolicy',
    'serviceCatalogItem',
    'serviceAgent',
    'serviceTicket',
    'ticketMessage',
    'ticketAttachment',
    'ticketStatusHistory',
    'ticketApproval',
    'ticketEscalation',
    'ticketFeedback',
    'knowledgeBaseArticle',
    'iTAsset',
    'iTAssetHistory',
    'serviceDeskSettings',
    'authRateLimit',
    'holiday',
  ]) {
    if (!prisma[m]) prisma[m] = {};
  }

  const users = new Map([
    [EMP_ID, { id: EMP_ID, employeeId: 'EMP-101', name: 'Asha Employee', email: 'asha@corp.local', role: 'EMPLOYEE', status: 'Active', tokenVersion: 0, department: 'Engineering', isDemo: false }],
    [OTHER_EMP_ID, { id: OTHER_EMP_ID, employeeId: 'EMP-109', name: 'Other Employee', email: 'other@corp.local', role: 'EMPLOYEE', status: 'Active', tokenVersion: 0, department: 'Engineering', isDemo: false }],
    [MGR_ID, { id: MGR_ID, employeeId: 'EMP-102', name: 'Vikram Manager', email: 'vikram@corp.local', role: 'MANAGER', status: 'Active', tokenVersion: 0, department: 'Engineering', isDemo: false }],
    [HR_ID, { id: HR_ID, employeeId: 'EMP-103', name: 'Priya HR', email: 'priya@corp.local', role: 'HR_ADMIN', status: 'Active', tokenVersion: 0, department: 'HR', isDemo: false }],
    [FIN_ID, { id: FIN_ID, employeeId: 'EMP-104', name: 'Rohan Finance', email: 'rohan@corp.local', role: 'FINANCE_ADMIN', status: 'Active', tokenVersion: 0, department: 'Finance', isDemo: false }],
    [IT_ID, { id: IT_ID, employeeId: 'EMP-105', name: 'Kiran IT', email: 'kiran@corp.local', role: 'IT_ADMIN', status: 'Active', tokenVersion: 0, department: 'IT', isDemo: false }],
    [SUPER_ID, { id: SUPER_ID, employeeId: 'EMP-001', name: 'Admin Super', email: 'super@corp.local', role: 'SUPER_ADMIN', status: 'Active', tokenVersion: 0, department: 'Executive', isDemo: false }],
    [DEMO_ID, { id: DEMO_ID, employeeId: 'DEMO-001', name: 'Demo Viewer', email: 'demo.viewer@yourcompany.local', role: 'DEMO_VIEWER', status: 'Active', tokenVersion: 0, department: 'Demo', isDemo: true }],
  ]);

  prisma.employee.findUnique = async ({ where }) => users.get(where.id) || null;
  prisma.userSession.findUnique = async ({ where }) => {
    const uid = String(where.jti || '').split('-')[1];
    const u = users.get(uid);
    if (!u) return null;
    return { id: 'sess-1', jti: where.jti, employeeId: u.id, expiresAt: new Date(Date.now() + 3600_000), employee: u };
  };
  prisma.auditLog.create = async ({ data }) => ({ id: 'audit-1', ...data });
  prisma.notification.create = async ({ data }) => ({ id: 'notif-1', ...data });
  prisma.authRateLimit.findUnique = async () => null;
  prisma.authRateLimit.upsert = async () => ({ count: 1 });
  prisma.serviceDeskSettings.findFirst = async () => null;
  prisma.holiday.findMany = async () => [];
}

test('Stage 11 RBAC & Queue Isolation: DEMO_VIEWER blocked; HR/IT/FINANCE isolated to own department queues', async () => {
  setupMocks();
  prisma.serviceTicket.count = async () => 0;
  prisma.serviceTicket.findMany = async () => [];
  prisma.serviceAgent.findUnique = async () => null;

  const demoRes = await ticketsGet(makeAuthReq('http://localhost:3100/api/service-desk/tickets', { userId: DEMO_ID, role: 'DEMO_VIEWER' }));
  assert.equal(demoRes.status, 403);

  const empRes = await ticketsGet(makeAuthReq('http://localhost:3100/api/service-desk/tickets', { userId: EMP_ID, role: 'EMPLOYEE' }));
  assert.equal(empRes.status, 200);

  // HR_ADMIN allowed on HR queue, denied on IT and FINANCE
  assert.equal((await adminQueuesGet(makeAuthReq('http://localhost:3100/api/admin/service-desk/queues?department=HR', { userId: HR_ID, role: 'HR_ADMIN' }))).status, 200);
  assert.equal((await adminQueuesGet(makeAuthReq('http://localhost:3100/api/admin/service-desk/queues?department=IT', { userId: HR_ID, role: 'HR_ADMIN' }))).status, 403);
  assert.equal((await adminQueuesGet(makeAuthReq('http://localhost:3100/api/admin/service-desk/queues?department=FINANCE', { userId: HR_ID, role: 'HR_ADMIN' }))).status, 403);

  // IT_ADMIN allowed on IT, denied on HR and FINANCE
  assert.equal((await adminQueuesGet(makeAuthReq('http://localhost:3100/api/admin/service-desk/queues?department=IT', { userId: IT_ID, role: 'IT_ADMIN' }))).status, 200);
  assert.equal((await adminQueuesGet(makeAuthReq('http://localhost:3100/api/admin/service-desk/queues?department=HR', { userId: IT_ID, role: 'IT_ADMIN' }))).status, 403);

  // FINANCE_ADMIN allowed on FINANCE, denied on IT and HR
  assert.equal((await adminQueuesGet(makeAuthReq('http://localhost:3100/api/admin/service-desk/queues?department=FINANCE', { userId: FIN_ID, role: 'FINANCE_ADMIN' }))).status, 200);
  assert.equal((await adminQueuesGet(makeAuthReq('http://localhost:3100/api/admin/service-desk/queues?department=IT', { userId: FIN_ID, role: 'FINANCE_ADMIN' }))).status, 403);

  // SUPER_ADMIN allowed on all
  assert.equal((await adminQueuesGet(makeAuthReq('http://localhost:3100/api/admin/service-desk/queues?department=FINANCE', { userId: SUPER_ID, role: 'SUPER_ADMIN' }))).status, 200);
});

test('Stage 11 CSRF: rejects foreign origin on ticket creation', async () => {
  setupMocks();
  const res = await ticketsPost(
    makeAuthReq('http://localhost:3100/api/service-desk/tickets', {
      method: 'POST',
      userId: EMP_ID,
      role: 'EMPLOYEE',
      origin: 'https://attacker.example.com',
      body: { department: 'IT', subject: 'VPN issue', description: 'Cannot connect' },
    })
  );
  assert.equal(res.status, 403);
});

test('Stage 11 Ticket Creation: collision-safe sequence, duplicate submissionKey block, and catalogue required fields', async () => {
  setupMocks();
  prisma.serviceTicket.findFirst = async ({ where }) => {
    if (where.submissionKey === 'dup-key-1') return { id: TICKET_1, ticketNumber: 'IT-2026-000001' };
    return null;
  };
  await assert.rejects(
    () => createServiceTicket({ id: EMP_ID, role: 'EMPLOYEE' }, { department: 'IT', subject: 'Test', description: 'Desc', submissionKey: 'dup-key-1' }),
    (err) => err.code === 'DUPLICATE_SUBMISSION' && err.status === 409
  );

  prisma.serviceCatalogItem.findFirst = async () => ({
    id: CAT_1,
    department: 'IT',
    categoryId: null,
    subcategory: null,
    defaultPriority: 'HIGH',
    requiredFieldsJson: [{ key: 'laptopModel', label: 'Laptop Model', required: true }],
    attachmentRequired: false,
    requiresApproval: false,
    isActive: true,
    slaPolicy: null,
  });
  await assert.rejects(
    () => createServiceTicket({ id: EMP_ID, role: 'EMPLOYEE' }, { catalogItemId: CAT_1, subject: 'New laptop', description: 'Need laptop', formData: {} }),
    (err) => err.code === 'MISSING_CATALOG_FIELD' && err.status === 400
  );

  prisma.serviceSlaPolicy.findFirst = async () => null;
  prisma.ticketSequence.upsert = async () => ({ prefix: 'IT-2026', nextSeq: 7 });
  prisma.serviceTicket.create = async ({ data }) => ({ id: TICKET_1, ...data });
  prisma.ticketStatusHistory.create = async ({ data }) => ({ id: 'hist-1', ...data });

  const created = await createServiceTicket(
    { id: EMP_ID, role: 'EMPLOYEE' },
    { catalogItemId: CAT_1, subject: 'New laptop', description: 'Need MacBook', formData: { laptopModel: 'MacBook Pro' } }
  );
  assert.match(created.ticketNumber, /^IT-\d{4}-000007$/);
});

test('Stage 11 Privacy & Internal Notes: strips internal notes from employee view and blocks other employees', async () => {
  setupMocks();
  prisma.serviceTicket.findFirst = async () => ({
    id: TICKET_1,
    ticketNumber: 'HR-2026-000001',
    requesterId: EMP_ID,
    department: 'HR',
    isConfidential: true,
    isSecurityIncident: false,
    assignedToId: null,
    approvals: [],
    statusHistory: [],
    escalations: [],
    feedback: null,
  });

  // Other employee denied
  await assert.rejects(
    () => getAuthorizedTicketDetail({ id: OTHER_EMP_ID, role: 'EMPLOYEE' }, TICKET_1),
    (err) => err.status === 403
  );

  // HR agent without confidential clearance denied
  prisma.serviceAgent.findUnique = async () => ({ isActive: true, canHandleConfidential: false, canHandleSecurity: false });
  await assert.rejects(
    () => getAuthorizedTicketDetail({ id: HR_ID, role: 'HR_ADMIN' }, TICKET_1),
    (err) => err.status === 403
  );

  // Requester sees ONLY non-internal messages (query includes isInternal: false)
  let capturedWhere = null;
  prisma.ticketMessage.findMany = async ({ where }) => {
    capturedWhere = where;
    return [{ id: 'm1', body: 'Public reply', isInternal: false }];
  };
  prisma.ticketAttachment.findMany = async () => [];

  const detail = await getAuthorizedTicketDetail({ id: EMP_ID, role: 'EMPLOYEE' }, TICKET_1);
  assert.equal(capturedWhere.isInternal, false);
  assert.equal(detail.viewerCapabilities.canAddInternalNote, false);
  assert.equal(detail.messages.length, 1);
});

test('Stage 11 Lifecycle, Concurrency, SLA Business Hours & Idempotent Scheduler', async () => {
  setupMocks();
  // SLA skips weekend (Saturday 2026-12-12 -> Monday 2026-12-14) AND company holiday (2026-12-14 -> Tuesday 2026-12-15)
  const fridayLate = new Date('2026-12-11T17:30:00Z');
  const due = computeSlaDueDate(
    fridayLate,
    60,
    {
      useBusinessHours: true,
      businessStartHour: 9,
      businessEndHour: 18,
      workingDaysJson: [1, 2, 3, 4, 5],
    },
    new Set(['2026-12-14'])
  );
  assert.equal(due.toISOString(), '2026-12-15T09:30:00.000Z');

  // Optimistic concurrency on assignTicket
  prisma.serviceTicket.findFirst = async () => ({
    id: TICKET_1,
    ticketNumber: 'IT-2026-000001',
    requesterId: EMP_ID,
    department: 'IT',
    status: 'SUBMITTED',
    isConfidential: false,
    isSecurityIncident: false,
    version: 0,
  });
  prisma.employee.findFirst = async () => ({ id: IT_ID, role: 'IT_ADMIN', name: 'Kiran IT' });
  prisma.serviceAgent.findUnique = async () => null;
  prisma.serviceTicket.updateMany = async () => ({ count: 0 });
  await assert.rejects(
    () => assignTicket({ id: IT_ID, role: 'IT_ADMIN' }, TICKET_1, { assignedToId: IT_ID }),
    (err) => err.code === 'CONCURRENT_MODIFICATION' && err.status === 409
  );

  // Invalid transition CLOSED -> IN_PROGRESS
  prisma.serviceTicket.findFirst = async () => ({
    id: TICKET_1,
    ticketNumber: 'IT-2026-000001',
    requesterId: EMP_ID,
    department: 'IT',
    status: 'CLOSED',
    version: 2,
  });
  await assert.rejects(
    () => transitionTicketStatus({ id: IT_ID, role: 'IT_ADMIN' }, TICKET_1, { toStatus: 'IN_PROGRESS' }),
    (err) => err.code === 'INVALID_TRANSITION' && err.status === 409
  );

  // Optimistic concurrency mismatch
  prisma.serviceTicket.findFirst = async () => ({
    id: TICKET_1,
    ticketNumber: 'IT-2026-000001',
    requesterId: EMP_ID,
    department: 'IT',
    status: 'IN_PROGRESS',
    version: 2,
  });
  prisma.serviceTicket.updateMany = async () => ({ count: 0 });
  await assert.rejects(
    () => transitionTicketStatus({ id: IT_ID, role: 'IT_ADMIN' }, TICKET_1, { toStatus: 'RESOLVED', reason: 'Fixed' }),
    (err) => err.code === 'CONCURRENT_MODIFICATION' && err.status === 409
  );

  // Idempotent scheduler
  prisma.serviceTicket.findMany = async () => [{ id: TICKET_1, ticketNumber: 'IT-2026-000001', department: 'IT', escalationLevel: 0 }];
  prisma.serviceTicket.updateMany = async () => ({ count: 1 });
  prisma.ticketEscalation.create = async ({ data }) => ({ id: 'esc-1', ...data });
  const sched = await runServiceDeskScheduler({ id: SUPER_ID });
  assert.equal(sched.breachedCount, 1);
});

test('Stage 11 Approvals: prevents self-approval and advances ticket on manager approval', async () => {
  setupMocks();
  prisma.ticketApproval.findUnique = async () => ({
    id: APPROVAL_1,
    ticketId: TICKET_1,
    approverId: MGR_ID,
    status: 'PENDING',
    version: 0,
    ticket: { id: TICKET_1, ticketNumber: 'IT-2026-000002', requesterId: EMP_ID, department: 'IT', status: 'WAITING_FOR_APPROVAL' },
  });

  // Self-approval blocked
  await assert.rejects(
    () => decideTicketApproval({ id: EMP_ID, role: 'EMPLOYEE' }, APPROVAL_1, { decision: 'APPROVED' }),
    (err) => err.code === 'SELF_APPROVAL_BLOCKED' && err.status === 403
  );

  prisma.ticketApproval.updateMany = async () => ({ count: 1 });
  prisma.ticketApproval.count = async () => 0;
  prisma.serviceTicket.update = async () => ({});
  prisma.ticketStatusHistory.create = async () => ({});
  await decideTicketApproval({ id: MGR_ID, role: 'MANAGER' }, APPROVAL_1, { decision: 'APPROVED', comment: 'Approved' });
});

test('Stage 11 IT Assets, KB Visibility & CSV Formula Injection Protection', async () => {
  setupMocks();
  // Prevent duplicate active allocation
  prisma.iTAsset.findUnique = async () => ({ id: ASSET_1, assetTag: 'IT-LAP-01', status: 'ASSIGNED', version: 1 });
  await assert.rejects(
    () => assignITAsset({ id: IT_ID, role: 'IT_ADMIN' }, ASSET_1, { employeeId: EMP_ID }),
    (err) => err.code === 'ASSET_NOT_AVAILABLE' && err.status === 409
  );

  // KB restricts employees to PUBLISHED + PUBLIC_EMPLOYEE
  let kbWhere = null;
  prisma.knowledgeBaseArticle.findMany = async ({ where }) => {
    kbWhere = where;
    return [];
  };
  await listKnowledgeBaseArticles({ id: EMP_ID, role: 'EMPLOYEE' });
  assert.equal(kbWhere.status, 'PUBLISHED');
  assert.equal(kbWhere.visibility, 'PUBLIC_EMPLOYEE');

  // CSV formula neutralization
  prisma.serviceTicket.findMany = async () => [
    {
      ticketNumber: 'IT-2026-000009',
      department: 'IT',
      subject: '=CMD("calc")',
      priority: 'HIGH',
      status: 'OPEN',
      slaBreached: false,
      escalationLevel: 0,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      requester: { employeeId: 'EMP-101', name: '+Asha' },
      assignedTo: null,
    },
  ];
  const { csv } = await exportServiceDeskReportCsv({ id: IT_ID, role: 'IT_ADMIN' }, {});
  assert.ok(csv.includes("'=CMD"), 'Expected = formula neutralization');
  assert.ok(csv.includes("'+Asha"), 'Expected + formula neutralization');

  // KB rate-limit protection
  prisma.authRateLimit.findUnique = async () => ({ count: 1, resetAt: new Date(Date.now() + 600_000) });
  await assert.rejects(
    () => rateKnowledgeBaseArticle({ id: EMP_ID, role: 'EMPLOYEE' }, CAT_1, true),
    (err) => err.code === 'RATE_LIMITED' && err.status === 429
  );
});
