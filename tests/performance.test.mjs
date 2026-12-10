import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  createPerformanceCycle,
  PerfConflictError,
  transitionPerformanceCycleStatus,
} from '../lib/performanceCycleService.js';
import {
  addGoalProgressUpdate,
  createPerformanceGoal,
  decidePerformanceGoal,
} from '../lib/performanceGoalService.js';
import {
  acknowledgeReview,
  calculateServerScore,
  createDevelopmentAction,
  finalizeReview,
  getReviewDetails,
  recordReviewDiscussion,
  reopenFinalizedReview,
  returnReviewForCorrection,
  sanitizeReviewForViewer,
  saveOrSubmitManagerEvaluation,
  saveOrSubmitSelfAssessment,
} from '../lib/performanceReviewService.js';
import { generatePerformanceReport } from '../lib/performanceReportService.js';
import { GET as adminCyclesGet, POST as adminCyclesPost } from '../app/api/admin/performance/cycles/route.js';
import { GET as adminReportsGet } from '../app/api/admin/performance/reports/route.js';
import { POST as goalsPost } from '../app/api/performance/goals/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const OTHER_EMP_ID = '507f1f77bcf86cd799439019';
const MGR_ID = '507f1f77bcf86cd799439012';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';
const IT_ID = '507f1f77bcf86cd799439015';
const SUPER_ID = '507f1f77bcf86cd799439016';
const SCALE_ID = '507f1f77bcf86cd799439021';
const TEMPLATE_ID = '507f1f77bcf86cd799439022';
const CYCLE_ID = '507f1f77bcf86cd799439023';
const CAT_ID = '507f1f77bcf86cd799439024';
const GOAL_ID = '507f1f77bcf86cd799439025';
const REVIEW_ID = '507f1f77bcf86cd799439026';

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

function stubPrismaSessionAuth() {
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
      [MGR_ID]: 'MANAGER',
      [HR_ID]: 'HR_ADMIN',
      [FIN_ID]: 'FINANCE_ADMIN',
      [IT_ID]: 'IT_ADMIN',
      [SUPER_ID]: 'SUPER_ADMIN',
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
      tokenVersion: 1,
      department: 'Engineering',
      designation: 'Engineer',
      managerId: MGR_ID,
    };
  };

  return () => {
    prisma.userSession.findUnique = origSessionFind;
    prisma.employee.findUnique = origEmpFind;
  };
}

const SAMPLE_SCALE = {
  id: SCALE_ID,
  name: '5-Point Scale',
  levelsJson: [
    { value: 1, label: 'Needs Improvement' },
    { value: 2, label: 'Developing' },
    { value: 3, label: 'Meets Expectations' },
    { value: 4, label: 'Exceeds Expectations' },
    { value: 5, label: 'Outstanding' },
  ],
};

const SAMPLE_TEMPLATE = {
  id: TEMPLATE_ID,
  name: 'Standard Appraisal',
  ratingScaleId: SCALE_ID,
  ratingScale: SAMPLE_SCALE,
  requireGoalWeights: true,
  targetTotalWeight: 100,
  useNumericScore: true,
  requireSelfAssessment: true,
  requireDiscussion: true,
  requireHrSignoff: false,
  allowEmployeeGoalCreate: true,
  allowEmployeeDisagree: true,
  competencyIds: [],
};

const SAMPLE_CYCLE = {
  id: CYCLE_ID,
  name: 'Q4 2026 Performance Cycle',
  cycleType: 'QUARTERLY',
  status: 'ACTIVE',
  periodStartKey: '2026-10-01',
  periodEndKey: '2026-12-31',
  goalStartKey: '2026-10-01',
  goalDeadlineKey: '2026-10-31',
  selfAssessmentStartKey: '2026-12-01',
  selfAssessmentDeadlineKey: '2026-12-15',
  managerReviewStartKey: '2026-12-10',
  managerReviewDeadlineKey: '2026-12-25',
  templateId: TEMPLATE_ID,
  templateSnapshot: SAMPLE_TEMPLATE,
  ratingScaleSnapshot: { id: SCALE_ID, name: SAMPLE_SCALE.name, levels: SAMPLE_SCALE.levelsJson },
  competenciesSnapshot: [{ id: 'comp-1', code: 'OWN', name: 'Ownership' }],
};

