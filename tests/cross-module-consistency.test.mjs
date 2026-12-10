import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { prisma } from '../lib/prisma.js';
import { getUnifiedLeaveLedger } from '../lib/leaveDelegationService.js';

const VALID_REQUEST_STATUSES = new Set([
  'PENDING_MANAGER',
  'PENDING_HR',
  'APPROVED',
  'CANCELLATION_PENDING',
  'WITHDRAWN',
  'REJECTED',
  'CANCELLED',
  'REVOKED',
]);

test('Cross-module consistency: getUnifiedLeaveLedger uses only valid RequestStatus values', async () => {
  const origAccrual = prisma.leaveAccrualEntry.findMany;
  const origAdj = prisma.leaveBalanceAdjustment.findMany;
  const origLeave = prisma.leaveRequest.findMany;

  let capturedStatuses = [];
  prisma.leaveAccrualEntry.findMany = async () => [];
  prisma.leaveBalanceAdjustment.findMany = async () => [];
  prisma.leaveRequest.findMany = async ({ where }) => {
    capturedStatuses = where?.status?.in || [];
    return [];
  };

  try {
    await getUnifiedLeaveLedger(
      { id: '507f1f77bcf86cd799439011', role: 'EMPLOYEE' },
      '507f1f77bcf86cd799439011',
      2026
    );
    assert.ok(capturedStatuses.length > 0);
    for (const s of capturedStatuses) {
      assert.ok(VALID_REQUEST_STATUSES.has(s), `Unexpected RequestStatus: ${s}`);
    }
    assert.ok(!capturedStatuses.includes('PENDING_L2'));
  } finally {
    prisma.leaveAccrualEntry.findMany = origAccrual;
    prisma.leaveBalanceAdjustment.findMany = origAdj;
    prisma.leaveRequest.findMany = origLeave;
  }
});

test('Cross-module consistency: Admin and Employee dashboards do not reference invalid status strings or shiftName select', () => {
  const adminSrc = fs.readFileSync('app/admin/dashboard/page.js', 'utf8');
  const empSrc = fs.readFileSync('app/employee/dashboard/page.js', 'utf8');

  assert.ok(!adminSrc.includes('PENDING_FINANCE'), 'Admin dashboard must not reference PENDING_FINANCE');
  assert.ok(!empSrc.includes('PENDING_L2'), 'Employee dashboard must not reference PENDING_L2');
  assert.ok(!empSrc.includes('PENDING_FINANCE'), 'Employee dashboard must not reference PENDING_FINANCE');
  assert.ok(!empSrc.includes('SELF_SUBMITTED'), 'Employee dashboard must not reference SELF_SUBMITTED');
  assert.ok(!empSrc.includes('shiftName: true'), 'Employee dashboard must select shift relation instead of shiftName');
});

test('Cross-module consistency: no prisma.auditLog query/mutation uses invalid fields (entityType, entityId, summary)', () => {
  function walk(dir, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (p.endsWith('.js')) out.push(p);
    }
    return out;
  }

  const violations = [];
  for (const f of [...walk('app'), ...walk('lib'), ...walk('components')]) {
    const src = fs.readFileSync(f, 'utf8');
    const re = /\b(?:prisma|tx|db)\.auditLog\.(create|findMany|findFirst|count|update|delete)\s*\(\s*\{/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      let depth = 1;
      let i = m.index + m[0].length;
      const start = i;
      while (i < src.length && depth > 0) {
        if (src[i] === '{') depth += 1;
        else if (src[i] === '}') depth -= 1;
        i += 1;
      }
      const body = src.slice(start, i - 1);
      // Inspect only top-level keys inside data: { ... } or where: { ... } (ignoring nested metadata/select/include blocks)
      const subRe = /\b(data|where)\s*:\s*\{/g;
      let sm;
      while ((sm = subRe.exec(body)) !== null) {
        let sd = 1;
        let si = sm.index + sm[0].length;
        let topLevel = '';
        while (si < body.length && sd > 0) {
          const ch = body[si];
          if (ch === '{') sd += 1;
          else if (ch === '}') sd -= 1;
          else if (sd === 1) topLevel += ch;
          si += 1;
        }
        for (const bad of ['entityType', 'entityId', 'summary', 'metadataJson']) {
          if (new RegExp(`(^|[,\\s])${bad}\\s*:`).test(topLevel)) {
            violations.push(`${f}:${bad}`);
          }
        }
      }
    }
  }
  assert.deepEqual(violations, [], `Invalid AuditLog fields found: ${violations.join(', ')}`);
});
