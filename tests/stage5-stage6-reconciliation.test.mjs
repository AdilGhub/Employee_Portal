import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { signAuthToken, SESSION_COOKIE_NAME } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { createPayrollAdjustment, reviewTaxDeclaration } from '../lib/payrollService.js';
import { createTravelRequisition } from '../lib/travelRequisitionService.js';
import { createOrUpdateExpenseClaim } from '../lib/expenseClaimService.js';
import { GET as payrollReportsGet } from '../app/api/admin/payroll/reports/route.js';
import { GET as travelReportsGet } from '../app/api/admin/travel-expenses/reports/route.js';

const FIN_ID = '507f1f77bcf86cd799439014';
const HR_ID = '507f1f77bcf86cd799439013';
const EMP_ID = '507f1f77bcf86cd799439011';
const RUN_1 = '507f1f77bcf86cd799439301';
const DECL_1 = '507f1f77bcf86cd799439302';

function makeAuthReq(url, { userId = FIN_ID, role = 'FINANCE_ADMIN' } = {}) {
  const jti = `jti-${userId}-${role}`;
  const token = signAuthToken({ id: userId, role, tokenVersion: 0 }, jti);
  const req = new Request(url, {
    method: 'GET',
    headers: new Headers({ cookie: `${SESSION_COOKIE_NAME}=${token}`, host: 'localhost:3100' }),
  });
  req.cookies = { get: () => ({ value: token }) };
  return req;
}

test('Stage 5 Payroll Separation of Duties: blocks self-adjustment and self-tax-verification', async () => {
  const adjRes = await createPayrollAdjustment({
    runId: RUN_1,
    actorId: FIN_ID,
    body: { employeeId: FIN_ID, type: 'BONUS', deltaNetInr: 5000, reason: 'Self bonus' },
  });
  assert.equal(adjRes.status, 403);

  const taxRes = await reviewTaxDeclaration(
    { declarationId: DECL_1, actorId: FIN_ID, status: 'VERIFIED' },
    {
      taxDeclaration: {
        findUnique: async () => ({ id: DECL_1, employeeId: FIN_ID, financialYear: '2026-27' }),
      },
    }
  );
  assert.equal(taxRes.status, 403);
});

test('Stage 6 Travel & Expenses Organization Integration: blocks exited employees from submitting travel or expense claims', async () => {
  const mockDb = {
    $transaction: async (fn) =>
      fn({
        employee: {
          findUnique: async () => ({
            id: EMP_ID,
            name: 'Exited Emp',
            role: 'EMPLOYEE',
            status: 'Active',
            employmentStatus: 'EXITED',
            managerId: null,
          }),
        },
      }),
  };

  const trRes = await createTravelRequisition(
    {
      actorId: EMP_ID,
      body: {
        purpose: 'Client Visit',
        justification: 'Meeting client in Mumbai',
        origin: 'Hyderabad',
        destination: 'Mumbai',
        startDateKey: '2026-12-15',
        endDateKey: '2026-12-16',
        travelType: 'DOMESTIC',
        transportMode: 'FLIGHT',
        estimatedAmountPaise: 500000,
      },
    },
    mockDb
  );
  assert.equal(trRes.status, 403);

  const ecRes = await createOrUpdateExpenseClaim(
    {
      actorId: EMP_ID,
      body: {
        title: 'Client Lunch',
        items: [{ categoryId: RUN_1, expenseDateKey: '2026-12-15', amountSmallestUnit: 50000, currency: 'INR', description: 'Lunch', businessPurpose: 'Client meeting' }],
      },
    },
    mockDb
  );
  assert.equal(ecRes.status, 403);
});

test('Stage 5 & Stage 6 CSV Reports: enforce FINANCE_ADMIN RBAC (block HR_ADMIN) and record audit logs', async () => {
  const users = new Map([
    [FIN_ID, { id: FIN_ID, employeeId: 'EMP-104', name: 'Rohan Fin', email: 'rohan@corp.local', role: 'FINANCE_ADMIN', status: 'Active', tokenVersion: 0, department: 'Finance', isDemo: false }],
    [HR_ID, { id: HR_ID, employeeId: 'EMP-103', name: 'Priya HR', email: 'priya@corp.local', role: 'HR_ADMIN', status: 'Active', tokenVersion: 0, department: 'HR', isDemo: false }],
  ]);
  prisma.employee.findUnique = async ({ where }) => users.get(where.id) || null;
  prisma.userSession.findUnique = async ({ where }) => {
    const uid = String(where.jti || '').split('-')[1];
    const u = users.get(uid);
    return u ? { id: 's1', jti: where.jti, employeeId: u.id, expiresAt: new Date(Date.now() + 3600_000), employee: u } : null;
  };

  const recordedActions = [];
  prisma.auditLog.create = async ({ data }) => {
    recordedActions.push(data.action);
    return { id: 'aud-1', ...data };
  };
  prisma.payrollRun.findMany = async () => [];
  prisma.payrollRunItem.findMany = async () => [];
  prisma.travelRequisition.findMany = async () => [];

  assert.equal((await payrollReportsGet(makeAuthReq('http://localhost:3100/api/admin/payroll/reports?format=csv', { userId: HR_ID, role: 'HR_ADMIN' }))).status, 403);
  assert.equal((await travelReportsGet(makeAuthReq('http://localhost:3100/api/admin/travel-expenses/reports?format=csv', { userId: HR_ID, role: 'HR_ADMIN' }))).status, 403);

  const payRes = await payrollReportsGet(makeAuthReq('http://localhost:3100/api/admin/payroll/reports?format=csv', { userId: FIN_ID, role: 'FINANCE_ADMIN' }));
  assert.equal(payRes.status, 200);
  const trvRes = await travelReportsGet(makeAuthReq('http://localhost:3100/api/admin/travel-expenses/reports?format=csv', { userId: FIN_ID, role: 'FINANCE_ADMIN' }));
  assert.equal(trvRes.status, 200);

  assert.ok(recordedActions.includes('PAYROLL_REPORT_EXPORTED'));
  assert.ok(recordedActions.includes('TRAVEL_EXPENSE_REPORT_EXPORTED'));
});