test('RBAC: FINANCE_ADMIN, IT_ADMIN, EMPLOYEE, MANAGER denied from admin performance APIs; HR_ADMIN & SUPER_ADMIN allowed', async () => {
  const restore = stubPrismaSessionAuth();
  const origCycleModel = prisma.performanceCycle;
  prisma.performanceCycle = { findMany: async () => [SAMPLE_CYCLE] };

  try {
    for (const [uid, role] of [
      [FIN_ID, 'FINANCE_ADMIN'],
      [IT_ID, 'IT_ADMIN'],
      [EMP_ID, 'EMPLOYEE'],
      [MGR_ID, 'MANAGER'],
    ]) {
      const res = await adminCyclesGet(makeAuthReq('http://localhost:3100/api/admin/performance/cycles', { userId: uid, role }));
      assert.equal(res.status, 403, `Expected 403 for ${role}`);

      const repRes = await adminReportsGet(makeAuthReq('http://localhost:3100/api/admin/performance/reports', { userId: uid, role }));
      assert.equal(repRes.status, 403, `Expected 403 on reports for ${role}`);
    }

    for (const [uid, role] of [
      [HR_ID, 'HR_ADMIN'],
      [SUPER_ID, 'SUPER_ADMIN'],
    ]) {
      const res = await adminCyclesGet(makeAuthReq('http://localhost:3100/api/admin/performance/cycles', { userId: uid, role }));
      assert.equal(res.status, 200, `Expected 200 for ${role}`);
    }

    // CSRF rejection on cross-origin mutation
    const csrfRes = await goalsPost(
      makeAuthReq('http://localhost:3100/api/performance/goals', {
        method: 'POST',
        userId: EMP_ID,
        role: 'EMPLOYEE',
        origin: 'https://evil.example',
        body: { title: 'Test' },
      })
    );
    assert.equal(csrfRes.status, 403);
  } finally {
    prisma.performanceCycle = origCycleModel;
    restore();
  }
});

test('Cycle creation rejects overlapping non-allowOverlap cycles and launch creates config snapshots & reviews', async () => {
  const db = {
    $transaction: async (fn) => fn(db),
    performanceReviewTemplate: {
      findUnique: async () => ({ id: TEMPLATE_ID, isActive: true, ratingScale: SAMPLE_SCALE, competencyIds: [] }),
    },
    performanceCycle: {
      findFirst: async ({ where }) => (where?.name ? null : { id: 'existing-cycle', name: 'Existing Cycle' }),
      findUnique: async () => ({
        ...SAMPLE_CYCLE,
        status: 'DRAFT',
        applicableDepartments: [],
        applicableLocations: [],
        template: { ...SAMPLE_TEMPLATE, ratingScale: SAMPLE_SCALE },
      }),
      updateMany: async () => ({ count: 1 }),
    },
    performanceCompetency: { findMany: async () => [] },
    employee: {
      findMany: async () => [
        { id: EMP_ID, fullName: 'Emp One', department: 'Engineering', location: 'Hyd', managerId: MGR_ID },
      ],
    },
    performanceCycleParticipant: {
      findMany: async () => [],
      createMany: async () => ({ count: 1 }),
      upsert: async () => ({}),
    },
    performanceReview: {
      findMany: async () => [],
      createMany: async () => ({ count: 1 }),
      upsert: async () => ({}),
    },
    auditLog: { create: async () => ({}) },
  };

  const overlapRes = await createPerformanceCycle(
    {
      actorId: HR_ID,
      body: {
        name: 'Overlap Cycle',
        templateId: TEMPLATE_ID,
        periodStartKey: '2026-10-01',
        periodEndKey: '2026-12-31',
        goalStartKey: '2026-10-01',
        goalDeadlineKey: '2026-10-31',
        selfAssessmentStartKey: '2026-12-01',
        selfAssessmentDeadlineKey: '2026-12-15',
        managerReviewStartKey: '2026-12-10',
        managerReviewDeadlineKey: '2026-12-25',
        allowOverlap: false,
      },
    },
    db
  );
  assert.equal(overlapRes.status, 409);

  // Launch cycle
  let notified = 0;
  const launchRes = await transitionPerformanceCycleStatus(
    { cycleId: CYCLE_ID, actorId: HR_ID, nextStatus: 'ACTIVE' },
    db,
    async () => {
      notified += 1;
    }
  );
  assert.equal(launchRes.status, 200);
  assert.equal(notified, 1);
});

