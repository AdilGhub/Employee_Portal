import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';
const TEST_ENC_KEY = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

import { signAuthToken, SESSION_COOKIE_NAME } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import {
  EncryptionConfigError,
  encryptSensitiveValue,
  decryptSensitiveValue,
  maskAccountNumber,
  maskIfscCode,
} from '../lib/encryption.js';
import {
  getMasterProfile,
  addOrSubmitBankAccount,
  verifyBankAccount,
  createProfileChangeRequest,
  resubmitProfileChangeRequest,
  decideProfileChangeRequest,
  deleteDependant,
} from '../lib/profileService.js';
import { GET as profileGet } from '../app/api/profile/route.js';
import { POST as bankPost } from '../app/api/profile/bank/route.js';
import { POST as docsPost } from '../app/api/profile/documents/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const OTHER_ID = '507f1f77bcf86cd799439019';
const MGR_ID = '507f1f77bcf86cd799439012';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';
const IT_ID = '507f1f77bcf86cd799439015';
const SUPER_ID = '507f1f77bcf86cd799439016';
const DEMO_ID = '507f1f77bcf86cd799439017';
const BANK_1 = '507f1f77bcf86cd799439201';
const CR_1 = '507f1f77bcf86cd799439202';
const DEP_1 = '507f1f77bcf86cd799439203';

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
  for (const m of ['employeeDependant', 'employeeBankAccount', 'profileChangeRequest', 'orgLifecycleEvent', 'employeeFinancialProfile']) {
    if (!prisma[m]) prisma[m] = {};
  }
  const users = new Map([
    [EMP_ID, { id: EMP_ID, employeeId: 'EMP-101', name: 'Asha Employee', email: 'asha@corp.local', role: 'EMPLOYEE', status: 'Active', tokenVersion: 0, department: 'Engineering', managerId: MGR_ID, isDemo: false }],
    [OTHER_ID, { id: OTHER_ID, employeeId: 'EMP-109', name: 'Other Employee', email: 'other@corp.local', role: 'EMPLOYEE', status: 'Active', tokenVersion: 0, department: 'Engineering', managerId: null, isDemo: false }],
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
}

test('Stage 1 Encryption: fail-closed without DATA_ENCRYPTION_KEY and AES-256-GCM roundtrip + masking', () => {
  delete process.env.DATA_ENCRYPTION_KEY;
  assert.throws(() => encryptSensitiveValue('123456789012'), (err) => err instanceof EncryptionConfigError && err.status === 503);

  process.env.DATA_ENCRYPTION_KEY = TEST_ENC_KEY;
  const cipher = encryptSensitiveValue('123456789012');
  assert.ok(cipher.startsWith('v1:'));
  assert.ok(!cipher.includes('123456789012'));
  assert.equal(decryptSensitiveValue(cipher), '123456789012');
  assert.equal(maskAccountNumber('123456789012'), 'XXXXXXXX9012');
  assert.equal(maskIfscCode('HDFC0001234'), 'HDFCXXXX234');
});

test('Stage 1 Master Profile RBAC: 7-role field isolation, IDOR protection, HR bank exclusion, DEMO_VIEWER block', async () => {
  setupMocks();

  // DEMO_VIEWER blocked at API route
  const demoRes = await profileGet(makeAuthReq('http://localhost:3100/api/profile', { userId: DEMO_ID, role: 'DEMO_VIEWER' }));
  assert.equal(demoRes.status, 403);

  prisma.employee.findFirst = async () => ({
    id: EMP_ID,
    employeeId: 'EMP-101',
    name: 'Asha Employee',
    displayName: 'Asha',
    gender: 'Female',
    email: 'asha@corp.local',
    phone: '9876543210',
    address: 'Secret Home Address',
    department: 'Engineering',
    designation: 'SWE',
    managerId: MGR_ID,
    role: 'EMPLOYEE',
    status: 'Active',
    employmentStatus: 'ACTIVE',
    employmentType: 'Full-Time',
  });
  prisma.employeeDependant.findMany = async () => [{ id: DEP_1, name: 'Spouse', relationship: 'SPOUSE' }];
  prisma.orgLifecycleEvent.findMany = async () => [];
  prisma.profileChangeRequest.findMany = async () => [];
  prisma.employeeBankAccount.findMany = async () => [
    { id: BANK_1, accountHolderName: 'Asha', bankName: 'HDFC', accountType: 'SAVINGS', accountNumberLast4: '9012', ifscMasked: 'HDFCXXXX234', isPrimary: true, verificationStatus: 'VERIFIED', updatedAt: new Date() },
  ];

  // Unrelated EMPLOYEE & IT_ADMIN blocked (403 IDOR)
  await assert.rejects(() => getMasterProfile({ id: OTHER_ID, role: 'EMPLOYEE' }, EMP_ID), (err) => err.status === 403);
  await assert.rejects(() => getMasterProfile({ id: IT_ID, role: 'IT_ADMIN' }, EMP_ID), (err) => err.status === 403);

  // MANAGER sees direct report employment info ONLY (no address, no dependants, no bank)
  const mgrView = await getMasterProfile({ id: MGR_ID, role: 'MANAGER' }, EMP_ID);
  assert.equal(mgrView.viewerScope, 'MANAGER_DIRECT_REPORT');
  assert.equal(mgrView.identity.address, undefined);
  assert.equal(mgrView.bankAccounts, undefined);
  assert.equal(mgrView.dependants, undefined);

  // HR_ADMIN sees personal/dependants, NO bankAccounts
  const hrView = await getMasterProfile({ id: HR_ID, role: 'HR_ADMIN' }, EMP_ID);
  assert.equal(hrView.viewerScope, 'HR_ADMIN');
  assert.equal(hrView.bankAccounts, undefined);
  assert.equal(hrView.dependants.length, 1);

  // FINANCE_ADMIN sees masked bankAccounts, NO HR dependants/address
  const finView = await getMasterProfile({ id: FIN_ID, role: 'FINANCE_ADMIN' }, EMP_ID);
  assert.equal(finView.viewerScope, 'FINANCE_ADMIN');
  assert.equal(finView.bankAccounts[0].accountNumberMasked, 'XXXX9012');
  assert.equal(finView.dependants, undefined);
  assert.equal(finView.identity.address, undefined);
});

test('Stage 1 Bank Encryption, Masking, Audit Privacy & Finance Verification', async () => {
  setupMocks();
  process.env.DATA_ENCRYPTION_KEY = TEST_ENC_KEY;

  let capturedAudit = null;
  prisma.auditLog.create = async ({ data }) => {
    capturedAudit = data;
    return { id: 'audit-bank', ...data };
  };
  prisma.employeeBankAccount.updateMany = async () => ({ count: 0 });
  prisma.employeeBankAccount.create = async ({ data }) => ({ id: BANK_1, ...data, updatedAt: new Date() });

  const saved = await addOrSubmitBankAccount(
    { id: EMP_ID, role: 'EMPLOYEE' },
    { accountHolderName: 'Asha', bankName: 'HDFC Bank', accountNumber: '123456789012', ifscCode: 'HDFC0001234', accountType: 'SAVINGS' }
  );
  assert.equal(saved.accountNumberMasked, 'XXXX9012');
  assert.equal(saved.accountNumberEncrypted, undefined);
  assert.ok(!JSON.stringify(capturedAudit).includes('123456789012'), 'Raw account number must NEVER appear in AuditLog');

  // CSRF check on POST /api/profile/bank
  const csrfRes = await bankPost(
    makeAuthReq('http://localhost:3100/api/profile/bank', { method: 'POST', origin: 'https://evil.test', body: {} })
  );
  assert.equal(csrfRes.status, 403);

  // HR_ADMIN & self-verification blocked
  prisma.employeeBankAccount.findUnique = async () => ({ id: BANK_1, employeeId: EMP_ID, bankName: 'HDFC Bank', accountNumberLast4: '9012', ifscMasked: 'HDFCXXXX234', isPrimary: true });
  await assert.rejects(() => verifyBankAccount({ id: HR_ID, role: 'HR_ADMIN' }, BANK_1, { decision: 'VERIFIED' }), (err) => err.status === 403);
  await assert.rejects(() => verifyBankAccount({ id: EMP_ID, role: 'FINANCE_ADMIN' }, BANK_1, { decision: 'VERIFIED' }), (err) => err.code === 'SELF_APPROVAL_BLOCKED');

  // FINANCE_ADMIN verifies and syncs EmployeeFinancialProfile
  prisma.employeeBankAccount.update = async ({ data }) => ({ id: BANK_1, employeeId: EMP_ID, bankName: 'HDFC Bank', accountType: 'SAVINGS', accountNumberLast4: '9012', ifscMasked: 'HDFCXXXX234', isPrimary: true, ...data, updatedAt: new Date() });
  prisma.employeeFinancialProfile.upsert = async ({ update }) => update;
  const verified = await verifyBankAccount({ id: FIN_ID, role: 'FINANCE_ADMIN' }, BANK_1, { decision: 'VERIFIED' });
  assert.equal(verified.verificationStatus, 'VERIFIED');
});

test('Stage 1 Profile Change Workflow: submit, self-approval block, return, resubmit, approve & concurrency', async () => {
  setupMocks();
  prisma.employee.findUnique = async () => ({ id: EMP_ID, phone: '1111111111', personalEmail: 'old@mail.com', managerId: MGR_ID });
  prisma.profileChangeRequest.create = async ({ data }) => ({ id: CR_1, ...data, version: 0 });

  const reqCreated = await createProfileChangeRequest(
    { id: EMP_ID, role: 'EMPLOYEE' },
    { requestCategory: 'CONTACT', requestedChanges: { phone: '9999988888' }, reason: 'Changed number' }
  );
  assert.equal(reqCreated.status, 'PENDING_APPROVAL');

  // Self-approval blocked
  prisma.profileChangeRequest.findUnique = async () => ({ ...reqCreated });
  await assert.rejects(
    () => decideProfileChangeRequest({ id: EMP_ID, role: 'HR_ADMIN' }, CR_1, { decision: 'APPROVED' }),
    (err) => err.code === 'SELF_APPROVAL_BLOCKED' && err.status === 403
  );

  // Return for correction
  let findCalls = 0;
  prisma.profileChangeRequest.updateMany = async () => ({ count: 1 });
  prisma.profileChangeRequest.findUnique = async () => {
    findCalls += 1;
    return { ...reqCreated, status: findCalls === 1 ? 'PENDING_APPROVAL' : 'RETURNED', version: findCalls === 1 ? 0 : 1 };
  };
  const returned = await decideProfileChangeRequest({ id: HR_ID, role: 'HR_ADMIN' }, CR_1, { decision: 'RETURNED', comment: 'Please include country code' });
  assert.equal(returned.status, 'RETURNED');

  // Resubmit
  prisma.profileChangeRequest.findUnique = async () => ({ ...reqCreated, status: 'RETURNED', version: 1 });
  await resubmitProfileChangeRequest({ id: EMP_ID, role: 'EMPLOYEE' }, CR_1, { requestedChanges: { phone: '+919999988888' } });

  // Approve applies update
  let appliedUpdate = null;
  prisma.profileChangeRequest.findUnique = async () => ({ ...reqCreated, status: 'PENDING_APPROVAL', requestedChangesJson: { phone: '+919999988888' }, version: 2 });
  prisma.employee.update = async ({ data }) => {
    appliedUpdate = data;
    return data;
  };
  await decideProfileChangeRequest({ id: HR_ID, role: 'HR_ADMIN' }, CR_1, { decision: 'APPROVED', comment: 'Verified' });
  assert.equal(appliedUpdate.phone, '+919999988888');
});

test('Stage 1 Dependant Ownership & Private Document Fail-Closed Check', async () => {
  setupMocks();
  prisma.employeeDependant.findUnique = async () => ({ id: DEP_1, employeeId: OTHER_ID, relationship: 'CHILD' });
  await assert.rejects(() => deleteDependant({ id: EMP_ID, role: 'EMPLOYEE' }, DEP_1), (err) => err.status === 403);

  // Missing production storage configuration fails closed (503)
  const prevEnv = process.env.NODE_ENV;
  const prevAppUrl = process.env.APP_URL;
  const prevProv = process.env.ATTENDANCE_STORAGE_PROVIDER;
  process.env.NODE_ENV = 'production';
  process.env.APP_URL = 'https://portal.example.com';
  delete process.env.ATTENDANCE_STORAGE_PROVIDER;
  try {
    const res = await docsPost(
      makeAuthReq('https://portal.example.com/api/profile/documents', {
        method: 'POST',
        userId: EMP_ID,
        role: 'EMPLOYEE',
        origin: 'https://portal.example.com',
      })
    );
    assert.equal(res.status, 503);
  } finally {
    process.env.NODE_ENV = prevEnv;
    process.env.APP_URL = prevAppUrl;
    if (prevProv) process.env.ATTENDANCE_STORAGE_PROVIDER = prevProv;
  }
});
