import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { isValidDateKey } from './leaveDates.js';
import { getClientIp, isValidObjectId } from './security.js';
import {
  EncryptionConfigError,
  encryptSensitiveValue,
  maskAccountNumber,
  maskIfscCode,
} from './encryption.js';

const VALID_CHANGE_CATEGORIES = ['PERSONAL', 'CONTACT', 'ADDRESS', 'EMERGENCY', 'DEPENDANT', 'BANK'];
const VALID_RELATIONSHIPS = ['SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'OTHER'];
const VALID_ACCOUNT_TYPES = ['SAVINGS', 'CURRENT', 'SALARY'];
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export class ProfileError extends Error {
  constructor(message, status = 400, code = 'PROFILE_ERROR') {
    super(message);
    this.name = 'ProfileError';
    this.status = status;
    this.code = code;
  }
}

function assertObjectId(id, label = 'ID') {
  if (!isValidObjectId(id)) {
    throw new ProfileError(`Invalid ${label}.`, 400, 'INVALID_ID');
  }
}

function cleanStr(val, maxLen = 200) {
  return String(val ?? '')
    .replace(/[\u0000-\u001F]/g, '')
    .trim()
    .slice(0, maxLen);
}

async function recordProfileAudit({ actorId, action, entityType, entityId, summary, metadata = {}, request = null }) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: actorId && isValidObjectId(actorId) ? actorId : null,
        action,
        module: 'profile',
        targetType: entityType || null,
        targetId: entityId || null,
        metadata: { ...(metadata || {}), ...(summary ? { summary } : {}) },
        ipAddress: request ? getClientIp(request) : null,
      },
    });
  } catch (err) {
    console.error('Failed to record profile audit:', err?.message || err);
  }
}

function sanitizeBankRow(bank) {
  return {
    id: bank.id,
    accountHolderName: bank.accountHolderName,
    bankName: bank.bankName,
    accountType: bank.accountType,
    accountNumberMasked: `XXXX${bank.accountNumberLast4}`,
    ifscMasked: bank.ifscMasked,
    isPrimary: bank.isPrimary,
    verificationStatus: bank.verificationStatus,
    verifiedAt: bank.verifiedAt || null,
    updatedAt: bank.updatedAt,
  };
}

