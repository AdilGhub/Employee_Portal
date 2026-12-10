import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import { createPerformanceGoal } from '../lib/performanceGoalService.js';
import { enrollSelfInCourse } from '../lib/learningEnrollmentService.js';
import { GET as adminPerfReportsGet } from '../app/api/admin/performance/reports/route.js';
import { GET as adminLearningReportsGet } from '../app/api/admin/learning/reports/route.js';
import { POST as learningSchedulerPost } from '../app/api/admin/learning/scheduler/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';
const CYCLE_ID = '507f1f77bcf86cd799439023';
const CAT_ID = '507f1f77bcf86cd799439024';
const COURSE_ID = '507f1f77bcf86cd799439031';

function makeAuthReq(
  url,
  {
    method = 'GET',
    userId = EMP_ID,
    role = 'EMPLOYEE',
    body = null,
    origin = 'http://localhost:3100',
    headers: extraHeaders = {},
    withSession = true,
  } = {}
) {
  const headers = new Headers({ host: 'localhost:3100', ...extraHeaders });
  let token = null;
  if (withSession) {
    token = jwt.sign(
      { sub: userId, role, jti: `jti-${userId}`, tokenVersion: 1 },
      process.env.JWT_SECRET,
      { algorithm: 'HS256', issuer: 'employee-portal', audience: 'employee-portal-web', expiresIn: '1h' }
    );
    headers.set('cookie', `portal_session=${token}`);
  }
  if (origin) headers.set('origin', origin);
  if (body !== null) headers.set('content-type', 'application/json');
  const req = new Request(url, {
    method,
    headers,
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  });
  req.cookies = {
    get: (n) => (withSession && n === 'portal_session' ? { value: token } : undefined),
  };
  return req;
}

function stubSessionAuth() {
  const origSessionFind = prisma.userSession.findUnique;
  const origEmpFind = prisma.employee.findUnique;

  prisma.userSession.findUnique = async ({ where }) => {
    const id = String(where.jti || '').replace('jti-', '') || EMP_ID;
    return {
      id: `sess-${id}`,
      jti: where.jti,
      employeeId: id,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600_000),
    };
  };

  prisma.employee.findUnique = async ({ where }) => {
    const roleMap = {
      [EMP_ID]: 'EMPLOYEE',
      [HR_ID]: 'HR_ADMIN',
      [FIN_ID]: 'FINANCE_ADMIN',
    };
    return {
      id: where.id,
      employeeId: `E-${where.id.slice(-4)}`,
      fullName: 'Test User',
      email: 'test@example.com',
      role: roleMap[where.id] || 'EMPLOYEE',
      isActive: true,
      status: 'Active',
      accountStatus: 'ACTIVE',
      employmentStatus: 'ACTIVE',
      tokenVersion: 1,
      isDemoAccount: false,
      managerId: null,
      departmentId: null,
    };
  };

  return () => {
    prisma.userSession.findUnique = origSessionFind;
    prisma.employee.findUnique = origEmpFind;
  };
}

test('Stage 7: createPerformanceGoal rejects EXITED employee with 404', async () => {
  const tx = {
    performanceCycle: {
      findUnique: async () => ({
        id: CYCLE_ID,
        name: 'FY26 Annual',
        status: 'ACTIVE',
        isDemo: false,
      }),
    },
    performanceCycleParticipant: {
      findUnique: async () => ({
        id: 'part-1',
        cycleId: CYCLE_ID,
        employeeId: EMP_ID,
        status: 'INCLUDED',
        reviewerId: HR_ID,
      }),
    },
    performanceGoalCategory: {
      findUnique: async () => ({
        id: CAT_ID,
        name: 'Delivery',
        isActive: true,
      }),
    },
    employee: {
      findUnique: async () => ({
        id: EMP_ID,
        name: 'Exited User',
        status: 'Active',
        employmentStatus: 'EXITED',
        managerId: HR_ID,
      }),
    },
  };
  const mockDb = {
    $transaction: async (fn) => fn(tx),
  };

  const res = await createPerformanceGoal(
    {
      actor: { id: HR_ID, role: 'HR_ADMIN', isDemoAccount: false },
      body: {
        cycleId: CYCLE_ID,
        categoryId: CAT_ID,
        employeeId: EMP_ID,
        title: 'Goal for exited employee',
        description: 'Deliverability check for exited employee',
        weightPercent: 50,
        startDateKey: '2026-04-01',
        dueDateKey: '2026-12-31',
      },
    },
    mockDb
  );

  assert.equal(res.status, 404);
  assert.equal(res.error, 'Target employee is not active.');
});

test('Stage 8: enrollSelfInCourse rejects EXITED employee with 403', async () => {
  const mockDb = {};
  const res = await enrollSelfInCourse(
    {
      courseId: COURSE_ID,
      employee: {
        id: EMP_ID,
        role: 'EMPLOYEE',
        isDemoAccount: false,
        employmentStatus: 'EXITED',
      },
    },
    mockDb
  );

  assert.equal(res.status, 403);
  assert.equal(res.error, 'Only active employees can enroll in courses.');
});

