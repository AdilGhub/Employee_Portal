import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  calculateEmployeePayrollItem,
  computeMonthlyTdsPaise,
  escapeCsvCell,
  generatePayslipPdfBuffer,
  getIndianFinancialYear,
  inrToPaise,
  maskBankAccount,
  maskPan,
} from '../lib/payrollCalc.js';
import {
  createOrPreviewPayrollRun,
  createPayrollAdjustment,
  getAuthorizedPayslip,
  transitionPayrollRunStatus,
  upsertSalaryStructure,
} from '../lib/payrollService.js';
import { GET as adminRunsGet } from '../app/api/admin/payroll/runs/route.js';
import { GET as payslipByIdGet } from '../app/api/payroll/payslips/[id]/route.js';
import { POST as empTaxPost } from '../app/api/payroll/tax/route.js';

const IDS = {
  finance: '507f1f77bcf86cd799439015',
  superAdmin: '507f1f77bcf86cd799439012',
  hr: '507f1f77bcf86cd799439011',
  manager: '507f1f77bcf86cd799439014',
  itAdmin: '507f1f77bcf86cd799439016',
  employee: '507f1f77bcf86cd799439013',
  otherEmp: '507f1f77bcf86cd799439019',
};

function makeToken(sub, role, jti = sub) {
  return jwt.sign({ sub, role, jti, tokenVersion: 1 }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    issuer: 'employee-portal',
    audience: 'employee-portal-web',
    expiresIn: '1h',
  });
}

function makeRequest(url, { method = 'GET', token = null, body = null, rawBody = null, origin = 'http://localhost:3100' } = {}) {
  const headers = new Headers();
  if (token) headers.set('cookie', `portal_session=${token}`);
  if (origin) headers.set('origin', origin);
  if (body !== null || rawBody !== null) headers.set('content-type', 'application/json');
  const req = new Request(url, {
    method,
    headers,
    body: rawBody !== null ? rawBody : body !== null ? JSON.stringify(body) : undefined,
  });
  req.cookies = {
    get: (name) => (name === 'portal_session' && token ? { value: token } : undefined),
  };
  return req;
}