test('Goals: weight validation, self-approval block, manager approval, and progress history', async () => {
  const createdGoals = [];
  const progressLogs = [];
  const db = {
    $transaction: async (fn) => fn(db),
    performanceCycle: { findUnique: async () => SAMPLE_CYCLE },
    employee: { findUnique: async () => ({ id: EMP_ID, name: 'Emp One', managerId: MGR_ID, status: 'Active' }) },
    performanceCycleParticipant: { findUnique: async () => ({ status: 'INCLUDED', reviewerId: MGR_ID }) },
    performanceGoalCategory: { findUnique: async () => ({ id: CAT_ID, isActive: true }) },
    performanceGoal: {
      findMany: async () => [{ id: 'g-prev', weightPercent: 80, status: 'APPROVED' }],
      create: async ({ data }) => {
        const g = { id: GOAL_ID, ...data };
        createdGoals.push(g);
        return g;
      },
      findUnique: async () => ({
        id: GOAL_ID,
        cycleId: CYCLE_ID,
        employeeId: EMP_ID,
        reviewerId: MGR_ID,
        status: 'SUBMITTED',
        version: 0,
        title: 'Ship Stage 7',
        cycle: SAMPLE_CYCLE,
        employee: { id: EMP_ID, managerId: MGR_ID },
      }),
      updateMany: async () => ({ count: 1 }),
    },
    performanceGoalProgress: {
      create: async ({ data }) => {
        const log = { id: 'prog-1', ...data };
        progressLogs.push(log);
        return log;
      },
    },
    auditLog: { create: async () => ({}) },
  };

  // Weight exceeds 100 (80 + 30 = 110)
  const overWeight = await createPerformanceGoal(
    {
      actor: { id: EMP_ID, role: 'EMPLOYEE' },
      body: {
        cycleId: CYCLE_ID,
        categoryId: CAT_ID,
        title: 'Ship Stage 7',
        description: 'Deliver full module',
        startDateKey: '2026-10-01',
        dueDateKey: '2026-12-15',
        weightPercent: 30,
      },
      submit: true,
    },
    db
  );
  assert.equal(overWeight.status, 400);

  // Valid weight 20
  const okGoal = await createPerformanceGoal(
    {
      actor: { id: EMP_ID, role: 'EMPLOYEE' },
      body: {
        cycleId: CYCLE_ID,
        categoryId: CAT_ID,
        title: 'Ship Stage 7',
        description: 'Deliver full module',
        startDateKey: '2026-10-01',
        dueDateKey: '2026-12-15',
        weightPercent: 20,
      },
      submit: true,
    },
    db,
    async () => {}
  );
  assert.equal(okGoal.goal.status, 'SUBMITTED');

  // Self-approval blocked
  const selfApprove = await decidePerformanceGoal(
    { goalId: GOAL_ID, actor: { id: EMP_ID, role: 'EMPLOYEE' }, decision: 'APPROVE' },
    db
  );
  assert.equal(selfApprove.status, 403);

  // Manager approves
  const mgrApprove = await decidePerformanceGoal(
    { goalId: GOAL_ID, actor: { id: MGR_ID, role: 'MANAGER' }, decision: 'APPROVE', comment: 'Approved' },
    db,
    async () => {}
  );
  assert.ok(mgrApprove.goal);

  // Progress update on approved goal
  db.performanceGoal.findUnique = async () => ({
    id: GOAL_ID,
    employeeId: EMP_ID,
    reviewerId: MGR_ID,
    status: 'APPROVED',
    version: 1,
    progressPercent: 0,
  });
  const progRes = await addGoalProgressUpdate(
    {
      goalId: GOAL_ID,
      actor: { id: EMP_ID, role: 'EMPLOYEE' },
      body: { progressPercent: 60, progressNote: 'Backend and APIs done' },
    },
    db
  );
  assert.equal(progressLogs.length, 1);
  assert.equal(progressLogs[0].progressPercent, 60);
  assert.ok(progRes.goal);
});

