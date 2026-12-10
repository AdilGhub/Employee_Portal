import { prisma } from './prisma.js';
import { isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';

export class LeaveEnhancementError extends Error {
  constructor(message, status = 400, code = 'LEAVE_ENHANCEMENT_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function getUnifiedLeaveLedger(actor, targetEmployeeId = null, yearInput = null) {
  if (!actor || actor.role === 'DEMO_VIEWER') {
    throw new LeaveEnhancementError('Forbidden.', 403, 'FORBIDDEN');
  }
  const employeeId = targetEmployeeId || actor.id;
  if (!isValidObjectId(employeeId)) {
    throw new LeaveEnhancementError('Invalid employeeId.', 400, 'INVALID_ID');
  }
  const isSelf = actor.id === employeeId;
  const isHrOrSuper = ['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role);
  if (!isSelf && !isHrOrSuper) {
    throw new LeaveEnhancementError('Forbidden: You can only view your own leave ledger.', 403, 'FORBIDDEN');
  }

  const year = yearInput ? Number(yearInput) : new Date().getFullYear();

  const [accruals, adjustments, requests] = await Promise.all([
    prisma.leaveAccrualEntry.findMany({
      where: { employeeId, year },
      include: { leaveType: { select: { name: true, code: true } } },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    }),
    prisma.leaveBalanceAdjustment.findMany({
      where: { leaveBalance: { employeeId, year } },
      include: { leaveBalance: { include: { leaveType: { select: { name: true, code: true } } } } },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    }),
    prisma.leaveRequest.findMany({
      where: {
        employeeId,
        status: { in: ['APPROVED', 'PENDING_MANAGER', 'PENDING_HR', 'CANCELLATION_PENDING', 'CANCELLED', 'REVOKED'] },
      },
      include: { leaveType: { select: { name: true, code: true } } },
      orderBy: [{ createdAt: 'desc' }],
      take: 100,
    }),
  ]);

  const entries = [];
  for (const a of accruals) {
    entries.push({
      id: `acc-${a.id}`,
      entryType: 'ACCRUAL',
      leaveType: a.leaveType?.name || 'Leave',
      amount: a.daysAccrued,
      effectiveDate: a.periodKey,
      reference: a.idempotencyKey,
      reason: `Periodic accrual (${a.periodKey})`,
      createdAt: a.createdAt,
    });
  }
  for (const adj of adjustments) {
    entries.push({
      id: `adj-${adj.id}`,
      entryType: 'ADJUSTMENT',
      leaveType: adj.leaveBalance?.leaveType?.name || 'Leave',
      amount: adj.deltaDays,
      effectiveDate: adj.createdAt.toISOString().slice(0, 10),
      reference: adj.id,
      reason: adj.reason,
      createdAt: adj.createdAt,
    });
  }
  for (const req of requests) {
    entries.push({
      id: `req-${req.id}`,
      entryType: req.status === 'APPROVED' ? 'CONSUMPTION' : req.status.startsWith('PENDING') ? 'RESERVATION' : 'REVERSAL',
      leaveType: req.leaveType?.name || 'Leave',
      amount: req.status === 'APPROVED' || req.status.startsWith('PENDING') ? -Math.abs(req.totalDays) : req.totalDays,
      effectiveDate: req.startDateKey,
      reference: req.id,
      reason: `${req.status}: ${req.startDateKey} to ${req.endDateKey}`,
      createdAt: req.createdAt,
    });
  }

  entries.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return { employeeId, year, entries };
}

export async function listMyDelegations(actor) {
  if (!actor || actor.role === 'DEMO_VIEWER') {
    throw new LeaveEnhancementError('Forbidden.', 403, 'FORBIDDEN');
  }
  return prisma.leaveDelegation.findMany({
    where: {
      OR: [{ delegatorId: actor.id }, { delegateId: actor.id }],
    },
    orderBy: [{ createdAt: 'desc' }],
    include: {
      delegator: { select: { id: true, employeeId: true, name: true } },
      delegate: { select: { id: true, employeeId: true, name: true } },
    },
  });
}

export async function createLeaveDelegation(actor, input) {
  if (!actor || !['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    throw new LeaveEnhancementError('Only managers or HR/Super Admin can configure approval delegations.', 403, 'FORBIDDEN');
  }

  const delegateId = input.delegateId;
  if (!isValidObjectId(delegateId)) {
    throw new LeaveEnhancementError('Invalid delegateId.', 400, 'INVALID_ID');
  }
  if (delegateId === actor.id) {
    throw new LeaveEnhancementError('Self-delegation is not allowed.', 409, 'SELF_DELEGATION');
  }

  const startDateKey = String(input.startDateKey || '').trim();
  const endDateKey = String(input.endDateKey || '').trim();
  if (!isValidDateKey(startDateKey) || !isValidDateKey(endDateKey) || endDateKey < startDateKey) {
    throw new LeaveEnhancementError('Valid startDateKey and endDateKey (end >= start) are required.', 400, 'INVALID_DATES');
  }

  const delegateEmp = await prisma.employee.findFirst({
    where: { id: delegateId, isDemo: false, status: 'Active' },
    select: { id: true, name: true },
  });
  if (!delegateEmp) {
    throw new LeaveEnhancementError('Target delegate must be an active employee.', 400, 'INVALID_DELEGATE');
  }

  // Prevent direct circular delegation (A -> B while B -> A active)
  const reverse = await prisma.leaveDelegation.findFirst({
    where: {
      delegatorId: delegateId,
      delegateId: actor.id,
      isActive: true,
      endDateKey: { gte: startDateKey },
      startDateKey: { lte: endDateKey },
    },
  });
  if (reverse) {
    throw new LeaveEnhancementError('Circular delegation detected for the selected date range.', 409, 'CIRCULAR_DELEGATION');
  }

  return prisma.leaveDelegation.create({
    data: {
      delegatorId: actor.id,
      delegateId,
      startDateKey,
      endDateKey,
      reason: input.reason ? String(input.reason).trim().slice(0, 300) : null,
      isActive: true,
    },
  });
}

export async function deactivateLeaveDelegation(actor, delegationId) {
  if (!actor || actor.role === 'DEMO_VIEWER') {
    throw new LeaveEnhancementError('Forbidden.', 403, 'FORBIDDEN');
  }
  if (!isValidObjectId(delegationId)) {
    throw new LeaveEnhancementError('Invalid delegationId.', 400, 'INVALID_ID');
  }
  const existing = await prisma.leaveDelegation.findUnique({ where: { id: delegationId } });
  if (!existing) throw new LeaveEnhancementError('Delegation not found.', 404, 'NOT_FOUND');
  if (existing.delegatorId !== actor.id && !['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    throw new LeaveEnhancementError('Forbidden.', 403, 'FORBIDDEN');
  }
  return prisma.leaveDelegation.update({
    where: { id: delegationId },
    data: { isActive: false },
  });
}