export async function getMasterProfile(actor, targetEmployeeId = null, request = null) {
  if (!actor || actor.role === 'DEMO_VIEWER') {
    throw new ProfileError('Forbidden: Demo Viewer cannot access production employee profiles.', 403, 'FORBIDDEN');
  }

  const targetId = targetEmployeeId || actor.id;
  assertObjectId(targetId, 'employeeId');

  const isSelf = actor.id === targetId;
  const isSuper = actor.role === 'SUPER_ADMIN';
  const isHr = actor.role === 'HR_ADMIN';
  const isFinance = actor.role === 'FINANCE_ADMIN';

  const emp = await prisma.employee.findFirst({
    where: { id: targetId, isDemo: false },
    select: {
      id: true,
      employeeId: true,
      name: true,
      displayName: true,
      gender: true,
      dateOfBirthKey: true,
      email: true,
      personalEmail: true,
      emailVerified: true,
      phone: true,
      address: true,
      permanentAddress: true,
      emergencyContactName: true,
      emergencyContactPhone: true,
      emergencyContactRelation: true,
      profilePhotoAssetId: true,
      department: true,
      departmentId: true,
      designation: true,
      jobGrade: { select: { id: true, name: true, code: true } },
      team: { select: { id: true, name: true } },
      officeLocation: { select: { id: true, name: true, city: true } },
      workLocation: true,
      managerId: true,
      manager: { select: { id: true, employeeId: true, name: true, designation: true } },
      role: true,
      status: true,
      employmentStatus: true,
      employmentType: true,
      joiningDate: true,
      probationEndDateKey: true,
      noticeStartKey: true,
      exitDateKey: true,
      createdAt: true,
    },
  });

  if (!emp) {
    throw new ProfileError('Employee profile not found.', 404, 'NOT_FOUND');
  }

  const isDirectManager = actor.role === 'MANAGER' && emp.managerId === actor.id;
  if (!isSelf && !isSuper && !isHr && !isFinance && !isDirectManager) {
    throw new ProfileError('You are not authorized to view this employee profile.', 403, 'FORBIDDEN');
  }

  // Manager of direct report gets employment + work contact only (no personal address, dependants, or bank info)
  if (isDirectManager && !isSelf) {
    return {
      identity: {
        id: emp.id,
        employeeId: emp.employeeId,
        name: emp.name,
        displayName: emp.displayName || emp.name,
        email: emp.email,
        department: emp.department,
        designation: emp.designation,
        jobGrade: emp.jobGrade?.name || null,
        team: emp.team?.name || null,
        workLocation: emp.officeLocation?.name || emp.workLocation || null,
        manager: emp.manager || null,
        joiningDate: emp.joiningDate,
        employmentType: emp.employmentType,
        employmentStatus: emp.employmentStatus,
        status: emp.status,
      },
      viewerScope: 'MANAGER_DIRECT_REPORT',
    };
  }

  // Finance Admin viewing another employee gets identity + masked bank accounts only (no HR personal/dependant details)
  if (isFinance && !isSelf && !isSuper) {
    const bankAccounts = await prisma.employeeBankAccount.findMany({
      where: { employeeId: emp.id },
      orderBy: [{ isPrimary: 'desc' }, { updatedAt: 'desc' }],
    });

    await recordProfileAudit({
      actorId: actor.id,
      action: 'PROFILE_BANK_VIEWED',
      entityType: 'Employee',
      entityId: emp.id,
      summary: `Finance Admin viewed masked bank details for ${emp.employeeId}`,
      request,
    });

    return {
      identity: {
        id: emp.id,
        employeeId: emp.employeeId,
        name: emp.name,
        email: emp.email,
        department: emp.department,
        designation: emp.designation,
        status: emp.status,
      },
      bankAccounts: bankAccounts.map(sanitizeBankRow),
      viewerScope: 'FINANCE_ADMIN',
    };
  }

  // Self, HR_ADMIN, or SUPER_ADMIN
  const [dependants, lifecycleEvents, changeRequests] = await Promise.all([
    prisma.employeeDependant.findMany({
      where: { employeeId: emp.id },
      orderBy: [{ createdAt: 'asc' }],
    }),
    prisma.orgLifecycleEvent.findMany({
      where: { employeeId: emp.id },
      orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
      take: 25,
      select: {
        id: true,
        eventType: true,
        effectiveDate: true,
        reason: true,
        previousJson: true,
        nextJson: true,
        createdAt: true,
      },
    }),
    prisma.profileChangeRequest.findMany({
      where: { employeeId: emp.id },
      orderBy: [{ updatedAt: 'desc' }],
      take: 25,
    }),
  ]);

  // Critical rule: HR_ADMIN does NOT receive unrestricted bank account details!
  let bankAccounts = [];
  if (isSelf || isSuper) {
    const rawBanks = await prisma.employeeBankAccount.findMany({
      where: { employeeId: emp.id },
      orderBy: [{ isPrimary: 'desc' }, { updatedAt: 'desc' }],
    });
    bankAccounts = rawBanks.map(sanitizeBankRow);
  }

  return {
    identity: {
      id: emp.id,
      employeeId: emp.employeeId,
      name: emp.name,
      displayName: emp.displayName || emp.name,
      gender: emp.gender,
      dateOfBirthKey: emp.dateOfBirthKey || null,
      email: emp.email,
      personalEmail: emp.personalEmail || null,
      emailVerified: emp.emailVerified,
      phone: emp.phone,
      address: emp.address,
      permanentAddress: emp.permanentAddress || null,
      emergencyContactName: emp.emergencyContactName || null,
      emergencyContactPhone: emp.emergencyContactPhone || null,
      emergencyContactRelation: emp.emergencyContactRelation || null,
      profilePhotoAssetId: emp.profilePhotoAssetId || null,
      department: emp.department,
      departmentId: emp.departmentId,
      designation: emp.designation,
      jobGrade: emp.jobGrade?.name || null,
      team: emp.team?.name || null,
      workLocation: emp.officeLocation?.name || emp.workLocation || null,
      manager: emp.manager || null,
      role: emp.role,
      status: emp.status,
      employmentStatus: emp.employmentStatus,
      employmentType: emp.employmentType,
      joiningDate: emp.joiningDate,
      probationEndDateKey: emp.probationEndDateKey || null,
      noticeStartKey: emp.noticeStartKey || null,
      exitDateKey: emp.exitDateKey || null,
    },
    dependants,
    lifecycleEvents,
    changeRequests,
    ...(isSelf || isSuper ? { bankAccounts } : {}),
    viewerScope: isSelf ? 'SELF' : actor.role,
  };
}