test('Server-side score calculation ignores browser values and handles weighted goals + competencies', () => {
  const scoreRes = calculateServerScore({
    cycle: SAMPLE_CYCLE,
    goals: [
      { id: 'g1', weightPercent: 60 },
      { id: 'g2', weightPercent: 40 },
    ],
    goalEvaluations: [
      { goalId: 'g1', rating: 5 },
      { goalId: 'g2', rating: 3 },
    ],
    competencyEvaluations: [{ competencyId: 'comp-1', rating: 4 }],
  });
  // Weighted goals = (5*60 + 3*40)/100 = 4.2; Comp = 4.0; Avg = 4.10 -> Rating 4 (Exceeds Expectations)
  assert.equal(scoreRes.calculatedScore, 4.1);
  assert.equal(scoreRes.overallRatingValue, 4);
  assert.equal(scoreRes.overallRatingLabel, 'Exceeds Expectations');
});

test('Privacy projection strips hrRestrictedNotes from Employee & Manager and hides unreleased manager evals from Employee', () => {
  const rawReview = {
    id: REVIEW_ID,
    employeeId: EMP_ID,
    reviewerId: MGR_ID,
    status: 'MANAGER_EVALUATION_SUBMITTED',
    managerOverallComment: 'Strong delivery',
    calculatedScore: 4.5,
    overallRatingValue: 5,
    hrRestrictedNotes: 'Confidential HR calibration note',
  };

  const empView = sanitizeReviewForViewer(rawReview, { id: EMP_ID, role: 'EMPLOYEE' });
  assert.equal(empView.hrRestrictedNotes, undefined);
  assert.equal(empView.managerOverallComment, undefined);
  assert.equal(empView.calculatedScore, undefined);

  const mgrView = sanitizeReviewForViewer(rawReview, { id: MGR_ID, role: 'MANAGER' });
  assert.equal(mgrView.hrRestrictedNotes, undefined);
  assert.equal(mgrView.managerOverallComment, 'Strong delivery');

  const hrView = sanitizeReviewForViewer(rawReview, { id: HR_ID, role: 'HR_ADMIN' });
  assert.equal(hrView.hrRestrictedNotes, 'Confidential HR calibration note');
});

