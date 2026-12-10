import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  getEmployeePointsBalance,
  redeemReward,
  submitRecognition,
} from '../lib/engagementRecognitionService.js';
import {
  classifyEnpsScore,
  getSurveyResultsAnalytics,
  submitSurveyOrPollResponse,
} from '../lib/engagementSurveyService.js';
import {
  acknowledgeAnnouncement,
  cancelEventRegistration,
  registerForEvent,
  submitSuggestion,
  updateActionPlan,
} from '../lib/engagementCommunityService.js';
import { generateEngagementReport } from '../lib/engagementReportService.js';
import { GET as adminOverviewGet } from '../app/api/admin/engagement/overview/route.js';
import { POST as recognitionsPost } from '../app/api/engagement/recognitions/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const OTHER_EMP_ID = '507f1f77bcf86cd799439019';
const MGR_ID = '507f1f77bcf86cd799439012';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';
const IT_ID = '507f1f77bcf86cd799439015';
const SUPER_ID = '507f1f77bcf86cd799439016';
const DEMO_ID = '507f1f77bcf86cd799439017';
const SURVEY_ID = '507f1f77bcf86cd799439041';
const EVENT_ID = '507f1f77bcf86cd799439042';
const ANN_ID = '507f1f77bcf86cd799439043';
const REWARD_ID = '507f1f77bcf86cd799439044';
const PLAN_ID = '507f1f77bcf86cd799439045';

function makeAuthReq(
  url,
  { method = 'GET', userId = EMP_ID, role = 'EMPLOYEE', body = null, origin = 'http://localhost:3100' } = {}
) {
  const token = jwt.sign(
    { sub: userId, role, jti: `jti-${userId}`, tokenVersion: 1 },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', issuer: 'employee-portal', audience: 'employee-portal-web', expiresIn: '1h' }
  );
  const headers = new Headers({ cookie: `portal_session=${token}`, host: 'localhost:3100' });
  if (origin) headers.set('origin', origin);
  if (body !== null) headers.set('content-type', 'application/json');
  const req = new Request(url, {
    method,
    headers,
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  });
  req.cookies = { get: (n) => (n === 'portal_session' ? { value: token } : undefined) };
  return req;
}

function stubAuth() {
  const origSess = prisma.userSession.findUnique;
  const origEmp = prisma.employee.findUnique;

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
      [MGR_ID]: 'MANAGER',
      [HR_ID]: 'HR_ADMIN',
      [FIN_ID]: 'FINANCE_ADMIN',
      [IT_ID]: 'IT_ADMIN',
      [SUPER_ID]: 'SUPER_ADMIN',
      [DEMO_ID]: 'DEMO_VIEWER',
    };
    return {
      id: where.id,
      employeeId: `E-${where.id.slice(-4)}`,
      name: 'Test User',
      email: 'user@company.com',
      role: roleMap[where.id] || 'EMPLOYEE',
      status: 'Active',
      tokenVersion: 1,
      department: 'Engineering',
      designation: 'Engineer',
      managerId: MGR_ID,
    };
  };

  return () => {
    prisma.userSession.findUnique = origSess;
    prisma.employee.findUnique = origEmp;
  };
}

test('RBAC & CSRF: FINANCE_ADMIN, IT_ADMIN, EMPLOYEE, MANAGER, DEMO_VIEWER denied from admin engagement APIs; HR_ADMIN & SUPER_ADMIN allowed', async () => {
  const restore = stubAuth();
  const origCfg = prisma.engagementConfig;
  const origRec = prisma.recognition;
  const origBadge = prisma.engagementBadge;
  const origRew = prisma.engagementReward;
  const origSurv = prisma.engagementSurvey;
  const origAnn = prisma.engagementAnnouncement;
  const origEv = prisma.engagementEvent;
  const origSug = prisma.engagementSuggestion;
  const origPlan = prisma.engagementActionPlan;

  prisma.engagementConfig = { findUnique: async () => ({ singletonKey: 'DEFAULT' }) };
  prisma.recognition = { findMany: async () => [] };
  prisma.engagementBadge = { findMany: async () => [] };
  prisma.engagementReward = { findMany: async () => [] };
  prisma.engagementSurvey = { findMany: async () => [] };
  prisma.engagementAnnouncement = { findMany: async () => [] };
  prisma.engagementEvent = { findMany: async () => [] };
  prisma.engagementSuggestion = { findMany: async () => [] };
  prisma.engagementActionPlan = { findMany: async () => [] };

  try {
    for (const [uid, role] of [
      [FIN_ID, 'FINANCE_ADMIN'],
      [IT_ID, 'IT_ADMIN'],
      [EMP_ID, 'EMPLOYEE'],
      [MGR_ID, 'MANAGER'],
      [DEMO_ID, 'DEMO_VIEWER'],
    ]) {
      const res = await adminOverviewGet(makeAuthReq('http://localhost:3100/api/admin/engagement/overview', { userId: uid, role }));
      assert.equal(res.status, 403, `Expected 403 for ${role}`);
    }

    for (const [uid, role] of [
      [HR_ID, 'HR_ADMIN'],
      [SUPER_ID, 'SUPER_ADMIN'],
    ]) {
      const res = await adminOverviewGet(makeAuthReq('http://localhost:3100/api/admin/engagement/overview', { userId: uid, role }));
      assert.equal(res.status, 200, `Expected 200 for ${role}`);
    }

    const csrfRes = await recognitionsPost(
      makeAuthReq('http://localhost:3100/api/engagement/recognitions', {
        method: 'POST',
        userId: EMP_ID,
        role: 'EMPLOYEE',
        origin: 'https://evil.example',
        body: { recipientId: OTHER_EMP_ID, category: 'Teamwork', message: 'Great job on deployment!' },
      })
    );
    assert.equal(csrfRes.status, 403);
  } finally {
    prisma.engagementConfig = origCfg;
    prisma.recognition = origRec;
    prisma.engagementBadge = origBadge;
    prisma.engagementReward = origRew;
    prisma.engagementSurvey = origSurv;
    prisma.engagementAnnouncement = origAnn;
    prisma.engagementEvent = origEv;
    prisma.engagementSuggestion = origSug;
    prisma.engagementActionPlan = origPlan;
    restore();
  }
});

