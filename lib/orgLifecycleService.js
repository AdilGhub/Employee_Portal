import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { getCompanyTodayKey, isValidDateKey } from './leaveDates.js';
import {
  OrgValidationError,
  OrgConflictError,
  OrgNotFoundError,
  OrgForbiddenError,
  assertObjectId,
  recordOrgAudit,
} from './orgRouteHelpers.js';

const VALID_PROFICIENCIES = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'];
const VALID_LIFECYCLE_EVENTS = [
  'PROBATION_START',
  'CONFIRMATION',
  'TRANSFER',
  'PROMOTION',
  'NOTICE_PERIOD',
  'EXIT',
  'REACTIVATE',
];

export async function assertManagerNoCycle(employeeId, targetManagerId) {
  if (!targetManagerId) return;
  assertObjectId(targetManagerId, 'managerId');
  if (employeeId === targetManagerId) {
    throw new OrgConflictError('An employee cannot report to themselves.', 'SELF_REPORTING');
  }

  const allEmployees = await prisma.employee.findMany({
    where: { isDemo: false },
    select: { id: true, managerId: true, status: true, employmentStatus: true, name: true },
  });
  const byId = new Map(allEmployees.map((e) => [e.id, e]));

  const targetMgr = byId.get(targetManagerId);
  if (!targetMgr) {
    throw new OrgNotFoundError('Target reporting manager not found.');
  }
  if (
    targetMgr.status !== 'Active' ||
    targetMgr.employmentStatus === 'EXITED' ||
    targetMgr.employmentStatus === 'ARCHIVED'
  ) {
    throw new OrgValidationError('Target reporting manager must be an active employee.');
  }

  let cursor = targetManagerId;
  const visited = new Set();
  while (cursor) {
    if (cursor === employeeId) {
      throw new OrgConflictError(
        'Circular reporting hierarchy detected. Cannot assign this manager.',
        'CIRCULAR_REPORTING'
      );
    }
    if (visited.has(cursor)) {
      throw new OrgConflictError(
        'Existing reporting hierarchy contains a cycle.',
        'CIRCULAR_REPORTING'
      );
    }
    visited.add(cursor);
    cursor = byId.get(cursor)?.managerId || null;
  }
}

export async function assignReportingManager(actor, employeeId, input, request = null) {
  assertObjectId(employeeId, 'employeeId');
  const employee = await prisma.employee.findFirst({
    where: { id: employeeId, isDemo: false },
    select: {
      id: true,
      name: true,
      employeeId: true,
      managerId: true,
      departmentId: true,
      department: true,
      teamId: true,
      designationId: true,
      designation: true,
      jobGradeId: true,
      officeLocationId: true,
      status: true,
      employmentStatus: true,
    },
  });
  if (!employee) throw new OrgNotFoundError('Employee not found.');

  const nextManagerId = input.managerId || null;
  if (nextManagerId) {
    await assertManagerNoCycle(employeeId, nextManagerId);
  }

  const reason = String(input.reason || 'Reporting manager updated').trim();
  if (reason.length < 3 || reason.length > 300) {
    throw new OrgValidationError('Reason must be between 3 and 300 characters.');
  }
  const effectiveDate = input.effectiveDate || getCompanyTodayKey();
  if (!isValidDateKey(effectiveDate)) {
    throw new OrgValidationError('effectiveDate must be a valid YYYY-MM-DD date.');
  }

  const raceGuard = await prisma.employee.updateMany({
    where: { id: employeeId, managerId: employee.managerId },
    data: { managerId: nextManagerId },
  });
  if (raceGuard.count === 0) {
    throw new OrgConflictError('Employee reporting manager was updated concurrently. Please retry.', 'CONCURRENT_MODIFICATION');
  }

  const updated = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { id: true, name: true, employeeId: true, managerId: true },
  });

  await prisma.orgLifecycleEvent.create({
    data: {
      employeeId,
      eventType: 'MANAGER_REASSIGNED',
      effectiveDate,
      reason,
      notes: input.notes ? String(input.notes).trim().slice(0, 500) : null,
      previousJson: {
        managerId: employee.managerId || null,
        departmentId: employee.departmentId || null,
        department: employee.department || null,
        teamId: employee.teamId || null,
        designationId: employee.designationId || null,
        designation: employee.designation || null,
        jobGradeId: employee.jobGradeId || null,
        officeLocationId: employee.officeLocationId || null,
        employmentStatus: employee.employmentStatus || 'ACTIVE',
      },
      nextJson: {
        managerId: nextManagerId,
        departmentId: employee.departmentId || null,
        department: employee.department || null,
        teamId: employee.teamId || null,
        designationId: employee.designationId || null,
        designation: employee.designation || null,
        jobGradeId: employee.jobGradeId || null,
        officeLocationId: employee.officeLocationId || null,
        employmentStatus: employee.employmentStatus || 'ACTIVE',
      },
      actorId: actor.id,
    },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_MANAGER_REASSIGNED',
    entityType: 'Employee',
    entityId: employeeId,
    summary: `Updated reporting manager for ${employee.name} (${employee.employeeId})`,
    metadata: { previousManagerId: employee.managerId || null, nextManagerId, effectiveDate, reason },
    request,
  });

  try {
    await createNotification({
      employeeId,
      title: 'Reporting Manager Updated',
      message: `Your reporting manager assignment has been updated effective ${effectiveDate}.`,
      type: 'ORGANIZATION',
      link: '/employee/organization',
    });
    if (nextManagerId) {
      await createNotification({
        employeeId: nextManagerId,
        title: 'New Direct Report Assigned',
        message: `${employee.name} (${employee.employeeId}) now reports to you effective ${effectiveDate}.`,
        type: 'ORGANIZATION',
        link: '/employee/organization',
      });
    }
  } catch {
    // Non-blocking notification
  }

  return updated;
}