test('Review lifecycle: self-eval block, finalization immutability, acknowledgement, HR reopen, and optimistic concurrency', async () => {
  let state = {
    id: REVIEW_ID,
    cycleId: CYCLE_ID,
    employeeId: EMP_ID,
    reviewerId: MGR_ID,
    status: 'SELF_ASSESSMENT_SUBMITTED',
    isImmutable: false,
    currentVersionNumber: 1,
    version: 0,
    cycle: SAMPLE_CYCLE,
    employee: { id: EMP_ID, fullName: 'Emp One', managerId: MGR_ID },
  };
  const versions = [];

  const db = {
    performanceReview: {
      findUnique: async () => ({ ...state }),
      updateMany: async ({ where, data }) => {
        if (where.version !== undefined && where.version !== state.version) return { count: 0 };
        state = {
          ...state,
          ...data,
          version: state.version + 1,
          currentVersionNumber:
            data.currentVersionNumber?.increment ? state.currentVersionNumber + 1 : state.currentVersionNumber,
        };
        return { count: 1 };
      },
    },
    performanceGoal: { findMany: async () => [{ id: GOAL_ID, weightPercent: 100 }] },
    performanceReviewVersion: {
      create: async ({ data }) => {
        versions.push(data);
        return data;
      },
    },
    auditLog: { create: async () => ({}) },
  };

  // Self-evaluation as manager blocked
  const selfEvalBlock = await saveOrSubmitManagerEvaluation(
    {
      reviewId: REVIEW_ID,
      actor: { id: EMP_ID, role: 'MANAGER' },
      body: { strengths: 'x', overallComment: 'y', goalEvaluations: [{ goalId: GOAL_ID, rating: 4 }] },
      submit: true,
    },
    db
  );
  assert.equal(selfEvalBlock.status, 403);

  // Manager submits evaluation
  const mgrEvalRes = await saveOrSubmitManagerEvaluation(
    {
      reviewId: REVIEW_ID,
      actor: { id: MGR_ID, role: 'MANAGER' },
      body: { strengths: 'Great execution', overallComment: 'Well done', goalEvaluations: [{ goalId: GOAL_ID, rating: 4 }] },
      submit: true,
    },
    db,
    async () => {}
  );
  assert.equal(mgrEvalRes.review.status, 'MANAGER_EVALUATION_SUBMITTED');
  assert.equal(mgrEvalRes.review.calculatedScore, 4);

  // Complete discussion
  const discRes = await recordReviewDiscussion(
    { reviewId: REVIEW_ID, actor: { id: MGR_ID, role: 'MANAGER' }, body: { meetingNotes: 'Aligned on goals' }, complete: true },
    db,
    async () => {}
  );
  assert.equal(discRes.review.status, 'DISCUSSION_COMPLETED');

  // Finalize
  const finRes = await finalizeReview({ reviewId: REVIEW_ID, actor: { id: MGR_ID, role: 'MANAGER' } }, db, async () => {});
  assert.equal(finRes.review.status, 'FINALIZED');
  assert.equal(finRes.review.isImmutable, true);
  assert.equal(versions.length, 1);
  assert.equal(versions[0].action, 'FINALIZED');

  // Immutability blocks manager edit
  const blockedEdit = await saveOrSubmitManagerEvaluation(
    {
      reviewId: REVIEW_ID,
      actor: { id: MGR_ID, role: 'MANAGER' },
      body: { strengths: 'Tamper' },
      submit: false,
    },
    db
  );
  assert.equal(blockedEdit.status, 409);

  // Employee acknowledges
  const ackRes = await acknowledgeReview(
    { reviewId: REVIEW_ID, actor: { id: EMP_ID, role: 'EMPLOYEE' }, status: 'ACKNOWLEDGED', comment: 'Agreed' },
    db,
    async () => {}
  );
  assert.equal(ackRes.review.status, 'ACKNOWLEDGED');

  // Manager cannot reopen finalized review
  const mgrReopen = await reopenFinalizedReview(
    { reviewId: REVIEW_ID, actor: { id: MGR_ID, role: 'MANAGER' }, reason: 'Need adjustment for score' },
    db
  );
  assert.equal(mgrReopen.status, 403);

  // HR reopens with audit reason & version snapshot
  const hrReopen = await reopenFinalizedReview(
    { reviewId: REVIEW_ID, actor: { id: HR_ID, role: 'HR_ADMIN' }, reason: 'Calibration correction approved by HR' },
    db,
    async () => {}
  );
  assert.equal(hrReopen.review.status, 'MANAGER_EVALUATION_DRAFT');
  assert.equal(hrReopen.review.isImmutable, false);
  assert.equal(versions.length, 2);
  assert.equal(versions[1].action, 'REOPENED');

  // Optimistic concurrency conflict
  const staleDb = {
    ...db,
    performanceReview: {
      ...db.performanceReview,
      updateMany: async () => ({ count: 0 }),
    },
  };
  await assert.rejects(
    () =>
      saveOrSubmitSelfAssessment(
        {
          reviewId: REVIEW_ID,
          actor: { id: EMP_ID, role: 'EMPLOYEE' },
          body: { keyAchievements: 'Updated' },
          submit: false,
        },
        {
          ...staleDb,
          performanceReview: {
            ...staleDb.performanceReview,
            findUnique: async () => ({ ...state, status: 'SELF_ASSESSMENT_DRAFT', isImmutable: false }),
          },
        }
      ),
    PerfConflictError
  );
});

