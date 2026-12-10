import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import { getCompanyTodayKey } from '../lib/leaveDates.js';
import { submitSurveyOrPollResponse } from '../lib/engagementSurveyService.js';
import { submitRecognition } from '../lib/engagementRecognitionService.js';
import { getUpcomingCelebrations } from '../lib/engagementCommunityService.js';
import { getEmployeeProfile } from '../lib/orgDirectoryService.js';
import { GET as adminEngagementReportsGet } from '../app/api/admin/engagement/reports/route.js';
import { POST as engagementSchedulerPost } from '../app/api/admin/engagement/scheduler/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const OTHER_EMP_ID = '507f1f77bcf86cd799439019';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';
const SURVEY_ID = '507f1f77bcf86cd799439041';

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
      [OTHER_EMP_ID]: 'EMPLOYEE',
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

test('Stage 9: Anonymous survey rejects EXITED employee and prevents timestamp/audit correlation', async () => {
  const exitedRes = await submitSurveyOrPollResponse(
    {
      surveyId: SURVEY_ID,
      employee: { id: EMP_ID, employmentStatus: 'EXITED', department: 'Engineering' },
      body: { enpsScore: 9 },
    },
    {}
  );
  assert.equal(exitedRes.status, 403);

  const today = getCompanyTodayKey();
  let createdResponse = null;
  let createdAudit = null;

  const mockDb = {
    engagementSurvey: {
      findUnique: async () => ({
        id: SURVEY_ID,
        surveyKind: 'ENPS',
        status: 'ACTIVE',
        isAnonymous: true,
        startDateKey: '2020-01-01',
        endDateKey: today,
        targetAudienceJson: null,
      }),
    },
    $transaction: async (fn) =>
      fn({
        engagementSurveyParticipation: { create: async ({ data }) => data },
        engagementSurveyResponse: {
          create: async ({ data }) => {
            createdResponse = data;
            return { id: 'resp-1', ...data };
          },
        },
      }),
    auditLog: {
      create: async ({ data }) => {
        createdAudit = data;
        return { id: 'audit-1', ...data };
      },
    },
  };

  const okRes = await submitSurveyOrPollResponse(
    {
      surveyId: SURVEY_ID,
      employee: { id: EMP_ID, employmentStatus: 'ACTIVE', department: 'Engineering' },
      body: { enpsScore: 10 },
      ipAddress: '10.0.0.1',
    },
    mockDb
  );
  assert.equal(okRes.status, 201);
  assert.equal(createdResponse.respondentId, null);
  assert.equal(createdResponse.submittedAt.getUTCHours(), 0);
  assert.equal(createdResponse.submittedAt.getUTCMinutes(), 0);
  assert.equal(createdResponse.submittedAt.getUTCSeconds(), 0);
  assert.equal(createdResponse.submittedAt.getUTCMilliseconds(), 0);
  assert.equal(createdAudit.actorId, null);
  assert.equal(createdAudit.ipAddress, null);
});

test('Stage 9: Recognition rejects EXITED recipient and Celebrations exclude EXITED/ARCHIVED employees', async () => {
  const mockDb = {
    engagementConfig: { findUnique: async () => null },
    employee: {
      findUnique: async () => ({
        id: OTHER_EMP_ID,
        name: 'Exited Peer',
        status: 'Active',
        employmentStatus: 'EXITED',
        isDemo: false,
      }),
    },
  };

  const recRes = await submitRecognition(
    {
      actor: { id: EMP_ID, role: 'EMPLOYEE' },
      body: {
        recipientId: OTHER_EMP_ID,
        category: 'Teamwork',
        message: 'Thank you for your collaboration on the release!',
      },
    },
    mockDb
  );
  assert.equal(recRes.status, 404);

  let capturedWhere = null;
  await getUpcomingCelebrations({
    employee: {
      findMany: async ({ where }) => {
        capturedWhere = where;
        return [];
      },
    },
  });
  assert.deepEqual(capturedWhere.employmentStatus, { notIn: ['EXITED', 'ARCHIVED'] });
});