test('Stage 7: /api/admin/performance/reports enforces HR_ADMIN/SUPER_ADMIN RBAC and audits CSV exports', async () => {
  const restore = stubSessionAuth();
  const origCycleFindMany = prisma.performanceCycle.findMany;
  const origReviewFindMany = prisma.performanceReview.findMany;
  const origGoalFindMany = prisma.performanceGoal.findMany;
  const origAuditCreate = prisma.auditLog.create;
  const auditCalls = [];

  prisma.performanceCycle.findMany = async () => [];
  prisma.performanceReview.findMany = async () => [];
  prisma.performanceGoal.findMany = async () => [];
  prisma.auditLog.create = async ({ data }) => {
    auditCalls.push(data);
    return { id: 'audit-1', ...data };
  };

  try {
    const blockedRes = await adminPerfReportsGet(
      makeAuthReq('http://localhost:3100/api/admin/performance/reports?format=csv', {
        userId: FIN_ID,
        role: 'FINANCE_ADMIN',
      })
    );
    assert.equal(blockedRes.status, 403);
    assert.equal(auditCalls.length, 0);

    const allowedRes = await adminPerfReportsGet(
      makeAuthReq('http://localhost:3100/api/admin/performance/reports?format=csv', {
        userId: HR_ID,
        role: 'HR_ADMIN',
      })
    );
    assert.equal(allowedRes.status, 200);
    assert.match(allowedRes.headers.get('content-type') || '', /text\/csv/);
    assert.equal(auditCalls.length, 1);
    assert.equal(auditCalls[0].action, 'PERFORMANCE_REPORT_EXPORTED');
    assert.equal(auditCalls[0].module, 'performance');
    assert.equal(auditCalls[0].targetType, 'PerformanceCycle');
  } finally {
    restore();
    prisma.performanceCycle.findMany = origCycleFindMany;
    prisma.performanceReview.findMany = origReviewFindMany;
    prisma.performanceGoal.findMany = origGoalFindMany;
    prisma.auditLog.create = origAuditCreate;
  }
});

test('Stage 8: /api/admin/learning/reports enforces HR_ADMIN/SUPER_ADMIN RBAC and audits CSV exports', async () => {
  const restore = stubSessionAuth();
  const origCourseFindMany = prisma.course.findMany;
  const origEnrollFindMany = prisma.courseEnrollment.findMany;
  const origAuditCreate = prisma.auditLog.create;
  const auditCalls = [];

  prisma.course.findMany = async () => [];
  prisma.courseEnrollment.findMany = async () => [];
  prisma.auditLog.create = async ({ data }) => {
    auditCalls.push(data);
    return { id: 'audit-2', ...data };
  };

  try {
    const blockedRes = await adminLearningReportsGet(
      makeAuthReq('http://localhost:3100/api/admin/learning/reports?format=csv', {
        userId: EMP_ID,
        role: 'EMPLOYEE',
      })
    );
    assert.equal(blockedRes.status, 403);
    assert.equal(auditCalls.length, 0);

    const allowedRes = await adminLearningReportsGet(
      makeAuthReq('http://localhost:3100/api/admin/learning/reports?format=csv', {
        userId: HR_ID,
        role: 'HR_ADMIN',
      })
    );
    assert.equal(allowedRes.status, 200);
    assert.match(allowedRes.headers.get('content-type') || '', /text\/csv/);
    assert.equal(auditCalls.length, 1);
    assert.equal(auditCalls[0].action, 'LEARNING_REPORT_EXPORTED');
    assert.equal(auditCalls[0].module, 'learning');
    assert.equal(auditCalls[0].targetType, 'CourseEnrollment');
  } finally {
    restore();
    prisma.course.findMany = origCourseFindMany;
    prisma.courseEnrollment.findMany = origEnrollFindMany;
    prisma.auditLog.create = origAuditCreate;
  }
});

test('Stage 8: POST /api/admin/learning/scheduler enforces RBAC, CSRF, and CRON_SECRET bearer auth', async () => {
  const restore = stubSessionAuth();
  const origUpdateMany = prisma.courseEnrollment.updateMany;
  const origAuditCreate = prisma.auditLog.create;
  const origCronSecret = process.env.CRON_SECRET;

  process.env.CRON_SECRET = 'test-cron-secret-value';
  let updateCallCount = 0;
  prisma.courseEnrollment.updateMany = async () => {
    updateCallCount += 1;
    return { count: updateCallCount };
  };
  prisma.auditLog.create = async ({ data }) => ({ id: 'audit-3', ...data });

  try {
    const empRes = await learningSchedulerPost(
      makeAuthReq('http://localhost:3100/api/admin/learning/scheduler', {
        method: 'POST',
        userId: EMP_ID,
        role: 'EMPLOYEE',
      })
    );
    assert.equal(empRes.status, 403);

    const csrfRes = await learningSchedulerPost(
      makeAuthReq('http://localhost:3100/api/admin/learning/scheduler', {
        method: 'POST',
        userId: HR_ID,
        role: 'HR_ADMIN',
        origin: 'https://evil.example',
      })
    );
    assert.equal(csrfRes.status, 403);

    const cronRes = await learningSchedulerPost(
      makeAuthReq('http://localhost:3100/api/admin/learning/scheduler', {
        method: 'POST',
        withSession: false,
        origin: null,
        headers: { authorization: 'Bearer test-cron-secret-value' },
      })
    );
    assert.equal(cronRes.status, 200);
    const json = await cronRes.json();
    assert.equal(json.overdueEnrollmentsMarked, 1);
    assert.equal(json.expiredCertificatesMarked, 2);
    assert.ok(json.executedAt);
  } finally {
    restore();
    prisma.courseEnrollment.updateMany = origUpdateMany;
    prisma.auditLog.create = origAuditCreate;
    if (origCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = origCronSecret;
  }
});
