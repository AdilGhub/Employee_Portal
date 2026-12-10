import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { signAuthToken, SESSION_COOKIE_NAME } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import {
  assertDepartmentNoCycle,
  archiveDepartment,
} from '../lib/orgStructureService.js';
import {
  listEmployeeDirectory,
  getEmployeeProfile,
  getOrgChart,
  exportDirectoryCsv,
} from '../lib/orgDirectoryService.js';
import {
  assignReportingManager,
  recordLifecycleAction,
  deleteMySkill,
  verifyCertification,
} from '../lib/orgLifecycleService.js';
import { GET as directoryGet } from '../app/api/organization/directory/route.js';
import { GET as adminOverviewGet } from '../app/api/admin/organization/overview/route.js';
import { POST as adminDeptsPost } from '../app/api/admin/organization/departments/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const OTHER_EMP_ID = '507f1f77bcf86cd799439019';
const MGR_ID = '507f1f77bcf86cd799439012';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';
const IT_ID = '507f1f77bcf86cd799439015';
const SUPER_ID = '507f1f77bcf86cd799439016';
const DEMO_ID = '507f1f77bcf86cd799439017';
const DEPT_A = '507f1f77bcf86cd799439051';
const DEPT_B = '507f1f77bcf86cd799439052';
const DESIG_1 = '507f1f77bcf86cd799439061';
const GRADE_1 = '507f1f77bcf86cd799439071';
const CERT_1 = '507f1f77bcf86cd799439081';
const SKILL_1 = '507f1f77bcf86cd799439091';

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
  req.cookies = {
    get: () => ({ value: token }),
  };
  return req;
}

function setupSessionMocks() {
  for (const modelName of [
    'orgTeam',
    'orgDesignation',
    'orgJobGrade',
    'orgOfficeLocation',
    'orgCertification',
    'orgLifecycleEvent',
    'orgSettings',
    'orgSkill',
  ]) {
    if (!prisma[modelName]) prisma[modelName] = {};
  }

  const users = new Map([
    [EMP_ID, { id: EMP_ID, employeeId: 'EMP-101', name: 'Asha Employee', email: 'asha@corp.local', role: 'EMPLOYEE', status: 'Active', tokenVersion: 0, department: 'Engineering', isDemo: false }],
    [MGR_ID, { id: MGR_ID, employeeId: 'EMP-102', name: 'Vikram Manager', email: 'vikram@corp.local', role: 'MANAGER', status: 'Active', tokenVersion: 0, department: 'Engineering', isDemo: false }],
    [HR_ID, { id: HR_ID, employeeId: 'EMP-103', name: 'Priya HR', email: 'priya@corp.local', role: 'HR_ADMIN', status: 'Active', tokenVersion: 0, department: 'HR', isDemo: false }],
    [FIN_ID, { id: FIN_ID, employeeId: 'EMP-104', name: 'Rohan Finance', email: 'rohan@corp.local', role: 'FINANCE_ADMIN', status: 'Active', tokenVersion: 0, department: 'Finance', isDemo: false }],
    [IT_ID, { id: IT_ID, employeeId: 'EMP-105', name: 'Kiran IT', email: 'kiran@corp.local', role: 'IT_ADMIN', status: 'Active', tokenVersion: 0, department: 'IT', isDemo: false }],
    [SUPER_ID, { id: SUPER_ID, employeeId: 'EMP-001', name: 'Admin Super', email: 'super@corp.local', role: 'SUPER_ADMIN', status: 'Active', tokenVersion: 0, department: 'Executive', isDemo: false }],
    [DEMO_ID, { id: DEMO_ID, employeeId: 'DEMO-001', name: 'Demo Viewer', email: 'demo.viewer@yourcompany.local', role: 'DEMO_VIEWER', status: 'Active', tokenVersion: 0, department: 'Demo', isDemo: true }],
  ]);

  prisma.employee.findUnique = async ({ where }) => {
    return users.get(where.id) || null;
  };
  prisma.userSession.findUnique = async ({ where }) => {
    const parts = String(where.jti || '').split('-');
    const uid = parts[1];
    const u = users.get(uid);
    if (!u) return null;
    return {
      id: 'sess-1',
      jti: where.jti,
      employeeId: u.id,
      expiresAt: new Date(Date.now() + 3600_000),
      employee: u,
    };
  };
  prisma.auditLog.create = async ({ data }) => ({ id: 'audit-1', ...data });
  prisma.notification.create = async ({ data }) => ({ id: 'notif-1', ...data });
}