test('Reports & CSV export enforce HR/Super Admin access, neutralize formulas, and exclude hrRestrictedNotes', async () => {
  const db = {
    performanceReview: {
      findMany: async () => [
        {
          status: 'FINALIZED',
          overallRatingLabel: 'Exceeds Expectations',
          calculatedScore: 4.2,
          hrRestrictedNotes: 'SECRET_HR_NOTE',
          employee: { employeeId: 'E001', name: '=CMD("calc")', department: 'Engineering' },
          cycle: { name: 'Q4 2026', selfAssessmentDeadlineKey: '2099-12-31', managerReviewDeadlineKey: '2099-12-31' },
        },
      ],
    },
  };

  const denied = await generatePerformanceReport({ actor: { id: FIN_ID, role: 'FINANCE_ADMIN' } }, db);
  assert.equal(denied.status, 403);

  const csvRes = await generatePerformanceReport(
    { actor: { id: HR_ID, role: 'HR_ADMIN' }, reportType: 'CYCLE_COMPLETION', format: 'csv' },
    db
  );
  assert.ok(csvRes.csv.includes("'=CMD"));
  assert.ok(!csvRes.csv.includes('SECRET_HR_NOTE'));
});

test('Cross-employee isolation, manager authority mismatch, and DEMO_VIEWER denial', async () => {
  const db = {
    performanceReview: {
      findUnique: async () => ({
        id: REVIEW_ID,
        cycleId: CYCLE_ID,
        employeeId: EMP_ID,
        reviewerId: MGR_ID,
        status: 'SELF_ASSESSMENT_DRAFT',
        isImmutable: false,
        version: 0,
        cycle: SAMPLE_CYCLE,
        employee: { id: EMP_ID, name: 'Emp One', managerId: MGR_ID },
      }),
    },
    performanceGoal: { findMany: async () => [] },
    employee: { findUnique: async () => ({ managerId: MGR_ID }) },
  };

  const crossRead = await getReviewDetails({ reviewId: REVIEW_ID, viewer: { id: OTHER_EMP_ID, role: 'EMPLOYEE' } }, db);
  assert.equal(crossRead.status, 403);

  const crossSelf = await saveOrSubmitSelfAssessment(
    { reviewId: REVIEW_ID, actor: { id: OTHER_EMP_ID, role: 'EMPLOYEE' }, body: { keyAchievements: 'Steal' }, submit: false },
    db
  );
  assert.equal(crossSelf.status, 403);

  const wrongMgrEval = await saveOrSubmitManagerEvaluation(
    {
      reviewId: REVIEW_ID,
      actor: { id: OTHER_EMP_ID, role: 'MANAGER' },
      body: { strengths: 'x', overallComment: 'y' },
      submit: false,
    },
    db
  );
  assert.equal(wrongMgrEval.status, 403);

  const crossDev = await createDevelopmentAction(
    {
      actor: { id: OTHER_EMP_ID, role: 'MANAGER' },
      body: { employeeId: EMP_ID, objective: 'Obj', actionDescription: 'Action', targetDateKey: '2026-12-31' },
    },
    db
  );
  assert.equal(crossDev.status, 403);

  const restore = stubPrismaSessionAuth();
  try {
    const demoAdminRes = await adminCyclesGet(
      makeAuthReq('http://localhost:3100/api/admin/performance/cycles', { userId: EMP_ID, role: 'DEMO_VIEWER' })
    );
    assert.equal(demoAdminRes.status, 403);
  } finally {
    restore();
  }
});

