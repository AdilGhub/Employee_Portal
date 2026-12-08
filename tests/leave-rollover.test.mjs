import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import {
  calculateRolloverForBalance,
  executeAnnualRollover,
  getRolloverRunDetails,
  listRolloverRuns,
  previewAnnualRollover,
  resumeAnnualRollover,
  validateRolloverYears,
} from '../lib/leaveRolloverService.js';
import { GET as rolloverPreviewGet } from '../app/api/admin/leave/rollover/preview/route.js';
import { GET as rolloverListGet, POST as rolloverExecutePost } from '../app/api/admin/leave/rollover/route.js';
import { GET as rolloverDetailsGet } from '../app/api/admin/leave/rollover/[id]/route.js';
import { POST as rolloverResumePost } from '../app/api/admin/leave/rollover/[id]/resume/route.js';

const IDS = {
  hr: '507f1f77bcf86cd799439011',
  superAdmin: '507f1f77bcf86cd799439012',
  employee: '507f1f77bcf86cd799439013',
  manager: '507f1f77bcf86cd799439014',
  finance: '507f1f77bcf86cd799439015',
  itAdmin: '507f1f77bcf86cd799439016',
  emp2: '507f1f77bcf86cd799439017',
  empMidYear: '507f1f77bcf86cd799439018',
  empInactive: '507f1f77bcf86cd799439019',
  annualType: '507f1f77bcf86cd799439021',
  sickType: '507f1f77bcf86cd799439022',
  unpaidType: '507f1f77bcf86cd799439023',
  compOffType: '507f1f77bcf86cd799439024',
  inactiveType: '507f1f77bcf86cd799439025',
  probationOnlyType: '507f1f77bcf86cd799439026',
  run1: '507f1f77bcf86cd799439091',
};

function makeToken(sub, role, jti = 'jti-rollover-1') {
  return jwt.sign({ sub, role, jti, tokenVersion: 1 }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    issuer: 'employee-portal',
    audience: 'employee-portal-web',
    expiresIn: '1h',
  });
}

