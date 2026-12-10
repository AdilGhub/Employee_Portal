import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';
import { toSmallestUnitInt } from './travelExpensePolicyService.js';

export const TRAVEL_TYPES = ['DOMESTIC', 'INTERNATIONAL'];
export const TRAVEL_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'MANAGER_APPROVED',
  'FINANCE_REVIEW',
  'APPROVED',
  'REJECTED',
  'RETURNED_FOR_CORRECTION',
  'CANCELLED',
];

export const SAFE_TRAVEL_INCLUDE = {
  employee: {
    select: { id: true, employeeId: true, name: true, department: true, workLocation: true, managerId: true },
  },
  assignedManager: {
    select: { id: true, employeeId: true, name: true },
  },
};

export class TravelConflictError extends Error {
  constructor(message = 'Travel requisition was modified concurrently. Please refresh and retry.') {
    super(message);
    this.status = 409;
  }
}

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Travel notification failed:', err?.message || err);
  }
}

function generateReqNumber() {
  return `TR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function validateTravelPayload(body, { isUpdate = false, existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const purpose = body.purpose !== undefined ? String(body.purpose || '').trim() : existing?.purpose || '';
  if (purpose.length < 3 || purpose.length > 150) {
    return { error: 'Purpose must be between 3 and 150 characters.' };
  }

  const justification =
    body.justification !== undefined
      ? String(body.justification || '').trim()
      : existing?.justification || '';
  if (justification.length < 5 || justification.length > 1000) {
    return { error: 'Business justification must be between 5 and 1000 characters.' };
  }

  const origin = body.origin !== undefined ? String(body.origin || '').trim() : existing?.origin || '';
  const destination =
    body.destination !== undefined ? String(body.destination || '').trim() : existing?.destination || '';
  if (origin.length < 2 || origin.length > 100 || destination.length < 2 || destination.length > 100) {
    return { error: 'Origin and destination must each be between 2 and 100 characters.' };
  }

  const startDateKey =
    body.startDateKey !== undefined ? String(body.startDateKey || '').trim() : existing?.startDateKey || '';
  const endDateKey =
    body.endDateKey !== undefined ? String(body.endDateKey || '').trim() : existing?.endDateKey || '';
  if (!isValidDateKey(startDateKey) || !isValidDateKey(endDateKey)) {
    return { error: 'startDateKey and endDateKey must be valid YYYY-MM-DD dates.' };
  }
  if (startDateKey > endDateKey) {
    return { error: 'startDateKey must be on or before endDateKey.' };
  }

  const travelType =
    body.travelType !== undefined
      ? String(body.travelType || 'DOMESTIC').trim().toUpperCase()
      : existing?.travelType || 'DOMESTIC';
  if (!TRAVEL_TYPES.includes(travelType)) {
    return { error: `travelType must be one of: ${TRAVEL_TYPES.join(', ')}.` };
  }

  const transportMode =
    body.transportMode !== undefined
      ? String(body.transportMode || '').trim()
      : existing?.transportMode || '';
  if (transportMode.length < 2 || transportMode.length > 60) {
    return { error: 'Transport mode must be between 2 and 60 characters.' };
  }

  const accommodationRequired =
    body.accommodationRequired !== undefined
      ? Boolean(body.accommodationRequired)
      : existing?.accommodationRequired ?? false;

  const accommodationDetails =
    body.accommodationDetails !== undefined
      ? body.accommodationDetails
        ? String(body.accommodationDetails).trim()
        : null
      : existing?.accommodationDetails ?? null;
  if (accommodationDetails && accommodationDetails.length > 500) {
    return { error: 'Accommodation details must be 500 characters or fewer.' };
  }

  const estRes =
    body.estimatedAmountPaise !== undefined
      ? toSmallestUnitInt(body.estimatedAmountPaise, 'estimatedAmountPaise')
      : existing
        ? { ok: true, value: existing.estimatedAmountPaise }
        : { error: 'estimatedAmountPaise is required.' };
  if (estRes.error) return { error: estRes.error };

  const currency =
    body.currency !== undefined
      ? String(body.currency || 'INR').trim().toUpperCase()
      : existing?.currency || 'INR';
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { error: 'currency must be a 3-letter ISO code.' };
  }

  const supportingAssetId =
    body.supportingAssetId !== undefined
      ? body.supportingAssetId
        ? String(body.supportingAssetId).trim()
        : null
      : existing?.supportingAssetId ?? null;
  if (supportingAssetId && !isValidObjectId(supportingAssetId)) {
    return { error: 'Invalid supportingAssetId.' };
  }

  const cityTier =
    body.cityTier !== undefined
      ? body.cityTier
        ? String(body.cityTier).trim().toUpperCase()
        : null
      : existing?.cityTier ?? null;

  return {
    data: {
      purpose,
      justification,
      origin,
      destination,
      cityTier,
      startDateKey,
      endDateKey,
      travelType,
      transportMode,
      accommodationRequired,
      accommodationDetails,
      estimatedAmountPaise: estRes.value,
      currency,
      supportingAssetId,
    },
  };
}

export async function createTravelRequisition(
  { actorId, body, submit = false, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  const validated = validateTravelPayload(body);
  if (validated.error) return { error: validated.error, status: 400 };
  const data = validated.data;

  try {
    const txRes = await db.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({
        where: { id: actorId },
        select: { id: true, name: true, role: true, status: true, employmentStatus: true, managerId: true },
      });
      if (!employee || employee.status !== 'Active' || ['EXITED', 'ARCHIVED'].includes(employee.employmentStatus)) {
        return { error: 'Active employee account is required.', status: 403 };
      }

      if (data.supportingAssetId) {
        const asset = await tx.fileAsset.findUnique({
          where: { id: data.supportingAssetId },
          select: { id: true, ownerEmployeeId: true, module: true },
        });
        if (!asset || asset.ownerEmployeeId !== employee.id || asset.module !== 'travel_expense') {
          return { error: 'Invalid supporting document attachment.', status: 400 };
        }
      }

      let assignedManagerId = null;
      if (employee.managerId && employee.managerId !== employee.id) {
        const mgr = await tx.employee.findUnique({
          where: { id: employee.managerId },
          select: { id: true, status: true },
        });
        if (mgr && mgr.status === 'Active') {
          assignedManagerId = mgr.id;
        }
      }

      const initialStatus = submit ? 'SUBMITTED' : 'DRAFT';
      const created = await tx.travelRequisition.create({
        data: {
          requisitionNumber: generateReqNumber(),
          employeeId: employee.id,
          ...data,
          status: initialStatus,
          assignedManagerId,
          submittedAt: submit ? new Date() : null,
          version: 0,
        },
        include: SAFE_TRAVEL_INCLUDE,
      });

      if (submit) {
        await tx.workflowHistory.create({
          data: {
            entityType: 'TRAVEL_REQUISITION',
            entityId: created.id,
            actorId: employee.id,
            actorRole: employee.role === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE',
            action: 'SUBMITTED',
            fromStatus: 'DRAFT',
            toStatus: 'SUBMITTED',
            assignedToId: assignedManagerId,
            comment: data.purpose,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: employee.id,
          action: submit ? 'TRAVEL_REQUISITION_SUBMITTED' : 'TRAVEL_REQUISITION_CREATED',
          module: 'travel_expenses',
          targetType: 'TravelRequisition',
          targetId: created.id,
          metadata: {
            requisitionNumber: created.requisitionNumber,
            status: initialStatus,
            estimatedAmountPaise: created.estimatedAmountPaise,
            currency: created.currency,
          },
          ipAddress,
        },
      });

      return {
        status: 201,
        requisition: created,
        notifyManagerId: submit ? assignedManagerId : null,
        employeeName: employee.name,
      };
    });

    if (txRes.error) return txRes;

    if (txRes.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txRes.notifyManagerId,
        title: 'New Travel Requisition',
        message: `${txRes.employeeName} submitted travel requisition ${txRes.requisition.requisitionNumber} (${data.origin} → ${data.destination}).`,
        type: 'info',
        link: '/employee/travel-expenses',
      });
    }

    return { status: 201, requisition: txRes.requisition };
  } catch (err) {
    if (err instanceof TravelConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function updateOrSubmitTravelRequisition(
  { requisitionId, actorId, body = {}, submit = false, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  try {
    const txRes = await db.$transaction(async (tx) => {
      const existing = await tx.travelRequisition.findUnique({
        where: { id: requisitionId },
        include: {
          employee: { select: { id: true, name: true, role: true, status: true, managerId: true } },
        },
      });
      if (!existing) return { error: 'Travel requisition not found.', status: 404 };
      if (existing.employeeId !== actorId) {
        return { error: 'You may only edit your own travel requisitions.', status: 403 };
      }
      if (!['DRAFT', 'RETURNED_FOR_CORRECTION'].includes(existing.status)) {
        return {
          error: 'Only DRAFT or RETURNED_FOR_CORRECTION travel requisitions can be modified.',
          status: 409,
        };
      }

      const validated = validateTravelPayload(body, { isUpdate: true, existing });
      if (validated.error) return { error: validated.error, status: 400 };
      const data = validated.data;

      if (data.supportingAssetId) {
        const asset = await tx.fileAsset.findUnique({
          where: { id: data.supportingAssetId },
          select: { id: true, ownerEmployeeId: true, module: true },
        });
        if (!asset || asset.ownerEmployeeId !== actorId || asset.module !== 'travel_expense') {
          return { error: 'Invalid supporting document attachment.', status: 400 };
        }
      }

      let assignedManagerId = null;
      if (existing.employee.managerId && existing.employee.managerId !== actorId) {
        const mgr = await tx.employee.findUnique({
          where: { id: existing.employee.managerId },
          select: { id: true, status: true },
        });
        if (mgr && mgr.status === 'Active') assignedManagerId = mgr.id;
      }

      const nextStatus = submit ? 'SUBMITTED' : existing.status;
      const updated = await tx.travelRequisition.updateMany({
        where: { id: existing.id, status: existing.status, version: existing.version },
        data: {
          ...data,
          status: nextStatus,
          assignedManagerId,
          ...(submit ? { submittedAt: new Date() } : {}),
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new TravelConflictError();

      if (submit) {
        await tx.workflowHistory.create({
          data: {
            entityType: 'TRAVEL_REQUISITION',
            entityId: existing.id,
            actorId,
            actorRole: existing.employee.role === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE',
            action: existing.status === 'RETURNED_FOR_CORRECTION' ? 'RESUBMITTED' : 'SUBMITTED',
            fromStatus: existing.status,
            toStatus: 'SUBMITTED',
            assignedToId: assignedManagerId,
            comment: data.purpose,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId,
          action: submit ? 'TRAVEL_REQUISITION_SUBMITTED' : 'TRAVEL_REQUISITION_UPDATED',
          module: 'travel_expenses',
          targetType: 'TravelRequisition',
          targetId: existing.id,
          metadata: { fromStatus: existing.status, toStatus: nextStatus },
          ipAddress,
        },
      });

      const refreshed = await tx.travelRequisition.findUnique({
        where: { id: existing.id },
        include: SAFE_TRAVEL_INCLUDE,
      });

      return {
        status: 200,
        requisition: refreshed,
        notifyManagerId: submit ? assignedManagerId : null,
        employeeName: existing.employee.name,
      };
    });

    if (txRes.error) return txRes;

    if (txRes.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txRes.notifyManagerId,
        title: 'Travel Requisition Submitted',
        message: `${txRes.employeeName} submitted travel requisition ${txRes.requisition.requisitionNumber}.`,
        type: 'info',
        link: '/employee/travel-expenses',
      });
    }

    return { status: 200, requisition: txRes.requisition };
  } catch (err) {
    if (err instanceof TravelConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function decideTravelRequisition(
  { requisitionId, actor, decision, comment = null, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  const act = String(decision || '').trim().toUpperCase();
  const validDecisions = [
    'MANAGER_APPROVE',
    'START_FINANCE_REVIEW',
    'FINANCE_APPROVE',
    'REJECT',
    'RETURN_FOR_CORRECTION',
  ];
  if (!validDecisions.includes(act)) {
    return { error: `decision must be one of: ${validDecisions.join(', ')}.`, status: 400 };
  }

  const trimmedComment = comment ? String(comment).trim() : null;
  if (['REJECT', 'RETURN_FOR_CORRECTION'].includes(act) && (!trimmedComment || trimmedComment.length < 3 || trimmedComment.length > 300)) {
    return { error: 'A comment/reason (3-300 characters) is required for rejection or return for correction.', status: 400 };
  }

  const isSuper = actor.role === 'SUPER_ADMIN';
  const isFinance = actor.role === 'FINANCE_ADMIN';
  const isManager = actor.role === 'MANAGER';
  if (!isSuper && !isFinance && !isManager) {
    return { error: 'You are not authorized to review travel requisitions.', status: 403 };
  }

  try {
    const txRes = await db.$transaction(async (tx) => {
      const existing = await tx.travelRequisition.findUnique({
        where: { id: requisitionId },
        include: {
          employee: { select: { id: true, name: true, managerId: true } },
        },
      });
      if (!existing) return { error: 'Travel requisition not found.', status: 404 };
      if (existing.employeeId === actor.id) {
        return { error: 'Self-approval or self-decision on your own travel requisition is prohibited.', status: 403 };
      }

      // Check CURRENT manager authority at decision time
      const isCurrentManager = existing.employee.managerId === actor.id;

      let nextStatus = null;
      let workflowAction = null;
      let updateFields = {};

      if (act === 'MANAGER_APPROVE') {
        if (existing.status !== 'SUBMITTED') {
          return { error: 'Only SUBMITTED requisitions can be manager-approved.', status: 409 };
        }
        if (!isSuper && !isCurrentManager) {
          return { error: 'Only the employee\'s current manager or Super Admin may perform manager approval.', status: 403 };
        }
        nextStatus = 'MANAGER_APPROVED';
        workflowAction = 'MANAGER_APPROVED';
        updateFields = {
          managerDecidedById: actor.id,
          managerDecidedAt: new Date(),
          managerComment: trimmedComment,
        };
      } else if (act === 'START_FINANCE_REVIEW') {
        if (existing.status !== 'MANAGER_APPROVED') {
          return { error: 'Requisition must be MANAGER_APPROVED before Finance review.', status: 409 };
        }
        if (!isFinance && !isSuper) {
          return { error: 'Only Finance Admin or Super Admin may start Finance review.', status: 403 };
        }
        nextStatus = 'FINANCE_REVIEW';
        workflowAction = 'FINANCE_REVIEW_STARTED';
      } else if (act === 'FINANCE_APPROVE') {
        if (!['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(existing.status)) {
          return { error: 'Requisition must be manager-approved before final Finance approval.', status: 409 };
        }
        if (!isFinance && !isSuper) {
          return { error: 'Only Finance Admin or Super Admin may grant final Finance approval.', status: 403 };
        }
        nextStatus = 'APPROVED';
        workflowAction = 'APPROVED';
        updateFields = {
          financeDecidedById: actor.id,
          financeDecidedAt: new Date(),
          financeComment: trimmedComment,
        };
      } else if (act === 'REJECT') {
        if (existing.status === 'SUBMITTED') {
          if (!isSuper && !isCurrentManager) {
            return { error: 'Only the current manager or Super Admin may reject at manager stage.', status: 403 };
          }
          updateFields = {
            managerDecidedById: actor.id,
            managerDecidedAt: new Date(),
            managerComment: trimmedComment,
          };
        } else if (['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(existing.status)) {
          if (!isFinance && !isSuper) {
            return { error: 'Only Finance Admin or Super Admin may reject at Finance stage.', status: 403 };
          }
          updateFields = {
            financeDecidedById: actor.id,
            financeDecidedAt: new Date(),
            financeComment: trimmedComment,
          };
        } else {
          return { error: `Cannot reject requisition in ${existing.status} status.`, status: 409 };
        }
        nextStatus = 'REJECTED';
        workflowAction = 'REJECTED';
      } else if (act === 'RETURN_FOR_CORRECTION') {
        if (existing.status === 'SUBMITTED') {
          if (!isSuper && !isCurrentManager) {
            return { error: 'Only the current manager or Super Admin may return at manager stage.', status: 403 };
          }
        } else if (['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(existing.status)) {
          if (!isFinance && !isSuper) {
            return { error: 'Only Finance Admin or Super Admin may return at Finance stage.', status: 403 };
          }
        } else {
          return { error: `Cannot return requisition in ${existing.status} status.`, status: 409 };
        }
        nextStatus = 'RETURNED_FOR_CORRECTION';
        workflowAction = 'RETURNED_FOR_CORRECTION';
        updateFields = {
          returnReason: trimmedComment,
          returnedById: actor.id,
          returnedAt: new Date(),
        };
      }

      const updated = await tx.travelRequisition.updateMany({
        where: { id: existing.id, status: existing.status, version: existing.version },
        data: {
          status: nextStatus,
          ...updateFields,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new TravelConflictError();

      await tx.workflowHistory.create({
        data: {
          entityType: 'TRAVEL_REQUISITION',
          entityId: existing.id,
          actorId: actor.id,
          actorRole: actor.role,
          action: workflowAction,
          fromStatus: existing.status,
          toStatus: nextStatus,
          comment: trimmedComment,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: `TRAVEL_REQUISITION_${workflowAction}`,
          module: 'travel_expenses',
          targetType: 'TravelRequisition',
          targetId: existing.id,
          metadata: { fromStatus: existing.status, toStatus: nextStatus, comment: trimmedComment },
          ipAddress,
        },
      });

      const refreshed = await tx.travelRequisition.findUnique({
        where: { id: existing.id },
        include: SAFE_TRAVEL_INCLUDE,
      });

      return {
        status: 200,
        requisition: refreshed,
        notifyEmployeeId: existing.employeeId,
        nextStatus,
      };
    });

    if (txRes.error) return txRes;

    await notifySafe(notify, {
      employeeId: txRes.notifyEmployeeId,
      title: `Travel Requisition ${txRes.nextStatus}`,
      message: `Travel requisition ${txRes.requisition.requisitionNumber} moved to ${txRes.nextStatus}.`,
      type: txRes.nextStatus === 'APPROVED' ? 'success' : 'info',
      link: '/employee/travel-expenses',
    });

    return { status: 200, requisition: txRes.requisition };
  } catch (err) {
    if (err instanceof TravelConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function cancelTravelRequisition(
  { requisitionId, actorId, actorRole, comment = null, ipAddress = null },
  db = prisma
) {
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.travelRequisition.findUnique({ where: { id: requisitionId } });
      if (!existing) return { error: 'Travel requisition not found.', status: 404 };
      if (existing.employeeId !== actorId) {
        return { error: 'You may only cancel your own travel requisitions.', status: 403 };
      }
      if (!['DRAFT', 'SUBMITTED', 'RETURNED_FOR_CORRECTION', 'MANAGER_APPROVED'].includes(existing.status)) {
        return { error: `Cannot cancel travel requisition in ${existing.status} status.`, status: 409 };
      }

      const updated = await tx.travelRequisition.updateMany({
        where: { id: existing.id, status: existing.status, version: existing.version },
        data: { status: 'CANCELLED', version: { increment: 1 } },
      });
      if (updated.count === 0) throw new TravelConflictError();

      await tx.workflowHistory.create({
        data: {
          entityType: 'TRAVEL_REQUISITION',
          entityId: existing.id,
          actorId,
          actorRole: actorRole === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE',
          action: 'CANCELLED',
          fromStatus: existing.status,
          toStatus: 'CANCELLED',
          comment: comment ? String(comment).trim() : null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'TRAVEL_REQUISITION_CANCELLED',
          module: 'travel_expenses',
          targetType: 'TravelRequisition',
          targetId: existing.id,
          metadata: { fromStatus: existing.status },
          ipAddress,
        },
      });

      const refreshed = await tx.travelRequisition.findUnique({
        where: { id: existing.id },
        include: SAFE_TRAVEL_INCLUDE,
      });

      return { status: 200, requisition: refreshed };
    });
  } catch (err) {
    if (err instanceof TravelConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function listEmployeeTravelRequisitions({ employeeId, status = null }, db = prisma) {
  const requisitions = await db.travelRequisition.findMany({
    where: {
      employeeId,
      ...(status && TRAVEL_STATUSES.includes(status) ? { status } : {}),
    },
    orderBy: [{ createdAt: 'desc' }],
    include: SAFE_TRAVEL_INCLUDE,
  });
  return { status: 200, requisitions };
}

export async function listManagerTeamTravelRequisitions({ managerId }, db = prisma) {
  const requisitions = await db.travelRequisition.findMany({
    where: {
      employee: { managerId, status: 'Active' },
      status: { not: 'DRAFT' },
    },
    orderBy: [{ createdAt: 'desc' }],
    include: SAFE_TRAVEL_INCLUDE,
  });
  return { status: 200, requisitions };
}

export async function listFinanceTravelRequisitions({ status = null } = {}, db = prisma) {
  const requisitions = await db.travelRequisition.findMany({
    where: status && TRAVEL_STATUSES.includes(status)
      ? { status }
      : { status: { in: ['MANAGER_APPROVED', 'FINANCE_REVIEW', 'APPROVED', 'REJECTED'] } },
    orderBy: [{ createdAt: 'desc' }],
    include: SAFE_TRAVEL_INCLUDE,
  });
  return { status: 200, requisitions };
}

export async function getTravelRequisitionDetails({ requisitionId, actor }, db = prisma) {
  const requisition = await db.travelRequisition.findUnique({
    where: { id: requisitionId },
    include: SAFE_TRAVEL_INCLUDE,
  });
  if (!requisition) return { error: 'Travel requisition not found.', status: 404 };

  const isFinanceOrSuper = ['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(actor.role);
  const isOwner = requisition.employeeId === actor.id;
  const isCurrentManager = actor.role === 'MANAGER' && requisition.employee?.managerId === actor.id;

  if (!isFinanceOrSuper && !isOwner && !isCurrentManager) {
    return { error: 'You are not authorized to view this travel requisition.', status: 403 };
  }

  const history = await db.workflowHistory.findMany({
    where: { entityType: 'TRAVEL_REQUISITION', entityId: requisition.id },
    orderBy: [{ createdAt: 'asc' }],
    include: { actor: { select: { id: true, name: true, role: true } } },
  });

  return { status: 200, requisition, history };
}