test('Stage 10 RBAC: DEMO_VIEWER blocked on directory & admin; only HR_ADMIN and SUPER_ADMIN allowed on admin routes', async () => {
  setupSessionMocks();
  prisma.employee.findMany = async () => [];
  prisma.department.findMany = async () => [];
  prisma.orgTeam.count = async () => 0;
  prisma.orgDesignation.count = async () => 0;
  prisma.orgJobGrade.count = async () => 0;
  prisma.orgOfficeLocation.count = async () => 0;
  prisma.orgCertification.count = async () => 0;
  prisma.orgLifecycleEvent.findMany = async () => [];
  prisma.orgSettings.findFirst = async () => null;
  prisma.employee.count = async () => 0;

  // DEMO_VIEWER blocked on employee directory
  const demoDirRes = await directoryGet(makeAuthReq('http://localhost:3100/api/organization/directory', { userId: DEMO_ID, role: 'DEMO_VIEWER' }));
  assert.equal(demoDirRes.status, 403);

  // EMPLOYEE allowed on employee directory
  const empDirRes = await directoryGet(makeAuthReq('http://localhost:3100/api/organization/directory', { userId: EMP_ID, role: 'EMPLOYEE' }));
  assert.equal(empDirRes.status, 200);

  // Admin overview denied for EMPLOYEE, MANAGER, FINANCE_ADMIN, IT_ADMIN, DEMO_VIEWER
  for (const [uid, role] of [
    [EMP_ID, 'EMPLOYEE'],
    [MGR_ID, 'MANAGER'],
    [FIN_ID, 'FINANCE_ADMIN'],
    [IT_ID, 'IT_ADMIN'],
    [DEMO_ID, 'DEMO_VIEWER'],
  ]) {
    const res = await adminOverviewGet(makeAuthReq('http://localhost:3100/api/admin/organization/overview', { userId: uid, role }));
    assert.equal(res.status, 403, `Expected 403 for ${role}`);
  }

  // Admin overview allowed for HR_ADMIN and SUPER_ADMIN
  for (const [uid, role] of [
    [HR_ID, 'HR_ADMIN'],
    [SUPER_ID, 'SUPER_ADMIN'],
  ]) {
    const res = await adminOverviewGet(makeAuthReq('http://localhost:3100/api/admin/organization/overview', { userId: uid, role }));
    assert.equal(res.status, 200, `Expected 200 for ${role}`);
  }
});

test('Stage 10 CSRF: rejects foreign origin on admin organization mutations', async () => {
  setupSessionMocks();
  const res = await adminDeptsPost(
    makeAuthReq('http://localhost:3100/api/admin/organization/departments', {
      method: 'POST',
      userId: HR_ID,
      role: 'HR_ADMIN',
      origin: 'https://evil.example.com',
      body: { name: 'Legal', code: 'LEGAL' },
    })
  );
  assert.equal(res.status, 403);
});