export async function recordLifecycleAction(actor, employeeId, input, request = null) {
  assertObjectId(employeeId, 'employeeId');
  const eventType = String(input.eventType || '').trim().toUpperCase();
  if (!VALID_LIFECYCLE_EVENTS.includes(eventType)) {
    throw new OrgValidationError(`eventType must be one of: ${VALID_LIFECYCLE_EVENTS.join(', ')}.`);
  }

  const reason = String(input.reason || '').trim();
  if (reason.length < 3 || reason.length > 400) {
    throw new OrgValidationError('Reason is required (3–400 characters).');
  }

  const effectiveDate = input.effectiveDate || getCompanyTodayKey();
  if (!isValidDateKey(effectiveDate)) {
    throw new OrgValidationError('effectiveDate must be a valid YYYY-MM-DD date.');
  }

  const emp = await prisma.employee.findFirst({
    where: { id: employeeId, isDemo: false },
    select: {
      id: true,
      employeeId: true,
      name: true,
      status: true,
      employmentStatus: true,
      departmentId: true,
      department: true,
      teamId: true,
      designationId: true,
      designation: true,
      jobGradeId: true,
      officeLocationId: true,
      workLocation: true,
      managerId: true,
      probationEndDateKey: true,
      noticeStartKey: true,
      exitDateKey: true,
    },
  });
  if (!emp) throw new OrgNotFoundError('Employee not found.');

  const currentStatus = emp.employmentStatus || 'ACTIVE';
  const updateData = {};
  const previousJson = {
    employmentStatus: currentStatus,
    status: emp.status,
    departmentId: emp.departmentId,
    teamId: emp.teamId,
    designationId: emp.designationId,
    jobGradeId: emp.jobGradeId,
    officeLocationId: emp.officeLocationId,
    managerId: emp.managerId,
  };

  if (eventType === 'PROBATION_START') {
    if (currentStatus === 'EXITED' || currentStatus === 'ARCHIVED') {
      throw new OrgConflictError('Cannot place an exited employee on probation.', 'INVALID_TRANSITION');
    }
    if (input.probationEndDateKey && !isValidDateKey(input.probationEndDateKey)) {
      throw new OrgValidationError('probationEndDateKey must be YYYY-MM-DD.');
    }
    updateData.employmentStatus = 'PROBATION';
    updateData.probationEndDateKey = input.probationEndDateKey || null;
  } else if (eventType === 'CONFIRMATION') {
    if (!['PROBATION', 'ACTIVE'].includes(currentStatus)) {
      throw new OrgConflictError(
        `Cannot confirm employee from status ${currentStatus}.`,
        'INVALID_TRANSITION'
      );
    }
    updateData.employmentStatus = 'ACTIVE';
    updateData.probationEndDateKey = effectiveDate;
  } else if (eventType === 'TRANSFER') {
    if (currentStatus === 'EXITED' || currentStatus === 'ARCHIVED') {
      throw new OrgConflictError('Cannot transfer an exited employee.', 'INVALID_TRANSITION');
    }
    if (input.departmentId) {
      assertObjectId(input.departmentId, 'departmentId');
      const dept = await prisma.department.findFirst({
        where: { id: input.departmentId, isDemo: false, isActive: true },
      });
      if (!dept) throw new OrgValidationError('Target department must be active.');
      updateData.departmentId = dept.id;
      updateData.department = dept.name;
    }
    if (input.teamId !== undefined) {
      if (input.teamId) {
        assertObjectId(input.teamId, 'teamId');
        const team = await prisma.orgTeam.findFirst({
          where: { id: input.teamId, isActive: true },
        });
        if (!team) throw new OrgValidationError('Target team must be active.');
        updateData.teamId = team.id;
      } else {
        updateData.teamId = null;
      }
    }
    if (input.officeLocationId !== undefined) {
      if (input.officeLocationId) {
        assertObjectId(input.officeLocationId, 'officeLocationId');
        const loc = await prisma.orgOfficeLocation.findFirst({
          where: { id: input.officeLocationId, isActive: true },
        });
        if (!loc) throw new OrgValidationError('Target office location must be active.');
        updateData.officeLocationId = loc.id;
        updateData.workLocation = loc.name;
      } else {
        updateData.officeLocationId = null;
      }
    }
    if (input.managerId !== undefined) {
      if (input.managerId) {
        await assertManagerNoCycle(employeeId, input.managerId);
      }
      updateData.managerId = input.managerId || null;
    }
    if (Object.keys(updateData).length === 0) {
      throw new OrgValidationError('Transfer requires at least one change (department, team, location, or manager).');
    }
  } else if (eventType === 'PROMOTION') {
    if (currentStatus === 'EXITED' || currentStatus === 'ARCHIVED') {
      throw new OrgConflictError('Cannot promote an exited employee.', 'INVALID_TRANSITION');
    }
    if (input.designationId) {
      assertObjectId(input.designationId, 'designationId');
      const desig = await prisma.orgDesignation.findFirst({
        where: { id: input.designationId, isActive: true },
      });
      if (!desig) throw new OrgValidationError('Target designation must be active.');
      updateData.designationId = desig.id;
      updateData.designation = desig.title;
    }
    if (input.jobGradeId) {
      assertObjectId(input.jobGradeId, 'jobGradeId');
      const grade = await prisma.orgJobGrade.findFirst({
        where: { id: input.jobGradeId, isActive: true },
      });
      if (!grade) throw new OrgValidationError('Target job grade must be active.');
      updateData.jobGradeId = grade.id;
    }
    if (Object.keys(updateData).length === 0) {
      throw new OrgValidationError('Promotion requires a target designation or job grade.');
    }
  } else if (eventType === 'NOTICE_PERIOD') {
    if (!['ACTIVE', 'PROBATION'].includes(currentStatus)) {
      throw new OrgConflictError(
        `Cannot initiate notice period from status ${currentStatus}.`,
        'INVALID_TRANSITION'
      );
    }
    if (input.exitDateKey && !isValidDateKey(input.exitDateKey)) {
      throw new OrgValidationError('exitDateKey must be YYYY-MM-DD.');
    }
    updateData.employmentStatus = 'NOTICE_PERIOD';
    updateData.noticeStartKey = effectiveDate;
    if (input.exitDateKey) updateData.exitDateKey = input.exitDateKey;
  } else if (eventType === 'EXIT') {
    if (currentStatus === 'EXITED' || currentStatus === 'ARCHIVED') {
      throw new OrgConflictError('Employee has already exited.', 'INVALID_TRANSITION');
    }
    updateData.employmentStatus = 'EXITED';
    updateData.status = 'Inactive';
    updateData.exitDateKey = effectiveDate;
    updateData.tokenVersion = { increment: 1 };
  } else if (eventType === 'REACTIVATE') {
    if (!['EXITED', 'ARCHIVED', 'NOTICE_PERIOD'].includes(currentStatus) && emp.status === 'Active') {
      throw new OrgConflictError('Employee is already active.', 'INVALID_TRANSITION');
    }
    updateData.employmentStatus = 'ACTIVE';
    updateData.status = 'Active';
    updateData.noticeStartKey = null;
    updateData.exitDateKey = null;
  }

  const updated = await prisma.employee.update({
    where: { id: employeeId },
    data: updateData,
    select: {
      id: true,
      employeeId: true,
      name: true,
      status: true,
      employmentStatus: true,
      departmentId: true,
      department: true,
      teamId: true,
      designationId: true,
      designation: true,
      jobGradeId: true,
      officeLocationId: true,
      workLocation: true,
      managerId: true,
    },
  });

  if (eventType === 'EXIT') {
    await prisma.userSession.deleteMany({ where: { employeeId } });
  }

  const nextSnapshot = {
    employmentStatus: updated.employmentStatus,
    status: updated.status,
    departmentId: updated.departmentId,
    department: updated.department,
    teamId: updated.teamId,
    designationId: updated.designationId,
    designation: updated.designation,
    jobGradeId: updated.jobGradeId,
    officeLocationId: updated.officeLocationId,
    workLocation: updated.workLocation,
    managerId: updated.managerId,
  };

  await prisma.orgLifecycleEvent.create({
    data: {
      employeeId,
      eventType,
      effectiveDate,
      reason,
      notes: input.notes ? String(input.notes).trim().slice(0, 500) : null,
      previousJson,
      nextJson: nextSnapshot,
      actorId: actor.id,
    },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: `ORG_LIFECYCLE_${eventType}`,
    entityType: 'Employee',
    entityId: employeeId,
    summary: `Recorded ${eventType} for ${emp.name} (${emp.employeeId})`,
    metadata: { effectiveDate, reason, updateData },
    request,
  });

  try {
    await createNotification({
      employeeId,
      title: `Organization Update: ${eventType.replace(/_/g, ' ')}`,
      message: `An HR organization update (${eventType.replace(/_/g, ' ')}) was recorded effective ${effectiveDate}.`,
      type: 'ORGANIZATION',
      link: '/employee/organization',
    });
  } catch {
    // Non-blocking
  }

  return updated;
}

