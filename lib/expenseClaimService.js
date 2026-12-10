import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { getCompanyTodayKey, isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';
import {
  evaluateExpenseItemsAgainstPolicy,
  resolveApplicableExpensePolicy,
  toSmallestUnitInt,
} from './travelExpensePolicyService.js';

export const CLAIM_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'MANAGER_APPROVED',
  'FINANCE_REVIEW',
  'RETURNED_FOR_CORRECTION',
  'APPROVED',
  'PROCESSING',
  'PAID',
  'REJECTED',
  'CANCELLED',
];

export const PAYMENT_METHODS = [
  'BANK_TRANSFER',
  'NEFT',
  'IMPS',
  'RTGS',
  'UPI',
  'CHEQUE',
  'PAYROLL_ADJUSTMENT',
];

export const ADJUSTMENT_TYPES = ['DEDUCTION', 'ADDITION', 'REVERSAL'];

export const SAFE_CLAIM_INCLUDE = {
  employee: {
    select: { id: true, employeeId: true, name: true, department: true, managerId: true },
  },
  travelRequisition: {
    select: { id: true, requisitionNumber: true, purpose: true, origin: true, destination: true, status: true },
  },
  policy: {
    select: { id: true, name: true, version: true, baseCurrency: true },
  },
  items: {
    include: {
      category: { select: { id: true, code: true, name: true, isMileage: true, requiresReceipt: true } },
    },
    orderBy: [{ expenseDateKey: 'asc' }],
  },
  reimbursement: {
    include: {
      adjustments: { orderBy: [{ createdAt: 'asc' }] },
    },
  },
};

export class ClaimConflictError extends Error {
  constructor(message = 'Expense claim or reimbursement was modified concurrently. Please retry.') {
    super(message);
    this.status = 409;
  }
}

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Expense notification failed:', err?.message || err);
  }
}

function generateClaimNumber() {
  return `EC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export function validateExpenseClaimPayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const title = String(body.title || '').trim();
  if (title.length < 3 || title.length > 150) {
    return { error: 'Claim title must be between 3 and 150 characters.' };
  }

  const travelRequisitionId =
    body.travelRequisitionId === undefined || body.travelRequisitionId === null || body.travelRequisitionId === ''
      ? null
      : String(body.travelRequisitionId).trim();
  if (travelRequisitionId && !isValidObjectId(travelRequisitionId)) {
    return { error: 'Invalid travelRequisitionId.' };
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return { error: 'At least one expense item is required.' };
  }
  if (body.items.length > 50) {
    return { error: 'A single claim cannot exceed 50 expense items.' };
  }

  const parsedItems = [];
  for (let i = 0; i < body.items.length; i += 1) {
    const raw = body.items[i];
    if (!raw || typeof raw !== 'object') {
      return { error: `Expense item #${i + 1} is invalid.` };
    }
    const categoryId = String(raw.categoryId || '').trim();
    if (!isValidObjectId(categoryId)) {
      return { error: `Expense item #${i + 1} requires a valid categoryId.` };
    }
    const expenseDateKey = String(raw.expenseDateKey || '').trim();
    if (!isValidDateKey(expenseDateKey)) {
      return { error: `Expense item #${i + 1} requires a valid YYYY-MM-DD expenseDateKey.` };
    }
    const description = String(raw.description || '').trim();
    if (description.length < 2 || description.length > 200) {
      return { error: `Expense item #${i + 1} description must be 2-200 characters.` };
    }
    const businessPurpose = String(raw.businessPurpose || '').trim();
    if (businessPurpose.length < 2 || businessPurpose.length > 200) {
      return { error: `Expense item #${i + 1} businessPurpose must be 2-200 characters.` };
    }
    const distanceKm =
      raw.distanceKm === undefined || raw.distanceKm === null || raw.distanceKm === ''
        ? null
        : Number(raw.distanceKm);
    if (distanceKm !== null && (!Number.isFinite(distanceKm) || distanceKm <= 0)) {
      return { error: `Expense item #${i + 1} distanceKm must be positive.` };
    }

    let amountSmallestUnit = 0;
    if (raw.amountSmallestUnit !== undefined && raw.amountSmallestUnit !== null && raw.amountSmallestUnit !== '') {
      const amtRes = toSmallestUnitInt(raw.amountSmallestUnit, `items[${i}].amountSmallestUnit`);
      if (amtRes.error) return { error: amtRes.error };
      amountSmallestUnit = amtRes.value;
    } else if (distanceKm === null) {
      return { error: `Expense item #${i + 1} requires amountSmallestUnit or distanceKm.` };
    }

    const currency = String(raw.currency || 'INR').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      return { error: `Expense item #${i + 1} currency must be a 3-letter ISO code.` };
    }

    const receiptAssetId =
      raw.receiptAssetId === undefined || raw.receiptAssetId === null || raw.receiptAssetId === ''
        ? null
        : String(raw.receiptAssetId).trim();
    if (receiptAssetId && !isValidObjectId(receiptAssetId)) {
      return { error: `Expense item #${i + 1} has an invalid receiptAssetId.` };
    }

    const nights =
      raw.nights === undefined || raw.nights === null || raw.nights === ''
        ? null
        : Number(raw.nights);
    if (nights !== null && (!Number.isInteger(nights) || nights < 1 || nights > 365)) {
      return { error: `Expense item #${i + 1} nights must be an integer between 1 and 365.` };
    }

    const mealType =
      raw.mealType === undefined || raw.mealType === null || raw.mealType === ''
        ? null
        : String(raw.mealType).trim().toUpperCase();
    if (mealType && !['BREAKFAST', 'LUNCH', 'DINNER', 'COMBINED'].includes(mealType)) {
      return { error: `Expense item #${i + 1} mealType must be BREAKFAST, LUNCH, DINNER, or COMBINED.` };
    }

    parsedItems.push({
      categoryId,
      expenseDateKey,
      description,
      businessPurpose,
      distanceKm,
      nights,
      mealType,
      amountSmallestUnit,
      currency,
      receiptAssetId,
    });
  }

  const cityTier =
    body.cityTier === undefined || body.cityTier === null || body.cityTier === ''
      ? null
      : String(body.cityTier).trim().toUpperCase();
  const exceptionJustification =
    body.exceptionJustification === undefined || body.exceptionJustification === null || body.exceptionJustification === ''
      ? null
      : String(body.exceptionJustification).trim();
  if (exceptionJustification && exceptionJustification.length > 500) {
    return { error: 'Exception justification must be 500 characters or fewer.' };
  }

  return {
    data: {
      title,
      travelRequisitionId,
      cityTier,
      exceptionJustification,
      items: parsedItems,
    },
  };
}