function createInMemoryPayrollDb() {
  let seq = 300;
  const nextId = () => `507f1f77bcf86cd799439${String(++seq).padStart(3, '0')}`;

  const state = {
    employees: [
      { id: IDS.employee, employeeId: 'EMP-001', name: 'Alice', email: 'alice@example.com', department: 'Engineering', designation: 'SWE', role: 'EMPLOYEE', status: 'Active', isDemo: false, tokenVersion: 1 },
      { id: IDS.otherEmp, employeeId: 'EMP-002', name: 'Bob', email: 'bob@example.com', department: 'Sales', designation: 'Rep', role: 'EMPLOYEE', status: 'Active', isDemo: false, tokenVersion: 1 },
      { id: IDS.finance, employeeId: 'FIN-001', name: 'Fin Admin', email: 'fin@example.com', department: 'Finance', role: 'FINANCE_ADMIN', status: 'Active', isDemo: false, tokenVersion: 1 },
      { id: IDS.hr, employeeId: 'HR-001', name: 'HR Admin', email: 'hr@example.com', department: 'HR', role: 'HR_ADMIN', status: 'Active', isDemo: false, tokenVersion: 1 },
      { id: IDS.superAdmin, employeeId: 'SA-001', name: 'Super Admin', email: 'sa@example.com', department: 'Exec', role: 'SUPER_ADMIN', status: 'Active', isDemo: false, tokenVersion: 1 },
    ],
    payrollSettings: [
      {
        id: nextId(),
        name: 'Default Policy',
        isActive: true,
        pfEnabled: true,
        pfEmployeeRateBps: 1200,
        pfEmployerRateBps: 1200,
        pfWageCeilingPaise: 1500000, // 15,000 INR
        esiEnabled: true,
        esiEmployeeRateBps: 75,
        esiEmployerRateBps: 325,
        esiGrossCeilingPaise: 2100000, // 21,000 INR
        ptEnabled: true,
        ptSlabs: [{ minGrossPaise: 1500001, maxGrossPaise: null, taxPaise: 20000 }],
      },
    ],
    salaryStructures: [],
    employeeFinancialProfiles: [
      { id: nextId(), employeeId: IDS.employee, panMasked: 'AB***1234*', bankAccountMasked: '****5678' },
    ],
    taxConfigs: [
      {
        id: nextId(),
        financialYear: '2026-27',
        newRegimeSlabs: [
          { minPaise: 0, maxPaise: 40000000, rateBps: 0 },
          { minPaise: 40000000, maxPaise: 80000000, rateBps: 500 },
          { minPaise: 80000000, maxPaise: null, rateBps: 1000 },
        ],
        oldRegimeSlabs: [{ minPaise: 0, maxPaise: 25000000, rateBps: 0 }, { minPaise: 25000000, maxPaise: null, rateBps: 2000 }],
        standardDeductionNewPaise: 7500000,
        standardDeductionOldPaise: 5000000,
        cessRateBps: 400,
        isActive: true,
      },
    ],
    taxDeclarations: [],
    leaveRequests: [
      {
        id: nextId(),
        employeeId: IDS.employee,
        status: 'APPROVED',
        dayMode: 'FULL_DAY',
        startDateKey: '2026-04-10',
        endDateKey: '2026-04-11', // 2 unpaid leave days
        leaveType: { isPaid: false },
      },
    ],
    attendanceRecords: [
      { id: nextId(), employeeId: IDS.employee, attendanceDateKey: '2026-04-15', status: 'ABSENT' }, // 1 absent day
    ],
    payrollRuns: [],
    payrollRunItems: [],
    payslips: [],
    payrollAdjustments: [],
    auditLogs: [],
  };

  function matchWhere(row, where = {}) {
    if (!where) return true;
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        if ('in' in v && !v.in.includes(row[k])) return false;
        if ('lte' in v && !(row[k] <= v.lte)) return false;
        if ('gte' in v && !(row[k] >= v.gte)) return false;
        continue;
      }
      if (row[k] !== v) return false;
    }
    return true;
  }

  function applyUpdate(row, data) {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && 'increment' in v) {
        row[k] = Number(row[k] || 0) + Number(v.increment);
      } else {
        row[k] = v;
      }
    }
  }

  let txQueue = Promise.resolve();

  function api(txState) {
    return {
      employee: {
        async findUnique({ where }) {
          return txState.employees.find((e) => matchWhere(e, where)) || null;
        },
        async findMany({ where } = {}) {
          return txState.employees.filter((e) => matchWhere(e, where)).map((e) => ({ ...e }));
        },
      },
      payrollSettings: {
        async findFirst({ where } = {}) {
          return txState.payrollSettings.find((s) => matchWhere(s, where)) || null;
        },
      },
      salaryStructure: {
        async findMany({ where } = {}) {
          return txState.salaryStructures.filter((s) => matchWhere(s, where)).map((s) => ({ ...s }));
        },
        async updateMany({ where, data }) {
          const matches = txState.salaryStructures.filter((s) => matchWhere(s, where));
          matches.forEach((m) => applyUpdate(m, data));
          return { count: matches.length };
        },
        async create({ data }) {
          const created = { id: nextId(), createdAt: new Date(), updatedAt: new Date(), ...data };
          txState.salaryStructures.push(created);
          return { ...created };
        },
      },
      employeeFinancialProfile: {
        async findMany({ where } = {}) {
          return txState.employeeFinancialProfiles.filter((p) => matchWhere(p, where)).map((p) => ({ ...p }));
        },
      },
      taxConfig: {
        async findUnique({ where }) {
          return txState.taxConfigs.find((t) => matchWhere(t, where)) || null;
        },
      },
      taxDeclaration: {
        async findMany({ where } = {}) {
          return txState.taxDeclarations.filter((d) => matchWhere(d, where)).map((d) => ({ ...d }));
        },
      },
      leaveRequest: {
        async findMany({ where } = {}) {
          return txState.leaveRequests.filter((l) => matchWhere(l, where)).map((l) => ({ ...l }));
        },
      },
      attendanceRecord: {
        async findMany({ where } = {}) {
          return txState.attendanceRecords.filter((a) => matchWhere(a, where)).map((a) => ({ ...a }));
        },
      },
      payrollRun: {
        async findUnique({ where, include } = {}) {
          const found = txState.payrollRuns.find((r) => matchWhere(r, where));
          if (!found) return null;
          const out = { ...found };
          if (include?.items) {
            out.items = txState.payrollRunItems
              .filter((i) => i.payrollRunId === found.id)
              .map((i) => ({
                ...i,
                employee: txState.employees.find((e) => e.id === i.employeeId) || null,
              }));
          }
          return out;
        },
        async findMany({ where } = {}) {
          return txState.payrollRuns.filter((r) => matchWhere(r, where)).map((r) => ({ ...r }));
        },
        async create({ data }) {
          const dup = txState.payrollRuns.find((r) => r.periodKey === data.periodKey);
          if (dup) {
            const err = new Error('Duplicate period');
            err.code = 'P2002';
            throw err;
          }
          const created = { id: nextId(), createdAt: new Date(), updatedAt: new Date(), ...data };
          txState.payrollRuns.push(created);
          return { ...created };
        },
        async update({ where, data }) {
          const row = txState.payrollRuns.find((r) => matchWhere(r, where));
          applyUpdate(row, data);
          return { ...row };
        },
        async updateMany({ where, data }) {
          const matches = txState.payrollRuns.filter((r) => matchWhere(r, where));
          matches.forEach((m) => applyUpdate(m, data));
          return { count: matches.length };
        },
      },
      payrollRunItem: {
        async deleteMany({ where }) {
          txState.payrollRunItems = txState.payrollRunItems.filter((i) => !matchWhere(i, where));
          return { count: 1 };
        },
        async createMany({ data }) {
          for (const item of data) {
            txState.payrollRunItems.push({ id: nextId(), createdAt: new Date(), ...item });
          }
          return { count: data.length };
        },
      },
      payslip: {
        async findUnique({ where }) {
          return txState.payslips.find((p) => matchWhere(p, where)) || null;
        },
        async createMany({ data }) {
          for (const p of data) {
            const dup = txState.payslips.find(
              (x) => x.employeeId === p.employeeId && x.periodKey === p.periodKey
            );
            if (dup) {
              const err = new Error('Duplicate payslip');
              err.code = 'P2002';
              throw err;
            }
            txState.payslips.push({ id: nextId(), generatedAt: new Date(), ...p });
          }
          return { count: data.length };
        },
      },
      payrollAdjustment: {
        async create({ data }) {
          const created = { id: nextId(), createdAt: new Date(), ...data };
          txState.payrollAdjustments.push(created);
          return { ...created };
        },
      },
      auditLog: {
        async create({ data }) {
          const created = { id: nextId(), createdAt: new Date(), ...data };
          txState.auditLogs.push(created);
          return { ...created };
        },
      },
      async $transaction(fn) {
        const run = async () => {
          const snap = structuredClone(txState);
          try {
            return await fn(api(txState));
          } catch (err) {
            Object.assign(txState, snap);
            throw err;
          }
        };
        const res = txQueue.then(run, run);
        txQueue = res.catch(() => {});
        return res;
      },
    };
  }

  return { state, db: api(state) };
}