// ---------------------------------------------------------------------------
// SKILLS & CERTIFICATIONS
// ---------------------------------------------------------------------------

export async function listMySkillsAndCertifications(actor) {
  const [skills, certifications] = await Promise.all([
    prisma.orgSkill.findMany({
      where: { employeeId: actor.id },
      orderBy: [{ name: 'asc' }],
    }),
    prisma.orgCertification.findMany({
      where: { employeeId: actor.id },
      orderBy: [{ issuedDateKey: 'desc' }],
    }),
  ]);
  return { skills, certifications };
}

export async function upsertMySkill(actor, input, request = null) {
  const name = String(input.name || '').trim();
  if (name.length < 2 || name.length > 80) {
    throw new OrgValidationError('Skill name must be 2–80 characters.');
  }
  const category = String(input.category || 'Technical').trim().slice(0, 60) || 'Technical';
  const proficiency = String(input.proficiency || 'INTERMEDIATE').trim().toUpperCase();
  if (!VALID_PROFICIENCIES.includes(proficiency)) {
    throw new OrgValidationError(`proficiency must be one of: ${VALID_PROFICIENCIES.join(', ')}.`);
  }
  let yearsExperience = null;
  if (input.yearsExperience !== undefined && input.yearsExperience !== null && input.yearsExperience !== '') {
    yearsExperience = Number(input.yearsExperience);
    if (!Number.isFinite(yearsExperience) || yearsExperience < 0 || yearsExperience > 50) {
      throw new OrgValidationError('yearsExperience must be between 0 and 50.');
    }
  }

  const saved = await prisma.orgSkill.upsert({
    where: {
      employeeId_name: { employeeId: actor.id, name },
    },
    update: { category, proficiency, yearsExperience },
    create: {
      employeeId: actor.id,
      name,
      category,
      proficiency,
      yearsExperience,
    },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_SKILL_SAVED',
    entityType: 'OrgSkill',
    entityId: saved.id,
    summary: `Saved skill ${saved.name} (${saved.proficiency})`,
    request,
  });

  return saved;
}

