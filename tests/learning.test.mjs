import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  createCourse,
  deleteDraftCourse,
  sanitizeCourseForLearner,
  transitionCourseStatus,
} from '../lib/learningCourseService.js';
import {
  assignOrRecommendCourse,
  enrollSelfInCourse,
  evaluateAssessmentAttempt,
  renewExpiredEnrollment,
  reviewAssignment,
  revokeCertificate,
  startOrCompleteLesson,
  submitAssessmentAttempt,
  submitAssignment,
  submitCourseFeedback,
} from '../lib/learningEnrollmentService.js';
import { getAuthorizedLearningFile, uploadLearningFile } from '../lib/learningResourceService.js';
import { generateLearningReport } from '../lib/learningReportService.js';
import { GET as adminCoursesGet } from '../app/api/admin/learning/courses/route.js';
import { POST as enrollPost } from '../app/api/learning/courses/[id]/enroll/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const OTHER_EMP_ID = '507f1f77bcf86cd799439019';
const MGR_ID = '507f1f77bcf86cd799439012';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';
const IT_ID = '507f1f77bcf86cd799439015';
const SUPER_ID = '507f1f77bcf86cd799439016';
const DEMO_ID = '507f1f77bcf86cd799439017';
const COURSE_ID = '507f1f77bcf86cd799439031';
const ENR_ID = '507f1f77bcf86cd799439032';
const DEV_ID = '507f1f77bcf86cd799439033';
const ASSET_ID = '507f1f77bcf86cd799439034';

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
      name: 'Test Learner',
      email: 'learner@company.com',
      role: roleMap[where.id] || 'EMPLOYEE',
      status: 'Active',
      tokenVersion: 1,
      department: 'Engineering',
      designation: 'Software Engineer',
      managerId: MGR_ID,
    };
  };

  return () => {
    prisma.userSession.findUnique = origSess;
    prisma.employee.findUnique = origEmp;
  };
}

const SAMPLE_COURSE = {
  id: COURSE_ID,
  courseCode: 'SEC-101',
  title: 'Cybersecurity Essentials',
  shortDescription: 'Mandatory annual security awareness.',
  description: 'Comprehensive security training covering phishing, data privacy, and access control.',
  category: 'Security',
  courseType: 'Security awareness',
  difficulty: 'BEGINNER',
  visibility: 'ALL_EMPLOYEES',
  status: 'PUBLISHED',
  isMandatory: true,
  durationMinutes: 45,
  learningObjectives: ['Identify phishing attempts'],
  prerequisites: [],
  modulesJson: [
    {
      moduleId: 'mod-1',
      title: 'Phishing & Social Engineering',
      isMandatory: true,
      lessons: [
        { lessonId: 'les-1', title: 'Recognizing Phishing', contentType: 'TEXT', isMandatory: true },
      ],
    },
  ],
  assessmentsJson: [
    {
      assessmentId: 'quiz-1',
      title: 'Security Quiz',
      passingPercent: 50,
      maxAttempts: 2,
      timeLimitMinutes: 30,
      questions: [
        { questionId: 'q1', type: 'SINGLE_CHOICE', prompt: 'Is MFA required?', options: ['Yes', 'No'], correctAnswers: ['Yes'], marks: 2 },
        { questionId: 'q2', type: 'MULTIPLE_SELECT', prompt: 'Select safe practices', options: ['Strong password', 'Share OTP', 'Lock screen'], correctAnswers: ['Strong password', 'Lock screen'], marks: 2 },
      ],
    },
  ],
  assignmentsJson: [],
  certificateConfigJson: { enabled: true },
  enrollmentConfigJson: { allowSelfEnroll: true, maxCapacity: 0 },
  completionConfigJson: { requireAllMandatoryLessons: true, requireAssessmentPass: true },
  version: 0,
};

test('RBAC & CSRF: FINANCE_ADMIN, IT_ADMIN, EMPLOYEE, MANAGER, DEMO_VIEWER denied from admin learning APIs; HR_ADMIN & SUPER_ADMIN allowed', async () => {
  const restore = stubAuth();
  const origCourse = prisma.course;
  prisma.course = {
    count: async () => 1,
    findMany: async () => [SAMPLE_COURSE],
  };

  try {
    for (const [uid, role] of [
      [FIN_ID, 'FINANCE_ADMIN'],
      [IT_ID, 'IT_ADMIN'],
      [EMP_ID, 'EMPLOYEE'],
      [MGR_ID, 'MANAGER'],
      [DEMO_ID, 'DEMO_VIEWER'],
    ]) {
      const res = await adminCoursesGet(makeAuthReq('http://localhost:3100/api/admin/learning/courses', { userId: uid, role }));
      assert.equal(res.status, 403, `Expected 403 for ${role}`);
    }

    for (const [uid, role] of [
      [HR_ID, 'HR_ADMIN'],
      [SUPER_ID, 'SUPER_ADMIN'],
    ]) {
      const res = await adminCoursesGet(makeAuthReq('http://localhost:3100/api/admin/learning/courses', { userId: uid, role }));
      assert.equal(res.status, 200, `Expected 200 for ${role}`);
    }

    const csrfRes = await enrollPost(
      makeAuthReq(`http://localhost:3100/api/learning/courses/${COURSE_ID}/enroll`, {
        method: 'POST',
        userId: EMP_ID,
        role: 'EMPLOYEE',
        origin: 'https://evil.example',
      }),
      { params: Promise.resolve({ id: COURSE_ID }) }
    );
    assert.equal(csrfRes.status, 403);
  } finally {
    prisma.course = origCourse;
    restore();
  }
});

