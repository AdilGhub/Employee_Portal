import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.APP_URL = 'http://localhost:3100';

import { prisma } from '../lib/prisma.js';
import { assignTicket, createServiceTicket } from '../lib/serviceDeskTicketService.js';
import { assignITAsset } from '../lib/serviceDeskAdminService.js';

const EMP_ID = '507f1f77bcf86cd799439011';
const IT_ID = '507f1f77bcf86cd799439015';
const TICKET_ID = '507f1f77bcf86cd799439061';
const ASSET_ID = '507f1f77bcf86cd799439062';

test('Stage 11: createServiceTicket rejects EXITED employee with 403', async () => {
  await assert.rejects(
    () =>
      createServiceTicket(
        { id: EMP_ID, role: 'EMPLOYEE', employmentStatus: 'EXITED' },
        { department: 'IT', subject: 'Laptop help', description: 'Cannot boot laptop' }
      ),
    (err) => err?.status === 403 && /Exited or archived/.test(err.message)
  );
});

test('Stage 11: assignTicket rejects EXITED/ARCHIVED assignee via employmentStatus filter', async () => {
  const origTicketFindFirst = prisma.serviceTicket.findFirst;
  const origEmpFindFirst = prisma.employee.findFirst;
  let capturedWhere = null;

  prisma.serviceTicket.findFirst = async () => ({
    id: TICKET_ID,
    ticketNumber: 'SD-2026-0001',
    department: 'IT',
    status: 'SUBMITTED',
    isConfidential: false,
    isSecurityIncident: false,
    version: 0,
  });
  prisma.employee.findFirst = async ({ where }) => {
    capturedWhere = where;
    return null;
  };

  try {
    await assert.rejects(
      () => assignTicket({ id: IT_ID, role: 'IT_ADMIN' }, TICKET_ID, { assignedToId: EMP_ID }),
      (err) => err?.status === 400 && /active employee/.test(err.message)
    );
    assert.deepEqual(capturedWhere.employmentStatus, { notIn: ['EXITED', 'ARCHIVED'] });
  } finally {
    prisma.serviceTicket.findFirst = origTicketFindFirst;
    prisma.employee.findFirst = origEmpFindFirst;
  }
});

test('Stage 11: assignITAsset rejects EXITED/ARCHIVED employee via employmentStatus filter', async () => {
  const origAssetFindUnique = prisma.iTAsset.findUnique;
  const origEmpFindFirst = prisma.employee.findFirst;
  let capturedWhere = null;

  prisma.iTAsset.findUnique = async () => ({
    id: ASSET_ID,
    assetTag: 'IT-LAP-001',
    status: 'AVAILABLE',
    version: 0,
  });
  prisma.employee.findFirst = async ({ where }) => {
    capturedWhere = where;
    return null;
  };

  try {
    await assert.rejects(
      () => assignITAsset({ id: IT_ID, role: 'IT_ADMIN' }, ASSET_ID, { employeeId: EMP_ID }),
      (err) => err?.status === 400 && /active/.test(err.message)
    );
    assert.deepEqual(capturedWhere.employmentStatus, { notIn: ['EXITED', 'ARCHIVED'] });
  } finally {
    prisma.iTAsset.findUnique = origAssetFindUnique;
    prisma.employee.findFirst = origEmpFindFirst;
  }
});