export async function deleteMySkill(actor, skillId, request = null) {
  assertObjectId(skillId, 'skillId');
  const existing = await prisma.orgSkill.findUnique({ where: { id: skillId } });
  if (!existing) throw new OrgNotFoundError('Skill not found.');
  if (existing.employeeId !== actor.id) {
    throw new OrgForbiddenError('You can only delete your own skills.');
  }
  await prisma.orgSkill.delete({ where: { id: skillId } });
  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_SKILL_DELETED',
    entityType: 'OrgSkill',
    entityId: skillId,
    summary: `Deleted skill ${existing.name}`,
    request,
  });
  return { deleted: true };
}

export async function addMyCertification(actor, input, request = null) {
  const name = String(input.name || '').trim();
  const issuingOrg = String(input.issuingOrg || '').trim();
  if (name.length < 2 || name.length > 120) {
    throw new OrgValidationError('Certification name must be 2–120 characters.');
  }
  if (issuingOrg.length < 2 || issuingOrg.length > 120) {
    throw new OrgValidationError('Issuing organization must be 2–120 characters.');
  }
  const issuedDateKey = String(input.issuedDateKey || '').trim();
  if (!isValidDateKey(issuedDateKey)) {
    throw new OrgValidationError('issuedDateKey must be a valid YYYY-MM-DD date.');
  }
  const expiryDateKey = input.expiryDateKey ? String(input.expiryDateKey).trim() : null;
  if (expiryDateKey) {
    if (!isValidDateKey(expiryDateKey)) {
      throw new OrgValidationError('expiryDateKey must be a valid YYYY-MM-DD date.');
    }
    if (expiryDateKey < issuedDateKey) {
      throw new OrgValidationError('expiryDateKey cannot be earlier than issuedDateKey.');
    }
  }

  let fileAssetId = null;
  if (input.fileAssetId) {
    assertObjectId(input.fileAssetId, 'fileAssetId');
    const asset = await prisma.fileAsset.findUnique({
      where: { id: input.fileAssetId },
      select: { id: true, employeeId: true },
    });
    if (!asset || asset.employeeId !== actor.id) {
      throw new OrgForbiddenError('Referenced file asset does not belong to you.');
    }
    fileAssetId = asset.id;
  }

  const created = await prisma.orgCertification.create({
    data: {
      employeeId: actor.id,
      name,
      issuingOrg,
      credentialId: input.credentialId ? String(input.credentialId).trim().slice(0, 100) : null,
      issuedDateKey,
      expiryDateKey,
      fileAssetId,
      verificationStatus: 'PENDING',
    },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_CERTIFICATION_ADDED',
    entityType: 'OrgCertification',
    entityId: created.id,
    summary: `Added certification ${created.name}`,
    request,
  });

  return created;
}