function makeRequest(
  url,
  { method = 'GET', token = null, body = null, rawBody = null, origin = 'http://localhost:3100' } = {}
) {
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

function createInMemoryRolloverDb(seed = {}) {
  let seq = 100;
  const nextId = (prefix = '507f1f77bcf86cd799439') => `${prefix}${String(++seq).padStart(3, '0')}`;

  const state = {
    employees: structuredClone(seed.employees || seed.users || []),
    leaveTypes: structuredClone(seed.leaveTypes || []),
    leaveBalances: structuredClone(seed.leaveBalances || []),
    employeeLeaveEligibilities: structuredClone(seed.employeeLeaveEligibilities || []),
    leaveBalanceAdjustments: structuredClone(seed.leaveBalanceAdjustments || []),
    leaveRolloverRuns: structuredClone(seed.leaveRolloverRuns || []),
    leaveRolloverItems: structuredClone(seed.leaveRolloverItems || []),
    auditLogs: [],
    failOnAuditLogForEmployeeId: seed.failOnAuditLogForEmployeeId || null,
    failOnBalanceUpdateForEmployeeId: seed.failOnBalanceUpdateForEmployeeId || null,
  };

  function matchWhere(row, where = {}) {
    if (!where) return true;
    for (const [k, v] of Object.entries(where)) {
      if (v === undefined) continue;
      if (k === 'OR' && Array.isArray(v)) {
        if (!v.some((sub) => matchWhere(row, sub))) return false;
        continue;
      }
      if (k === 'employeeId_leaveTypeId_year') {
        if (
          row.employeeId !== v.employeeId ||
          row.leaveTypeId !== v.leaveTypeId ||
          row.year !== v.year
        ) {
          return false;
        }
        continue;
      }
      if (k === 'rolloverRunId_employeeId_leaveTypeId') {
        if (
          row.rolloverRunId !== v.rolloverRunId ||
          row.employeeId !== v.employeeId ||
          row.leaveTypeId !== v.leaveTypeId
        ) {
          return false;
        }
        continue;
      }
      if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        if ('in' in v && !v.in.includes(row[k])) return false;
        if ('not' in v && row[k] === v.not) return false;
        if ('lte' in v) {
          if (row[k] == null) return false;
          const rowVal = row[k] instanceof Date ? row[k].getTime() : row[k];
          const cmpVal = v.lte instanceof Date ? v.lte.getTime() : v.lte;
          if (!(rowVal <= cmpVal)) return false;
        }
        if ('gt' in v) {
          if (row[k] == null) return false;
          const rowVal = row[k] instanceof Date ? row[k].getTime() : row[k];
          const cmpVal = v.gt instanceof Date ? v.gt.getTime() : v.gt;
          if (!(rowVal > cmpVal)) return false;
        }
        continue;
      }
      if (row[k] !== v) return false;
    }
    return true;
  }

  function applyUpdateData(row, data) {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && 'increment' in v) {
        row[k] = Number(row[k] || 0) + Number(v.increment);
      } else {
        row[k] = v;
      }
    }
    row.updatedAt = new Date();
  }

  function cloneWithRelations(txState) {
    const api = {
      employee: {
        async findMany({ where } = {}) {
          return txState.employees.filter((u) => matchWhere(u, where)).map((u) => ({ ...u }));
        },
        async findUnique({ where }) {
          const found = txState.employees.find((u) => matchWhere(u, where));
          return found ? { ...found } : null;
        },
      },
      employeeLeaveEligibility: {
        async findMany({ where } = {}) {
          return txState.employeeLeaveEligibilities
            .filter((e) => matchWhere(e, where))
            .map((e) => ({ ...e }));
        },
      },
      leaveType: {
        async findMany({ where } = {}) {
          return txState.leaveTypes.filter((lt) => matchWhere(lt, where)).map((lt) => ({ ...lt }));
        },
      },
      leaveBalance: {
        async findMany({ where } = {}) {
          return txState.leaveBalances
            .filter((b) => matchWhere(b, where))
            .map((b) => ({ ...b }));
        },
        async findUnique({ where }) {
          const found = txState.leaveBalances.find((b) => matchWhere(b, where));
          return found ? { ...found } : null;
        },
        async create({ data }) {
          const dup = txState.leaveBalances.find(
            (b) =>
              b.employeeId === data.employeeId &&
              b.leaveTypeId === data.leaveTypeId &&
              b.year === data.year
          );
          if (dup) {
            const err = new Error('Unique constraint failed');
            err.code = 'P2002';
            throw err;
          }
          const created = {
            id: data.id || nextId(),
            allocatedDays: 0,
            carriedForwardDays: 0,
            adjustedDays: 0,
            usedDays: 0,
            pendingDays: 0,
            availableDays: 0,
            version: 1,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          txState.leaveBalances.push(created);
          return { ...created };
        },
        async updateMany({ where, data }) {
          const matches = txState.leaveBalances.filter((b) => matchWhere(b, where));
          if (
            txState.failOnBalanceUpdateForEmployeeId &&
            (where.employeeId === txState.failOnBalanceUpdateForEmployeeId ||
              matches.some((b) => b.employeeId === txState.failOnBalanceUpdateForEmployeeId))
          ) {
            throw new Error('Simulated balance update failure');
          }
          for (const row of matches) {
            applyUpdateData(row, data);
          }
          return { count: matches.length };
        },
      },
      leaveBalanceAdjustment: {
        async create({ data }) {
          const created = { id: nextId(), createdAt: new Date(), ...data };
          txState.leaveBalanceAdjustments.push(created);
          return { ...created };
        },
      },
      leaveRolloverRun: {
        async findUnique({ where }) {
          const found = txState.leaveRolloverRuns.find((r) => matchWhere(r, where));
          return found ? { ...found } : null;
        },
        async findMany() {
          return [...txState.leaveRolloverRuns]
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
            .map((r) => ({ ...r }));
        },
        async create({ data }) {
          const dup = txState.leaveRolloverRuns.find(
            (r) => r.idempotencyKey === data.idempotencyKey
          );
          if (dup) {
            const err = new Error('Unique constraint failed on idempotencyKey');
            err.code = 'P2002';
            throw err;
          }
          const created = {
            id: data.id || nextId(),
            appliedItems: 0,
            failedItems: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          txState.leaveRolloverRuns.push(created);
          return { ...created };
        },
        async update({ where, data }) {
          const row = txState.leaveRolloverRuns.find((r) => matchWhere(r, where));
          if (!row) throw new Error('Run not found');
          applyUpdateData(row, data);
          return { ...row };
        },
        async updateMany({ where, data }) {
          const matches = txState.leaveRolloverRuns.filter((r) => matchWhere(r, where));
          for (const row of matches) {
            applyUpdateData(row, data);
          }
          return { count: matches.length };
        },
      },
      leaveRolloverItem: {
        async create({ data }) {
          const dup = txState.leaveRolloverItems.find(
            (i) =>
              i.rolloverRunId === data.rolloverRunId &&
              i.employeeId === data.employeeId &&
              i.leaveTypeId === data.leaveTypeId
          );
          if (dup) {
            const err = new Error('Unique constraint failed on rollover item');
            err.code = 'P2002';
            throw err;
          }
          const created = {
            id: data.id || nextId(),
            status: 'PENDING',
            errorMessage: null,
            appliedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          txState.leaveRolloverItems.push(created);
          return { ...created };
        },
        async createMany({ data }) {
          const list = Array.isArray(data) ? data : [];
          for (const item of list) {
            const dup = txState.leaveRolloverItems.find(
              (i) =>
                i.rolloverRunId === item.rolloverRunId &&
                i.employeeId === item.employeeId &&
                i.leaveTypeId === item.leaveTypeId
            );
            if (dup) {
              const err = new Error('Unique constraint failed on rollover item');
              err.code = 'P2002';
              throw err;
            }
            txState.leaveRolloverItems.push({
              id: item.id || nextId(),
              status: 'PENDING',
              errorMessage: null,
              appliedAt: null,
              createdAt: new Date(),
              updatedAt: new Date(),
              ...item,
            });
          }
          return { count: list.length };
        },
        async findMany({ where, orderBy, take, skip } = {}) {
          let rows = txState.leaveRolloverItems.filter((i) => matchWhere(i, where));
          if (orderBy?.id === 'asc') {
            rows.sort((a, b) => String(a.id).localeCompare(String(b.id)));
          }
          if (typeof skip === 'number') rows = rows.slice(skip);
          if (typeof take === 'number') rows = rows.slice(0, take);
          return rows.map((i) => ({
            ...i,
            employee:
              txState.employees.find((u) => u.id === i.employeeId) || null,
            leaveType:
              txState.leaveTypes.find((lt) => lt.id === i.leaveTypeId) || null,
          }));
        },
        async count({ where }) {
          return txState.leaveRolloverItems.filter((i) => matchWhere(i, where)).length;
        },
        async update({ where, data }) {
          const row = txState.leaveRolloverItems.find((i) => matchWhere(i, where));
          if (!row) throw new Error('Item not found');
          applyUpdateData(row, data);
          return { ...row };
        },
        async updateMany({ where, data }) {
          const matches = txState.leaveRolloverItems.filter((i) => matchWhere(i, where));
          for (const row of matches) {
            applyUpdateData(row, data);
          }
          return { count: matches.length };
        },
      },
      auditLog: {
        async create({ data }) {
          if (
            txState.failOnAuditLogForEmployeeId &&
            data.metadata?.employeeId === txState.failOnAuditLogForEmployeeId
          ) {
            throw new Error('Simulated audit log failure');
          }
          const created = { id: nextId(), createdAt: new Date(), ...data };
          txState.auditLogs.push(created);
          return { ...created };
        },
      },
      async $transaction(fn) {
        const snapshot = structuredClone(txState);
        try {
          const txApi = cloneWithRelations(txState);
          return await fn(txApi);
        } catch (err) {
          // Atomic rollback of in-memory state on transaction failure
          Object.assign(txState, snapshot);
          throw err;
        }
      },
    };
    return api;
  }

  return { state, db: cloneWithRelations(state) };
}

function buildStandardSeed() {
  return {
    users: [
      {
        id: IDS.employee,
        name: 'Alice Worker',
        email: 'alice@example.com',
        employeeId: 'EMP-001',
        role: 'EMPLOYEE',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2023-01-15T00:00:00Z'),
        tokenVersion: 1,
      },
      {
        id: IDS.emp2,
        name: 'Bob Worker',
        email: 'bob@example.com',
        employeeId: 'EMP-002',
        role: 'EMPLOYEE',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2024-03-01T00:00:00Z'),
        tokenVersion: 1,
      },
      {
        id: IDS.empMidYear,
        name: 'Carol Midyear',
        email: 'carol@example.com',
        employeeId: 'EMP-003',
        role: 'EMPLOYEE',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2026-07-01T00:00:00Z'),
        tokenVersion: 1,
      },
      {
        id: IDS.empInactive,
        name: 'Dave Inactive',
        email: 'dave@example.com',
        employeeId: 'EMP-004',
        role: 'EMPLOYEE',
        status: 'Inactive',
        employmentType: 'Full-Time',
        joiningDate: new Date('2022-01-01T00:00:00Z'),
        tokenVersion: 1,
      },
    ],
    leaveTypes: [
      {
        id: IDS.annualType,
        code: 'ANNUAL',
        name: 'Annual Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 24,
        carryForwardAllowed: true,
        maxCarryForwardDays: 10,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
      {
        id: IDS.sickType,
        code: 'SICK',
        name: 'Sick Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 10,
        carryForwardAllowed: false,
        maxCarryForwardDays: 0,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
      {
        id: IDS.unpaidType,
        code: 'UNPAID',
        name: 'Unpaid Leave',
        isPaid: false,
        isActive: true,
        tracksBalance: false,
        usesCreditLedger: false,
        annualAllocation: 0,
        carryForwardAllowed: true,
        maxCarryForwardDays: 5,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
      {
        id: IDS.compOffType,
        code: 'COMP_OFF',
        name: 'Compensatory Off',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: true,
        annualAllocation: 0,
        carryForwardAllowed: true,
        maxCarryForwardDays: 5,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
      {
        id: IDS.inactiveType,
        code: 'LEGACY',
        name: 'Legacy Leave',
        isPaid: true,
        isActive: false,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 12,
        carryForwardAllowed: true,
        maxCarryForwardDays: 5,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
      {
        id: IDS.probationOnlyType,
        code: 'SENIOR',
        name: 'Senior Bonus Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 12,
        carryForwardAllowed: true,
        maxCarryForwardDays: 4,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 365,
      },
    ],
    leaveBalances: [
      // Alice: 14 available, 2 pending -> should cap at 10 (pending excluded)
      {
        id: 'bal-alice-annual-2025',
        employeeId: IDS.employee,
        leaveTypeId: IDS.annualType,
        year: 2025,
        allocatedDays: 24,
        carriedForwardDays: 0,
        adjustedDays: 0,
        usedDays: 8,
        pendingDays: 2,
        availableDays: 14,
        version: 1,
      },
      // Bob: -2 available (overdrawn) -> 0 carried forward
      {
        id: 'bal-bob-annual-2025',
        employeeId: IDS.emp2,
        leaveTypeId: IDS.annualType,
        year: 2025,
        allocatedDays: 24,
        carriedForwardDays: 0,
        adjustedDays: 0,
        usedDays: 26,
        pendingDays: 0,
        availableDays: -2,
        version: 1,
      },
      // Alice sick leave (carryForwardAllowed: false) -> excluded
      {
        id: 'bal-alice-sick-2025',
        employeeId: IDS.employee,
        leaveTypeId: IDS.sickType,
        year: 2025,
        allocatedDays: 10,
        carriedForwardDays: 0,
        adjustedDays: 0,
        usedDays: 0,
        pendingDays: 0,
        availableDays: 10,
        version: 1,
      },
      // Alice comp-off (usesCreditLedger: true) -> excluded
      {
        id: 'bal-alice-compoff-2025',
        employeeId: IDS.employee,
        leaveTypeId: IDS.compOffType,
        year: 2025,
        allocatedDays: 0,
        carriedForwardDays: 0,
        adjustedDays: 3,
        usedDays: 0,
        pendingDays: 0,
        availableDays: 3,
        version: 1,
      },
      // Alice inactive leave type -> excluded
      {
        id: 'bal-alice-inactive-2025',
        employeeId: IDS.employee,
        leaveTypeId: IDS.inactiveType,
        year: 2025,
        allocatedDays: 12,
        carriedForwardDays: 0,
        adjustedDays: 0,
        usedDays: 0,
        pendingDays: 0,
        availableDays: 12,
        version: 1,
      },
      // Dave inactive employee -> excluded
      {
        id: 'bal-dave-annual-2025',
        employeeId: IDS.empInactive,
        leaveTypeId: IDS.annualType,
        year: 2025,
        allocatedDays: 24,
        carriedForwardDays: 0,
        adjustedDays: 0,
        usedDays: 0,
        pendingDays: 0,
        availableDays: 24,
        version: 1,
      },
      // Bob tenure < 365 days for SENIOR leave? Bob joined 2024-03-01, if todayKey=2025-01-10 -> ineligible
      {
        id: 'bal-bob-senior-2025',
        employeeId: IDS.emp2,
        leaveTypeId: IDS.probationOnlyType,
        year: 2025,
        allocatedDays: 12,
        carriedForwardDays: 0,
        adjustedDays: 0,
        usedDays: 0,
        pendingDays: 0,
        availableDays: 12,
        version: 1,
      },
    ],
  };
}

test('validateRolloverYears validates sourceYear and targetYear strictly', () => {
  assert.deepEqual(validateRolloverYears(2025, 2026), { ok: true, fromYear: 2025, toYear: 2026 });
  assert.equal(validateRolloverYears(2025, 2027).ok, false);
  assert.equal(validateRolloverYears(2025, 2025).ok, false);
  assert.equal(validateRolloverYears('abc', 2026).ok, false);
  assert.equal(validateRolloverYears(1999, 2000).ok, false);
});

test('calculateRolloverForBalance handles caps, negatives, pending exclusion, and exclusions', () => {
  const seed = buildStandardSeed();
  const alice = seed.users[0];
  const bob = seed.users[1];
  const annual = seed.leaveTypes[0];

  const aliceCalc = calculateRolloverForBalance({
    sourceBalance: seed.leaveBalances[0],
    employee: alice,
    leaveType: annual,
    fromYear: 2025,
    toYear: 2026,
    todayKey: '2026-01-05',
  });
  assert.equal(aliceCalc.eligible, true);
  assert.equal(aliceCalc.carriedForwardDays, 10);
  assert.equal(aliceCalc.expiryDateKey, null);

  const bobNegative = calculateRolloverForBalance({
    sourceBalance: seed.leaveBalances[1],
    employee: bob,
    leaveType: annual,
    fromYear: 2025,
    toYear: 2026,
    todayKey: '2026-01-05',
  });
  assert.equal(bobNegative.eligible, true);
  assert.equal(bobNegative.carriedForwardDays, 0);

  const unpaidCalc = calculateRolloverForBalance({
    sourceBalance: { availableDays: 5 },
    employee: alice,
    leaveType: seed.leaveTypes[2],
    fromYear: 2025,
    toYear: 2026,
    todayKey: '2026-01-05',
  });
  assert.equal(unpaidCalc.eligible, false);
  assert.match(unpaidCalc.exclusionReason, /Unpaid/);

  const compOffCalc = calculateRolloverForBalance({
    sourceBalance: { availableDays: 3 },
    employee: alice,
    leaveType: seed.leaveTypes[3],
    fromYear: 2025,
    toYear: 2026,
    todayKey: '2026-01-05',
  });
  assert.equal(compOffCalc.eligible, false);
  assert.match(compOffCalc.exclusionReason, /Comp-Off/);
});

test('previewAnnualRollover is read-only and does not mutate balances or create runs', async () => {
  const { state, db } = createInMemoryRolloverDb(buildStandardSeed());
  const beforeBalances = structuredClone(state.leaveBalances);

  const res = await previewAnnualRollover(
    { sourceYear: 2025, targetYear: 2026, todayKey: '2025-12-31' },
    db
  );

  assert.equal(res.status, 200);
  assert.equal(res.preview.summary.fromYear, 2025);
  assert.equal(res.preview.summary.toYear, 2026);
  assert.equal(res.preview.summary.totalEligibleItems, 6);
  assert.equal(res.preview.summary.totalExpectedRolloverDays, 14);
  assert.ok(res.preview.summary.totalExcludedItems >= 4);
  assert.deepEqual(state.leaveBalances, beforeBalances);
  assert.equal(state.leaveRolloverRuns.length, 0);
  assert.equal(state.leaveRolloverItems.length, 0);
});

test('executeAnnualRollover enforces confirm: true, preserves target allocatedDays, and blocks duplicates', async () => {
  const seed = buildStandardSeed();
  // Pre-seed Alice 2026 balance with prorated/existing allocatedDays=18 and usedDays=1
  seed.leaveBalances.push({
    id: 'bal-alice-annual-2026',
    employeeId: IDS.employee,
    leaveTypeId: IDS.annualType,
    year: 2026,
    allocatedDays: 18,
    carriedForwardDays: 0,
    adjustedDays: 0,
    usedDays: 1,
    pendingDays: 0,
    availableDays: 17,
    version: 3,
  });

  const { state, db } = createInMemoryRolloverDb(seed);
  const notifications = [];
  const notify = async (payload) => {
    notifications.push(payload);
    throw new Error('Notification service down');
  };

  const noConfirm = await executeAnnualRollover(
    { sourceYear: 2025, targetYear: 2026, confirm: false, actorId: IDS.hr, todayKey: '2026-01-02' },
    db,
    notify
  );
  assert.equal(noConfirm.status, 400);

  const execRes = await executeAnnualRollover(
    {
      sourceYear: 2025,
      targetYear: 2026,
      confirm: true,
      actorId: IDS.hr,
      ipAddress: '127.0.0.1',
      todayKey: '2026-01-02',
    },
    db,
    notify
  );
  assert.equal(execRes.status, 200);
  assert.equal(execRes.rolloverRun.status, 'COMPLETED');
  assert.equal(execRes.rolloverRun.appliedItems, execRes.rolloverRun.totalItems);
  assert.equal(execRes.rolloverRun.failedItems, 0);

  // Alice 2026 allocatedDays must remain 18; carriedForwardDays becomes 10; availableDays becomes 27
  const alice2026 = state.leaveBalances.find(
    (b) => b.employeeId === IDS.employee && b.leaveTypeId === IDS.annualType && b.year === 2026
  );
  assert.equal(alice2026.allocatedDays, 18);
  assert.equal(alice2026.carriedForwardDays, 10);
  assert.equal(alice2026.availableDays, 27);
  assert.equal(alice2026.version, 4);

  // Bob 2026 balance created with allocatedDays=24, carriedForwardDays=0, availableDays=24
  const bob2026 = state.leaveBalances.find(
    (b) => b.employeeId === IDS.emp2 && b.leaveTypeId === IDS.annualType && b.year === 2026
  );
  assert.equal(bob2026.allocatedDays, 24);
  assert.equal(bob2026.carriedForwardDays, 0);
  assert.equal(bob2026.availableDays, 24);

  // Notification failure did not fail rollover
  assert.equal(notifications.length, 1);

  // Duplicate execution returns 409
  const dupRes = await executeAnnualRollover(
    { sourceYear: 2025, targetYear: 2026, confirm: true, actorId: IDS.hr, todayKey: '2026-01-02' },
    db,
    notify
  );
  assert.equal(dupRes.status, 409);
});

test('executeAnnualRollover handles mid-year joiner proration when creating target year balance', async () => {
  const seed = {
    users: [
      {
        id: IDS.empMidYear,
        name: 'Carol Midyear',
        email: 'carol@example.com',
        employeeId: 'EMP-003',
        role: 'EMPLOYEE',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2026-07-01T00:00:00Z'),
        tokenVersion: 1,
      },
    ],
    leaveTypes: [
      {
        id: IDS.annualType,
        code: 'ANNUAL',
        name: 'Annual Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 24,
        carryForwardAllowed: true,
        maxCarryForwardDays: 5,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
    ],
    leaveBalances: [
      {
        id: 'bal-carol-2025',
        employeeId: IDS.empMidYear,
        leaveTypeId: IDS.annualType,
        year: 2025,
        allocatedDays: 10,
        carriedForwardDays: 0,
        adjustedDays: 0,
        usedDays: 7,
        pendingDays: 0,
        availableDays: 3,
        version: 1,
      },
    ],
  };

  const { state, db } = createInMemoryRolloverDb(seed);
  const res = await executeAnnualRollover(
    { sourceYear: 2025, targetYear: 2026, confirm: true, actorId: IDS.hr, todayKey: '2026-01-05' },
    db,
    async () => {}
  );
  assert.equal(res.status, 200);
  const carol2026 = state.leaveBalances.find((b) => b.employeeId === IDS.empMidYear && b.year === 2026);
  // Joined July 1 2026 -> 6/12 * 24 = 12 allocatedDays + 3 carriedForwardDays = 15 availableDays
  assert.equal(carol2026.allocatedDays, 12);
  assert.equal(carol2026.carriedForwardDays, 3);
  assert.equal(carol2026.availableDays, 15);
});

test('executeAnnualRollover rolls back failed item atomically and resumeAnnualRollover recovers without double-applying', async () => {
  const seed = buildStandardSeed();
  seed.failOnAuditLogForEmployeeId = IDS.emp2;
  const { state, db } = createInMemoryRolloverDb(seed);

  const firstRun = await executeAnnualRollover(
    {
      sourceYear: 2025,
      targetYear: 2026,
      confirm: true,
      actorId: IDS.hr,
      todayKey: '2026-01-02',
    },
    db,
    async () => {}
  );

  assert.equal(firstRun.status, 200);
  assert.equal(firstRun.rolloverRun.status, 'FAILED');
  assert.equal(firstRun.rolloverRun.appliedItems, firstRun.rolloverRun.totalItems - 2);
  assert.equal(firstRun.rolloverRun.failedItems, 2);

  // Alice applied cleanly; Bob rolled back cleanly (no 2026 balance left behind)
  assert.ok(state.leaveBalances.some((b) => b.employeeId === IDS.employee && b.year === 2026));
  assert.equal(
    state.leaveBalances.some((b) => b.employeeId === IDS.emp2 && b.year === 2026),
    false
  );

  // Clear simulated failure and resume
  state.failOnAuditLogForEmployeeId = null;
  const resumeRes = await resumeAnnualRollover(
    { runId: firstRun.rolloverRun.id, actorId: IDS.hr, ipAddress: '127.0.0.1' },
    db,
    async () => {}
  );
  assert.equal(resumeRes.status, 200);
  assert.equal(resumeRes.rolloverRun.status, 'COMPLETED');
  assert.equal(resumeRes.rolloverRun.appliedItems, firstRun.rolloverRun.totalItems);
  assert.equal(resumeRes.rolloverRun.failedItems, 0);

  // Alice's carriedForwardDays must still be 10 (never applied twice!)
  const alice2026 = state.leaveBalances.find((b) => b.employeeId === IDS.employee && b.year === 2026);
  assert.equal(alice2026.carriedForwardDays, 10);
  assert.equal(alice2026.availableDays, 34);

  // Bob's 2026 balance is now created
  const bob2026 = state.leaveBalances.find((b) => b.employeeId === IDS.emp2 && b.year === 2026);
  assert.equal(bob2026.allocatedDays, 24);
  assert.equal(bob2026.carriedForwardDays, 0);
});

test('concurrent run creation returns 409 on idempotencyKey P2002', async () => {
  const { db } = createInMemoryRolloverDb(buildStandardSeed());
  const origCreate = db.leaveRolloverRun.create;
  db.leaveRolloverRun.create = async () => {
    const err = new Error('Unique constraint failed');
    err.code = 'P2002';
    throw err;
  };
  const res = await executeAnnualRollover(
    { sourceYear: 2025, targetYear: 2026, confirm: true, actorId: IDS.hr, todayKey: '2026-01-02' },
    db,
    async () => {}
  );
  assert.equal(res.status, 409);
  db.leaveRolloverRun.create = origCreate;
});

test('Rollover API routes enforce RBAC, CSRF, JSON/ObjectId/status validation', async () => {
  const saved = {
    empFindUnique: prisma.employee.findUnique,
    empFindMany: prisma.employee.findMany,
    eligFindMany: prisma.employeeLeaveEligibility.findMany,
    sessionFindUnique: prisma.userSession.findUnique,
    ltFindMany: prisma.leaveType.findMany,
    lbFindMany: prisma.leaveBalance.findMany,
    lbFindUnique: prisma.leaveBalance.findUnique,
    lbCreate: prisma.leaveBalance.create,
    lbUpdateMany: prisma.leaveBalance.updateMany,
    lbaCreate: prisma.leaveBalanceAdjustment.create,
    runFindUnique: prisma.leaveRolloverRun.findUnique,
    runFindMany: prisma.leaveRolloverRun.findMany,
    runCreate: prisma.leaveRolloverRun.create,
    runUpdate: prisma.leaveRolloverRun.update,
    runUpdateMany: prisma.leaveRolloverRun.updateMany,
    itemCreate: prisma.leaveRolloverItem.create,
    itemCreateMany: prisma.leaveRolloverItem.createMany,
    itemFindMany: prisma.leaveRolloverItem.findMany,
    itemCount: prisma.leaveRolloverItem.count,
    itemUpdate: prisma.leaveRolloverItem.update,
    itemUpdateMany: prisma.leaveRolloverItem.updateMany,
    auditCreate: prisma.auditLog.create,
    notifCreate: prisma.notification.create,
    tx: prisma.$transaction,
  };

  const seed = buildStandardSeed();
  seed.users.push(
    { id: IDS.hr, role: 'HR_ADMIN', status: 'Active', tokenVersion: 1 },
    { id: IDS.superAdmin, role: 'SUPER_ADMIN', status: 'Active', tokenVersion: 1 },
    { id: IDS.manager, role: 'MANAGER', status: 'Active', tokenVersion: 1 },
    { id: IDS.finance, role: 'FINANCE_ADMIN', status: 'Active', tokenVersion: 1 },
    { id: IDS.itAdmin, role: 'IT_ADMIN', status: 'Active', tokenVersion: 1 }
  );
  const { db } = createInMemoryRolloverDb(seed);

  prisma.employee.findUnique = db.employee.findUnique;
  prisma.employee.findMany = db.employee.findMany;
  prisma.employeeLeaveEligibility.findMany = db.employeeLeaveEligibility.findMany;
  prisma.userSession.findUnique = async ({ where }) => ({
    id: '507f1f77bcf86cd799439099',
    jti: where?.jti || IDS.hr,
    employeeId: where?.jti || IDS.hr,
    expiresAt: new Date(Date.now() + 3600_000),
  });
  prisma.leaveType.findMany = db.leaveType.findMany;
  prisma.leaveBalance.findMany = db.leaveBalance.findMany;
  prisma.leaveBalance.findUnique = db.leaveBalance.findUnique;
  prisma.leaveBalance.create = db.leaveBalance.create;
  prisma.leaveBalance.updateMany = db.leaveBalance.updateMany;
  prisma.leaveBalanceAdjustment.create = db.leaveBalanceAdjustment.create;
  prisma.leaveRolloverRun.findUnique = db.leaveRolloverRun.findUnique;
  prisma.leaveRolloverRun.findMany = db.leaveRolloverRun.findMany;
  prisma.leaveRolloverRun.create = db.leaveRolloverRun.create;
  prisma.leaveRolloverRun.update = db.leaveRolloverRun.update;
  prisma.leaveRolloverRun.updateMany = db.leaveRolloverRun.updateMany;
  prisma.leaveRolloverItem.create = db.leaveRolloverItem.create;
  prisma.leaveRolloverItem.createMany = db.leaveRolloverItem.createMany;
  prisma.leaveRolloverItem.findMany = db.leaveRolloverItem.findMany;
  prisma.leaveRolloverItem.count = db.leaveRolloverItem.count;
  prisma.leaveRolloverItem.update = db.leaveRolloverItem.update;
  prisma.leaveRolloverItem.updateMany = db.leaveRolloverItem.updateMany;
  prisma.auditLog.create = db.auditLog.create;
  prisma.notification.create = async () => ({ id: 'notif-1' });
  prisma.$transaction = db.$transaction;

  try {
    const hrToken = makeToken(IDS.hr, 'HR_ADMIN', IDS.hr);
    const empToken = makeToken(IDS.employee, 'EMPLOYEE', IDS.employee);
    const mgrToken = makeToken(IDS.manager, 'MANAGER', IDS.manager);
    const finToken = makeToken(IDS.finance, 'FINANCE_ADMIN', IDS.finance);
    const itToken = makeToken(IDS.itAdmin, 'IT_ADMIN', IDS.itAdmin);

    // 401 unauthenticated
    const unauth = await rolloverPreviewGet(
      makeRequest('http://localhost:3100/api/admin/leave/rollover/preview?sourceYear=2025&targetYear=2026')
    );
    assert.equal(unauth.status, 401);

    // 403 for EMPLOYEE, MANAGER, FINANCE_ADMIN, IT_ADMIN
    for (const tok of [empToken, mgrToken, finToken, itToken]) {
      const forbidden = await rolloverPreviewGet(
        makeRequest(
          'http://localhost:3100/api/admin/leave/rollover/preview?sourceYear=2025&targetYear=2026',
          { token: tok }
        )
      );
      assert.equal(forbidden.status, 403);
    }

    // 400 for invalid year range
    const badYear = await rolloverPreviewGet(
      makeRequest(
        'http://localhost:3100/api/admin/leave/rollover/preview?sourceYear=2025&targetYear=2027',
        { token: hrToken }
      )
    );
    assert.equal(badYear.status, 400);

    // 200 preview for HR_ADMIN
    const okPreview = await rolloverPreviewGet(
      makeRequest(
        'http://localhost:3100/api/admin/leave/rollover/preview?sourceYear=2025&targetYear=2026',
        { token: hrToken }
      )
    );
    assert.equal(okPreview.status, 200);

    // 403 CSRF on POST
    const badCsrf = await rolloverExecutePost(
      makeRequest('http://localhost:3100/api/admin/leave/rollover', {
        method: 'POST',
        token: hrToken,
        origin: 'https://evil.example',
        body: { sourceYear: 2025, targetYear: 2026, confirm: true },
      })
    );
    assert.equal(badCsrf.status, 403);

    // 400 malformed JSON
    const badJson = await rolloverExecutePost(
      makeRequest('http://localhost:3100/api/admin/leave/rollover', {
        method: 'POST',
        token: hrToken,
        rawBody: '{bad-json',
      })
    );
    assert.equal(badJson.status, 400);

    // 200 execute rollover
    const execOk = await rolloverExecutePost(
      makeRequest('http://localhost:3100/api/admin/leave/rollover', {
        method: 'POST',
        token: hrToken,
        body: { sourceYear: 2025, targetYear: 2026, confirm: true },
      })
    );
    assert.equal(execOk.status, 200);
    const execData = await execOk.json();
    const runId = execData.rolloverRun.id;

    // 200 list runs
    const listOk = await rolloverListGet(
      makeRequest('http://localhost:3100/api/admin/leave/rollover', { token: hrToken })
    );
    assert.equal(listOk.status, 200);

    // 400 invalid ObjectId
    const badId = await rolloverDetailsGet(
      makeRequest('http://localhost:3100/api/admin/leave/rollover/not-an-object-id', {
        token: hrToken,
      }),
      { params: Promise.resolve({ id: 'not-an-object-id' }) }
    );
    assert.equal(badId.status, 400);

    // 400 invalid status filter
    const badStatus = await rolloverDetailsGet(
      makeRequest(`http://localhost:3100/api/admin/leave/rollover/${runId}?status=INVALID`, {
        token: hrToken,
      }),
      { params: Promise.resolve({ id: runId }) }
    );
    assert.equal(badStatus.status, 400);

    // 200 details with valid status filter
    const detailsOk = await rolloverDetailsGet(
      makeRequest(`http://localhost:3100/api/admin/leave/rollover/${runId}?status=APPLIED`, {
        token: hrToken,
      }),
      { params: Promise.resolve({ id: runId }) }
    );
    assert.equal(detailsOk.status, 200);

    // 409 resume on already COMPLETED run
    const resumeCompleted = await rolloverResumePost(
      makeRequest(`http://localhost:3100/api/admin/leave/rollover/${runId}/resume`, {
        method: 'POST',
        token: hrToken,
      }),
      { params: Promise.resolve({ id: runId }) }
    );
    assert.equal(resumeCompleted.status, 409);
  } finally {
    prisma.employee.findUnique = saved.empFindUnique;
    prisma.employee.findMany = saved.empFindMany;
    prisma.employeeLeaveEligibility.findMany = saved.eligFindMany;
    prisma.userSession.findUnique = saved.sessionFindUnique;
    prisma.leaveType.findMany = saved.ltFindMany;
    prisma.leaveBalance.findMany = saved.lbFindMany;
    prisma.leaveBalance.findUnique = saved.lbFindUnique;
    prisma.leaveBalance.create = saved.lbCreate;
    prisma.leaveBalance.updateMany = saved.lbUpdateMany;
    prisma.leaveBalanceAdjustment.create = saved.lbaCreate;
    prisma.leaveRolloverRun.findUnique = saved.runFindUnique;
    prisma.leaveRolloverRun.findMany = saved.runFindMany;
    prisma.leaveRolloverRun.create = saved.runCreate;
    prisma.leaveRolloverRun.update = saved.runUpdate;
    prisma.leaveRolloverRun.updateMany = saved.runUpdateMany;
    prisma.leaveRolloverItem.create = saved.itemCreate;
    prisma.leaveRolloverItem.createMany = saved.itemCreateMany;
    prisma.leaveRolloverItem.findMany = saved.itemFindMany;
    prisma.leaveRolloverItem.count = saved.itemCount;
    prisma.leaveRolloverItem.update = saved.itemUpdate;
    prisma.leaveRolloverItem.updateMany = saved.itemUpdateMany;
    prisma.auditLog.create = saved.auditCreate;
    prisma.notification.create = saved.notifCreate;
    prisma.$transaction = saved.tx;
  }
});

test('P2002 target-balance creation race recovers and applies rollover credit exactly once', async () => {
  const seed = {
    employees: [
      {
        id: IDS.employee,
        name: 'Alice Worker',
        email: 'alice@example.com',
        employeeId: 'EMP-001',
        role: 'EMPLOYEE',
        status: 'Active',
        employmentType: 'Full-Time',
        joiningDate: new Date('2023-01-15T00:00:00Z'),
        tokenVersion: 1,
      },
    ],
    leaveTypes: [
      {
        id: IDS.annualType,
        code: 'ANNUAL',
        name: 'Annual Leave',
        isPaid: true,
        isActive: true,
        tracksBalance: true,
        usesCreditLedger: false,
        annualAllocation: 24,
        carryForwardAllowed: true,
        maxCarryForwardDays: 10,
        eligibilityMode: 'ALL',
        eligibleEmploymentTypes: [],
        minTenureDays: 0,
      },
    ],
    leaveBalances: [
      {
        id: 'bal-alice-2025',
        employeeId: IDS.employee,
        leaveTypeId: IDS.annualType,
        year: 2025,
        allocatedDays: 24,
        carriedForwardDays: 0,
        adjustedDays: 0,
        usedDays: 14,
        pendingDays: 0,
        availableDays: 10,
        version: 1,
      },
    ],
  };

  const { state, db } = createInMemoryRolloverDb(seed);
  const origTx = db.$transaction;
  let injectedRace = false;

  db.$transaction = async (fn) =>
    origTx(async (tx) => {
      const origCreate = tx.leaveBalance.create;
      tx.leaveBalance.create = async (args) => {
        if (!injectedRace && args.data.year === 2026) {
          injectedRace = true;
          // Simulate another concurrent operation inserting the 2026 balance between lookup and create
          await origCreate({
            data: {
              id: 'bal-alice-2026-concurrent',
              employeeId: IDS.employee,
              leaveTypeId: IDS.annualType,
              year: 2026,
              allocatedDays: 24,
              carriedForwardDays: 0,
              adjustedDays: 2,
              usedDays: 1,
              pendingDays: 3,
              availableDays: 22,
              version: 5,
            },
          });
          // Now calling origCreate triggers P2002
        }
        return origCreate(args);
      };
      return fn(tx);
    });

  const res = await executeAnnualRollover(
    { sourceYear: 2025, targetYear: 2026, confirm: true, actorId: IDS.hr, todayKey: '2026-01-05' },
    db,
    async () => {}
  );
  assert.equal(res.status, 200);
  assert.equal(injectedRace, true);
  assert.equal(res.rolloverRun.status, 'COMPLETED');

  const target = state.leaveBalances.find(
    (b) => b.employeeId === IDS.employee && b.leaveTypeId === IDS.annualType && b.year === 2026
  );
  // Exactly once: carriedForwardDays = 10, availableDays = 22 + 10 = 32; allocated/used/pending/adjusted preserved
  assert.equal(target.allocatedDays, 24);
  assert.equal(target.adjustedDays, 2);
  assert.equal(target.usedDays, 1);
  assert.equal(target.pendingDays, 3);
  assert.equal(target.carriedForwardDays, 10);
  assert.equal(target.availableDays, 32);
  assert.equal(target.version, 6);
  assert.equal(state.leaveBalanceAdjustments.length, 1);
  assert.equal(state.leaveBalanceAdjustments[0].deltaDays, 10);
});

test('Two workers attempting to claim the same run: one wins, second is rejected with 409', async () => {
  const seed = buildStandardSeed();
  seed.leaveRolloverRuns = [
    {
      id: IDS.run1,
      idempotencyKey: '2025->2026',
      fromYear: 2025,
      toYear: 2026,
      status: 'FAILED',
      executedById: IDS.hr,
      totalItems: 1,
      appliedItems: 0,
      failedItems: 1,
      itemsInitialized: true,
      lockToken: null,
      leaseExpiresAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  seed.leaveRolloverItems = [
    {
      id: '507f1f77bcf86cd799439101',
      rolloverRunId: IDS.run1,
      employeeId: IDS.employee,
      leaveTypeId: IDS.annualType,
      carriedForwardDays: 10,
      allocatedDays: 24,
      status: 'FAILED',
      errorMessage: 'Transient error',
      appliedAt: null,
    },
  ];

  const { db } = createInMemoryRolloverDb(seed);
  // Slow down item apply slightly so both workers overlap in claim/execution
  const origTx = db.$transaction;
  db.$transaction = async (fn) => {
    await new Promise((r) => setTimeout(r, 15));
    return origTx(fn);
  };

  const [r1, r2] = await Promise.all([
    resumeAnnualRollover({ runId: IDS.run1, actorId: IDS.hr }, db, async () => {}),
    resumeAnnualRollover({ runId: IDS.run1, actorId: IDS.superAdmin }, db, async () => {}),
  ]);

  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [200, 409]);
});

test('Resume is rejected while another worker has a valid lease and succeeds after lease expiration', async () => {
  const nowMs = Date.UTC(2026, 0, 2, 10, 0, 0);
  const seed = buildStandardSeed();
  seed.leaveRolloverRuns = [
    {
      id: IDS.run1,
      idempotencyKey: '2025->2026',
      fromYear: 2025,
      toYear: 2026,
      status: 'IN_PROGRESS',
      executedById: IDS.hr,
      totalItems: 1,
      appliedItems: 0,
      failedItems: 0,
      itemsInitialized: true,
      lockToken: 'active-worker-token',
      leaseExpiresAt: new Date(nowMs + 30_000),
      createdAt: new Date(nowMs - 10_000),
      updatedAt: new Date(nowMs - 10_000),
    },
  ];
  seed.leaveRolloverItems = [
    {
      id: '507f1f77bcf86cd799439101',
      rolloverRunId: IDS.run1,
      employeeId: IDS.employee,
      leaveTypeId: IDS.annualType,
      carriedForwardDays: 10,
      allocatedDays: 24,
      status: 'PENDING',
      errorMessage: null,
      appliedAt: null,
    },
  ];

  const { state, db } = createInMemoryRolloverDb(seed);

  // Active lease -> 409
  const activeRes = await resumeAnnualRollover(
    { runId: IDS.run1, actorId: IDS.superAdmin, nowFn: () => new Date(nowMs) },
    db,
    async () => {}
  );
  assert.equal(activeRes.status, 409);
  assert.match(activeRes.error, /valid lease/i);

  // After lease expires -> 200 and completes
  const expiredRes = await resumeAnnualRollover(
    { runId: IDS.run1, actorId: IDS.superAdmin, nowFn: () => new Date(nowMs + 35_000) },
    db,
    async () => {}
  );
  assert.equal(expiredRes.status, 200);
  assert.equal(expiredRes.rolloverRun.status, 'COMPLETED');
  assert.equal(expiredRes.rolloverRun.lockToken, null);
  assert.equal(expiredRes.rolloverRun.leaseExpiresAt, null);
  assert.equal(state.leaveRolloverItems[0].status, 'APPLIED');
});

test('Previous worker cannot finalize after losing lease ownership and lease refreshes during batches', async () => {
  const seed = buildStandardSeed();
  const { state, db } = createInMemoryRolloverDb(seed);

  let clockMs = Date.UTC(2026, 0, 2, 10, 0, 0);
  const leaseObservations = [];
  const origUpdateMany = db.leaveRolloverRun.updateMany;
  let batchRefreshCount = 0;

  db.leaveRolloverRun.updateMany = async (args) => {
    const res = await origUpdateMany(args);
    if (args.data?.leaseExpiresAt && args.where?.lockToken) {
      leaseObservations.push(args.data.leaseExpiresAt.getTime());
      batchRefreshCount += 1;
      clockMs += 5_000;
    }
    return res;
  };

  // First verify lease refresh across multiple batches (batchSize = 1)
  const okRun = await executeAnnualRollover(
    {
      sourceYear: 2025,
      targetYear: 2026,
      confirm: true,
      actorId: IDS.hr,
      todayKey: '2026-01-02',
      batchSize: 1,
      leaseTtlMs: 20_000,
      nowFn: () => new Date(clockMs),
    },
    db,
    async () => {}
  );
  assert.equal(okRun.status, 200);
  assert.ok(batchRefreshCount >= 3);
  assert.ok(leaseObservations[leaseObservations.length - 1] > leaseObservations[0]);

  // Now test old worker losing ownership mid-flight: simulate another worker stealing lockToken
  const seed2 = buildStandardSeed();
  seed2.leaveRolloverRuns = [
    {
      id: IDS.run1,
      idempotencyKey: '2025->2026',
      fromYear: 2025,
      toYear: 2026,
      status: 'FAILED',
      executedById: IDS.hr,
      totalItems: 2,
      appliedItems: 0,
      failedItems: 2,
      itemsInitialized: true,
      lockToken: null,
      leaseExpiresAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  seed2.leaveRolloverItems = [
    {
      id: '507f1f77bcf86cd799439101',
      rolloverRunId: IDS.run1,
      employeeId: IDS.employee,
      leaveTypeId: IDS.annualType,
      carriedForwardDays: 10,
      allocatedDays: 24,
      status: 'FAILED',
      errorMessage: 'Old error',
      appliedAt: null,
    },
    {
      id: '507f1f77bcf86cd799439102',
      rolloverRunId: IDS.run1,
      employeeId: IDS.emp2,
      leaveTypeId: IDS.annualType,
      carriedForwardDays: 0,
      allocatedDays: 24,
      status: 'FAILED',
      errorMessage: 'Old error',
      appliedAt: null,
    },
  ];

  const { state: s2, db: db2 } = createInMemoryRolloverDb(seed2);
  let txCount = 0;
  const origTx2 = db2.$transaction;
  db2.$transaction = async (fn) => {
    txCount += 1;
    const out = await origTx2(fn);
    if (txCount === 1) {
      // Simulate lease takeover by another worker after first item
      s2.leaveRolloverRuns[0].lockToken = 'new-owner-token';
      s2.leaveRolloverRuns[0].leaseExpiresAt = new Date(Date.now() + 60_000);
    }
    return out;
  };

  const lostRes = await resumeAnnualRollover(
    { runId: IDS.run1, actorId: IDS.hr, batchSize: 1 },
    db2,
    async () => {}
  );
  assert.equal(lostRes.status, 409);
  // Old worker did NOT overwrite status to FAILED or COMPLETED or clear new owner's lockToken
  assert.equal(s2.leaveRolloverRuns[0].status, 'IN_PROGRESS');
  assert.equal(s2.leaveRolloverRuns[0].lockToken, 'new-owner-token');
});

test('More than 25 FAILED items are all processed in bounded batches on resume', async () => {
  const employees = [];
  const items = [];
  for (let i = 1; i <= 30; i++) {
    const empId = `507f1f77bcf86cd799430${String(i).padStart(3, '0')}`;
    employees.push({
      id: empId,
      name: `Worker ${i}`,
      email: `worker${i}@example.com`,
      employeeId: `EMP-${i}`,
      role: 'EMPLOYEE',
      status: 'Active',
      employmentType: 'Full-Time',
      joiningDate: new Date('2023-01-01T00:00:00Z'),
      tokenVersion: 1,
    });
    items.push({
      id: `507f1f77bcf86cd799440${String(i).padStart(3, '0')}`,
      rolloverRunId: IDS.run1,
      employeeId: empId,
      leaveTypeId: IDS.annualType,
      carriedForwardDays: 2,
      allocatedDays: 20,
      status: 'FAILED',
      errorMessage: 'Previous failure',
      appliedAt: null,
    });
  }

  const seed = {
    employees,
    leaveTypes: [buildStandardSeed().leaveTypes[0]],
    leaveBalances: [],
    leaveRolloverRuns: [
      {
        id: IDS.run1,
        idempotencyKey: '2025->2026',
        fromYear: 2025,
        toYear: 2026,
        status: 'FAILED',
        executedById: IDS.hr,
        totalItems: 30,
        appliedItems: 0,
        failedItems: 30,
        itemsInitialized: true,
        lockToken: null,
        leaseExpiresAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
    leaveRolloverItems: items,
  };

  const { state, db } = createInMemoryRolloverDb(seed);
  const res = await resumeAnnualRollover(
    { runId: IDS.run1, actorId: IDS.hr, batchSize: 25 },
    db,
    async () => {}
  );
  assert.equal(res.status, 200);
  assert.equal(res.rolloverRun.status, 'COMPLETED');
  assert.equal(res.rolloverRun.appliedItems, 30);
  assert.equal(res.rolloverRun.failedItems, 0);
  assert.equal(state.leaveBalances.filter((b) => b.year === 2026).length, 30);
});

test('Interrupted item creation resumes without duplicate items', async () => {
  const seed = buildStandardSeed();
  seed.leaveRolloverRuns = [
    {
      id: IDS.run1,
      idempotencyKey: '2025->2026',
      fromYear: 2025,
      toYear: 2026,
      status: 'IN_PROGRESS',
      executedById: IDS.hr,
      totalItems: 6,
      appliedItems: 0,
      failedItems: 0,
      itemsInitialized: false,
      lockToken: 'crashed-worker',
      leaseExpiresAt: new Date(Date.now() - 5_000),
      createdAt: new Date(Date.now() - 60_000),
      updatedAt: new Date(Date.now() - 60_000),
    },
  ];
  // Pre-seed 1 item as if item creation crashed mid-way
  seed.leaveRolloverItems = [
    {
      id: '507f1f77bcf86cd799439101',
      rolloverRunId: IDS.run1,
      employeeId: IDS.employee,
      leaveTypeId: IDS.annualType,
      carriedForwardDays: 10,
      allocatedDays: 24,
      status: 'PENDING',
      errorMessage: null,
      appliedAt: null,
    },
  ];

  const { state, db } = createInMemoryRolloverDb(seed);
  const res = await resumeAnnualRollover(
    { runId: IDS.run1, actorId: IDS.hr, todayKey: '2026-01-02', batchSize: 2 },
    db,
    async () => {}
  );

  assert.equal(res.status, 200);
  assert.equal(res.rolloverRun.status, 'COMPLETED');
  assert.equal(res.rolloverRun.itemsInitialized, true);
  assert.equal(res.rolloverRun.appliedItems, res.rolloverRun.totalItems);
  // No duplicate (employeeId, leaveTypeId) pairs
  const keys = new Set(state.leaveRolloverItems.map((i) => `${i.employeeId}:${i.leaveTypeId}`));
  assert.equal(keys.size, state.leaveRolloverItems.length);
});

test('Balance update failure rolls back item status, adjustment, and audit log', async () => {
  const seed = buildStandardSeed();
  seed.failOnBalanceUpdateForEmployeeId = IDS.employee;
  seed.leaveBalances.push({
    id: 'bal-alice-annual-2026-existing',
    employeeId: IDS.employee,
    leaveTypeId: IDS.annualType,
    year: 2026,
    allocatedDays: 24,
    carriedForwardDays: 0,
    adjustedDays: 0,
    usedDays: 0,
    pendingDays: 4,
    availableDays: 20,
    version: 2,
  });

  const { state, db } = createInMemoryRolloverDb(seed);
  const res = await executeAnnualRollover(
    { sourceYear: 2025, targetYear: 2026, confirm: true, actorId: IDS.hr, todayKey: '2026-01-02' },
    db,
    async () => {}
  );

  assert.equal(res.status, 200);
  assert.equal(res.rolloverRun.status, 'FAILED');

  const aliceItem = state.leaveRolloverItems.find(
    (i) => i.employeeId === IDS.employee && i.leaveTypeId === IDS.annualType
  );
  assert.equal(aliceItem.status, 'FAILED');
  assert.match(aliceItem.errorMessage, /Simulated balance update failure/);

  const alice2026 = state.leaveBalances.find(
    (b) => b.employeeId === IDS.employee && b.leaveTypeId === IDS.annualType && b.year === 2026
  );
  // Target balance untouched (allocatedDays, pendingDays, carriedForwardDays, availableDays)
  assert.equal(alice2026.allocatedDays, 24);
  assert.equal(alice2026.pendingDays, 4);
  assert.equal(alice2026.carriedForwardDays, 0);
  assert.equal(alice2026.availableDays, 20);
  // No adjustment or item audit log for Alice's failed item
  assert.equal(
    state.leaveBalanceAdjustments.some((a) => a.leaveBalanceId === 'bal-alice-annual-2026-existing'),
    false
  );
  assert.equal(
    state.auditLogs.some(
      (a) => a.action === 'ADMIN_LEAVE_ROLLOVER_ITEM_APPLIED' && a.targetId === aliceItem.id
    ),
    false
  );
});

test('Stale worker mid-batch (batchSize > 1) cannot apply or fail item 2 after losing lease ownership', async () => {
  const seed = buildStandardSeed();
  seed.leaveRolloverRuns = [
    {
      id: IDS.run1,
      idempotencyKey: '2025->2026',
      fromYear: 2025,
      toYear: 2026,
      status: 'FAILED',
      executedById: IDS.hr,
      totalItems: 2,
      appliedItems: 0,
      failedItems: 2,
      itemsInitialized: true,
      lockToken: null,
      leaseExpiresAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  seed.leaveRolloverItems = [
    {
      id: '507f1f77bcf86cd799439101',
      rolloverRunId: IDS.run1,
      employeeId: IDS.employee,
      leaveTypeId: IDS.annualType,
      carriedForwardDays: 10,
      allocatedDays: 24,
      status: 'PENDING',
      errorMessage: null,
      appliedAt: null,
    },
    {
      id: '507f1f77bcf86cd799439102',
      rolloverRunId: IDS.run1,
      employeeId: IDS.emp2,
      leaveTypeId: IDS.annualType,
      carriedForwardDays: 4,
      allocatedDays: 24,
      status: 'PENDING',
      errorMessage: null,
      appliedAt: null,
    },
  ];

  const { state, db } = createInMemoryRolloverDb(seed);
  const origTx = db.$transaction;
  let txNumber = 0;

  db.$transaction = async (fn) => {
    txNumber += 1;
    const out = await origTx(fn);
    if (txNumber === 1) {
      // After item 1 commits, Worker A's lease expires and Worker B reclaims ownership
      state.leaveRolloverRuns[0].lockToken = 'worker-b-token';
      state.leaveRolloverRuns[0].leaseExpiresAt = new Date(Date.now() + 60_000);
    }
    return out;
  };

  // batchSize = 2 so Worker A already holds item 2 in its fetched batch when ownership is lost
  const workerARes = await resumeAnnualRollover(
    { runId: IDS.run1, actorId: IDS.hr, batchSize: 2 },
    db,
    async () => {}
  );

  assert.equal(workerARes.status, 409);
  assert.match(workerARes.error, /lease was lost/i);

  // Item 1 committed before lease loss; Item 2 was NOT applied and NOT marked FAILED
  assert.equal(state.leaveRolloverItems[0].status, 'APPLIED');
  assert.equal(state.leaveRolloverItems[1].status, 'PENDING');
  assert.equal(
    state.leaveBalances.some((b) => b.employeeId === IDS.emp2 && b.year === 2026),
    false
  );
  assert.equal(
    state.leaveBalanceAdjustments.some((a) => a.deltaDays === 4),
    false
  );
  // Worker B's ownership and lease remain intact
  assert.equal(state.leaveRolloverRuns[0].status, 'IN_PROGRESS');
  assert.equal(state.leaveRolloverRuns[0].lockToken, 'worker-b-token');
});