test('Stage 10 Directory & Profile privacy: hides phone, address, passwordHash from general employees', async () => {
  setupSessionMocks();
  prisma.orgSettings.findFirst = async () => ({ showPhoneInDirectory: false });
  prisma.employee.count = async () => 1;
  prisma.employee.findMany = async () => [
    {
      id: OTHER_EMP_ID,
      employeeId: 'EMP-201',
      name: 'Neha Rao',
      email: 'neha@corp.local',
      phone: '9999988888',
      address: 'Private Home Address 123',
      passwordHash: 'secret-hash',
      department: 'Engineering',
      departmentId: DEPT_A,
      departmentRef: { id: DEPT_A, name: 'Engineering', code: 'ENG' },
      teamId: null,
      team: null,
      designation: 'Senior Engineer',
      designationId: DESIG_1,
      designationRef: { id: DESIG_1, title: 'Senior Engineer', code: 'SWE_SR' },
      jobGradeId: GRADE_1,
      jobGrade: { id: GRADE_1, name: 'G4', code: 'G4' },
      workLocation: 'Hyderabad HQ',
      officeLocationId: null,
      officeLocation: null,
      employmentType: 'Full-Time',
      employmentStatus: 'ACTIVE',
      status: 'Active',
      role: 'EMPLOYEE',
      joiningDate: new Date('2024-01-15'),
      managerId: MGR_ID,
      manager: { id: MGR_ID, employeeId: 'EMP-102', name: 'Vikram Manager', designation: 'Engineering Manager' },
      _count: { subordinates: 0 },
    },
  ];

  const dir = await listEmployeeDirectory({ id: EMP_ID, role: 'EMPLOYEE' }, { q: 'Neha' });
  assert.equal(dir.items.length, 1);
  assert.equal(dir.items[0].phone, undefined);
  assert.equal(dir.items[0].address, undefined);
  assert.equal(dir.items[0].passwordHash, undefined);

  prisma.employee.findFirst = async () => ({
    id: OTHER_EMP_ID,
    employeeId: 'EMP-201',
    name: 'Neha Rao',
    email: 'neha@corp.local',
    phone: '9999988888',
    address: 'Private Home Address 123',
    gender: 'Female',
    department: 'Engineering',
    departmentId: DEPT_A,
    departmentRef: { id: DEPT_A, name: 'Engineering', code: 'ENG' },
    team: null,
    designation: 'Senior Engineer',
    designationRef: { id: DESIG_1, title: 'Senior Engineer', code: 'SWE_SR' },
    jobGrade: { id: GRADE_1, name: 'G4', code: 'G4' },
    workLocation: 'Hyderabad HQ',
    officeLocation: null,
    employmentType: 'Full-Time',
    employmentStatus: 'ACTIVE',
    status: 'Active',
    role: 'EMPLOYEE',
    joiningDate: new Date('2024-01-15'),
    managerId: MGR_ID,
    manager: { id: MGR_ID, employeeId: 'EMP-102', name: 'Vikram Manager', designation: 'Engineering Manager' },
    subordinates: [],
    orgSkills: [{ id: SKILL_1, name: 'Node.js', category: 'Technical', proficiency: 'EXPERT', yearsExperience: 5 }],
    orgCertifications: [
      { id: CERT_1, name: 'AWS SA', issuingOrg: 'AWS', credentialId: 'CRED-99', issuedDateKey: '2025-01-01', expiryDateKey: null, fileAssetId: '507f1f77bcf86cd799439099', verificationStatus: 'VERIFIED' },
      { id: '507f1f77bcf86cd799439082', name: 'Unverified Cert', issuingOrg: 'X', credentialId: 'CRED-00', issuedDateKey: '2025-02-01', expiryDateKey: null, fileAssetId: null, verificationStatus: 'PENDING' },
    ],
  });

  const peerProfile = await getEmployeeProfile({ id: EMP_ID, role: 'EMPLOYEE' }, OTHER_EMP_ID);
  assert.equal(peerProfile.phone, undefined);
  assert.equal(peerProfile.address, undefined);
  assert.equal(peerProfile.certifications.length, 1);
  assert.equal(peerProfile.certifications[0].fileAssetId, null);
  assert.equal(peerProfile.certifications[0].credentialId, null);
});