export async function listBankAccountsForActor(actor, targetEmployeeId = null, request = null) {
  if (!actor || actor.role === 'DEMO_VIEWER') {
    throw new ProfileError('Forbidden.', 403, 'FORBIDDEN');
  }
  const targetId = targetEmployeeId || actor.id;
  assertObjectId(targetId, 'employeeId');

  const isSelf = actor.id === targetId;
  const isAuthorizedFinance = actor.role === 'FINANCE_ADMIN' || actor.role === 'SUPER_ADMIN';
  if (!isSelf && !isAuthorizedFinance) {
    throw new ProfileError('Forbidden: Bank account access is restricted to the employee and authorized Finance/Super Admin.', 403, 'FORBIDDEN');
  }

  const accounts = await prisma.employeeBankAccount.findMany({
    where: { employeeId: targetId },
    orderBy: [{ isPrimary: 'desc' }, { updatedAt: 'desc' }],
  });

  if (!isSelf) {
    await recordProfileAudit({
      actorId: actor.id,
      action: 'PROFILE_BANK_ACCESSED',
      entityType: 'EmployeeBankAccount',
      entityId: targetId,
      summary: `${actor.role} accessed masked bank account records`,
      request,
    });
  }

  return accounts.map(sanitizeBankRow);
}

export async function addOrSubmitBankAccount(actor, input, request = null) {
  if (!actor || actor.role === 'DEMO_VIEWER') {
    throw new ProfileError('Forbidden.', 403, 'FORBIDDEN');
  }

  const accountHolderName = cleanStr(input.accountHolderName, 120);
  const bankName = cleanStr(input.bankName, 120);
  const accountNumber = String(input.accountNumber || '').replace(/\s+/g, '');
  const ifscCode = String(input.ifscCode || '').trim().toUpperCase();
  const accountType = String(input.accountType || 'SAVINGS').trim().toUpperCase();

  if (accountHolderName.length < 2) {
    throw new ProfileError('Account holder name is required.', 400, 'VALIDATION_ERROR');
  }
  if (bankName.length < 2) {
    throw new ProfileError('Bank name is required.', 400, 'VALIDATION_ERROR');
  }
  if (!/^\d{9,18}$/.test(accountNumber)) {
    throw new ProfileError('Account number must be 9 to 18 digits.', 400, 'VALIDATION_ERROR');
  }
  if (!IFSC_REGEX.test(ifscCode)) {
    throw new ProfileError('IFSC code must match standard 11-character format (e.g. HDFC0001234).', 400, 'VALIDATION_ERROR');
  }
  if (!VALID_ACCOUNT_TYPES.includes(accountType)) {
    throw new ProfileError(`accountType must be one of: ${VALID_ACCOUNT_TYPES.join(', ')}.`, 400, 'VALIDATION_ERROR');
  }

  let accountNumberEncrypted;
  let ifscCodeEncrypted;
  try {
    accountNumberEncrypted = encryptSensitiveValue(accountNumber);
    ifscCodeEncrypted = encryptSensitiveValue(ifscCode);
  } catch (err) {
    if (err instanceof EncryptionConfigError) {
      throw new ProfileError(err.message, 503, err.code);
    }
    throw err;
  }

  const last4 = accountNumber.slice(-4);
  const ifscMasked = maskIfscCode(ifscCode);
  const isPrimary = input.isPrimary !== false;

  if (isPrimary) {
    await prisma.employeeBankAccount.updateMany({
      where: { employeeId: actor.id, isPrimary: true },
      data: { isPrimary: false },
    });
  }

  const created = await prisma.employeeBankAccount.create({
    data: {
      employeeId: actor.id,
      accountHolderName,
      bankName,
      accountType,
      accountNumberEncrypted,
      accountNumberLast4: last4,
      ifscCodeEncrypted,
      ifscMasked,
      isPrimary,
      verificationStatus: 'PENDING',
      keyVersion: 1,
    },
  });

  // Never log raw accountNumber or ifscCode!
  await recordProfileAudit({
    actorId: actor.id,
    action: 'PROFILE_BANK_SUBMITTED',
    entityType: 'EmployeeBankAccount',
    entityId: created.id,
    summary: `Submitted bank account (${bankName}, ending ${last4}) for Finance verification`,
    metadata: { bankName, accountType, accountNumberMasked: maskAccountNumber(accountNumber) },
    request,
  });

  return sanitizeBankRow(created);
}