test('Indian FY, masking, integer-paise payroll calculation, PF/ESI/PT, and TDS slabs', () => {
  assert.equal(getIndianFinancialYear(2026, 4), '2026-27');
  assert.equal(getIndianFinancialYear(2026, 3), '2025-26');
  assert.equal(maskPan('ABCDE1234F'), 'AB***1234*');
  assert.equal(maskBankAccount('123456789012'), '****9012');
  assert.equal(escapeCsvCell('=SUM(A1)'), '"\'=SUM(A1)"');

  const calc = calculateEmployeePayrollItem({
    structure: {
      basicPaise: inrToPaise(20000),
      hraPaise: inrToPaise(8000),
      specialAllowancePaise: inrToPaise(2000),
      otherEarningsPaise: 0,
      pfEligible: true,
      esiEligible: true,
      ptEligible: true,
    },
    settings: {
      pfEnabled: true,
      pfEmployeeRateBps: 1200,
      pfEmployerRateBps: 1200,
      pfWageCeilingPaise: inrToPaise(15000),
      esiEnabled: true,
      esiEmployeeRateBps: 75,
      esiEmployerRateBps: 325,
      esiGrossCeilingPaise: inrToPaise(21000),
      ptEnabled: true,
      ptSlabs: [{ minGrossPaise: inrToPaise(15000), maxGrossPaise: null, taxPaise: inrToPaise(200) }],
    },
    calendarDays: 30,
    unpaidLeaveDays: 0,
    attendanceAbsentDays: 0,
    monthlyTdsPaise: inrToPaise(500),
  });

  assert.equal(calc.grossEarningsPaise, inrToPaise(30000));
  // PF capped at 15,000 * 12% = 1,800 INR
  assert.equal(calc.pfEmployeePaise, inrToPaise(1800));
  // ESI not applicable above 21,000 ceiling
  assert.equal(calc.esiEmployeePaise, 0);
  // PT = 200 INR
  assert.equal(calc.professionalTaxPaise, inrToPaise(200));
  assert.equal(calc.tdsPaise, inrToPaise(500));
  assert.equal(calc.netPayPaise, inrToPaise(27500));

  const tds = computeMonthlyTdsPaise({
    annualGrossPaise: inrToPaise(900000),
    declaration: { regime: 'NEW', status: 'VERIFIED' },
    taxConfig: {
      standardDeductionNewPaise: inrToPaise(75000),
      cessRateBps: 400,
      newRegimeSlabs: [
        { minPaise: 0, maxPaise: inrToPaise(400000), rateBps: 0 },
        { minPaise: inrToPaise(400000), maxPaise: inrToPaise(800000), rateBps: 500 },
        { minPaise: inrToPaise(800000), maxPaise: null, rateBps: 1000 },
      ],
    },
  });
  assert.ok(tds > 0);
});