export async function deleteMyCertification(actor, certId, request = null) {
  assertObjectId(certId, 'certificationId');
  const existing = await prisma.orgCertification.findUnique({ where: { id: certId } });
  if (!existing) throw new OrgNotFoundError('Certification not found.');
  if (existing.employeeId !== actor.id) {
    throw new OrgForbiddenError('You can only delete your own certifications.');
  }
  await prisma.orgCertification.delete({ where: { id: certId } });
  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_CERTIFICATION_DELETED',
    entityType: 'OrgCertification',
    entityId: certId,
    summary: `Deleted certification ${existing.name}`,
    request,
  });
  return { deleted: true };
}

export async function listCertificationsForAdmin({ status = 'PENDING' } = {}) {
  const where = status && status !== 'ALL' ? { verificationStatus: status } : {};
  return prisma.orgCertification.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }],
    take: 100,
    include: {
      employee: { select: { id: true, employeeId: true, name: true, department: true } },
    },
  });
}

export async function verifyCertification(actor, certId, input, request = null) {
  assertObjectId(certId, 'certificationId');
  const decision = String(input.decision || '').trim().toUpperCase();
  if (!['VERIFIED', 'REJECTED'].includes(decision)) {
    throw new OrgValidationError('decision must be VERIFIED or REJECTED.');
  }
  const existing = await prisma.orgCertification.findUnique({ where: { id: certId } });
  if (!existing) throw new OrgNotFoundError('Certification not found.');

  const rejectionReason =
    decision === 'REJECTED' ? String(input.reason || '').trim().slice(0, 300) : null;
  if (decision === 'REJECTED' && (!rejectionReason || rejectionReason.length < 3)) {
    throw new OrgValidationError('Rejection reason is required (min 3 characters).');
  }

  const updated = await prisma.orgCertification.update({
    where: { id: certId },
    data: {
      verificationStatus: decision,
      verifiedById: actor.id,
      verifiedAt: new Date(),
      rejectionReason,
    },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: `ORG_CERTIFICATION_${decision}`,
    entityType: 'OrgCertification',
    entityId: certId,
    summary: `${decision} certification ${existing.name}`,
    metadata: { employeeId: existing.employeeId, rejectionReason },
    request,
  });

  try {
    await createNotification({
      employeeId: existing.employeeId,
      title: `Certification ${decision === 'VERIFIED' ? 'Verified' : 'Rejected'}`,
      message: `Your certification "${existing.name}" was marked as ${decision.toLowerCase()}.`,
      type: 'ORGANIZATION',
      link: '/employee/organization',
    });
  } catch {
    // Non-blocking
  }

  return updated;
}