test('Recognition blocks self-recognition, awards points via ledger, and reward redemption enforces balance', async () => {
  const txns = [];
  const db = {
    $transaction: async (fn) => fn(db),
    engagementConfig: {
      findUnique: async () => ({
        singletonKey: 'DEFAULT',
        selfRecognitionAllowed: false,
        dailyRecognitionLimit: 5,
        pointsEnabled: true,
        rewardsEnabled: true,
      }),
    },
    employee: {
      findUnique: async ({ where }) => ({ id: where.id, name: 'Colleague', status: 'Active', isDemo: false }),
    },
    recognition: {
      count: async () => 0,
      create: async ({ data }) => ({ id: 'rec-1', ...data }),
    },
    pointTransaction: {
      create: async ({ data }) => {
        txns.push(data);
        return data;
      },
      findMany: async () => txns,
    },
    engagementReward: {
      findUnique: async () => ({ id: REWARD_ID, name: 'Coffee Voucher', pointsRequired: 50, maxPerEmployee: 1, isActive: true, requiresApproval: true }),
    },
    rewardRedemption: { count: async () => 0, create: async ({ data }) => ({ id: 'red-1', ...data }) },
    auditLog: { create: async () => ({}) },
  };

  const selfRec = await submitRecognition(
    { actor: { id: EMP_ID, role: 'EMPLOYEE' }, body: { recipientId: EMP_ID, category: 'Teamwork', message: 'Self praise message' } },
    db
  );
  assert.equal(selfRec.status, 400);

  const okRec = await submitRecognition(
    { actor: { id: EMP_ID, role: 'EMPLOYEE', name: 'Sender' }, body: { recipientId: OTHER_EMP_ID, category: 'Teamwork', message: 'Thank you for helping with the release!' } },
    db,
    async () => {}
  );
  assert.equal(okRec.status, 201);
  assert.equal(txns[0].points, 10);

  const balance = await getEmployeePointsBalance(OTHER_EMP_ID, db);
  assert.equal(balance, 10);

  const insufficient = await redeemReward({ actor: { id: OTHER_EMP_ID, role: 'EMPLOYEE' }, rewardId: REWARD_ID }, db);
  assert.equal(insufficient.status, 400);
});