test('Salary revision history, LOP integration, concurrent finalization, immutability, and adjustments', async () => {
  const { state, db } = createInMemoryPayrollDb();

  // Create initial structure then revise it -> previous becomes isCurrent: false
  const s1 = await upsertSalaryStructure(
    {
      actorId: IDS.finance,
      body: { employeeId: IDS.employee, effectiveFromDateKey: '2026-01-01', basicInr: 20000, hraInr: 10000 },
    },
    db
  );
  assert.equal(s1.status, 201);
  const s2 = await upsertSalaryStructure(
    {
      actorId: IDS.finance,
      body: { employeeId: IDS.employee, effectiveFromDateKey: '2026-04-01', basicInr: 25000, hraInr: 12000, revisionReason: 'Annual increment' },
    },
    db
  );
  assert.equal(s2.status, 201);
  assert.equal(state.salaryStructures.filter((s) => s.isCurrent).length, 1);
  assert.equal(state.salaryStructures[0].isCurrent, false);

  // Create 2026-04 run (2026-04-10 Fri = 1 unpaid day [Sat Apr 11 skipped] + 1 absent day Apr 15 = 2 LOP days)
  const runRes = await createOrPreviewPayrollRun(
    { periodKey: '2026-04', actorId: IDS.finance },
    db
  );
  assert.equal(runRes.status, 201);
  assert.equal(runRes.payrollRun.totalLopDays, 2);
  const runId = runRes.payrollRun.id;

  // Transition DRAFT -> APPROVED
  const appRes = await transitionPayrollRunStatus(
    { runId, actorId: IDS.finance, targetStatus: 'APPROVED' },
    db,
    async () => {}
  );
  assert.equal(appRes.status, 200);

  // Concurrent finalization: only one succeeds (200), second gets 409
  const [f1, f2] = await Promise.all([
    transitionPayrollRunStatus({ runId, actorId: IDS.finance, targetStatus: 'FINALIZED' }, db, async () => {}),
    transitionPayrollRunStatus({ runId, actorId: IDS.superAdmin, targetStatus: 'FINALIZED' }, db, async () => {}),
  ]);
  assert.deepEqual([f1.status, f2.status].sort(), [200, 409]);
  assert.equal(state.payslips.length, 1);

  // Finalized run is immutable (cannot recalculate -> 409)
  const recalcFinal = await createOrPreviewPayrollRun(
    { periodKey: '2026-04', actorId: IDS.finance },
    db
  );
  assert.equal(recalcFinal.status, 409);

  // Post-finalization adjustment succeeds cleanly
  const adjRes = await createPayrollAdjustment(
    {
      runId,
      actorId: IDS.finance,
      body: { employeeId: IDS.employee, type: 'BONUS', deltaNetInr: 2500, reason: 'Spot bonus' },
    },
    db
  );
  assert.equal(adjRes.status, 201);

  // Payslip access: owner & FINANCE_ADMIN allowed, HR_ADMIN & other employee denied
  const slipId = state.payslips[0].id;
  assert.equal((await getAuthorizedPayslip({ payslipId: slipId, viewer: { id: IDS.employee, role: 'EMPLOYEE' } }, db)).status, 200);
  assert.equal((await getAuthorizedPayslip({ payslipId: slipId, viewer: { id: IDS.finance, role: 'FINANCE_ADMIN' } }, db)).status, 200);
  assert.equal((await getAuthorizedPayslip({ payslipId: slipId, viewer: { id: IDS.hr, role: 'HR_ADMIN' } }, db)).status, 403);
  assert.equal((await getAuthorizedPayslip({ payslipId: slipId, viewer: { id: IDS.otherEmp, role: 'EMPLOYEE' } }, db)).status, 403);

  // PDF generation succeeds
  const pdf = generatePayslipPdfBuffer(state.payslips[0]);
  assert.ok(pdf.subarray(0, 5).toString('utf8') === '%PDF-');
});