test('Stage 10 Hierarchy Integrity: prevents circular departments and archiving departments with active employees', async () => {
  setupSessionMocks();
  prisma.department.findMany = async () => [
    { id: DEPT_A, parentDepartmentId: null, name: 'Engineering' },
    { id: DEPT_B, parentDepartmentId: DEPT_A, name: 'Platform' },
  ];

  await assert.rejects(
    () => assertDepartmentNoCycle(DEPT_A, DEPT_B),
    (err) => err.code === 'CIRCULAR_DEPARTMENT' && err.status === 409
  );

  prisma.department.findFirst = async () => ({ id: DEPT_A, name: 'Engineering', code: 'ENG', isDemo: false });
  prisma.employee.count = async () => 3;
  await assert.rejects(
    () => archiveDepartment({ id: HR_ID, role: 'HR_ADMIN' }, DEPT_A),
    (err) => err.code === 'DEPARTMENT_HAS_ACTIVE_EMPLOYEES' && err.status === 409
  );
});

test('Stage 10 Reporting Manager & Lifecycle: rejects self-reporting/cycles, preserves payroll on promotion, revokes sessions on exit', async () => {
  setupSessionMocks();
  prisma.employee.findFirst = async ({ where }) => ({
    id: where.id,
    employeeId: 'EMP-101',
    name: 'Asha Employee',
    status: 'Active',
    employmentStatus: 'ACTIVE',
    managerId: MGR_ID,
    departmentId: DEPT_A,
    department: 'Engineering',
  });
  prisma.employee.findMany = async () => [
    { id: EMP_ID, managerId: MGR_ID, status: 'Active', employmentStatus: 'ACTIVE', name: 'Asha' },
    { id: MGR_ID, managerId: EMP_ID, status: 'Active', employmentStatus: 'ACTIVE', name: 'Vikram' },
  ];

  await assert.rejects(
    () => assignReportingManager({ id: HR_ID, role: 'HR_ADMIN' }, EMP_ID, { managerId: EMP_ID, reason: 'Self test' }),
    (err) => err.code === 'SELF_REPORTING' && err.status === 409
  );

  await assert.rejects(
    () => assignReportingManager({ id: HR_ID, role: 'HR_ADMIN' }, MGR_ID, { managerId: EMP_ID, reason: 'Cycle test' }),
    (err) => err.code === 'CIRCULAR_REPORTING' && err.status === 409
  );

  // Promotion updates designation/grade WITHOUT touching payroll/salary
  let salaryTouched = false;
  if (prisma.salaryStructure) {
    prisma.salaryStructure.update = async () => {
      salaryTouched = true;
      return {};
    };
  }
  prisma.orgDesignation.findFirst = async () => ({ id: DESIG_1, title: 'Principal Engineer', isActive: true });
  prisma.orgJobGrade.findFirst = async () => ({ id: GRADE_1, name: 'G6', isActive: true });
  prisma.employee.update = async ({ data }) => ({ id: EMP_ID, employeeId: 'EMP-101', name: 'Asha', ...data });
  prisma.orgLifecycleEvent.create = async ({ data }) => ({ id: 'evt-1', ...data });

  const promoted = await recordLifecycleAction(
    { id: HR_ID, role: 'HR_ADMIN' },
    EMP_ID,
    { eventType: 'PROMOTION', designationId: DESIG_1, jobGradeId: GRADE_1, effectiveDate: '2026-04-01', reason: 'Annual promotion' }
  );
  assert.equal(promoted.designation, 'Principal Engineer');
  assert.equal(salaryTouched, false);

  // Concurrent manager reassignment returns 409 CONCURRENT_MODIFICATION
  prisma.employee.updateMany = async () => ({ count: 0 });
  await assert.rejects(
    () => assignReportingManager({ id: HR_ID, role: 'HR_ADMIN' }, EMP_ID, { managerId: null, reason: 'Concurrent test' }),
    (err) => err.code === 'CONCURRENT_MODIFICATION' && err.status === 409
  );

  // Exit revokes sessions
  let sessionsRevoked = false;
  prisma.userSession.deleteMany = async () => {
    sessionsRevoked = true;
    return { count: 1 };
  };
  const exited = await recordLifecycleAction(
    { id: HR_ID, role: 'HR_ADMIN' },
    EMP_ID,
    { eventType: 'EXIT', effectiveDate: '2026-05-01', reason: 'Resignation completed' }
  );
  assert.equal(exited.employmentStatus, 'EXITED');
  assert.equal(exited.status, 'Inactive');
  assert.equal(sessionsRevoked, true);
});