test('eNPS classification, formula (%Promoters - %Detractors), anonymous response isolation, and duplicate vote block', async () => {
  assert.equal(classifyEnpsScore(0), 'DETRACTOR');
  assert.equal(classifyEnpsScore(6), 'DETRACTOR');
  assert.equal(classifyEnpsScore(7), 'PASSIVE');
  assert.equal(classifyEnpsScore(8), 'PASSIVE');
  assert.equal(classifyEnpsScore(9), 'PROMOTER');
  assert.equal(classifyEnpsScore(10), 'PROMOTER');

  let storedResponse = null;
  let participated = false;
  const db = {
    $transaction: async (fn) => fn(db),
    engagementSurvey: {
      findUnique: async () => ({
        id: SURVEY_ID,
        title: 'Q4 eNPS',
        surveyKind: 'ENPS',
        status: 'ACTIVE',
        isAnonymous: true,
        minReportingThreshold: 5,
        startDateKey: '2026-01-01',
        endDateKey: '2099-12-31',
      }),
    },
    engagementSurveyParticipation: {
      create: async () => {
        if (participated) {
          const err = new Error('Unique constraint');
          err.code = 'P2002';
          throw err;
        }
        participated = true;
        return {};
      },
    },
    engagementSurveyResponse: {
      create: async ({ data }) => {
        storedResponse = data;
        return data;
      },
      findMany: async () => [
        { enpsCategory: 'PROMOTER', departmentSnapshot: 'Engineering' },
        { enpsCategory: 'PROMOTER', departmentSnapshot: 'Engineering' },
        { enpsCategory: 'PROMOTER', departmentSnapshot: 'Engineering' },
        { enpsCategory: 'PASSIVE', departmentSnapshot: 'Engineering' },
        { enpsCategory: 'DETRACTOR', departmentSnapshot: 'HR' },
      ],
    },
    auditLog: { create: async () => ({}) },
  };

  const subRes = await submitSurveyOrPollResponse(
    { surveyId: SURVEY_ID, employee: { id: EMP_ID, department: 'Engineering' }, body: { enpsScore: 9 } },
    db
  );
  assert.equal(subRes.status, 201);
  // Anonymous response must NEVER store respondentId
  assert.equal(storedResponse.respondentId, null);

  // Duplicate submission rejected
  const dupRes = await submitSurveyOrPollResponse(
    { surveyId: SURVEY_ID, employee: { id: EMP_ID, department: 'Engineering' }, body: { enpsScore: 9 } },
    db
  );
  assert.equal(dupRes.status, 409);

  // eNPS: 3/5 (60%) Promoters - 1/5 (20%) Detractors = +40; small groups (<5) omitted from department breakdown
  const analytics = await getSurveyResultsAnalytics({ surveyId: SURVEY_ID, viewer: { id: HR_ID, role: 'HR_ADMIN' } }, db);
  assert.equal(analytics.enpsSummary.enps, 40);
  assert.equal(analytics.departmentBreakdown.length, 0);
});

test('Anonymous suggestion strips identity; announcement ack duplicate blocked; event waitlist promotes on cancel', async () => {
  const db = {
    engagementSuggestion: {
      create: async ({ data }) => ({ id: 'sug-1', ...data }),
    },
    announcementAcknowledgement: {
      create: async () => {
        const err = new Error('Dup');
        err.code = 'P2002';
        throw err;
      },
    },
    engagementAnnouncement: {
      findUnique: async () => ({ id: ANN_ID, status: 'PUBLISHED' }),
    },
    engagementEvent: {
      findUnique: async () => ({
        id: EVENT_ID,
        title: 'Annual Townhall',
        status: 'PUBLISHED',
        eventDateKey: '2099-12-01',
        capacity: 1,
      }),
    },
    eventRegistration: {
      findUnique: async () => null,
      count: async () => 1,
      create: async ({ data }) => ({ id: 'reg-2', ...data }),
      update: async ({ data }) => data,
      findFirst: async () => ({ id: 'reg-2', employeeId: OTHER_EMP_ID }),
    },
    auditLog: { create: async () => ({}) },
  };

  const sugRes = await submitSuggestion(
    { actor: { id: EMP_ID, role: 'EMPLOYEE' }, body: { title: 'Better coffee', description: 'Install espresso machine in pantry.', isAnonymous: true } },
    db
  );
  assert.equal(sugRes.suggestion.submitterId, undefined);

  const dupAck = await acknowledgeAnnouncement({ announcementId: ANN_ID, employee: { id: EMP_ID } }, db);
  assert.equal(dupAck.status, 409);

  const waitRes = await registerForEvent({ eventId: EVENT_ID, employee: { id: OTHER_EMP_ID } }, db, async () => {});
  assert.equal(waitRes.registration.status, 'WAITLISTED');

  // Cancel primary registration promotes OTHER_EMP_ID
  db.eventRegistration.findUnique = async () => ({
    id: 'reg-1',
    employeeId: EMP_ID,
    status: 'REGISTERED',
    event: { title: 'Annual Townhall' },
  });
  const cancelRes = await cancelEventRegistration({ eventId: EVENT_ID, employee: { id: EMP_ID } }, db, async () => {});
  assert.equal(cancelRes.promotedEmployeeId, OTHER_EMP_ID);
});

test('Action plan owner update and CSV formula injection protection', async () => {
  const db = {
    engagementActionPlan: {
      findUnique: async () => ({ id: PLAN_ID, ownerId: MGR_ID, status: 'OPEN', version: 0 }),
      updateMany: async () => ({ count: 1 }),
    },
    engagementSuggestion: {
      findMany: async () => [
        { title: '=CMD("calc")', category: 'Culture', status: 'SUBMITTED', priority: 'HIGH', isAnonymous: true },
      ],
    },
    auditLog: { create: async () => ({}) },
  };

  const unauthPlan = await updateActionPlan(
    { planId: PLAN_ID, actor: { id: EMP_ID, role: 'EMPLOYEE' }, body: { status: 'COMPLETED' } },
    db
  );
  assert.equal(unauthPlan.status, 403);

  const csvRes = await generateEngagementReport(
    { actor: { id: HR_ID, role: 'HR_ADMIN' }, reportType: 'SUGGESTIONS_SUMMARY', format: 'csv' },
    db
  );
  assert.ok(csvRes.csv.includes("'=CMD"));
});