test('Payroll API routes enforce FINANCE_ADMIN/SUPER_ADMIN RBAC (HR_ADMIN denied), CSRF, and malformed JSON', async () => {
  const hadPayrollRun = Boolean(prisma.payrollRun);
  const hadPayslip = Boolean(prisma.payslip);
  if (!prisma.payrollRun) prisma.payrollRun = {};
  if (!prisma.payslip) prisma.payslip = {};

  const saved = {
    empFindUnique: prisma.employee.findUnique,
    sessionFindUnique: prisma.userSession.findUnique,
    runFindMany: prisma.payrollRun.findMany,
    payslipFindUnique: prisma.payslip.findUnique,
  };

  const { state, db } = createInMemoryPayrollDb();
  state.payslips.push({
    id: '507f1f77bcf86cd799439777',
    employeeId: IDS.employee,
    periodKey: '2026-04',
    financialYear: '2026-27',
    employeeCodeSnapshot: 'EMP-001',
    employeeNameSnapshot: 'Alice',
    departmentSnapshot: 'Engineering',
    grossEarningsPaise: 3000000,
    totalDeductionsPaise: 250000,
    netPayPaise: 2750000,
    lopDays: 0,
    earningsBreakdown: {},
    deductionsBreakdown: {},
  });

  prisma.employee.findUnique = db.employee.findUnique;
  prisma.userSession.findUnique = async ({ where }) => ({
    id: '507f1f77bcf86cd799439099',
    jti: where.jti,
    employeeId: where.jti,
    expiresAt: new Date(Date.now() + 3600_000),
  });
  prisma.payrollRun.findMany = db.payrollRun.findMany;
  prisma.payslip.findUnique = db.payslip.findUnique;

  try {
    const finToken = makeToken(IDS.finance, 'FINANCE_ADMIN', IDS.finance);
    const hrToken = makeToken(IDS.hr, 'HR_ADMIN', IDS.hr);
    const empToken = makeToken(IDS.employee, 'EMPLOYEE', IDS.employee);
    const otherToken = makeToken(IDS.otherEmp, 'EMPLOYEE', IDS.otherEmp);

    // HR_ADMIN and EMPLOYEE denied on admin payroll -> 403
    assert.equal((await adminRunsGet(makeRequest('http://localhost:3100/api/admin/payroll/runs', { token: hrToken }))).status, 403);
    assert.equal((await adminRunsGet(makeRequest('http://localhost:3100/api/admin/payroll/runs', { token: empToken }))).status, 403);

    // FINANCE_ADMIN allowed -> 200
    assert.equal((await adminRunsGet(makeRequest('http://localhost:3100/api/admin/payroll/runs', { token: finToken }))).status, 200);

    // Employee cannot download another employee's payslip -> 403; owner PDF -> 200
    assert.equal(
      (await payslipByIdGet(makeRequest('http://localhost:3100/api/payroll/payslips/507f1f77bcf86cd799439777', { token: otherToken }), { params: Promise.resolve({ id: '507f1f77bcf86cd799439777' }) })).status,
      403
    );
    const pdfRes = await payslipByIdGet(
      makeRequest('http://localhost:3100/api/payroll/payslips/507f1f77bcf86cd799439777?format=pdf', { token: empToken }),
      { params: Promise.resolve({ id: '507f1f77bcf86cd799439777' }) }
    );
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');

    // CSRF and malformed JSON on tax declaration
    assert.equal(
      (await empTaxPost(makeRequest('http://localhost:3100/api/payroll/tax', { method: 'POST', token: empToken, origin: 'https://evil.example', body: {} }))).status,
      403
    );
    assert.equal(
      (await empTaxPost(makeRequest('http://localhost:3100/api/payroll/tax', { method: 'POST', token: empToken, rawBody: '{bad' }))).status,
      400
    );
  } finally {
    prisma.employee.findUnique = saved.empFindUnique;
    prisma.userSession.findUnique = saved.sessionFindUnique;
    if (hadPayrollRun) prisma.payrollRun.findMany = saved.runFindMany;
    else delete prisma.payrollRun;
    if (hadPayslip) prisma.payslip.findUnique = saved.payslipFindUnique;
    else delete prisma.payslip;
  }
});

