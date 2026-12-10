import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { signAuthToken, SESSION_COOKIE_NAME } from '../lib/auth.js';
import { prisma } from '../lib/prisma.js';
import { checkInEmployee } from '../lib/attendanceService.js';
import { generateAttendanceReport } from '../lib/attendanceAdminService.js';
import { GET as reportsGet } from '../app/api/admin/attendance/reports/route.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const HR_ID = '507f1f77bcf86cd799439013';
const FIN_ID = '507f1f77bcf86cd799439014';

function makeAuthReq(url, { userId = HR_ID, role = 'HR_ADMIN' } = {}) {
  const jti = `jti-${userId}-${role}`;
  const token = signAuthToken({ id: userId, role, tokenVersion: 0 }, jti);
  const req = new Request(url, {
    method: 'GET',
    headers: new Headers({ cookie: `${SESSION_COOKIE_NAME}=${token}`, host: 'localhost:3100' }),
  });
  req.cookies = { get: () => ({ value: token }) };
  return req;
}

test('Stage 4 Organization Integration: exited employee cannot check in', async () => {
  const res = await checkInEmployee(
    { employeeId: EMP_ID, body: { source: 'WEB' } },
    {
      employee: {
        findUnique: async () => ({
          id: EMP_ID,
          status: 'Active',
          employmentStatus: 'EXITED',
        }),
      },
    }
  );
  assert.equal(res.status, 403);
});

test('Stage 4 Attendance Reports: supports workLocation, reportType, pagination, RBAC & CSV audit log', async () => {
  let capturedWhere = null;
  let capturedSkip = null;
  let capturedTake = null;

  const mockDb = {
    attendanceRecord: {
      findMany: async ({ where, skip, take }) => {
        capturedWhere = where;
        capturedSkip = skip;
        capturedTake = take;
        return [
          {
            attendanceDateKey: '2026-12-01',
            status: 'LATE',
            isLate: true,
            workedMinutes: 480,
            lateMinutes: 20,
            earlyDepartureMinutes: 0,
            checkInGeoStatus: 'VERIFIED',
            isRegularized: false,
            employee: { employeeId: 'EMP-101', name: 'Asha', department: 'Engineering' },
            shift: { code: 'GEN', name: 'General' },
          },
        ];
      },
    },
  };

  const report = await generateAttendanceReport(
    {
      startDateKey: '2026-12-01',
      endDateKey: '2026-12-10',
      workLocation: 'Hyderabad HQ',
      reportType: 'LATE_ARRIVAL',
      page: 2,
      pageSize: 25,
      format: 'json',
    },
    mockDb
  );

  assert.equal(capturedWhere.isLate, true);
  assert.equal(capturedWhere.employee.workLocation, 'Hyderabad HQ');
  assert.equal(capturedSkip, 25);
  assert.equal(capturedTake, 25);
  assert.equal(report.summary.late, 1);

  // Route RBAC + CSV audit log
  const users = new Map([
    [HR_ID, { id: HR_ID, employeeId: 'EMP-103', name: 'Priya HR', email: 'priya@corp.local', role: 'HR_ADMIN', status: 'Active', tokenVersion: 0, department: 'HR', isDemo: false }],
    [FIN_ID, { id: FIN_ID, employeeId: 'EMP-104', name: 'Rohan Fin', email: 'rohan@corp.local', role: 'FINANCE_ADMIN', status: 'Active', tokenVersion: 0, department: 'Finance', isDemo: false }],
  ]);
  prisma.employee.findUnique = async ({ where }) => users.get(where.id) || null;
  prisma.userSession.findUnique = async ({ where }) => {
    const uid = String(where.jti || '').split('-')[1];
    const u = users.get(uid);
    return u ? { id: 's1', jti: where.jti, employeeId: u.id, expiresAt: new Date(Date.now() + 3600_000), employee: u } : null;
  };
  prisma.attendanceRecord.findMany = mockDb.attendanceRecord.findMany;

  let auditAction = null;
  prisma.auditLog.create = async ({ data }) => {
    auditAction = data.action;
    return { id: 'aud-1', ...data };
  };

  const finRes = await reportsGet(makeAuthReq('http://localhost:3100/api/admin/attendance/reports?format=csv', { userId: FIN_ID, role: 'FINANCE_ADMIN' }));
  assert.equal(finRes.status, 403);

  const hrRes = await reportsGet(makeAuthReq('http://localhost:3100/api/admin/attendance/reports?format=csv', { userId: HR_ID, role: 'HR_ADMIN' }));
  assert.equal(hrRes.status, 200);
  assert.equal(auditAction, 'ATTENDANCE_REPORT_EXPORTED');
});