export async function createOrUpdateExpenseClaim(
  { claimId = null, actorId, body, submit = false, todayKey = getCompanyTodayKey(), ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  const validated = validateExpenseClaimPayload(body);
  if (validated.error) return { error: validated.error, status: 400 };
  const data = validated.data;

  try {
    const txRes = await db.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({
        where: { id: actorId },
        select: { id: true, name: true, role: true, status: true, employmentStatus: true, managerId: true, designation: true },
      });
      if (!employee || employee.status !== 'Active' || ['EXITED', 'ARCHIVED'].includes(employee.employmentStatus)) {
        return { error: 'Active employee account is required.', status: 403 };
      }

      const policy = await resolveApplicableExpensePolicy(todayKey, tx, {
        employeeGrade: employee.designation || null,
        destinationTier: data.cityTier || null,
      });
      if (!policy) {
        return {
          error: 'No active expense policy is configured for the current period. Contact Finance Admin.',
          status: 400,
        };
      }

      if (data.travelRequisitionId) {
        const tr = await tx.travelRequisition.findUnique({
          where: { id: data.travelRequisitionId },
          select: { id: true, employeeId: true, status: true },
        });
        if (!tr || tr.employeeId !== employee.id) {
          return { error: 'Linked travel requisition not found.', status: 404 };
        }
        if (tr.status !== 'APPROVED') {
          return {
            error: 'Expense claims can only be linked to APPROVED travel requisitions.',
            status: 400,
          };
        }
      } else if (!policy.allowStandaloneClaims) {
        return {
          error: 'Standalone expense claims without an approved travel requisition are not permitted by policy.',
          status: 400,
        };
      }

      const categoryIds = Array.from(new Set(data.items.map((i) => i.categoryId)));
      const categories = await tx.expenseCategory.findMany({
        where: { id: { in: categoryIds } },
      });
      const categoriesMap = new Map(categories.map((c) => [c.id, c]));

      const receiptIds = data.items.map((i) => i.receiptAssetId).filter(Boolean);
      if (new Set(receiptIds).size !== receiptIds.length) {
        return { error: 'Duplicate receipt attachment within the same expense claim.', status: 409 };
      }
      if (receiptIds.length > 0) {
        const assets = await tx.fileAsset.findMany({
          where: { id: { in: receiptIds } },
          select: { id: true, ownerEmployeeId: true, module: true },
        });
        const validSet = new Set(
          assets
            .filter((a) => a.ownerEmployeeId === employee.id && a.module === 'travel_expense')
            .map((a) => a.id)
        );
        if (receiptIds.some((rid) => !validSet.has(rid))) {
          return { error: 'One or more receipt attachments are invalid or unauthorized.', status: 400 };
        }

        if (tx.expenseItem?.findFirst) {
          const dupReceipt = await tx.expenseItem.findFirst({
            where: {
              receiptAssetId: { in: receiptIds },
              ...(claimId ? { claimId: { not: claimId } } : {}),
              claim: { status: { notIn: ['CANCELLED', 'REJECTED'] } },
            },
            select: { id: true },
          });
          if (dupReceipt) {
            return { error: 'One or more receipts have already been used in another active expense claim.', status: 409 };
          }
        }
      }

      const evalRes = evaluateExpenseItemsAgainstPolicy({
        items: data.items,
        policy,
        categoriesMap,
        todayKey,
      });
      if (evalRes.error) return { error: evalRes.error, status: 400 };

      if (evalRes.hasPolicyException && submit && (!data.exceptionJustification || data.exceptionJustification.length < 3)) {
        return {
          error: 'An exception justification (3+ characters) is required when submitting over-limit expenses.',
          status: 400,
        };
      }

      if (submit && tx.expenseClaim?.findFirst) {
        const dupClaim = await tx.expenseClaim.findFirst({
          where: {
            employeeId: employee.id,
            title: data.title,
            totalBaseAmountPaise: evalRes.totalBaseAmountPaise,
            ...(claimId ? { id: { not: claimId } } : {}),
            status: { in: ['SUBMITTED', 'MANAGER_APPROVED', 'FINANCE_REVIEW', 'APPROVED', 'PROCESSING', 'PAID'] },
          },
          select: { id: true },
        });
        if (dupClaim) {
          return { error: 'A duplicate expense claim with the same title and amount is already active.', status: 409 };
        }
      }

      let assignedManagerId = null;
      if (employee.managerId && employee.managerId !== employee.id) {
        const mgr = await tx.employee.findUnique({
          where: { id: employee.managerId },
          select: { id: true, status: true },
        });
        if (mgr && mgr.status === 'Active') assignedManagerId = mgr.id;
      }

      const nextStatus = submit
        ? policy.requireManagerApprovalForClaims || evalRes.hasPolicyException
          ? 'SUBMITTED'
          : 'FINANCE_REVIEW'
        : 'DRAFT';

      let targetClaimId = claimId;
      let prevStatus = null;

      if (claimId) {
        const existing = await tx.expenseClaim.findUnique({ where: { id: claimId } });
        if (!existing) return { error: 'Expense claim not found.', status: 404 };
        if (existing.employeeId !== employee.id) {
          return { error: 'You may only edit your own expense claims.', status: 403 };
        }
        if (!['DRAFT', 'RETURNED_FOR_CORRECTION'].includes(existing.status)) {
          return {
            error: `Cannot edit expense claim in ${existing.status} status.`,
            status: 409,
          };
        }
        prevStatus = existing.status;

        const updated = await tx.expenseClaim.updateMany({
          where: { id: existing.id, status: existing.status, version: existing.version },
          data: {
            title: data.title,
            travelRequisitionId: data.travelRequisitionId,
            cityTier: data.cityTier,
            policyId: policy.id,
            policyVersionSnapshot: policy.version,
            baseCurrency: policy.baseCurrency,
            totalOriginalAmountPaise: evalRes.totalOriginalAmountPaise,
            totalBaseAmountPaise: evalRes.totalBaseAmountPaise,
            totalEligibleAmountPaise: evalRes.totalEligibleAmountPaise,
            approvedExceptionPaise: 0,
            approvedDeductionPaise: 0,
            netPayablePaise: evalRes.totalEligibleAmountPaise,
            hasPolicyException: evalRes.hasPolicyException,
            exceptionStatus: evalRes.hasPolicyException ? 'PENDING' : 'NONE',
            exceptionJustification: data.exceptionJustification,
            exceptionReasons: evalRes.exceptionReasons,
            status: submit ? nextStatus : existing.status,
            assignedManagerId,
            ...(submit ? { submittedAt: new Date() } : {}),
            version: { increment: 1 },
          },
        });
        if (updated.count === 0) throw new ClaimConflictError();

        await tx.expenseItem.deleteMany({ where: { claimId: existing.id } });
      } else {
        const created = await tx.expenseClaim.create({
          data: {
            claimNumber: generateClaimNumber(),
            employeeId: employee.id,
            travelRequisitionId: data.travelRequisitionId,
            cityTier: data.cityTier,
            title: data.title,
            policyId: policy.id,
            policyVersionSnapshot: policy.version,
            baseCurrency: policy.baseCurrency,
            totalOriginalAmountPaise: evalRes.totalOriginalAmountPaise,
            totalBaseAmountPaise: evalRes.totalBaseAmountPaise,
            totalEligibleAmountPaise: evalRes.totalEligibleAmountPaise,
            approvedExceptionPaise: 0,
            approvedDeductionPaise: 0,
            netPayablePaise: evalRes.totalEligibleAmountPaise,
            hasPolicyException: evalRes.hasPolicyException,
            exceptionStatus: evalRes.hasPolicyException ? 'PENDING' : 'NONE',
            exceptionJustification: data.exceptionJustification,
            exceptionReasons: evalRes.exceptionReasons,
            status: nextStatus,
            assignedManagerId,
            submittedAt: submit ? new Date() : null,
            version: 0,
          },
        });
        targetClaimId = created.id;
      }

      await tx.expenseItem.createMany({
        data: evalRes.evaluatedItems.map((ei) => ({
          claimId: targetClaimId,
          categoryId: ei.categoryId,
          expenseDateKey: ei.expenseDateKey,
          description: ei.description,
          businessPurpose: ei.businessPurpose,
          distanceKm: ei.distanceKm,
          nights: ei.nights,
          mealType: ei.mealType,
          amountSmallestUnit: ei.amountSmallestUnit,
          currency: ei.currency,
          conversionRateBps: ei.conversionRateBps,
          baseAmountPaise: ei.baseAmountPaise,
          policyLimitPaise: ei.policyLimitPaise,
          eligibleAmountPaise: ei.eligibleAmountPaise,
          receiptAssetId: ei.receiptAssetId,
          exceedsPolicyLimit: ei.exceedsPolicyLimit,
          policyViolationNote: ei.policyViolationNote,
        })),
      });

      if (submit) {
        await tx.workflowHistory.create({
          data: {
            entityType: 'EXPENSE_CLAIM',
            entityId: targetClaimId,
            actorId: employee.id,
            actorRole: employee.role === 'MANAGER' ? 'MANAGER' : 'EMPLOYEE',
            action: prevStatus === 'RETURNED_FOR_CORRECTION' ? 'RESUBMITTED' : 'SUBMITTED',
            fromStatus: prevStatus || 'DRAFT',
            toStatus: nextStatus,
            assignedToId: nextStatus === 'SUBMITTED' ? assignedManagerId : null,
            comment: data.title,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: employee.id,
          action: submit ? 'EXPENSE_CLAIM_SUBMITTED' : claimId ? 'EXPENSE_CLAIM_UPDATED' : 'EXPENSE_CLAIM_CREATED',
          module: 'travel_expenses',
          targetType: 'ExpenseClaim',
          targetId: targetClaimId,
          metadata: {
            status: submit ? nextStatus : prevStatus || 'DRAFT',
            totalBaseAmountPaise: evalRes.totalBaseAmountPaise,
            policyId: policy.id,
            policyVersion: policy.version,
            hasPolicyException: evalRes.hasPolicyException,
          },
          ipAddress,
        },
      });

      const fullClaim = await tx.expenseClaim.findUnique({
        where: { id: targetClaimId },
        include: SAFE_CLAIM_INCLUDE,
      });

      return {
        status: claimId ? 200 : 201,
        claim: fullClaim,
        notifyManagerId: submit && nextStatus === 'SUBMITTED' ? assignedManagerId : null,
        employeeName: employee.name,
      };
    });

    if (txRes.error) return txRes;

    if (txRes.notifyManagerId) {
      await notifySafe(notify, {
        employeeId: txRes.notifyManagerId,
        title: 'New Expense Claim',
        message: `${txRes.employeeName} submitted expense claim ${txRes.claim.claimNumber}.`,
        type: 'info',
        link: '/employee/travel-expenses',
      });
    }

    return { status: txRes.status, claim: txRes.claim };
  } catch (err) {
    if (err instanceof ClaimConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function decideExpenseClaim(
  {
    claimId,
    actor,
    decision,
    comment = null,
    approvedDeductionPaise = null,
    approvedExceptionPaise = null,
    discrepancyNote = null,
    ipAddress = null,
  },
  db = prisma,
  notify = createNotification
) {
  const act = String(decision || '').trim().toUpperCase();
  const validDecisions = [
    'MANAGER_APPROVE',
    'START_FINANCE_REVIEW',
    'FLAG_DISCREPANCY',
    'APPROVE_EXCEPTION',
    'REJECT_EXCEPTION',
    'FINANCE_APPROVE',
    'REJECT',
    'RETURN_FOR_CORRECTION',
  ];
  if (!validDecisions.includes(act)) {
    return { error: `decision must be one of: ${validDecisions.join(', ')}.`, status: 400 };
  }

  const trimmedComment = comment ? String(comment).trim() : null;
  if (
    ['REJECT', 'RETURN_FOR_CORRECTION', 'FLAG_DISCREPANCY', 'APPROVE_EXCEPTION', 'REJECT_EXCEPTION'].includes(act) &&
    (!trimmedComment || trimmedComment.length < 3 || trimmedComment.length > 300)
  ) {
    return { error: 'A comment/reason (3-300 characters) is required.', status: 400 };
  }

  const isSuper = actor.role === 'SUPER_ADMIN';
  const isFinance = actor.role === 'FINANCE_ADMIN';
  const isManager = actor.role === 'MANAGER';
  if (!isSuper && !isFinance && !isManager) {
    return { error: 'You are not authorized to review expense claims.', status: 403 };
  }

  try {
    const txRes = await db.$transaction(async (tx) => {
      const existing = await tx.expenseClaim.findUnique({
        where: { id: claimId },
        include: { employee: { select: { id: true, name: true, managerId: true } } },
      });
      if (!existing) return { error: 'Expense claim not found.', status: 404 };
      if (existing.employeeId === actor.id) {
        return { error: 'Self-approval or self-decision on your own expense claim is prohibited.', status: 403 };
      }

      const isCurrentManager = existing.employee.managerId === actor.id;
      let nextStatus = existing.status;
      let workflowAction = null;
      let updateFields = {};

      if (act === 'MANAGER_APPROVE') {
        if (existing.status !== 'SUBMITTED') {
          return { error: 'Only SUBMITTED claims can be manager-approved.', status: 409 };
        }
        if (!isSuper && !isCurrentManager) {
          return { error: 'Only the employee\'s current manager or Super Admin may approve at manager stage.', status: 403 };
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
          return { error: 'Claim must be MANAGER_APPROVED before Finance review.', status: 409 };
        }
        if (!isFinance && !isSuper) {
          return { error: 'Only Finance Admin or Super Admin may start Finance review.', status: 403 };
        }
        nextStatus = 'FINANCE_REVIEW';
        workflowAction = 'FINANCE_REVIEW_STARTED';
      } else if (act === 'FLAG_DISCREPANCY') {
        if (!['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(existing.status)) {
          return { error: 'Discrepancies can only be flagged during Finance review.', status: 409 };
        }
        if (!isFinance && !isSuper) {
          return { error: 'Only Finance Admin or Super Admin may flag discrepancies.', status: 403 };
        }
        nextStatus = 'FINANCE_REVIEW';
        workflowAction = 'DISCREPANCY_FLAGGED';
        updateFields = {
          discrepancyFlagged: true,
          discrepancyNote: discrepancyNote ? String(discrepancyNote).trim() : trimmedComment,
        };
      } else if (act === 'APPROVE_EXCEPTION') {
        if (!['SUBMITTED', 'MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(existing.status)) {
          return { error: 'Exception can only be decided while claim is under review.', status: 409 };
        }
        if (existing.status === 'SUBMITTED' && !isSuper && !isCurrentManager) {
          return { error: 'Only the current manager or Super Admin may decide exception at manager stage.', status: 403 };
        }
        if (['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(existing.status) && !isFinance && !isSuper) {
          return { error: 'Only Finance Admin or Super Admin may decide exception at Finance stage.', status: 403 };
        }
        if (!existing.hasPolicyException) {
          return { error: 'This claim does not have a policy exception.', status: 400 };
        }
        const maxExtra = Math.max(0, existing.totalBaseAmountPaise - existing.totalEligibleAmountPaise);
        const excRes =
          approvedExceptionPaise !== null && approvedExceptionPaise !== undefined && approvedExceptionPaise !== ''
            ? toSmallestUnitInt(approvedExceptionPaise, 'approvedExceptionPaise')
            : { ok: true, value: maxExtra };
        if (excRes.error) return { error: excRes.error, status: 400 };
        if (excRes.value > maxExtra) {
          return { error: `Approved exception (${excRes.value} paise) cannot exceed over-limit amount (${maxExtra} paise).`, status: 400 };
        }
        nextStatus = existing.status;
        workflowAction = 'APPROVED';
        updateFields = {
          exceptionStatus: 'APPROVED',
          approvedExceptionPaise: excRes.value,
          exceptionDecidedById: actor.id,
          exceptionDecidedAt: new Date(),
          exceptionDecisionComment: trimmedComment,
          netPayablePaise: Math.max(0, existing.totalEligibleAmountPaise + excRes.value - existing.approvedDeductionPaise),
        };
      } else if (act === 'REJECT_EXCEPTION') {
        if (!['SUBMITTED', 'MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(existing.status)) {
          return { error: 'Exception can only be decided while claim is under review.', status: 409 };
        }
        if (existing.status === 'SUBMITTED' && !isSuper && !isCurrentManager) {
          return { error: 'Only the current manager or Super Admin may decide exception at manager stage.', status: 403 };
        }
        if (['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(existing.status) && !isFinance && !isSuper) {
          return { error: 'Only Finance Admin or Super Admin may decide exception at Finance stage.', status: 403 };
        }
        nextStatus = existing.status;
        workflowAction = 'REJECTED';
        updateFields = {
          exceptionStatus: 'REJECTED',
          approvedExceptionPaise: 0,
          exceptionDecidedById: actor.id,
          exceptionDecidedAt: new Date(),
          exceptionDecisionComment: trimmedComment,
          netPayablePaise: Math.max(0, existing.totalEligibleAmountPaise - existing.approvedDeductionPaise),
        };
      } else if (act === 'FINANCE_APPROVE') {
        if (!['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(existing.status)) {
          return { error: 'Claim must be in MANAGER_APPROVED or FINANCE_REVIEW status.', status: 409 };
        }
        if (!isFinance && !isSuper) {
          return { error: 'Only Finance Admin or Super Admin may approve for reimbursement.', status: 403 };
        }

        const grossEligibleWithException =
          (existing.totalEligibleAmountPaise || existing.totalBaseAmountPaise) +
          (existing.exceptionStatus === 'APPROVED' ? existing.approvedExceptionPaise : 0);

        let deduction = 0;
        if (approvedDeductionPaise !== null && approvedDeductionPaise !== undefined && approvedDeductionPaise !== '') {
          const dedRes = toSmallestUnitInt(approvedDeductionPaise, 'approvedDeductionPaise');
          if (dedRes.error) return { error: dedRes.error, status: 400 };
          deduction = dedRes.value;
          if (deduction > grossEligibleWithException) {
            return { error: 'Deduction cannot exceed eligible payable amount.', status: 400 };
          }
          if (deduction > 0 && (!trimmedComment || trimmedComment.length < 3)) {
            return { error: 'A reason/comment is required when recording a deduction.', status: 400 };
          }
        }

        const netPayablePaise = grossEligibleWithException - deduction;
        nextStatus = 'APPROVED';
        workflowAction = 'APPROVED';
        updateFields = {
          approvedDeductionPaise: deduction,
          netPayablePaise,
          financeDecidedById: actor.id,
          financeDecidedAt: new Date(),
          financeComment: trimmedComment,
        };

        await tx.reimbursementRecord.upsert({
          where: { claimId: existing.id },
          create: {
            claimId: existing.id,
            employeeId: existing.employeeId,
            grossApprovedPaise: grossEligibleWithException,
            deductionsPaise: deduction,
            deductionReason: deduction > 0 ? trimmedComment : null,
            finalPayablePaise: netPayablePaise,
            currency: existing.baseCurrency,
            version: 0,
          },
          update: {
            grossApprovedPaise: grossEligibleWithException,
            deductionsPaise: deduction,
            deductionReason: deduction > 0 ? trimmedComment : null,
            finalPayablePaise: netPayablePaise,
          },
        });
      } else if (act === 'REJECT') {
        if (existing.status === 'SUBMITTED') {
          if (!isSuper && !isCurrentManager) {
            return { error: 'Only the current manager or Super Admin may reject at manager stage.', status: 403 };
          }
          updateFields = { managerDecidedById: actor.id, managerDecidedAt: new Date(), managerComment: trimmedComment };
        } else if (['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(existing.status)) {
          if (!isFinance && !isSuper) {
            return { error: 'Only Finance Admin or Super Admin may reject at Finance stage.', status: 403 };
          }
          updateFields = { financeDecidedById: actor.id, financeDecidedAt: new Date(), financeComment: trimmedComment };
        } else {
          return { error: `Cannot reject claim in ${existing.status} status.`, status: 409 };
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
          return { error: `Cannot return claim in ${existing.status} status.`, status: 409 };
        }
        nextStatus = 'RETURNED_FOR_CORRECTION';
        workflowAction = 'RETURNED_FOR_CORRECTION';
        updateFields = {
          returnReason: trimmedComment,
          returnedById: actor.id,
          returnedAt: new Date(),
        };
      }

      const updated = await tx.expenseClaim.updateMany({
        where: { id: existing.id, status: existing.status, version: existing.version },
        data: {
          status: nextStatus,
          ...updateFields,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) throw new ClaimConflictError();

      await tx.workflowHistory.create({
        data: {
          entityType: 'EXPENSE_CLAIM',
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
          action: `EXPENSE_CLAIM_${workflowAction}`,
          module: 'travel_expenses',
          targetType: 'ExpenseClaim',
          targetId: existing.id,
          metadata: { fromStatus: existing.status, toStatus: nextStatus, comment: trimmedComment },
          ipAddress,
        },
      });

      const refreshed = await tx.expenseClaim.findUnique({
        where: { id: existing.id },
        include: SAFE_CLAIM_INCLUDE,
      });

      return { status: 200, claim: refreshed, notifyEmployeeId: existing.employeeId, nextStatus };
    });

    if (txRes.error) return txRes;

    await notifySafe(notify, {
      employeeId: txRes.notifyEmployeeId,
      title: `Expense Claim ${txRes.nextStatus}`,
      message: `Expense claim ${txRes.claim.claimNumber} is now ${txRes.nextStatus}.`,
      type: txRes.nextStatus === 'APPROVED' ? 'success' : 'info',
      link: '/employee/travel-expenses',
    });

    return { status: 200, claim: txRes.claim };
  } catch (err) {
    if (err instanceof ClaimConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function processReimbursement(
  {
    claimId,
    actor,
    action,
    paymentReference = null,
    paymentDateKey = null,
    paymentMethod = null,
    comment = null,
    ipAddress = null,
  },
  db = prisma,
  notify = createNotification
) {
  if (!['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    return { error: 'Only Finance Admin or Super Admin may process reimbursements.', status: 403 };
  }

  const act = String(action || '').trim().toUpperCase();
  if (!['START_PROCESSING', 'MARK_PAID'].includes(act)) {
    return { error: 'action must be START_PROCESSING or MARK_PAID.', status: 400 };
  }

  try {
    const txRes = await db.$transaction(async (tx) => {
      const claim = await tx.expenseClaim.findUnique({
        where: { id: claimId },
        include: { reimbursement: true },
      });
      if (!claim) return { error: 'Expense claim not found.', status: 404 };
      if (claim.employeeId === actor.id) {
        return { error: 'Self-reimbursement processing is prohibited.', status: 403 };
      }

      if (claim.status === 'PAID' || claim.reimbursement?.isImmutable) {
        return {
          error: 'This reimbursement is already PAID and immutable. Use an auditable adjustment or reversal.',
          status: 409,
        };
      }

      if (act === 'START_PROCESSING') {
        if (claim.status !== 'APPROVED') {
          return { error: 'Only APPROVED claims can move to PROCESSING.', status: 409 };
        }
        const updatedClaim = await tx.expenseClaim.updateMany({
          where: { id: claim.id, status: 'APPROVED', version: claim.version },
          data: { status: 'PROCESSING', version: { increment: 1 } },
        });
        if (updatedClaim.count === 0) throw new ClaimConflictError();

        await tx.workflowHistory.create({
          data: {
            entityType: 'EXPENSE_CLAIM',
            entityId: claim.id,
            actorId: actor.id,
            actorRole: actor.role,
            action: 'REIMBURSEMENT_PROCESSING',
            fromStatus: 'APPROVED',
            toStatus: 'PROCESSING',
            comment: comment ? String(comment).trim() : null,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'REIMBURSEMENT_PROCESSING_STARTED',
            module: 'travel_expenses',
            targetType: 'ExpenseClaim',
            targetId: claim.id,
            metadata: { claimNumber: claim.claimNumber },
            ipAddress,
          },
        });
      } else {
        // MARK_PAID
        if (!['APPROVED', 'PROCESSING'].includes(claim.status)) {
          return { error: 'Claim must be APPROVED or PROCESSING before marking PAID.', status: 409 };
        }
        if (!claim.reimbursement) {
          return { error: 'Reimbursement record not found for this claim.', status: 400 };
        }
        const ref = String(paymentReference || '').trim();
        if (ref.length < 3 || ref.length > 64) {
          return { error: 'Valid paymentReference (3-64 characters) is required.', status: 400 };
        }
        const pDate = String(paymentDateKey || '').trim();
        if (!isValidDateKey(pDate)) {
          return { error: 'paymentDateKey must be a valid YYYY-MM-DD date.', status: 400 };
        }
        const method = String(paymentMethod || '').trim().toUpperCase();
        if (!PAYMENT_METHODS.includes(method)) {
          return { error: `paymentMethod must be one of: ${PAYMENT_METHODS.join(', ')}.`, status: 400 };
        }

        const updatedClaim = await tx.expenseClaim.updateMany({
          where: { id: claim.id, status: claim.status, version: claim.version },
          data: { status: 'PAID', version: { increment: 1 } },
        });
        if (updatedClaim.count === 0) throw new ClaimConflictError();

        const updatedReimb = await tx.reimbursementRecord.updateMany({
          where: {
            id: claim.reimbursement.id,
            isImmutable: false,
            version: claim.reimbursement.version,
          },
          data: {
            paymentReference: ref,
            paymentDateKey: pDate,
            paymentMethod: method,
            processedById: actor.id,
            paidAt: new Date(),
            isImmutable: true,
            version: { increment: 1 },
          },
        });
        if (updatedReimb.count === 0) throw new ClaimConflictError();

        await tx.workflowHistory.create({
          data: {
            entityType: 'EXPENSE_CLAIM',
            entityId: claim.id,
            actorId: actor.id,
            actorRole: actor.role,
            action: 'PAID',
            fromStatus: claim.status,
            toStatus: 'PAID',
            comment: `Ref: ${ref} via ${method} on ${pDate}`,
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'REIMBURSEMENT_MARKED_PAID',
            module: 'travel_expenses',
            targetType: 'ReimbursementRecord',
            targetId: claim.reimbursement.id,
            metadata: {
              claimId: claim.id,
              claimNumber: claim.claimNumber,
              finalPayablePaise: claim.reimbursement.finalPayablePaise,
              paymentReference: ref,
              paymentDateKey: pDate,
              paymentMethod: method,
            },
            ipAddress,
          },
        });
      }

      const refreshed = await tx.expenseClaim.findUnique({
        where: { id: claim.id },
        include: SAFE_CLAIM_INCLUDE,
      });
      return { status: 200, claim: refreshed, notifyEmployeeId: claim.employeeId, act };
    });

    if (txRes.error) return txRes;

    if (txRes.act === 'MARK_PAID') {
      await notifySafe(notify, {
        employeeId: txRes.notifyEmployeeId,
        title: 'Reimbursement Paid',
        message: `Your expense claim ${txRes.claim.claimNumber} has been marked PAID.`,
        type: 'success',
        link: '/employee/travel-expenses',
      });
    }

    return { status: 200, claim: txRes.claim };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'This paymentReference has already been used for another reimbursement.', status: 409 };
    }
    if (err instanceof ClaimConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function adjustPaidReimbursement(
  { claimId, actor, type, deltaPaise, reason, ipAddress = null },
  db = prisma
) {
  if (!['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    return { error: 'Only Finance Admin or Super Admin may record post-payment adjustments.', status: 403 };
  }

  const adjType = String(type || '').trim().toUpperCase();
  if (!ADJUSTMENT_TYPES.includes(adjType)) {
    return { error: `type must be one of: ${ADJUSTMENT_TYPES.join(', ')}.`, status: 400 };
  }
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 3 || cleanReason.length > 300) {
    return { error: 'Adjustment reason is required (3-300 characters).', status: 400 };
  }
  const amount = Number(deltaPaise);
  if (!Number.isInteger(amount) || amount === 0) {
    return { error: 'deltaPaise must be a non-zero integer.', status: 400 };
  }

  const txRes = await db.$transaction(async (tx) => {
    const claim = await tx.expenseClaim.findUnique({
      where: { id: claimId },
      include: { reimbursement: true },
    });
    if (!claim || !claim.reimbursement) {
      return { error: 'Reimbursement record not found.', status: 404 };
    }
    if (!claim.reimbursement.isImmutable) {
      return { error: 'Post-payment adjustments apply only to PAID immutable reimbursements.', status: 409 };
    }

    const signedDelta =
      adjType === 'DEDUCTION' || adjType === 'REVERSAL' ? -Math.abs(amount) : Math.abs(amount);

    const adj = await tx.reimbursementAdjustment.create({
      data: {
        reimbursementId: claim.reimbursement.id,
        type: adjType,
        deltaPaise: signedDelta,
        reason: cleanReason,
        createdById: actor.id,
      },
    });

    await tx.workflowHistory.create({
      data: {
        entityType: 'EXPENSE_CLAIM',
        entityId: claim.id,
        actorId: actor.id,
        actorRole: actor.role,
        action: adjType === 'REVERSAL' ? 'PAYMENT_REVERSED' : 'PAYMENT_ADJUSTED',
        fromStatus: 'PAID',
        toStatus: 'PAID',
        comment: `${adjType} (${signedDelta} paise): ${cleanReason}`,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'REIMBURSEMENT_POST_PAYMENT_ADJUSTMENT',
        module: 'travel_expenses',
        targetType: 'ReimbursementAdjustment',
        targetId: adj.id,
        metadata: {
          reimbursementId: claim.reimbursement.id,
          claimId: claim.id,
          type: adjType,
          deltaPaise: signedDelta,
          reason: cleanReason,
        },
        ipAddress,
      },
    });

    const refreshed = await tx.expenseClaim.findUnique({
      where: { id: claim.id },
      include: SAFE_CLAIM_INCLUDE,
    });
    return { status: 201, adjustment: adj, claim: refreshed };
  });

  return txRes;
}

export async function cancelExpenseClaim(
  { claimId, actorId, actorRole, comment = null, ipAddress = null },
  db = prisma
) {
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.expenseClaim.findUnique({ where: { id: claimId } });
      if (!existing) return { error: 'Expense claim not found.', status: 404 };
      if (existing.employeeId !== actorId) {
        return { error: 'You may only cancel your own expense claims.', status: 403 };
      }
      if (!['DRAFT', 'SUBMITTED', 'RETURNED_FOR_CORRECTION'].includes(existing.status)) {
        return { error: `Cannot cancel expense claim in ${existing.status} status.`, status: 409 };
      }

      const updated = await tx.expenseClaim.updateMany({
        where: { id: existing.id, status: existing.status, version: existing.version },
        data: { status: 'CANCELLED', version: { increment: 1 } },
      });
      if (updated.count === 0) throw new ClaimConflictError();

      await tx.workflowHistory.create({
        data: {
          entityType: 'EXPENSE_CLAIM',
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
          action: 'EXPENSE_CLAIM_CANCELLED',
          module: 'travel_expenses',
          targetType: 'ExpenseClaim',
          targetId: existing.id,
          metadata: { fromStatus: existing.status },
          ipAddress,
        },
      });

      const refreshed = await tx.expenseClaim.findUnique({
        where: { id: existing.id },
        include: SAFE_CLAIM_INCLUDE,
      });
      return { status: 200, claim: refreshed };
    });
  } catch (err) {
    if (err instanceof ClaimConflictError) return { error: err.message, status: 409 };
    throw err;
  }
}

export async function listEmployeeExpenseClaims({ employeeId, status = null }, db = prisma) {
  const claims = await db.expenseClaim.findMany({
    where: {
      employeeId,
      ...(status && CLAIM_STATUSES.includes(status) ? { status } : {}),
    },
    orderBy: [{ createdAt: 'desc' }],
    include: SAFE_CLAIM_INCLUDE,
  });
  return { status: 200, claims };
}

export async function listManagerTeamExpenseClaims({ managerId }, db = prisma) {
  const claims = await db.expenseClaim.findMany({
    where: {
      employee: { managerId, status: 'Active' },
      status: { not: 'DRAFT' },
    },
    orderBy: [{ createdAt: 'desc' }],
    include: SAFE_CLAIM_INCLUDE,
  });
  return { status: 200, claims };
}

export async function listFinanceExpenseClaims({ status = null } = {}, db = prisma) {
  const claims = await db.expenseClaim.findMany({
    where: status && CLAIM_STATUSES.includes(status)
      ? { status }
      : {
          status: {
            in: [
              'MANAGER_APPROVED',
              'FINANCE_REVIEW',
              'APPROVED',
              'PROCESSING',
              'PAID',
              'REJECTED',
              'RETURNED_FOR_CORRECTION',
            ],
          },
        },
    orderBy: [{ createdAt: 'desc' }],
    include: SAFE_CLAIM_INCLUDE,
  });
  return { status: 200, claims };
}

export async function getExpenseClaimDetails({ claimId, actor }, db = prisma) {
  const claim = await db.expenseClaim.findUnique({
    where: { id: claimId },
    include: SAFE_CLAIM_INCLUDE,
  });
  if (!claim) return { error: 'Expense claim not found.', status: 404 };

  const isFinanceOrSuper = ['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(actor.role);
  const isOwner = claim.employeeId === actor.id;
  const isCurrentManager = actor.role === 'MANAGER' && claim.employee?.managerId === actor.id;

  if (!isFinanceOrSuper && !isOwner && !isCurrentManager) {
    return { error: 'You are not authorized to view this expense claim.', status: 403 };
  }

  const history = await db.workflowHistory.findMany({
    where: { entityType: 'EXPENSE_CLAIM', entityId: claim.id },
    orderBy: [{ createdAt: 'asc' }],
    include: { actor: { select: { id: true, name: true, role: true } } },
  });

  return { status: 200, claim, history };
}
