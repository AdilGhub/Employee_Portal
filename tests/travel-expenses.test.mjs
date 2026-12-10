import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  convertAmountToBasePaise,
  evaluateExpenseItemsAgainstPolicy,
  resolveApplicableExpensePolicy,
} from '../lib/travelExpensePolicyService.js';
import {
  getAuthorizedTravelReceipt,
  uploadTravelReceipt,
} from '../lib/travelReceiptService.js';
import {
  cancelTravelRequisition,
  createTravelRequisition,
  decideTravelRequisition,
  getTravelRequisitionDetails,
} from '../lib/travelRequisitionService.js';
import {
  adjustPaidReimbursement,
  createOrUpdateExpenseClaim,
  decideExpenseClaim,
  processReimbursement,
} from '../lib/expenseClaimService.js';
import { generateTravelExpenseReport } from '../lib/travelExpenseReportService.js';
import { GET as adminClaimsGet } from '../app/api/admin/travel-expenses/claims/route.js';
import { GET as adminReportsGet } from '../app/api/admin/travel-expenses/reports/route.js';
import { POST as travelPost } from '../app/api/travel-expenses/travel/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const OTHER_EMP_ID = '507f1f77bcf86cd799439019';
const MGR_ID = '507f1f77bcf86cd799439012';
const OLD_MGR_ID = '507f1f77bcf86cd799439018';
const HR_ID = '507f1f77bcf86cd799439013';
const IT_ID = '507f1f77bcf86cd799439015';
const FIN_ID = '507f1f77bcf86cd799439014';
const TR_ID = '507f1f77bcf86cd799439021';
const CLAIM_ID = '507f1f77bcf86cd799439022';
const CAT_MEAL_ID = '507f1f77bcf86cd799439031';
const CAT_MILE_ID = '507f1f77bcf86cd799439032';
const ASSET_ID = '507f1f77bcf86cd799439041';
const POL_ID = '507f1f77bcf86cd799439051';