test('LOP calculation prevents double-deduction, skips weekends/holidays, respects joiningDate, WFH, INCOMPLETE, and effective-date structures', async () => {
  const { state, db } = createInMemoryPayrollDb();

  // Add WorkSchedulePolicy (Sat/Sun off) and Holiday (2026-04-14)
  state.workSchedulePolicies = [{ id: 'sch-1', location: 'ALL', weekendDays: [0, 6], isActive: true }];
  state.holidays = [{ id: 'hol-1', dateKey: '2026-04-14', location: 'ALL', isOptional: false }];
  state.wfhRequests = [
    { id: 'wfh-1', employeeId: IDS.employee, status: 'APPROVED', dayMode: 'FULL_DAY', startDateKey: '2026-04-20', endDateKey: '2026-04-20' },
  ];

  // Clear default leaves/attendance and set exact edge cases for April 2026:
  // 2026-04-10 (Fri) - 2026-04-13 (Mon): Unpaid leave -> Sat Apr 11 & Sun Apr 12 MUST be skipped = 2 unpaid days!
  // 2026-04-10 also has ABSENT attendance -> MUST NOT double-deduct!
  // 2026-04-14 (Tue): Holiday + ABSENT -> 0 LOP!
  // 2026-04-15 (Wed): ABSENT (no leave/WFH) -> 1 LOP!
  // 2026-04-16 (Thu): INCOMPLETE -> 0 LOP!
  // 2026-04-20 (Mon): Approved WFH + ABSENT -> 0 LOP!
  state.leaveRequests = [
    {
      id: 'lr-span',
      employeeId: IDS.employee,
      status: 'APPROVED',
      dayMode: 'FULL_DAY',
      startDateKey: '2026-04-10',
      endDateKey: '2026-04-13',
      leaveType: { isPaid: false },
    },
  ];
  state.attendanceRecords = [
    { id: 'ar-1', employeeId: IDS.employee, attendanceDateKey: '2026-04-10', status: 'ABSENT' },
    { id: 'ar-2', employeeId: IDS.employee, attendanceDateKey: '2026-04-14', status: 'ABSENT' },
    { id: 'ar-3', employeeId: IDS.employee, attendanceDateKey: '2026-04-15', status: 'ABSENT' },
    { id: 'ar-4', employeeId: IDS.employee, attendanceDateKey: '2026-04-16', status: 'INCOMPLETE' },
    { id: 'ar-5', employeeId: IDS.employee, attendanceDateKey: '2026-04-20', status: 'ABSENT' },
  ];

  // Add April structure AND a future May revision (May isCurrent=true, April isCurrent=false)
  state.salaryStructures.push(
    {
      id: 'str-apr',
      employeeId: IDS.employee,
      effectiveFromDateKey: '2026-04-01',
      effectiveToDateKey: '2026-04-30',
      isCurrent: false,
      basicPaise: inrToPaise(20000),
      hraPaise: inrToPaise(10000),
      specialAllowancePaise: 0,
      otherEarningsPaise: 0,
      pfEligible: true,
      esiEligible: false,
      ptEligible: false,
    },
    {
      id: 'str-may',
      employeeId: IDS.employee,
      effectiveFromDateKey: '2026-05-01',
      effectiveToDateKey: null,
      isCurrent: true,
      basicPaise: inrToPaise(50000),
      hraPaise: inrToPaise(20000),
      specialAllowancePaise: 0,
      otherEarningsPaise: 0,
      pfEligible: true,
      esiEligible: false,
      ptEligible: false,
    }
  );

  // Mid-month joiner Bob (joined 2026-04-16 -> 15 pre-joining days)
  state.employees[1].joiningDate = new Date('2026-04-16T00:00:00.000Z');
  state.salaryStructures.push({
    id: 'str-bob',
    employeeId: IDS.otherEmp,
    effectiveFromDateKey: '2026-04-16',
    effectiveToDateKey: null,
    isCurrent: true,
    basicPaise: inrToPaise(30000),
    hraPaise: 0,
    specialAllowancePaise: 0,
    otherEarningsPaise: 0,
    pfEligible: false,
    esiEligible: false,
    ptEligible: false,
  });

  db.wfhRequest = {
    async findMany() {
      return state.wfhRequests;
    },
  };
  db.workSchedulePolicy = {
    async findMany() {
      return state.workSchedulePolicies;
    },
  };
  db.holiday = {
    async findMany() {
      return state.holidays;
    },
  };

  const preview = await createOrPreviewPayrollRun(
    { periodKey: '2026-04', actorId: IDS.finance, previewOnly: true },
    db
  );
  assert.equal(preview.status, 200);

  const aliceItem = preview.preview.items.find((i) => i.employee.id === IDS.employee);
  // Alice picked April structure (30,000 gross, NOT May's 70,000) and has 2 unpaid + 1 absent = 3 LOP days!
  assert.equal(aliceItem.structure.id, 'str-apr');
  assert.equal(aliceItem.unpaidLeaveDays, 2);
  assert.equal(aliceItem.attendanceAbsentDays, 1);
  assert.equal(aliceItem.lopDays, 3);
  assert.equal(aliceItem.grossEarningsPaise, inrToPaise(27000));

  const bobItem = preview.preview.items.find((i) => i.employee.id === IDS.otherEmp);
  assert.equal(bobItem.lopDays, 15);
  assert.equal(bobItem.payableDays, 15);
  assert.equal(bobItem.grossEarningsPaise, inrToPaise(15000));
});