export async function verifyBankAccount(actor, bankAccountId, input, request = null) {
  if (!actor || !['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    throw new ProfileError('Forbidden: Only FINANCE_ADMIN or SUPER_ADMIN can verify bank accounts.', 403, 'FORBIDDEN');
  }
  assertObjectId(bankAccountId, 'bankAccountId');

  const bank = await prisma.employeeBankAccount.findUnique({ where: { id: bankAccountId } });
  if (!bank) throw new ProfileError('Bank account record not found.', 404, 'NOT_FOUND');

  if (bank.employeeId === actor.id) {
    throw new ProfileError('Self-verification of bank account is prohibited.', 403, 'SELF_APPROVAL_BLOCKED');
  }

  const decision = String(input.decision || '').trim().toUpperCase();
  if (!['VERIFIED', 'REJECTED'].includes(decision)) {
    throw new ProfileError('decision must be VERIFIED or REJECTED.', 400, 'VALIDATION_ERROR');
  }

  const updated = await prisma.employeeBankAccount.update({
    where: { id: bank.id },
    data: {
      verificationStatus: decision,
      verifiedById: actor.id,
      verifiedAt: new Date(),
    },
  });

  if (decision === 'VERIFIED' && updated.isPrimary) {
    await prisma.employeeFinancialProfile.upsert({
      where: { employeeId: bank.employeeId },
      update: {
        bankName: bank.bankName,
        bankAccountMasked: `XXXX${bank.accountNumberLast4}`,
        ifscCode: bank.ifscMasked,
        updatedById: actor.id,
      },
      create: {
        employeeId: bank.employeeId,
        bankName: bank.bankName,
        bankAccountMasked: `XXXX${bank.accountNumberLast4}`,
        ifscCode: bank.ifscMasked,
        updatedById: actor.id,
      },
    });
  }

  await recordProfileAudit({
    actorId: actor.id,
    action: `PROFILE_BANK_${decision}`,
    entityType: 'EmployeeBankAccount',
    entityId: bank.id,
    summary: `${decision} bank account ending ${bank.accountNumberLast4}`,
    request,
  });

  try {
    await createNotification({
      employeeId: bank.employeeId,
      title: `Bank Details ${decision === 'VERIFIED' ? 'Verified' : 'Rejected'}`,
      message: `Your bank account ending in ${bank.accountNumberLast4} has been ${decision.toLowerCase()}.`,
      type: 'PROFILE',
      link: '/employee/profile',
    });
  } catch {
    // non-blocking
  }

  return sanitizeBankRow(updated);
}

export async function addDependant(actor, input, request = null) {
  if (!actor || actor.role === 'DEMO_VIEWER') {
    throw new ProfileError('Forbidden.', 403, 'FORBIDDEN');
  }
  const name = cleanStr(input.name, 100);
  const relationship = String(input.relationship || '').trim().toUpperCase();
  if (name.length < 2) throw new ProfileError('Dependant name is required.', 400, 'VALIDATION_ERROR');
  if (!VALID_RELATIONSHIPS.includes(relationship)) {
    throw new ProfileError(`relationship must be one of: ${VALID_RELATIONSHIPS.join(', ')}.`, 400, 'VALIDATION_ERROR');
  }
  const dateOfBirthKey = input.dateOfBirthKey ? String(input.dateOfBirthKey).trim() : null;
  if (dateOfBirthKey && !isValidDateKey(dateOfBirthKey)) {
    throw new ProfileError('dateOfBirthKey must be YYYY-MM-DD.', 400, 'VALIDATION_ERROR');
  }

  const created = await prisma.employeeDependant.create({
    data: {
      employeeId: actor.id,
      name,
      relationship,
      dateOfBirthKey,
      phone: input.phone ? cleanStr(input.phone, 25) : null,
      isEligibleForBenefits: input.isEligibleForBenefits !== false,
      notes: input.notes ? cleanStr(input.notes, 300) : null,
    },
  });

  await recordProfileAudit({
    actorId: actor.id,
    action: 'PROFILE_DEPENDANT_ADDED',
    entityType: 'EmployeeDependant',
    entityId: created.id,
    summary: `Added dependant (${relationship})`,
    request,
  });

  return created;
}

export async function deleteDependant(actor, dependantId, request = null) {
  if (!actor || actor.role === 'DEMO_VIEWER') {
    throw new ProfileError('Forbidden.', 403, 'FORBIDDEN');
  }
  assertObjectId(dependantId, 'dependantId');
  const existing = await prisma.employeeDependant.findUnique({ where: { id: dependantId } });
  if (!existing) throw new ProfileError('Dependant not found.', 404, 'NOT_FOUND');
  if (existing.employeeId !== actor.id && !['HR_ADMIN', 'SUPER_ADMIN'].includes(actor.role)) {
    throw new ProfileError('Forbidden: You can only delete your own dependants.', 403, 'FORBIDDEN');
  }

  await prisma.employeeDependant.delete({ where: { id: dependantId } });
  await recordProfileAudit({
    actorId: actor.id,
    action: 'PROFILE_DEPENDANT_DELETED',
    entityType: 'EmployeeDependant',
    entityId: dependantId,
    summary: `Removed dependant (${existing.relationship})`,
    request,
  });
  return { deleted: true };
}

// ---------------------------------------------------------------------------
// PROFILE CHANGE REQUEST APPROVAL WORKFLOW
// ---------------------------------------------------------------------------

const ALLOWED_FIELDS_BY_CATEGORY = {
  PERSONAL: ['displayName', 'dateOfBirthKey', 'gender'],
  CONTACT: ['phone', 'personalEmail'],
  ADDRESS: ['address', 'permanentAddress'],
  EMERGENCY: ['emergencyContactName', 'emergencyContactPhone', 'emergencyContactRelation'],
};

export async function createProfileChangeRequest(actor, input, request = null) {
  if (!actor || actor.role === 'DEMO_VIEWER') {
    throw new ProfileError('Forbidden.', 403, 'FORBIDDEN');
  }

  const requestCategory = String(input.requestCategory || '').trim().toUpperCase();
  if (!VALID_CHANGE_CATEGORIES.includes(requestCategory)) {
    throw new ProfileError(`requestCategory must be one of: ${VALID_CHANGE_CATEGORIES.join(', ')}.`, 400, 'VALIDATION_ERROR');
  }

  const reason = cleanStr(input.reason, 400);
  if (reason.length < 3) {
    throw new ProfileError('Reason for profile change is required (min 3 characters).', 400, 'VALIDATION_ERROR');
  }

  const rawChanges = input.requestedChanges && typeof input.requestedChanges === 'object' && !Array.isArray(input.requestedChanges)
    ? input.requestedChanges
    : {};

  const allowedKeys = ALLOWED_FIELDS_BY_CATEGORY[requestCategory];
  if (!allowedKeys) {
    throw new ProfileError('Use dedicated Bank or Dependant endpoints for those categories.', 400, 'VALIDATION_ERROR');
  }

  const sanitizedChanges = {};
  for (const key of allowedKeys) {
    if (rawChanges[key] !== undefined) {
      const val = cleanStr(rawChanges[key], 300);
      if (key === 'dateOfBirthKey' && val && !isValidDateKey(val)) {
        throw new ProfileError('dateOfBirthKey must be YYYY-MM-DD.', 400, 'VALIDATION_ERROR');
      }
      if (key === 'personalEmail' && val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
        throw new ProfileError('Invalid personalEmail format.', 400, 'VALIDATION_ERROR');
      }
      sanitizedChanges[key] = val || null;
    }
  }

  if (Object.keys(sanitizedChanges).length === 0) {
    throw new ProfileError(`At least one valid field for ${requestCategory} must be provided.`, 400, 'VALIDATION_ERROR');
  }

  if (input.supportingAssetId) {
    assertObjectId(input.supportingAssetId, 'supportingAssetId');
    const asset = await prisma.fileAsset.findUnique({ where: { id: input.supportingAssetId } });
    if (!asset || asset.ownerEmployeeId !== actor.id) {
      throw new ProfileError('Unauthorized supporting document reference.', 403, 'FORBIDDEN');
    }
  }

  const currentEmp = await prisma.employee.findUnique({
    where: { id: actor.id },
    select: {
      displayName: true,
      dateOfBirthKey: true,
      gender: true,
      phone: true,
      personalEmail: true,
      address: true,
      permanentAddress: true,
      emergencyContactName: true,
      emergencyContactPhone: true,
      emergencyContactRelation: true,
      managerId: true,
    },
  });

  const previousSnapshot = {};
  for (const k of Object.keys(sanitizedChanges)) {
    previousSnapshot[k] = currentEmp?.[k] ?? null;
  }

  const isDraft = Boolean(input.saveAsDraft);
  const status = isDraft ? 'DRAFT' : 'PENDING_APPROVAL';

  const created = await prisma.profileChangeRequest.create({
    data: {
      employeeId: actor.id,
      requestCategory,
      status,
      requestedChangesJson: sanitizedChanges,
      previousSnapshotJson: previousSnapshot,
      reason,
      approverRole: 'HR_ADMIN',
      assignedApproverId: currentEmp?.managerId || null,
      supportingAssetId: input.supportingAssetId || null,
      submittedAt: isDraft ? null : new Date(),
    },
  });

  await recordProfileAudit({
    actorId: actor.id,
    action: isDraft ? 'PROFILE_CHANGE_DRAFT_SAVED' : 'PROFILE_CHANGE_SUBMITTED',
    entityType: 'ProfileChangeRequest',
    entityId: created.id,
    summary: `${isDraft ? 'Saved draft' : 'Submitted'} ${requestCategory} profile change request`,
    metadata: { fields: Object.keys(sanitizedChanges) },
    request,
  });

  return created;
}

export async function resubmitProfileChangeRequest(actor, requestId, input, request = null) {
  if (!actor || actor.role === 'DEMO_VIEWER') {
    throw new ProfileError('Forbidden.', 403, 'FORBIDDEN');
  }
  assertObjectId(requestId, 'requestId');
  const existing = await prisma.profileChangeRequest.findUnique({ where: { id: requestId } });
  if (!existing) throw new ProfileError('Profile change request not found.', 404, 'NOT_FOUND');
  if (existing.employeeId !== actor.id) {
    throw new ProfileError('Forbidden: You can only edit your own profile change requests.', 403, 'FORBIDDEN');
  }
  if (!['DRAFT', 'RETURNED'].includes(existing.status)) {
    throw new ProfileError('Only DRAFT or RETURNED requests can be edited or resubmitted.', 409, 'INVALID_STATE');
  }

  const allowedKeys = ALLOWED_FIELDS_BY_CATEGORY[existing.requestCategory] || [];
  const rawChanges = input.requestedChanges && typeof input.requestedChanges === 'object' ? input.requestedChanges : {};
  const sanitizedChanges = { ...(existing.requestedChangesJson || {}) };
  for (const key of allowedKeys) {
    if (rawChanges[key] !== undefined) {
      sanitizedChanges[key] = cleanStr(rawChanges[key], 300) || null;
    }
  }

  const res = await prisma.profileChangeRequest.updateMany({
    where: { id: existing.id, version: existing.version },
    data: {
      requestedChangesJson: sanitizedChanges,
      reason: input.reason ? cleanStr(input.reason, 400) : existing.reason,
      status: 'PENDING_APPROVAL',
      submittedAt: new Date(),
      version: { increment: 1 },
    },
  });
  if (res.count === 0) {
    throw new ProfileError('Request was modified concurrently.', 409, 'CONCURRENT_MODIFICATION');
  }

  await recordProfileAudit({
    actorId: actor.id,
    action: 'PROFILE_CHANGE_RESUBMITTED',
    entityType: 'ProfileChangeRequest',
    entityId: existing.id,
    summary: `Resubmitted ${existing.requestCategory} profile change request`,
    request,
  });

  return prisma.profileChangeRequest.findUnique({ where: { id: existing.id } });
}

export async function listProfileChangeRequestsForAdmin(actor, { status = 'PENDING_APPROVAL' } = {}) {
  if (!actor || !['HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'].includes(actor.role)) {
    throw new ProfileError('Forbidden.', 403, 'FORBIDDEN');
  }

  const where = {
    ...(status && status !== 'ALL' ? { status } : {}),
    ...(actor.role === 'MANAGER' ? { assignedApproverId: actor.id } : {}),
    employee: { isDemo: false },
  };

  return prisma.profileChangeRequest.findMany({
    where,
    orderBy: [{ submittedAt: 'desc' }, { createdAt: 'desc' }],
    take: 100,
    include: {
      employee: { select: { id: true, employeeId: true, name: true, department: true, designation: true } },
    },
  });
}

export async function decideProfileChangeRequest(actor, requestId, input, request = null) {
  if (!actor || !['HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'].includes(actor.role)) {
    throw new ProfileError('Forbidden: Not authorized to review profile change requests.', 403, 'FORBIDDEN');
  }
  assertObjectId(requestId, 'requestId');

  const reqRecord = await prisma.profileChangeRequest.findUnique({ where: { id: requestId } });
  if (!reqRecord) throw new ProfileError('Profile change request not found.', 404, 'NOT_FOUND');

  if (reqRecord.employeeId === actor.id) {
    throw new ProfileError('Self-approval of profile changes is strictly prohibited.', 403, 'SELF_APPROVAL_BLOCKED');
  }
  if (actor.role === 'MANAGER' && reqRecord.assignedApproverId !== actor.id) {
    throw new ProfileError('Managers can only review assigned direct-report requests.', 403, 'FORBIDDEN');
  }
  if (reqRecord.status !== 'PENDING_APPROVAL') {
    throw new ProfileError(`Cannot decide request in status ${reqRecord.status}.`, 409, 'INVALID_STATE');
  }

  const decision = String(input.decision || '').trim().toUpperCase();
  if (!['APPROVED', 'REJECTED', 'RETURNED'].includes(decision)) {
    throw new ProfileError('decision must be APPROVED, REJECTED, or RETURNED.', 400, 'VALIDATION_ERROR');
  }
  const comment = cleanStr(input.comment || '', 400);
  if (['REJECTED', 'RETURNED'].includes(decision) && comment.length < 3) {
    throw new ProfileError('Comment (min 3 chars) is required when rejecting or returning.', 400, 'COMMENT_REQUIRED');
  }

  const raceGuard = await prisma.profileChangeRequest.updateMany({
    where: { id: reqRecord.id, status: 'PENDING_APPROVAL', version: reqRecord.version },
    data: {
      status: decision,
      decidedById: actor.id,
      approverComment: comment || null,
      decidedAt: new Date(),
      version: { increment: 1 },
    },
  });
  if (raceGuard.count === 0) {
    throw new ProfileError('Request was decided concurrently.', 409, 'CONCURRENT_MODIFICATION');
  }

  if (decision === 'APPROVED') {
    const allowedKeys = ALLOWED_FIELDS_BY_CATEGORY[reqRecord.requestCategory] || [];
    const changes = reqRecord.requestedChangesJson || {};
    const updateData = {};
    for (const key of allowedKeys) {
      if (changes[key] !== undefined) {
        updateData[key] = changes[key];
      }
    }
    if (Object.keys(updateData).length > 0) {
      await prisma.employee.update({
        where: { id: reqRecord.employeeId },
        data: updateData,
      });
    }
  }

  await recordProfileAudit({
    actorId: actor.id,
    action: `PROFILE_CHANGE_${decision}`,
    entityType: 'ProfileChangeRequest',
    entityId: reqRecord.id,
    summary: `${decision} ${reqRecord.requestCategory} profile change request`,
    metadata: { fields: Object.keys(reqRecord.requestedChangesJson || {}) },
    request,
  });

  try {
    await createNotification({
      employeeId: reqRecord.employeeId,
      title: `Profile Change Request ${decision}`,
      message: `Your ${reqRecord.requestCategory.toLowerCase()} profile update request was ${decision.toLowerCase()}.`,
      type: 'PROFILE',
      link: '/employee/profile',
    });
  } catch {
    // non-blocking
  }

  return prisma.profileChangeRequest.findUnique({ where: { id: reqRecord.id } });
}