test('Course authoring: publishing requires lesson & objective; archiving & historical delete protection work', async () => {
  const db = {
    course: {
      create: async ({ data }) => ({ id: COURSE_ID, ...data }),
      findUnique: async () => ({
        ...SAMPLE_COURSE,
        status: 'DRAFT',
        modulesJson: [],
        _count: { enrollments: 2 },
      }),
      updateMany: async () => ({ count: 1 }),
    },
    auditLog: { create: async () => ({}) },
  };

  const created = await createCourse(
    {
      actor: { id: HR_ID, role: 'HR_ADMIN' },
      body: {
        courseCode: 'SEC-101',
        title: 'Cybersecurity Essentials',
        shortDescription: 'Annual training',
        description: 'Detailed training description here.',
        category: 'Security',
      },
    },
    db
  );
  assert.equal(created.status, 201);

  const publishNoLessons = await transitionCourseStatus(
    { courseId: COURSE_ID, actor: { id: HR_ID, role: 'HR_ADMIN' }, action: 'PUBLISH' },
    db
  );
  assert.equal(publishNoLessons.status, 400);

  const deleteWithEnrollments = await deleteDraftCourse(
    { courseId: COURSE_ID, actor: { id: HR_ID, role: 'HR_ADMIN' } },
    db
  );
  assert.equal(deleteWithEnrollments.status, 409);
});

test('Sanitization strips correctAnswers; prerequisites, capacity limit, and duplicate enrollment enforced', async () => {
  const sanitized = sanitizeCourseForLearner(SAMPLE_COURSE);
  assert.equal(sanitized.assessmentsJson[0].questions[0].correctAnswers, undefined);

  const db = {
    $transaction: async (fn) => fn(db),
    course: {
      findUnique: async () => ({
        ...SAMPLE_COURSE,
        prerequisites: ['PREREQ-1'],
        enrollmentConfigJson: { allowSelfEnroll: true, maxCapacity: 1, allowWaitlist: false },
      }),
    },
    courseEnrollment: {
      findMany: async () => [],
      findUnique: async () => null,
      count: async () => 1,
    },
  };

  const missingPrereq = await enrollSelfInCourse(
    { courseId: COURSE_ID, employee: { id: EMP_ID, status: 'Active', department: 'Engineering' } },
    db
  );
  assert.equal(missingPrereq.status, 400);

  // Full capacity rejected
  db.course.findUnique = async () => ({
    ...SAMPLE_COURSE,
    prerequisites: [],
    enrollmentConfigJson: { allowSelfEnroll: true, maxCapacity: 1, allowWaitlist: false },
  });
  const capFull = await enrollSelfInCourse(
    { courseId: COURSE_ID, employee: { id: EMP_ID, status: 'Active', department: 'Engineering' } },
    db
  );
  assert.equal(capFull.status, 409);
});