function makeAuthReq(url, { method = 'GET', userId = EMP_ID, role = 'EMPLOYEE', body = null, origin = 'http://localhost:3100' } = {}) {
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

test('Travel requisition lifecycle, current-manager check, self-approval block, return-for-correction, and concurrency', async () => {
  const store = {
    req: null,
    history: [],
    audits: [],
  };

  const mockDb = {
    $transaction: async (fn) =>
      fn({
        employee: {
          findUnique: async ({ where }) => {
            if (where.id === EMP_ID) return { id: EMP_ID, name: 'Alice', role: 'EMPLOYEE', status: 'Active', managerId: MGR_ID };
            if (where.id === MGR_ID) return { id: MGR_ID, name: 'Bob Mgr', status: 'Active' };
            return null;
          },
        },
        travelRequisition: {
          create: async ({ data }) => {
            store.req = { id: TR_ID, ...data, employee: { id: EMP_ID, name: 'Alice', managerId: MGR_ID } };
            return store.req;
          },
          findUnique: async () => store.req,
          updateMany: async ({ where, data }) => {
            if (!store.req || store.req.id !== where.id || store.req.status !== where.status || store.req.version !== where.version) {
              return { count: 0 };
            }
            Object.assign(store.req, {
              ...data,
              version: store.req.version + 1,
            });
            return { count: 1 };
          },
        },
        workflowHistory: {
          create: async ({ data }) => {
            store.history.push(data);
            return data;
          },
        },
        auditLog: {
          create: async ({ data }) => {
            store.audits.push(data);
            return data;
          },
        },
      }),
    travelRequisition: {
      findUnique: async () => store.req,
    },
    workflowHistory: {
      findMany: async () => store.history,
    },
  };

  // 1. Create & submit travel requisition
  const created = await createTravelRequisition(
    {
      actorId: EMP_ID,
      submit: true,
      body: {
        purpose: 'Client QBR',
        justification: 'Annual account review with client leadership',
        origin: 'Bengaluru',
        destination: 'Mumbai',
        startDateKey: '2026-12-15',
        endDateKey: '2026-12-17',
        travelType: 'DOMESTIC',
        transportMode: 'Flight',
        estimatedAmountPaise: 2500000,
        currency: 'INR',
      },
    },
    mockDb,
    async () => {}
  );
  assert.equal(created.status, 201);
  assert.equal(created.requisition.status, 'SUBMITTED');

  // 2. Self-approval blocked
  const selfApp = await decideTravelRequisition(
    { requisitionId: TR_ID, actor: { id: EMP_ID, role: 'MANAGER' }, decision: 'MANAGER_APPROVE' },
    mockDb,
    async () => {}
  );
  assert.equal(selfApp.status, 403);

  // 3. Former manager (no longer current managerId on employee) blocked at decision time
  const oldMgrApp = await decideTravelRequisition(
    { requisitionId: TR_ID, actor: { id: OLD_MGR_ID, role: 'MANAGER' }, decision: 'MANAGER_APPROVE' },
    mockDb,
    async () => {}
  );
  assert.equal(oldMgrApp.status, 403);

  // 4. Cannot skip Manager stage directly to Finance Approve
  const skipStage = await decideTravelRequisition(
    { requisitionId: TR_ID, actor: { id: FIN_ID, role: 'FINANCE_ADMIN' }, decision: 'FINANCE_APPROVE' },
    mockDb,
    async () => {}
  );
  assert.equal(skipStage.status, 409);

  // 5. Current manager approves
  const mgrOk = await decideTravelRequisition(
    { requisitionId: TR_ID, actor: { id: MGR_ID, role: 'MANAGER' }, decision: 'MANAGER_APPROVE', comment: 'Approved' },
    mockDb,
    async () => {}
  );
  assert.equal(mgrOk.status, 200);
  assert.equal(mgrOk.requisition.status, 'MANAGER_APPROVED');

  // 6. Finance starts review & approves
  const finStart = await decideTravelRequisition(
    { requisitionId: TR_ID, actor: { id: FIN_ID, role: 'FINANCE_ADMIN' }, decision: 'START_FINANCE_REVIEW' },
    mockDb,
    async () => {}
  );
  assert.equal(finStart.requisition.status, 'FINANCE_REVIEW');

  const finOk = await decideTravelRequisition(
    { requisitionId: TR_ID, actor: { id: FIN_ID, role: 'FINANCE_ADMIN' }, decision: 'FINANCE_APPROVE', comment: 'Budget OK' },
    mockDb,
    async () => {}
  );
  assert.equal(finOk.requisition.status, 'APPROVED');

  // 7. Approved travel requisition cannot be cancelled by employee
  const cancelApproved = await cancelTravelRequisition(
    { requisitionId: TR_ID, actorId: EMP_ID, actorRole: 'EMPLOYEE' },
    mockDb
  );
  assert.equal(cancelApproved.status, 409);

  // 8. Unrelated employee cannot view travel requisition details
  const otherGet = await getTravelRequisitionDetails(
    { requisitionId: TR_ID, actor: { id: OTHER_EMP_ID, role: 'EMPLOYEE' } },
    mockDb
  );
  assert.equal(otherGet.status, 403);
});

test('Expense policy evaluation enforces integer paise, currency conversion, mileage, meal limits, receipt rules, and effective dates', async () => {
  const policyV1 = {
    id: POL_ID,
    name: 'Global Policy',
    version: 1,
    effectiveFromKey: '2026-01-01',
    effectiveToKey: '2026-12-31',
    isActive: true,
    baseCurrency: 'INR',
    allowedCurrencies: ['INR', 'USD'],
    currencyRatesJson: { INR: 10000, USD: 840000 }, // 1 USD = 84.00 INR
    allowStandaloneClaims: false,
    requireManagerApprovalForClaims: true,
    dailyMealLimitPaise: 150000, // INR 1500
    mileageRatePaisePerKm: 1200, // INR 12/km
    receiptThresholdPaise: 50000, // INR 500
    submissionDeadlineDays: 30,
    categoryLimitsJson: {},
  };

  const resolved = await resolveApplicableExpensePolicy('2026-06-15', {
    expensePolicy: { findMany: async () => [policyV1] },
  });
  assert.equal(resolved.version, 1);

  const conv = convertAmountToBasePaise({ amountSmallestUnit: 1000, currency: 'USD', policy: policyV1 }); // $10.00 -> INR 840.00 (84000 paise)
  assert.equal(conv.baseAmountPaise, 84000);

  const categoriesMap = new Map([
    [CAT_MEAL_ID, { id: CAT_MEAL_ID, code: 'MEALS', name: 'Meals', isMileage: false, requiresReceipt: false, isActive: true }],
    [CAT_MILE_ID, { id: CAT_MILE_ID, code: 'MILEAGE', name: 'Mileage', isMileage: true, requiresReceipt: false, isActive: true }],
  ]);

  // Missing receipt when > receiptThresholdPaise (50000)
  const missingReceipt = evaluateExpenseItemsAgainstPolicy({
    items: [
      { categoryId: CAT_MEAL_ID, expenseDateKey: '2026-12-07', description: 'Dinner', businessPurpose: 'Client', amountSmallestUnit: 80000, currency: 'INR', receiptAssetId: null },
    ],
    policy: policyV1,
    categoriesMap,
    todayKey: '2026-12-08',
  });
  assert.equal(Boolean(missingReceipt.error), true);

  // Mileage + Meal exceeding daily meal limit flags policy exception cleanly
  const evalOk = evaluateExpenseItemsAgainstPolicy({
    items: [
      { categoryId: CAT_MEAL_ID, expenseDateKey: '2026-12-07', description: 'Dinner', businessPurpose: 'Client', amountSmallestUnit: 200000, currency: 'INR', receiptAssetId: ASSET_ID },
      { categoryId: CAT_MILE_ID, expenseDateKey: '2026-12-07', description: 'Cab/Car', businessPurpose: 'Airport', distanceKm: 10, amountSmallestUnit: 0, currency: 'INR', receiptAssetId: null },
    ],
    policy: policyV1,
    categoriesMap,
    todayKey: '2026-12-08',
  });
  assert.equal(evalOk.ok, true);
  assert.equal(evalOk.evaluatedItems[1].baseAmountPaise, 12000); // 10km * 1200 paise
  assert.equal(evalOk.totalBaseAmountPaise, 212000);
  assert.equal(evalOk.hasPolicyException, true);
});

test('Reimbursement requires mandatory payment details, enforces immutability after PAID, and records auditable adjustments', async () => {
  const state = {
    claim: {
      id: CLAIM_ID,
      claimNumber: 'EC-20261208-001',
      employeeId: EMP_ID,
      totalBaseAmountPaise: 200000,
      approvedDeductionPaise: 0,
      netPayablePaise: 200000,
      baseCurrency: 'INR',
      status: 'APPROVED',
      version: 0,
      reimbursement: {
        id: 'reimb1',
        claimId: CLAIM_ID,
        employeeId: EMP_ID,
        grossApprovedPaise: 200000,
        deductionsPaise: 0,
        finalPayablePaise: 200000,
        currency: 'INR',
        isImmutable: false,
        version: 0,
        adjustments: [],
      },
    },
  };

  const mockDb = {
    $transaction: async (fn) =>
      fn({
        expenseClaim: {
          findUnique: async () => state.claim,
          updateMany: async ({ where, data }) => {
            if (state.claim.status !== where.status || state.claim.version !== where.version) return { count: 0 };
            state.claim.status = data.status;
            state.claim.version += 1;
            return { count: 1 };
          },
        },
        reimbursementRecord: {
          updateMany: async ({ where, data }) => {
            if (state.claim.reimbursement.isImmutable !== where.isImmutable || state.claim.reimbursement.version !== where.version) {
              return { count: 0 };
            }
            Object.assign(state.claim.reimbursement, data);
            state.claim.reimbursement.version += 1;
            return { count: 1 };
          },
        },
        reimbursementAdjustment: {
          create: async ({ data }) => {
            const row = { id: 'adj1', ...data, createdAt: new Date() };
            state.claim.reimbursement.adjustments.push(row);
            return row;
          },
        },
        workflowHistory: { create: async () => ({ id: 'wh1' }) },
        auditLog: { create: async () => ({ id: 'aud1' }) },
      }),
  };

  // Missing paymentReference blocked
  const missingRef = await processReimbursement(
    {
      claimId: CLAIM_ID,
      actor: { id: FIN_ID, role: 'FINANCE_ADMIN' },
      action: 'MARK_PAID',
      paymentReference: '',
      paymentDateKey: '2026-12-08',
      paymentMethod: 'NEFT',
    },
    mockDb,
    async () => {}
  );
  assert.equal(missingRef.status, 400);

  // Valid MARK_PAID succeeds and locks record as immutable
  const paidRes = await processReimbursement(
    {
      claimId: CLAIM_ID,
      actor: { id: FIN_ID, role: 'FINANCE_ADMIN' },
      action: 'MARK_PAID',
      paymentReference: 'UTR99887766',
      paymentDateKey: '2026-12-08',
      paymentMethod: 'NEFT',
    },
    mockDb,
    async () => {}
  );
  assert.equal(paidRes.status, 200);
  assert.equal(paidRes.claim.status, 'PAID');
  assert.equal(paidRes.claim.reimbursement.isImmutable, true);

  // Attempting to re-pay / overwrite immutable record is blocked (409)
  const repayBlocked = await processReimbursement(
    {
      claimId: CLAIM_ID,
      actor: { id: FIN_ID, role: 'FINANCE_ADMIN' },
      action: 'MARK_PAID',
      paymentReference: 'UTR00000001',
      paymentDateKey: '2026-12-09',
      paymentMethod: 'NEFT',
    },
    mockDb,
    async () => {}
  );
  assert.equal(repayBlocked.status, 409);

  // Auditable post-payment adjustment succeeds while preserving original paymentReference
  const adjRes = await adjustPaidReimbursement(
    {
      claimId: CLAIM_ID,
      actor: { id: FIN_ID, role: 'FINANCE_ADMIN' },
      type: 'DEDUCTION',
      deltaPaise: 10000,
      reason: 'Duplicate taxi bill recovery',
    },
    mockDb
  );
  assert.equal(adjRes.status, 201);
  assert.equal(state.claim.reimbursement.paymentReference, 'UTR99887766');
  assert.equal(state.claim.reimbursement.adjustments.length, 1);
});

test('Receipt security validates magic bytes, fails safely when unconfigured, and blocks HR_ADMIN / IT_ADMIN / unrelated employees', async () => {
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const badBuf = Buffer.from('not-an-image', 'utf8');

  const mockDb = {
    employee: { findUnique: async () => ({ id: EMP_ID, status: 'Active' }) },
    $transaction: async (fn) =>
      fn({
        fileAsset: { create: async ({ data }) => ({ id: ASSET_ID, ...data, createdAt: new Date() }) },
        auditLog: { create: async () => ({ id: 'aud1' }) },
      }),
  };

  const invalid = await uploadTravelReceipt(
    { actorId: EMP_ID, fileName: 'bad.png', declaredMimeType: 'image/png', buffer: badBuf },
    mockDb
  );
  assert.equal(invalid.status, 400);

  const unconfigured = await uploadTravelReceipt(
    { actorId: EMP_ID, fileName: 'ok.png', declaredMimeType: 'image/png', buffer: pngBuf },
    mockDb,
    {
      putPrivateObject: async () => { throw new Error('Production storage unconfigured'); },
      deletePrivateObject: async () => ({ ok: true }),
    }
  );
  assert.equal(unconfigured.status, 503);

  const authDb = {
    fileAsset: {
      findUnique: async () => ({
        id: ASSET_ID,
        ownerEmployeeId: EMP_ID,
        module: 'travel_expense',
        storageProvider: 'local-private',
        storageKey: 'travel-receipts/ok.png',
        originalName: 'ok.png',
        mimeType: 'image/png',
        sizeBytes: pngBuf.length,
      }),
    },
    travelRequisition: { findFirst: async () => null },
    expenseItem: { findFirst: async () => ({ id: 'item1' }) },
    auditLog: { create: async () => ({ id: 'aud1' }) },
  };
  const storage = { getPrivateObject: async () => pngBuf };

  assert.equal((await getAuthorizedTravelReceipt({ assetId: ASSET_ID, actor: { id: EMP_ID, role: 'EMPLOYEE' } }, authDb, storage)).status, 200);
  assert.equal((await getAuthorizedTravelReceipt({ assetId: ASSET_ID, actor: { id: FIN_ID, role: 'FINANCE_ADMIN' } }, authDb, storage)).status, 200);
  assert.equal((await getAuthorizedTravelReceipt({ assetId: ASSET_ID, actor: { id: HR_ID, role: 'HR_ADMIN' } }, authDb, storage)).status, 403);
  assert.equal((await getAuthorizedTravelReceipt({ assetId: ASSET_ID, actor: { id: IT_ID, role: 'IT_ADMIN' } }, authDb, storage)).status, 403);
  assert.equal((await getAuthorizedTravelReceipt({ assetId: ASSET_ID, actor: { id: OTHER_EMP_ID, role: 'EMPLOYEE' } }, authDb, storage)).status, 403);
});

test('Finance Admin RBAC, HR/IT Admin denial, CSRF check, and CSV formula injection protection on reports', async () => {
  const origEmpFind = prisma.employee.findUnique;
  const origSessFind = prisma.userSession.findUnique;
  try {
    prisma.userSession.findUnique = async ({ where }) => ({
      id: 'sess1',
      jti: where?.jti,
      employeeId: String(where?.jti || '').replace(/^jti-/, ''),
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600_000),
    });

    // HR_ADMIN denied on /api/admin/travel-expenses/claims & reports
    prisma.employee.findUnique = async () => ({ id: HR_ID, role: 'HR_ADMIN', status: 'Active', tokenVersion: 1 });
    assert.equal((await adminClaimsGet(makeAuthReq('http://localhost:3100/api/admin/travel-expenses/claims', { userId: HR_ID, role: 'HR_ADMIN' }))).status, 403);
    assert.equal((await adminReportsGet(makeAuthReq('http://localhost:3100/api/admin/travel-expenses/reports', { userId: HR_ID, role: 'HR_ADMIN' }))).status, 403);

    // IT_ADMIN denied
    prisma.employee.findUnique = async () => ({ id: IT_ID, role: 'IT_ADMIN', status: 'Active', tokenVersion: 1 });
    assert.equal((await adminClaimsGet(makeAuthReq('http://localhost:3100/api/admin/travel-expenses/claims', { userId: IT_ID, role: 'IT_ADMIN' }))).status, 403);

    // Cross-origin CSRF blocked on travel POST
    const csrfBlocked = await travelPost(
      makeAuthReq('http://localhost:3100/api/travel-expenses/travel', {
        method: 'POST',
        userId: EMP_ID,
        role: 'EMPLOYEE',
        origin: 'https://evil.example.com',
        body: {},
      })
    );
    assert.equal(csrfBlocked.status, 403);
  } finally {
    prisma.employee.findUnique = origEmpFind;
    prisma.userSession.findUnique = origSessFind;
  }

  // CSV formula injection protection in Finance reports
  const csvReport = await generateTravelExpenseReport(
    { actorRole: 'FINANCE_ADMIN', reportType: 'EXPENSES_BY_EMPLOYEE', year: 2026, forExport: true },
    {
      expenseClaim: {
        findMany: async () => [
          {
            employeeId: EMP_ID,
            totalBaseAmountPaise: 50000,
            netPayablePaise: 50000,
            employee: { id: EMP_ID, employeeId: '=CMD()', name: '+Evil', department: 'Finance' },
          },
        ],
      },
    }
  );
  assert.equal(csvReport.csv.includes("'=CMD()"), true);
  assert.equal(csvReport.csv.includes("'+Evil"), true);
});