test('Stage 9: /api/admin/engagement/reports enforces RBAC and audits CSV exports', async () => {
  const restore = stubSessionAuth();
  const origRecFindMany = prisma.recognition.findMany;
  const origAuditCreate = prisma.auditLog.create;
  const auditCalls = [];

  prisma.recognition.findMany = async () => [];
  prisma.auditLog.create = async ({ data }) => {
    auditCalls.push(data);
    return { id: 'audit-2', ...data };
  };

  try {
    const blocked = await adminEngagementReportsGet(
      makeAuthReq('http://localhost:3100/api/admin/engagement/reports?format=csv', {
        userId: FIN_ID,
        role: 'FINANCE_ADMIN',
      })
    );
    assert.equal(blocked.status, 403);
    assert.equal(auditCalls.length, 0);

    const allowed = await adminEngagementReportsGet(
      makeAuthReq('http://localhost:3100/api/admin/engagement/reports?format=csv', {
        userId: HR_ID,
        role: 'HR_ADMIN',
      })
    );
    assert.equal(allowed.status, 200);
    assert.match(allowed.headers.get('content-type') || '', /text\/csv/);
    assert.equal(auditCalls.length, 1);
    assert.equal(auditCalls[0].action, 'ENGAGEMENT_REPORT_EXPORTED');
  } finally {
    restore();
    prisma.recognition.findMany = origRecFindMany;
    prisma.auditLog.create = origAuditCreate;
  }
});

test('Stage 9: POST /api/admin/engagement/scheduler enforces RBAC, CSRF, and CRON_SECRET bearer auth', async () => {
  const restore = stubSessionAuth();
  const origSurveyUpdateMany = prisma.engagementSurvey.updateMany;
  const origAnnUpdateMany = prisma.engagementAnnouncement.updateMany;
  const origCronSecret = process.env.CRON_SECRET;

  process.env.CRON_SECRET = 'eng-cron-secret';
  prisma.engagementSurvey.updateMany = async () => ({ count: 1 });
  prisma.engagementAnnouncement.updateMany = async () => ({ count: 2 });

  try {
    const empRes = await engagementSchedulerPost(
      makeAuthReq('http://localhost:3100/api/admin/engagement/scheduler', {
        method: 'POST',
        userId: EMP_ID,
        role: 'EMPLOYEE',
      })
    );
    assert.equal(empRes.status, 403);

    const csrfRes = await engagementSchedulerPost(
      makeAuthReq('http://localhost:3100/api/admin/engagement/scheduler', {
        method: 'POST',
        userId: HR_ID,
        role: 'HR_ADMIN',
        origin: 'https://evil.example',
      })
    );
    assert.equal(csrfRes.status, 403);

    const cronRes = await engagementSchedulerPost(
      makeAuthReq('http://localhost:3100/api/admin/engagement/scheduler', {
        method: 'POST',
        withSession: false,
        origin: null,
        headers: { authorization: 'Bearer eng-cron-secret' },
      })
    );
    assert.equal(cronRes.status, 200);
    const json = await cronRes.json();
    assert.equal(json.activatedSurveys, 1);
    assert.equal(json.completedSurveys, 1);
    assert.equal(json.publishedAnnouncements, 2);
    assert.equal(json.expiredAnnouncements, 2);
  } finally {
    restore();
    prisma.engagementSurvey.updateMany = origSurveyUpdateMany;
    prisma.engagementAnnouncement.updateMany = origAnnUpdateMany;
    if (origCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = origCronSecret;
  }
});

test('Stage 10: getEmployeeProfile hides EXITED employee profiles from peer employees', async () => {
  const origOrgConfigFind = prisma.orgSettings?.findFirst;
  const origEmpFindFirst = prisma.employee.findFirst;

  if (prisma.orgSettings) {
    prisma.orgSettings.findFirst = async () => ({ singletonKey: 'DEFAULT', showPhoneInDirectory: false });
  }
  prisma.employee.findFirst = async () => ({
    id: OTHER_EMP_ID,
    employeeId: 'E-9019',
    name: 'Exited Peer',
    email: 'exited@example.com',
    status: 'Active',
    employmentStatus: 'EXITED',
    managerId: null,
    subordinates: [],
    orgSkills: [],
    orgCertifications: [],
  });

  try {
    await assert.rejects(
      () => getEmployeeProfile({ id: EMP_ID, role: 'EMPLOYEE' }, OTHER_EMP_ID),
      /Employee profile not found/
    );
  } finally {
    if (prisma.orgSettings && origOrgConfigFind) {
      prisma.orgSettings.findFirst = origOrgConfigFind;
    }
    prisma.employee.findFirst = origEmpFindFirst;
  }
});