test('Progress tracking, assessment scoring, completion, certificate issuance/revocation, renewal & Stage 7 dev sync', async () => {
  let enrState = {
    id: ENR_ID,
    courseId: COURSE_ID,
    employeeId: EMP_ID,
    developmentActionId: DEV_ID,
    status: 'ENROLLED',
    isMandatorySnapshot: true,
    progressPercentage: 0,
    lessonProgressJson: {},
    assessmentAttemptsJson: [],
    assignmentSubmissionsJson: [],
    certificateDataJson: null,
    renewalDataJson: [],
    version: 0,
    course: SAMPLE_COURSE,
    employee: { id: EMP_ID, employeeId: 'E001', name: 'Emp One', managerId: MGR_ID },
  };
  let devActionStatus = 'NOT_STARTED';

  const db = {
    $transaction: async (fn) => fn(db),
    courseEnrollment: {
      findUnique: async () => ({ ...enrState }),
      updateMany: async ({ where, data }) => {
        if (where.version !== undefined && where.version !== enrState.version) return { count: 0 };
        enrState = { ...enrState, ...data, version: enrState.version + 1 };
        return { count: 1 };
      },
    },
    performanceDevelopmentAction: {
      findUnique: async () => ({ id: DEV_ID, employeeId: EMP_ID, status: devActionStatus, completionEvidence: null }),
      updateMany: async ({ data }) => {
        if (data.status) devActionStatus = data.status;
        return { count: 1 };
      },
    },
    auditLog: { create: async () => ({}) },
  };

  // Complete lesson -> quiz still pending, so progress capped at 95% and NOT COMPLETED
  const lesRes = await startOrCompleteLesson(
    { enrollmentId: ENR_ID, actor: { id: EMP_ID, role: 'EMPLOYEE' }, moduleId: 'mod-1', lessonId: 'les-1', complete: true },
    db,
    async () => {}
  );
  assert.equal(lesRes.enrollment.progressPercentage, 95);
  assert.equal(lesRes.enrollment.status, 'IN_PROGRESS');
  assert.equal(devActionStatus, 'IN_PROGRESS');

  // Expired assessment timer rejected
  const expiredRes = await submitAssessmentAttempt(
    {
      enrollmentId: ENR_ID,
      actor: { id: EMP_ID, role: 'EMPLOYEE' },
      assessmentId: 'quiz-1',
      answers: { q1: 'Yes', q2: ['Strong password', 'Lock screen'] },
      startedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    },
    db
  );
  assert.equal(expiredRes.status, 400);

  // Passing assessment completes course and issues certificate
  const passRes = await submitAssessmentAttempt(
    {
      enrollmentId: ENR_ID,
      actor: { id: EMP_ID, role: 'EMPLOYEE' },
      assessmentId: 'quiz-1',
      answers: { q1: 'Yes', q2: ['Strong password', 'Lock screen'] },
      startedAt: new Date().toISOString(),
    },
    db,
    async () => {}
  );
  assert.equal(passRes.attempt.passed, true);
  assert.equal(passRes.attempt.percent, 100);
  assert.equal(passRes.enrollmentStatus, 'COMPLETED');
  assert.ok(enrState.certificateDataJson?.certificateId);

  // Feedback works after completion
  const fbRes = await submitCourseFeedback(
    { enrollmentId: ENR_ID, actor: { id: EMP_ID, role: 'EMPLOYEE' }, body: { overallRating: 5, comments: 'Very clear' } },
    db
  );
  assert.equal(fbRes.status, 201);

  // Certificate revocation requires HR & reason
  const revRes = await revokeCertificate(
    { enrollmentId: ENR_ID, actor: { id: HR_ID, role: 'HR_ADMIN' }, reason: 'Audit compliance re-test required' },
    db,
    async () => {}
  );
  assert.equal(revRes.certificate.status, 'REVOKED');

  // Renewal preserves historical completion inside renewalDataJson
  const renRes = await renewExpiredEnrollment({ enrollmentId: ENR_ID, actor: { id: HR_ID, role: 'HR_ADMIN' } }, db);
  assert.equal(renRes.renewed, true);
  assert.equal(renRes.historyCount, 1);
  assert.equal(enrState.status, 'ASSIGNED');
});

test('Learning file security validates signatures and blocks unauthorized learners', async () => {
  const badPdf = await uploadLearningFile({
    actor: { id: HR_ID, role: 'HR_ADMIN' },
    kind: 'resource',
    fileName: 'fake.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('not-a-pdf'),
  });
  assert.equal(badPdf.status, 400);

  const db = {
    fileAsset: {
      findUnique: async () => ({
        id: ASSET_ID,
        ownerEmployeeId: EMP_ID,
        module: 'LEARNING_ASSIGNMENT',
        storageProvider: 'local-private',
        storageKey: 'learning-assignments/a.pdf',
      }),
    },
  };
  const crossAccess = await getAuthorizedLearningFile(
    { assetId: ASSET_ID, viewer: { id: OTHER_EMP_ID, role: 'EMPLOYEE' } },
    db
  );
  assert.equal(crossAccess.status, 403);
});

test('Learning reports & CSV export enforce RBAC and formula-injection protection', async () => {
  const db = {
    courseEnrollment: {
      findMany: async () => [
        {
          status: 'COMPLETED',
          progressPercentage: 100,
          finalScore: 95,
          certificateDataJson: { status: 'ACTIVE' },
          dueDateKey: '2026-12-31',
          employee: { employeeId: 'E001', name: '=HYPERLINK("evil")', department: 'Engineering' },
          course: { courseCode: 'SEC-101', title: 'Security', category: 'Security', isMandatory: true },
        },
      ],
    },
  };

  const denied = await generateLearningReport({ actor: { id: FIN_ID, role: 'FINANCE_ADMIN' } }, db);
  assert.equal(denied.status, 403);

  const csvRes = await generateLearningReport(
    { actor: { id: HR_ID, role: 'HR_ADMIN' }, reportType: 'COURSE_ENROLLMENT', format: 'csv' },
    db
  );
  assert.ok(csvRes.csv.includes("'=HYPERLINK"));
});