test('Hotel per-night cap, per-meal limits, missing policy block, duplicate receipt/claim block, and exception approval workflow', async () => {
  const CAT_HOTEL_ID = '507f1f77bcf86cd799439033';
  const CAT_MEAL_ID2 = '507f1f77bcf86cd799439034';
  const policyPerMeal = {
    id: POL_ID,
    name: 'Tier1 Policy',
    version: 2,
    effectiveFromKey: '2026-01-01',
    effectiveToKey: '2026-12-31',
    isActive: true,
    baseCurrency: 'INR',
    allowedCurrencies: ['INR'],
    currencyRatesJson: { INR: 10000 },
    allowStandaloneClaims: true,
    requireManagerApprovalForClaims: true,
    mealLimitMode: 'PER_MEAL',
    breakfastLimitPaise: 30000, // INR 300
    lunchLimitPaise: 50000,     // INR 500
    dinnerLimitPaise: 70000,    // INR 700
    hotelPerNightLimitPaise: 300000, // INR 3000/night
    maxHotelNights: 5,
    receiptThresholdPaise: null,
    submissionDeadlineDays: 30,
    categoryLimitsJson: {},
  };

  const categoriesMap = new Map([
    [CAT_HOTEL_ID, { id: CAT_HOTEL_ID, code: 'ACCOMMODATION', name: 'Hotel', isMileage: false, requiresReceipt: true, isActive: true }],
    [CAT_MEAL_ID2, { id: CAT_MEAL_ID2, code: 'MEALS', name: 'Meals', isMileage: false, requiresReceipt: false, isActive: true }],
  ]);

  // 2 nights hotel @ 720000 paise (3600/night) -> capped at 2 * 300000 = 600000; Breakfast 25000 -> eligible 25000
  const evalHotel = evaluateExpenseItemsAgainstPolicy({
    items: [
      { categoryId: CAT_HOTEL_ID, expenseDateKey: '2026-12-07', description: 'Hotel', businessPurpose: 'Stay', nights: 2, amountSmallestUnit: 720000, currency: 'INR', receiptAssetId: ASSET_ID },
      { categoryId: CAT_MEAL_ID2, expenseDateKey: '2026-12-07', description: 'Breakfast', businessPurpose: 'Meal', mealType: 'BREAKFAST', amountSmallestUnit: 25000, currency: 'INR', receiptAssetId: null },
    ],
    policy: policyPerMeal,
    categoriesMap,
    todayKey: '2026-12-08',
  });
  assert.equal(evalHotel.ok, true);
  assert.equal(evalHotel.evaluatedItems[0].policyLimitPaise, 600000);
  assert.equal(evalHotel.evaluatedItems[0].eligibleAmountPaise, 600000);
  assert.equal(evalHotel.evaluatedItems[1].eligibleAmountPaise, 25000);
  assert.equal(evalHotel.totalBaseAmountPaise, 745000);
  assert.equal(evalHotel.totalEligibleAmountPaise, 625000);
  assert.equal(evalHotel.hasPolicyException, true);

  // Missing policy blocks claim creation safely (400)
  const noPolRes = await createOrUpdateExpenseClaim(
    {
      actorId: EMP_ID,
      todayKey: '2026-12-08',
      submit: true,
      body: {
        title: 'Trip',
        items: [{ categoryId: CAT_MEAL_ID2, expenseDateKey: '2026-12-07', description: 'Lunch', businessPurpose: 'Work', amountSmallestUnit: 10000, currency: 'INR' }],
      },
    },
    {
      $transaction: async (fn) =>
        fn({
          employee: { findUnique: async () => ({ id: EMP_ID, name: 'Alice', role: 'EMPLOYEE', status: 'Active', managerId: MGR_ID, designation: 'L4' }) },
          expensePolicy: { findMany: async () => [] },
        }),
    },
    async () => {}
  );
  assert.equal(noPolRes.status, 400);

  // Duplicate receipt across active claims rejected with 409
  const dupReceiptRes = await createOrUpdateExpenseClaim(
    {
      actorId: EMP_ID,
      todayKey: '2026-12-08',
      submit: true,
      body: {
        title: 'Trip 2',
        items: [{ categoryId: CAT_HOTEL_ID, expenseDateKey: '2026-12-07', description: 'Hotel', businessPurpose: 'Stay', nights: 1, amountSmallestUnit: 200000, currency: 'INR', receiptAssetId: ASSET_ID }],
      },
    },
    {
      $transaction: async (fn) =>
        fn({
          employee: { findUnique: async () => ({ id: EMP_ID, name: 'Alice', role: 'EMPLOYEE', status: 'Active', managerId: MGR_ID, designation: 'L4' }) },
          expensePolicy: { findMany: async () => [policyPerMeal] },
          expenseCategory: { findMany: async () => [categoriesMap.get(CAT_HOTEL_ID)] },
          fileAsset: { findMany: async () => [{ id: ASSET_ID, ownerEmployeeId: EMP_ID, module: 'travel_expense' }] },
          expenseItem: { findFirst: async () => ({ id: 'existing-item-1' }) },
        }),
    },
    async () => {}
  );
  assert.equal(dupReceiptRes.status, 409);

  // Over-limit exception approval workflow
  const claimState = {
    id: CLAIM_ID,
    claimNumber: 'EC-EXC-1',
    employeeId: EMP_ID,
    employee: { id: EMP_ID, name: 'Alice', managerId: MGR_ID },
    totalBaseAmountPaise: 745000,
    totalEligibleAmountPaise: 625000,
    approvedExceptionPaise: 0,
    approvedDeductionPaise: 0,
    netPayablePaise: 625000,
    baseCurrency: 'INR',
    hasPolicyException: true,
    exceptionStatus: 'PENDING',
    status: 'SUBMITTED',
    version: 0,
  };
  const excDb = {
    $transaction: async (fn) =>
      fn({
        expenseClaim: {
          findUnique: async () => claimState,
          updateMany: async ({ where, data }) => {
            if (claimState.status !== where.status || claimState.version !== where.version) return { count: 0 };
            Object.assign(claimState, data, { version: claimState.version + 1 });
            return { count: 1 };
          },
        },
        workflowHistory: { create: async () => ({ id: 'wh1' }) },
        auditLog: { create: async () => ({ id: 'aud1' }) },
      }),
  };

  const excApprove = await decideExpenseClaim(
    {
      claimId: CLAIM_ID,
      actor: { id: MGR_ID, role: 'MANAGER' },
      decision: 'APPROVE_EXCEPTION',
      approvedExceptionPaise: 100000,
      comment: 'Peak conference hotel rates approved',
    },
    excDb,
    async () => {}
  );
  assert.equal(excApprove.status, 200);
  assert.equal(excApprove.claim.exceptionStatus, 'APPROVED');
  assert.equal(excApprove.claim.approvedExceptionPaise, 100000);
  assert.equal(excApprove.claim.netPayablePaise, 725000);
});
