import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import { validateOnboardingProfileInput, validateSelfSignupInput } from '../lib/validation.js';
import { POST as signupPost } from '../app/api/auth/signup/route.js';

function makeReq(body, { origin = 'http://localhost:3100' } = {}) {
  const headers = new Headers({
    host: 'localhost:3100',
    'content-type': 'application/json',
  });
  if (origin) headers.set('origin', origin);
  return new Request('http://localhost:3100/api/auth/signup', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

const VALID_PAYLOAD = {
  name: 'Priya Sharma',
  gender: 'Female',
  email: 'priya.sharma@company.com',
  phone: '9876543210',
  department: 'Engineering',
  designation: 'Software Engineer',
  employmentType: 'Full-Time',
  workLocation: 'Hyderabad',
  address: '123 Jubilee Hills, Hyderabad',
  password: 'Password@123',
};

test('validateSelfSignupInput validates professional fields and rejects missing details', () => {
  const ok = validateSelfSignupInput(VALID_PAYLOAD);
  assert.ok(ok.data);
  assert.equal(ok.data.designation, 'Software Engineer');

  const noDesignation = validateSelfSignupInput({ ...VALID_PAYLOAD, designation: '' });
  assert.ok(noDesignation.error);

  const badPhone = validateSelfSignupInput({ ...VALID_PAYLOAD, phone: '12345' });
  assert.ok(badPhone.error);
});

test('POST /api/auth/signup enforces CSRF, OTP verification, and forces EMPLOYEE role', async () => {
  const csrfRes = await signupPost(makeReq(VALID_PAYLOAD, { origin: 'https://evil.example' }));
  assert.equal(csrfRes.status, 403);

  const origRateDel = prisma.authRateLimit.deleteMany;
  const origRateUpsert = prisma.authRateLimit.upsert;
  const origEmpFind = prisma.employee.findUnique;
  const origEmpFindMany = prisma.employee.findMany;
  const origOtpFind = prisma.emailOtp.findUnique;
  const origDeptFindFirst = prisma.department.findFirst;
  const origTx = prisma.$transaction;

  prisma.authRateLimit.deleteMany = async () => ({ count: 0 });
  prisma.authRateLimit.upsert = async () => ({ count: 1, resetAt: new Date(Date.now() + 60000) });
  prisma.employee.findUnique = async () => null;
  prisma.employee.findMany = async () => [];
  prisma.department.findFirst = async () => ({ id: '507f1f77bcf86cd799439099' });

  try {
    // Unverified OTP rejected
    prisma.emailOtp.findUnique = async () => ({ email: VALID_PAYLOAD.email, verified: false, updatedAt: new Date() });
    const unverifiedRes = await signupPost(makeReq(VALID_PAYLOAD));
    assert.equal(unverifiedRes.status, 400);

    // Verified OTP succeeds and ignores spoofed role: 'SUPER_ADMIN'
    let createdRole = null;
    prisma.emailOtp.findUnique = async () => ({ email: VALID_PAYLOAD.email, verified: true, updatedAt: new Date() });
    prisma.$transaction = async (fn) =>
      fn({
        emailOtp: { deleteMany: async () => ({ count: 1 }) },
        employee: {
          create: async ({ data }) => {
            createdRole = data.role;
            return {
              id: '507f1f77bcf86cd799439011',
              employeeId: data.employeeId,
              name: data.name,
              email: data.email,
              department: data.department,
              designation: data.designation,
              role: data.role,
              status: data.status,
            };
          },
        },
        auditLog: { create: async () => ({}) },
      });

    const okRes = await signupPost(makeReq({ ...VALID_PAYLOAD, role: 'SUPER_ADMIN' }));
    assert.equal(okRes.status, 201);
    assert.equal(createdRole, 'EMPLOYEE');
    const json = await okRes.json();
    assert.equal(json.employee.role, 'EMPLOYEE');
    assert.equal(json.employee.status, 'Active');
  } finally {
    prisma.authRateLimit.deleteMany = origRateDel;
    prisma.authRateLimit.upsert = origRateUpsert;
    prisma.employee.findUnique = origEmpFind;
    prisma.employee.findMany = origEmpFindMany;
    prisma.emailOtp.findUnique = origOtpFind;
    prisma.department.findFirst = origDeptFindFirst;
    prisma.$transaction = origTx;
  }
});

test('POST /api/auth/signup mode=activate_minimal issues session cookie and validateOnboardingProfileInput validates Section 1 & 2', async () => {
  const origRateDel = prisma.authRateLimit.deleteMany;
  const origRateUpsert = prisma.authRateLimit.upsert;
  const origEmpFind = prisma.employee.findUnique;
  const origEmpFindMany = prisma.employee.findMany;
  const origOtpFind = prisma.emailOtp.findUnique;
  const origSessCreate = prisma.userSession.create;
  const origTx = prisma.$transaction;

  prisma.authRateLimit.deleteMany = async () => ({ count: 0 });
  prisma.authRateLimit.upsert = async () => ({ count: 1, resetAt: new Date(Date.now() + 60000) });
  prisma.employee.findUnique = async () => null;
  prisma.employee.findMany = async () => [];
  prisma.emailOtp.findUnique = async () => ({ email: 'new.emp@company.com', verified: true, updatedAt: new Date() });
  prisma.userSession.create = async () => ({ id: 'sess-1' });
  prisma.$transaction = async (fn) =>
    fn({
      emailOtp: { deleteMany: async () => ({ count: 1 }) },
      employee: {
        create: async ({ data }) => ({
          id: '507f1f77bcf86cd799439011',
          employeeId: data.employeeId,
          name: data.name,
          email: data.email,
          department: data.department,
          designation: data.designation,
          role: data.role,
          status: data.status,
          tokenVersion: 1,
        }),
      },
      auditLog: { create: async () => ({}) },
    });

  try {
    const res = await signupPost(
      makeReq({
        name: 'Aarav Mehta',
        email: 'new.emp@company.com',
        password: 'Password@123',
        mode: 'activate_minimal',
      })
    );
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.registered, true);
    assert.equal(data.employee.role, 'EMPLOYEE');
    assert.ok(res.headers.get('set-cookie')?.includes('portal_session='));

    const validOnb = validateOnboardingProfileInput({
      phone: '9876543210',
      dateOfBirth: '1998-05-14',
      gender: 'Male',
      address: '101 Tech Park Road, Hyderabad',
      department: 'Engineering',
      designation: 'Software Engineer',
      employmentType: 'Full-Time',
      workLocation: 'Hyderabad',
      joiningDate: '2026-12-10',
    });
    assert.ok(validOnb.data);
    assert.equal(validOnb.data.department, 'Engineering');
  } finally {
    prisma.authRateLimit.deleteMany = origRateDel;
    prisma.authRateLimit.upsert = origRateUpsert;
    prisma.employee.findUnique = origEmpFind;
    prisma.employee.findMany = origEmpFindMany;
    prisma.emailOtp.findUnique = origOtpFind;
    prisma.userSession.create = origSessCreate;
    prisma.$transaction = origTx;
  }
});