test('Stage 10 Org Chart & CSV Export: dynamic tree, cycle-safe, and neutralizes CSV formula injection', async () => {
  setupSessionMocks();
  prisma.orgSettings.findFirst = async () => ({ maxOrgChartDepth: 6 });
  prisma.employee.findMany = async () => [
    {
      id: MGR_ID,
      employeeId: 'EMP-102',
      name: '=HYPERLINK("http://evil")',
      email: 'vikram@corp.local',
      designation: 'VP Engineering',
      designationRef: null,
      department: 'Engineering',
      departmentId: DEPT_A,
      departmentRef: { id: DEPT_A, name: 'Engineering', code: 'ENG' },
      team: null,
      workLocation: 'Hyderabad HQ',
      officeLocation: null,
      employmentType: 'Full-Time',
      employmentStatus: 'ACTIVE',
      joiningDate: new Date('2023-01-01'),
      managerId: null,
      manager: null,
    },
    {
      id: EMP_ID,
      employeeId: 'EMP-101',
      name: '+Asha',
      email: 'asha@corp.local',
      designation: 'Software Engineer',
      designationRef: null,
      department: 'Engineering',
      departmentId: DEPT_A,
      departmentRef: { id: DEPT_A, name: 'Engineering', code: 'ENG' },
      team: null,
      workLocation: 'Hyderabad HQ',
      officeLocation: null,
      employmentType: 'Full-Time',
      employmentStatus: 'ACTIVE',
      joiningDate: new Date('2024-01-01'),
      managerId: MGR_ID,
      manager: { employeeId: 'EMP-102', name: 'Vikram' },
    },
  ];

  const chart = await getOrgChart({ id: EMP_ID, role: 'EMPLOYEE' }, { mode: 'REPORTING' });
  assert.equal(chart.roots.length, 1);
  assert.equal(chart.roots[0].children.length, 1);
  assert.equal(chart.roots[0].children[0].id, EMP_ID);

  const { csv, count } = await exportDirectoryCsv({ id: HR_ID, role: 'HR_ADMIN' }, {});
  assert.equal(count, 2);
  assert.ok(csv.includes("'=HYPERLINK"), 'Expected formula prefix neutralization for =');
  assert.ok(csv.includes("'+Asha"), 'Expected formula prefix neutralization for +');
});

test('Stage 10 Skills & Certifications: enforces skill ownership and HR verification', async () => {
  setupSessionMocks();
  prisma.orgSkill.findUnique = async () => ({ id: SKILL_1, employeeId: OTHER_EMP_ID, name: 'Kubernetes' });
  await assert.rejects(
    () => deleteMySkill({ id: EMP_ID, role: 'EMPLOYEE' }, SKILL_1),
    (err) => err.status === 403
  );

  prisma.orgCertification.findUnique = async () => ({ id: CERT_1, employeeId: EMP_ID, name: 'AWS SA' });
  prisma.orgCertification.update = async ({ data }) => ({ id: CERT_1, ...data });
  const verified = await verifyCertification({ id: HR_ID, role: 'HR_ADMIN' }, CERT_1, { decision: 'VERIFIED' });
  assert.equal(verified.verificationStatus, 'VERIFIED');
});