test('All 6 roles RBAC and invalid ?format parameter validation', async () => {
  const hadPayrollRun = Boolean(prisma.payrollRun);
  const hadPayslip = Boolean(prisma.payslip);
  if (!prisma.payrollRun) prisma.payrollRun = {};
  if (!prisma.payslip) prisma.payslip = {};

  const saved = {
    empFindUnique: prisma.employee.findUnique,
    sessionFindUnique: prisma.userSession.findUnique,
    runFindMany: prisma.payrollRun.findMany,
    payslipFindUnique: prisma.payslip.findUnique,
  };

  const rolesMap = {
    [IDS.finance]: { id: IDS.finance, role: 'FINANCE_ADMIN', status: 'Active', tokenVersion: 1 },
    [IDS.superAdmin]: { id: IDS.superAdmin, role: 'SUPER_ADMIN', status: 'Active', tokenVersion: 1 },
    [IDS.hr]: { id: IDS.hr, role: 'HR_ADMIN', status: 'Active', tokenVersion: 1 },
    [IDS.manager]: { id: IDS.manager, role: 'MANAGER', status: 'Active', tokenVersion: 1 },
    [IDS.itAdmin]: { id: IDS.itAdmin, role: 'IT_ADMIN', status: 'Active', tokenVersion: 1 },
    [IDS.employee]: { id: IDS.employee, role: 'EMPLOYEE', status: 'Active', tokenVersion: 1 },
  };

  prisma.employee.findUnique = async ({ where }) => rolesMap[where.id] || null;
  prisma.userSession.findUnique = async ({ where }) => ({
    id: '507f1f77bcf86cd799439099',
    jti: where.jti,
    employeeId: where.jti,
    expiresAt: new Date(Date.now() + 3600_000),
  });
  prisma.payrollRun.findMany = async () => [];
  prisma.payslip.findUnique = async () => ({
    id: '507f1f77bcf86cd799439777',
    employeeId: IDS.employee,
    periodKey: '2026-04',
  });

  try {
    // Allowed: FINANCE_ADMIN, SUPER_ADMIN
    for (const [id, role] of [[IDS.finance, 'FINANCE_ADMIN'], [IDS.superAdmin, 'SUPER_ADMIN']]) {
      const res = await adminRunsGet(
        makeRequest('http://localhost:3100/api/admin/payroll/runs', { token: makeToken(id, role, id) })
      );
      assert.equal(res.status, 200);
    }

    // Denied: HR_ADMIN, MANAGER, IT_ADMIN, EMPLOYEE
    for (const [id, role] of [
      [IDS.hr, 'HR_ADMIN'],
      [IDS.manager, 'MANAGER'],
      [IDS.itAdmin, 'IT_ADMIN'],
      [IDS.employee, 'EMPLOYEE'],
    ]) {
      const res = await adminRunsGet(
        makeRequest('http://localhost:3100/api/admin/payroll/runs', { token: makeToken(id, role, id) })
      );
      assert.equal(res.status, 403);
    }

    // Invalid ?format=xml on payslip endpoint -> 400
    const badFmt = await payslipByIdGet(
      makeRequest('http://localhost:3100/api/payroll/payslips/507f1f77bcf86cd799439777?format=xml', {
        token: makeToken(IDS.employee, 'EMPLOYEE', IDS.employee),
      }),
      { params: Promise.resolve({ id: '507f1f77bcf86cd799439777' }) }
    );
    assert.equal(badFmt.status, 400);
  } finally {
    prisma.employee.findUnique = saved.empFindUnique;
    prisma.userSession.findUnique = saved.sessionFindUnique;
    if (hadPayrollRun) prisma.payrollRun.findMany = saved.runFindMany;
    else delete prisma.payrollRun;
    if (hadPayslip) prisma.payslip.findUnique = saved.payslipFindUnique;
    else delete prisma.payslip;
  }
});