test('Invalid cycle transition rejected and goal CANCEL workflow enforced', async () => {
  const db = {
    $transaction: async (fn) => fn(db),
    performanceCycle: {
      findUnique: async () => ({ ...SAMPLE_CYCLE, status: 'DRAFT', version: 0 }),
    },
    performanceGoal: {
      findUnique: async () => ({
        id: GOAL_ID,
        employeeId: EMP_ID,
        status: 'DRAFT',
        version: 0,
        cycle: SAMPLE_CYCLE,
        employee: { id: EMP_ID, managerId: MGR_ID },
      }),
      updateMany: async () => ({ count: 1 }),
    },
    auditLog: { create: async () => ({}) },
  };

  const badTransition = await transitionPerformanceCycleStatus(
    { cycleId: CYCLE_ID, actorId: HR_ID, nextStatus: 'COMPLETED' },
    db
  );
  assert.equal(badTransition.status, 409);

  const cancelDraft = await decidePerformanceGoal(
    { goalId: GOAL_ID, actor: { id: EMP_ID, role: 'EMPLOYEE' }, decision: 'CANCEL', comment: 'No longer applicable' },
    db
  );
  assert.equal(cancelDraft.status, 200);

  db.performanceGoal.findUnique = async () => ({
    id: GOAL_ID,
    employeeId: EMP_ID,
    status: 'APPROVED',
    version: 1,
    cycle: SAMPLE_CYCLE,
    employee: { id: EMP_ID, managerId: MGR_ID },
  });
  const cancelApproved = await decidePerformanceGoal(
    { goalId: GOAL_ID, actor: { id: EMP_ID, role: 'EMPLOYEE' }, decision: 'CANCEL' },
    db
  );
  assert.equal(cancelApproved.status, 409);
});

test('Qualitative-only template allows manager submission without numeric rating; return & resubmit + disagree validation', async () => {
  const qualCycle = {
    ...SAMPLE_CYCLE,
    templateSnapshot: { ...SAMPLE_TEMPLATE, useNumericScore: false, allowEmployeeDisagree: true },
  };
  let state = {
    id: REVIEW_ID,
    cycleId: CYCLE_ID,
    employeeId: EMP_ID,
    reviewerId: MGR_ID,
    status: 'SELF_ASSESSMENT_SUBMITTED',
    isImmutable: false,
    version: 0,
    cycle: qualCycle,
    employee: { id: EMP_ID, name: 'Emp One', managerId: MGR_ID },
  };
  const db = {
    performanceReview: {
      findUnique: async () => ({ ...state }),
      updateMany: async ({ where, data }) => {
        if (where.version !== undefined && where.version !== state.version) return { count: 0 };
        state = { ...state, ...data, version: state.version + 1 };
        return { count: 1 };
      },
    },
    performanceGoal: { findMany: async () => [] },
    auditLog: { create: async () => ({}) },
  };

  // Return for correction
  const retRes = await returnReviewForCorrection(
    { reviewId: REVIEW_ID, actor: { id: MGR_ID, role: 'MANAGER' }, reason: 'Add metrics for Q4 goal' },
    db,
    async () => {}
  );
  assert.equal(retRes.review.status, 'RETURNED_FOR_CORRECTION');

  // Employee resubmits
  const resubRes = await saveOrSubmitSelfAssessment(
    {
      reviewId: REVIEW_ID,
      actor: { id: EMP_ID, role: 'EMPLOYEE' },
      body: { keyAchievements: 'Delivered all Q4 metrics', overallComment: 'Updated with metrics' },
      submit: true,
    },
    db,
    async () => {}
  );
  assert.equal(resubRes.review.status, 'SELF_ASSESSMENT_SUBMITTED');

  // Qualitative-only manager evaluation without numeric ratings
  const qualEval = await saveOrSubmitManagerEvaluation(
    {
      reviewId: REVIEW_ID,
      actor: { id: MGR_ID, role: 'MANAGER' },
      body: { strengths: 'Consistent ownership', overallComment: 'Strong qualitative feedback' },
      submit: true,
    },
    db,
    async () => {}
  );
  assert.equal(qualEval.review.status, 'MANAGER_EVALUATION_SUBMITTED');
  assert.equal(qualEval.review.calculatedScore, null);

  // Disagreement without comment rejected
  state.status = 'FINALIZED';
  const badDisagree = await acknowledgeReview(
    { reviewId: REVIEW_ID, actor: { id: EMP_ID, role: 'EMPLOYEE' }, status: 'DISAGREED', comment: '' },
    db
  );
  assert.equal(badDisagree.status, 400);
});
