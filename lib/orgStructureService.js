import { prisma } from './prisma.js';
import {
  OrgValidationError,
  OrgConflictError,
  OrgNotFoundError,
  assertObjectId,
  recordOrgAudit,
} from './orgRouteHelpers.js';

const VALID_UNIT_TYPES = ['DEPARTMENT', 'DIVISION', 'BUSINESS_UNIT'];

function normalizeCode(raw, label = 'Code') {
  const code = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
  if (!code || code.length < 2 || code.length > 32 || !/^[A-Z0-9_-]+$/.test(code)) {
    throw new OrgValidationError(`${label} must be 2–32 characters (A-Z, 0-9, _, -).`);
  }
  return code;
}

function normalizeName(raw, label = 'Name', maxLen = 100) {
  const name = String(raw || '').trim();
  if (!name || name.length < 2 || name.length > maxLen) {
    throw new OrgValidationError(`${label} must be between 2 and ${maxLen} characters.`);
  }
  return name;
}

function normalizeOptionalString(raw, maxLen = 400) {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (s.length > maxLen) {
    throw new OrgValidationError(`Text field exceeds maximum length of ${maxLen} characters.`);
  }
  return s;
}

export async function assertDepartmentNoCycle(departmentId, targetParentId) {
  if (!targetParentId) return;
  assertObjectId(targetParentId, 'parentDepartmentId');
  if (departmentId && targetParentId === departmentId) {
    throw new OrgConflictError('A department cannot be its own parent.', 'CIRCULAR_DEPARTMENT');
  }

  const allDepts = await prisma.department.findMany({
    select: { id: true, parentDepartmentId: true, name: true },
  });
  const byId = new Map(allDepts.map((d) => [d.id, d]));

  if (!byId.has(targetParentId)) {
    throw new OrgNotFoundError('Parent department not found.');
  }

  let cursor = targetParentId;
  const visited = new Set();
  while (cursor) {
    if (cursor === departmentId) {
      throw new OrgConflictError(
        'Circular department hierarchy is not allowed.',
        'CIRCULAR_DEPARTMENT'
      );
    }
    if (visited.has(cursor)) {
      throw new OrgConflictError(
        'Existing department hierarchy contains a cycle.',
        'CIRCULAR_DEPARTMENT'
      );
    }
    visited.add(cursor);
    cursor = byId.get(cursor)?.parentDepartmentId || null;
  }
}

async function assertValidActiveEmployee(employeeId, label = 'Employee') {
  if (!employeeId) return null;
  assertObjectId(employeeId, label);
  const emp = await prisma.employee.findFirst({
    where: { id: employeeId, isDemo: false },
    select: { id: true, name: true, status: true, employmentStatus: true },
  });
  if (!emp) {
    throw new OrgNotFoundError(`${label} not found.`);
  }
  if (emp.status !== 'Active' || emp.employmentStatus === 'EXITED' || emp.employmentStatus === 'ARCHIVED') {
    throw new OrgValidationError(`${label} must be an active employee.`);
  }
  return emp;
}

// ---------------------------------------------------------------------------
// DEPARTMENTS & SUB-DEPARTMENTS
// ---------------------------------------------------------------------------

export async function listDepartments({ includeArchived = false, search = '' } = {}) {
  const where = {
    isDemo: false,
    ...(includeArchived ? {} : { isActive: true }),
    ...(search
      ? {
          OR: [
            { name: { contains: search.trim(), mode: 'insensitive' } },
            { code: { contains: search.trim(), mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const departments = await prisma.department.findMany({
    where,
    orderBy: [{ name: 'asc' }],
    include: {
      parentDepartment: { select: { id: true, name: true, code: true } },
      _count: {
        select: {
          employees: true,
          subDepartments: true,
          teams: true,
        },
      },
    },
  });

  const headIds = [...new Set(departments.map((d) => d.headEmployeeId).filter(Boolean))];
  const heads = headIds.length
    ? await prisma.employee.findMany({
        where: { id: { in: headIds }, isDemo: false },
        select: { id: true, employeeId: true, name: true, designation: true },
      })
    : [];
  const headMap = new Map(heads.map((h) => [h.id, h]));

  return departments.map((d) => ({
    id: d.id,
    name: d.name,
    code: d.code,
    description: d.description || null,
    unitType: d.unitType || 'DEPARTMENT',
    parentDepartmentId: d.parentDepartmentId || null,
    parentDepartment: d.parentDepartment || null,
    headEmployeeId: d.headEmployeeId || null,
    headEmployee: d.headEmployeeId ? headMap.get(d.headEmployeeId) || null : null,
    isActive: d.isActive,
    archivedAt: d.archivedAt || null,
    employeeCount: d._count?.employees || 0,
    subDepartmentCount: d._count?.subDepartments || 0,
    teamCount: d._count?.teams || 0,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  }));
}

export async function createDepartment(actor, input, request = null) {
  const name = normalizeName(input.name, 'Department name');
  const code = normalizeCode(input.code, 'Department code');
  const description = normalizeOptionalString(input.description, 500);
  const unitType = input.unitType ? String(input.unitType).toUpperCase() : 'DEPARTMENT';
  if (!VALID_UNIT_TYPES.includes(unitType)) {
    throw new OrgValidationError(`unitType must be one of: ${VALID_UNIT_TYPES.join(', ')}.`);
  }

  const parentDepartmentId = input.parentDepartmentId || null;
  if (parentDepartmentId) {
    await assertDepartmentNoCycle(null, parentDepartmentId);
    const parent = await prisma.department.findUnique({
      where: { id: parentDepartmentId },
      select: { isActive: true, isDemo: true },
    });
    if (!parent || parent.isDemo || !parent.isActive) {
      throw new OrgValidationError('Parent department must exist and be active.');
    }
  }

  const headEmployeeId = input.headEmployeeId || null;
  if (headEmployeeId) {
    await assertValidActiveEmployee(headEmployeeId, 'Department head');
  }

  const created = await prisma.department.create({
    data: {
      name,
      code,
      description,
      unitType,
      parentDepartmentId,
      headEmployeeId,
      isActive: true,
      isDemo: false,
    },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_DEPARTMENT_CREATED',
    entityType: 'Department',
    entityId: created.id,
    summary: `Created department ${created.name} (${created.code})`,
    metadata: { name: created.name, code: created.code, unitType, parentDepartmentId, headEmployeeId },
    request,
  });

  return created;
}

export async function updateDepartment(actor, id, input, request = null) {
  assertObjectId(id, 'departmentId');
  const existing = await prisma.department.findFirst({
    where: { id, isDemo: false },
  });
  if (!existing) {
    throw new OrgNotFoundError('Department not found.');
  }

  const data = {};
  if (input.name !== undefined) {
    data.name = normalizeName(input.name, 'Department name');
  }
  if (input.code !== undefined) {
    data.code = normalizeCode(input.code, 'Department code');
  }
  if (input.description !== undefined) {
    data.description = normalizeOptionalString(input.description, 500);
  }
  if (input.unitType !== undefined) {
    const unitType = String(input.unitType).toUpperCase();
    if (!VALID_UNIT_TYPES.includes(unitType)) {
      throw new OrgValidationError(`unitType must be one of: ${VALID_UNIT_TYPES.join(', ')}.`);
    }
    data.unitType = unitType;
  }
  if (input.parentDepartmentId !== undefined) {
    const nextParentId = input.parentDepartmentId || null;
    if (nextParentId) {
      await assertDepartmentNoCycle(id, nextParentId);
      const parent = await prisma.department.findUnique({
        where: { id: nextParentId },
        select: { isActive: true, isDemo: true },
      });
      if (!parent || parent.isDemo || !parent.isActive) {
        throw new OrgValidationError('Parent department must exist and be active.');
      }
    }
    data.parentDepartmentId = nextParentId;
  }
  if (input.headEmployeeId !== undefined) {
    const nextHeadId = input.headEmployeeId || null;
    if (nextHeadId) {
      await assertValidActiveEmployee(nextHeadId, 'Department head');
    }
    data.headEmployeeId = nextHeadId;
  }
  if (input.isActive !== undefined) {
    if (input.isActive === false) {
      return archiveDepartment(actor, id, request);
    }
    data.isActive = true;
    data.archivedAt = null;
  }

  const updated = await prisma.department.update({
    where: { id },
    data,
  });

  if (data.name && data.name !== existing.name) {
    await prisma.employee.updateMany({
      where: { departmentId: id, isDemo: false },
      data: { department: data.name },
    });
  }

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_DEPARTMENT_UPDATED',
    entityType: 'Department',
    entityId: id,
    summary: `Updated department ${updated.name} (${updated.code})`,
    metadata: data,
    request,
  });

  return updated;
}

export async function archiveDepartment(actor, id, request = null) {
  assertObjectId(id, 'departmentId');
  const existing = await prisma.department.findFirst({
    where: { id, isDemo: false },
  });
  if (!existing) {
    throw new OrgNotFoundError('Department not found.');
  }

  const activeEmployees = await prisma.employee.count({
    where: {
      departmentId: id,
      isDemo: false,
      status: 'Active',
      employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] },
    },
  });
  if (activeEmployees > 0) {
    throw new OrgConflictError(
      `Cannot archive department while ${activeEmployees} active employee(s) are assigned to it. Reassign employees first.`,
      'DEPARTMENT_HAS_ACTIVE_EMPLOYEES'
    );
  }

  const activeSubDepts = await prisma.department.count({
    where: { parentDepartmentId: id, isActive: true, isDemo: false },
  });
  if (activeSubDepts > 0) {
    throw new OrgConflictError(
      `Cannot archive department while ${activeSubDepts} active sub-department(s) exist.`,
      'DEPARTMENT_HAS_SUBDEPARTMENTS'
    );
  }

  const archived = await prisma.department.update({
    where: { id },
    data: { isActive: false, archivedAt: new Date() },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_DEPARTMENT_ARCHIVED',
    entityType: 'Department',
    entityId: id,
    summary: `Archived department ${archived.name} (${archived.code})`,
    metadata: { name: archived.name, code: archived.code },
    request,
  });

  return archived;
}

// ---------------------------------------------------------------------------
// TEAMS / BUSINESS UNITS
// ---------------------------------------------------------------------------

export async function listTeams({ departmentId = null, includeArchived = false } = {}) {
  const where = {
    ...(includeArchived ? {} : { isActive: true }),
    ...(departmentId ? { departmentId } : {}),
  };
  if (departmentId) assertObjectId(departmentId, 'departmentId');

  const teams = await prisma.orgTeam.findMany({
    where,
    orderBy: [{ name: 'asc' }],
    include: {
      department: { select: { id: true, name: true, code: true } },
      _count: { select: { employees: true } },
    },
  });

  const leadIds = [...new Set(teams.map((t) => t.leadId).filter(Boolean))];
  const leads = leadIds.length
    ? await prisma.employee.findMany({
        where: { id: { in: leadIds }, isDemo: false },
        select: { id: true, employeeId: true, name: true },
      })
    : [];
  const leadMap = new Map(leads.map((l) => [l.id, l]));

  return teams.map((t) => ({
    id: t.id,
    name: t.name,
    code: t.code,
    description: t.description || null,
    departmentId: t.departmentId,
    department: t.department,
    leadId: t.leadId || null,
    lead: t.leadId ? leadMap.get(t.leadId) || null : null,
    isActive: t.isActive,
    archivedAt: t.archivedAt || null,
    employeeCount: t._count?.employees || 0,
    createdAt: t.createdAt,
  }));
}

export async function createTeam(actor, input, request = null) {
  const name = normalizeName(input.name, 'Team name');
  const code = normalizeCode(input.code, 'Team code');
  const description = normalizeOptionalString(input.description, 400);
  assertObjectId(input.departmentId, 'departmentId');

  const dept = await prisma.department.findFirst({
    where: { id: input.departmentId, isDemo: false, isActive: true },
  });
  if (!dept) {
    throw new OrgValidationError('Team must belong to an active department.');
  }

  const leadId = input.leadId || null;
  if (leadId) {
    await assertValidActiveEmployee(leadId, 'Team lead');
  }

  const created = await prisma.orgTeam.create({
    data: {
      name,
      code,
      description,
      departmentId: input.departmentId,
      leadId,
      isActive: true,
    },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_TEAM_CREATED',
    entityType: 'OrgTeam',
    entityId: created.id,
    summary: `Created team ${created.name} (${created.code})`,
    metadata: { departmentId: created.departmentId, leadId },
    request,
  });

  return created;
}

export async function updateTeam(actor, id, input, request = null) {
  assertObjectId(id, 'teamId');
  const existing = await prisma.orgTeam.findUnique({ where: { id } });
  if (!existing) throw new OrgNotFoundError('Team not found.');

  const data = {};
  if (input.name !== undefined) data.name = normalizeName(input.name, 'Team name');
  if (input.code !== undefined) data.code = normalizeCode(input.code, 'Team code');
  if (input.description !== undefined) data.description = normalizeOptionalString(input.description, 400);
  if (input.departmentId !== undefined) {
    assertObjectId(input.departmentId, 'departmentId');
    const dept = await prisma.department.findFirst({
      where: { id: input.departmentId, isDemo: false, isActive: true },
    });
    if (!dept) throw new OrgValidationError('Target department must be active.');
    data.departmentId = input.departmentId;
  }
  if (input.leadId !== undefined) {
    const leadId = input.leadId || null;
    if (leadId) await assertValidActiveEmployee(leadId, 'Team lead');
    data.leadId = leadId;
  }
  if (input.isActive !== undefined) {
    if (input.isActive === false) return archiveTeam(actor, id, request);
    data.isActive = true;
    data.archivedAt = null;
  }

  const updated = await prisma.orgTeam.update({ where: { id }, data });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_TEAM_UPDATED',
    entityType: 'OrgTeam',
    entityId: id,
    summary: `Updated team ${updated.name} (${updated.code})`,
    metadata: data,
    request,
  });

  return updated;
}

export async function archiveTeam(actor, id, request = null) {
  assertObjectId(id, 'teamId');
  const existing = await prisma.orgTeam.findUnique({ where: { id } });
  if (!existing) throw new OrgNotFoundError('Team not found.');

  const activeEmployees = await prisma.employee.count({
    where: { teamId: id, isDemo: false, status: 'Active', employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] } },
  });
  if (activeEmployees > 0) {
    throw new OrgConflictError(
      `Cannot archive team while ${activeEmployees} active employee(s) are assigned.`,
      'TEAM_HAS_ACTIVE_EMPLOYEES'
    );
  }

  const archived = await prisma.orgTeam.update({
    where: { id },
    data: { isActive: false, archivedAt: new Date() },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_TEAM_ARCHIVED',
    entityType: 'OrgTeam',
    entityId: id,
    summary: `Archived team ${archived.name}`,
    request,
  });

  return archived;
}

// ---------------------------------------------------------------------------
// DESIGNATIONS
// ---------------------------------------------------------------------------

export async function listDesignations({ includeArchived = false } = {}) {
  const items = await prisma.orgDesignation.findMany({
    where: includeArchived ? {} : { isActive: true },
    orderBy: [{ levelOrder: 'asc' }, { title: 'asc' }],
    include: { _count: { select: { employees: true } } },
  });
  return items.map((d) => ({
    ...d,
    employeeCount: d._count?.employees || 0,
  }));
}

export async function createDesignation(actor, input, request = null) {
  const title = normalizeName(input.title, 'Designation title');
  const code = normalizeCode(input.code, 'Designation code');
  const description = normalizeOptionalString(input.description, 400);
  const levelOrder = Number.isInteger(Number(input.levelOrder)) ? Number(input.levelOrder) : 1;
  if (levelOrder < 1 || levelOrder > 100) {
    throw new OrgValidationError('levelOrder must be an integer between 1 and 100.');
  }

  const created = await prisma.orgDesignation.create({
    data: { title, code, description, levelOrder, isActive: true },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_DESIGNATION_CREATED',
    entityType: 'OrgDesignation',
    entityId: created.id,
    summary: `Created designation ${created.title} (${created.code})`,
    request,
  });

  return created;
}

export async function updateDesignation(actor, id, input, request = null) {
  assertObjectId(id, 'designationId');
  const existing = await prisma.orgDesignation.findUnique({ where: { id } });
  if (!existing) throw new OrgNotFoundError('Designation not found.');

  const data = {};
  if (input.title !== undefined) data.title = normalizeName(input.title, 'Designation title');
  if (input.code !== undefined) data.code = normalizeCode(input.code, 'Designation code');
  if (input.description !== undefined) data.description = normalizeOptionalString(input.description, 400);
  if (input.levelOrder !== undefined) {
    const levelOrder = Number(input.levelOrder);
    if (!Number.isInteger(levelOrder) || levelOrder < 1 || levelOrder > 100) {
      throw new OrgValidationError('levelOrder must be between 1 and 100.');
    }
    data.levelOrder = levelOrder;
  }
  if (input.isActive !== undefined) {
    if (input.isActive === false) return archiveDesignation(actor, id, request);
    data.isActive = true;
    data.archivedAt = null;
  }

  const updated = await prisma.orgDesignation.update({ where: { id }, data });
  if (data.title && data.title !== existing.title) {
    await prisma.employee.updateMany({
      where: { designationId: id, isDemo: false },
      data: { designation: data.title },
    });
  }

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_DESIGNATION_UPDATED',
    entityType: 'OrgDesignation',
    entityId: id,
    summary: `Updated designation ${updated.title}`,
    metadata: data,
    request,
  });

  return updated;
}

export async function archiveDesignation(actor, id, request = null) {
  assertObjectId(id, 'designationId');
  const existing = await prisma.orgDesignation.findUnique({ where: { id } });
  if (!existing) throw new OrgNotFoundError('Designation not found.');

  const activeEmployees = await prisma.employee.count({
    where: { designationId: id, isDemo: false, status: 'Active', employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] } },
  });
  if (activeEmployees > 0) {
    throw new OrgConflictError(
      `Cannot archive designation while ${activeEmployees} active employee(s) hold it.`,
      'DESIGNATION_IN_USE'
    );
  }

  const archived = await prisma.orgDesignation.update({
    where: { id },
    data: { isActive: false, archivedAt: new Date() },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_DESIGNATION_ARCHIVED',
    entityType: 'OrgDesignation',
    entityId: id,
    summary: `Archived designation ${archived.title}`,
    request,
  });

  return archived;
}

// ---------------------------------------------------------------------------
// JOB GRADES / BANDS
// ---------------------------------------------------------------------------

export async function listJobGrades({ includeArchived = false } = {}) {
  const items = await prisma.orgJobGrade.findMany({
    where: includeArchived ? {} : { isActive: true },
    orderBy: [{ bandLevel: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { employees: true } } },
  });
  return items.map((g) => ({
    ...g,
    employeeCount: g._count?.employees || 0,
  }));
}

export async function createJobGrade(actor, input, request = null) {
  const name = normalizeName(input.name, 'Job grade name');
  const code = normalizeCode(input.code, 'Job grade code');
  const description = normalizeOptionalString(input.description, 400);
  const bandLevel = Number.isInteger(Number(input.bandLevel)) ? Number(input.bandLevel) : 1;
  if (bandLevel < 1 || bandLevel > 50) {
    throw new OrgValidationError('bandLevel must be an integer between 1 and 50.');
  }

  const created = await prisma.orgJobGrade.create({
    data: { name, code, bandLevel, description, isActive: true },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_GRADE_CREATED',
    entityType: 'OrgJobGrade',
    entityId: created.id,
    summary: `Created job grade ${created.name} (${created.code})`,
    request,
  });

  return created;
}

export async function updateJobGrade(actor, id, input, request = null) {
  assertObjectId(id, 'gradeId');
  const existing = await prisma.orgJobGrade.findUnique({ where: { id } });
  if (!existing) throw new OrgNotFoundError('Job grade not found.');

  const data = {};
  if (input.name !== undefined) data.name = normalizeName(input.name, 'Job grade name');
  if (input.code !== undefined) data.code = normalizeCode(input.code, 'Job grade code');
  if (input.description !== undefined) data.description = normalizeOptionalString(input.description, 400);
  if (input.bandLevel !== undefined) {
    const bandLevel = Number(input.bandLevel);
    if (!Number.isInteger(bandLevel) || bandLevel < 1 || bandLevel > 50) {
      throw new OrgValidationError('bandLevel must be between 1 and 50.');
    }
    data.bandLevel = bandLevel;
  }
  if (input.isActive !== undefined) {
    if (input.isActive === false) return archiveJobGrade(actor, id, request);
    data.isActive = true;
    data.archivedAt = null;
  }

  const updated = await prisma.orgJobGrade.update({ where: { id }, data });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_GRADE_UPDATED',
    entityType: 'OrgJobGrade',
    entityId: id,
    summary: `Updated job grade ${updated.name}`,
    metadata: data,
    request,
  });

  return updated;
}

export async function archiveJobGrade(actor, id, request = null) {
  assertObjectId(id, 'gradeId');
  const existing = await prisma.orgJobGrade.findUnique({ where: { id } });
  if (!existing) throw new OrgNotFoundError('Job grade not found.');

  const activeEmployees = await prisma.employee.count({
    where: { jobGradeId: id, isDemo: false, status: 'Active', employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] } },
  });
  if (activeEmployees > 0) {
    throw new OrgConflictError(
      `Cannot archive job grade while ${activeEmployees} active employee(s) are assigned.`,
      'GRADE_IN_USE'
    );
  }

  const archived = await prisma.orgJobGrade.update({
    where: { id },
    data: { isActive: false, archivedAt: new Date() },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_GRADE_ARCHIVED',
    entityType: 'OrgJobGrade',
    entityId: id,
    summary: `Archived job grade ${archived.name}`,
    request,
  });

  return archived;
}

// ---------------------------------------------------------------------------
// OFFICE LOCATIONS
// ---------------------------------------------------------------------------

export async function listOfficeLocations({ includeArchived = false } = {}) {
  const items = await prisma.orgOfficeLocation.findMany({
    where: includeArchived ? {} : { isActive: true },
    orderBy: [{ name: 'asc' }],
    include: { _count: { select: { employees: true } } },
  });
  return items.map((loc) => ({
    ...loc,
    employeeCount: loc._count?.employees || 0,
  }));
}

export async function createOfficeLocation(actor, input, request = null) {
  const name = normalizeName(input.name, 'Location name');
  const code = normalizeCode(input.code, 'Location code');
  const city = normalizeName(input.city, 'City', 80);
  const state = normalizeOptionalString(input.state, 80);
  const country = normalizeOptionalString(input.country, 80) || 'India';
  const address = normalizeOptionalString(input.address, 300);
  const timezone = normalizeOptionalString(input.timezone, 64) || 'Asia/Kolkata';

  const created = await prisma.orgOfficeLocation.create({
    data: { name, code, city, state, country, address, timezone, isActive: true },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_LOCATION_CREATED',
    entityType: 'OrgOfficeLocation',
    entityId: created.id,
    summary: `Created office location ${created.name} (${created.code})`,
    request,
  });

  return created;
}

export async function updateOfficeLocation(actor, id, input, request = null) {
  assertObjectId(id, 'locationId');
  const existing = await prisma.orgOfficeLocation.findUnique({ where: { id } });
  if (!existing) throw new OrgNotFoundError('Office location not found.');

  const data = {};
  if (input.name !== undefined) data.name = normalizeName(input.name, 'Location name');
  if (input.code !== undefined) data.code = normalizeCode(input.code, 'Location code');
  if (input.city !== undefined) data.city = normalizeName(input.city, 'City', 80);
  if (input.state !== undefined) data.state = normalizeOptionalString(input.state, 80);
  if (input.country !== undefined) data.country = normalizeOptionalString(input.country, 80) || 'India';
  if (input.address !== undefined) data.address = normalizeOptionalString(input.address, 300);
  if (input.timezone !== undefined) data.timezone = normalizeOptionalString(input.timezone, 64) || 'Asia/Kolkata';
  if (input.isActive !== undefined) {
    if (input.isActive === false) return archiveOfficeLocation(actor, id, request);
    data.isActive = true;
    data.archivedAt = null;
  }

  const updated = await prisma.orgOfficeLocation.update({ where: { id }, data });
  if (data.name && data.name !== existing.name) {
    await prisma.employee.updateMany({
      where: { officeLocationId: id, isDemo: false },
      data: { workLocation: data.name },
    });
  }

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_LOCATION_UPDATED',
    entityType: 'OrgOfficeLocation',
    entityId: id,
    summary: `Updated office location ${updated.name}`,
    metadata: data,
    request,
  });

  return updated;
}

export async function archiveOfficeLocation(actor, id, request = null) {
  assertObjectId(id, 'locationId');
  const existing = await prisma.orgOfficeLocation.findUnique({ where: { id } });
  if (!existing) throw new OrgNotFoundError('Office location not found.');

  const activeEmployees = await prisma.employee.count({
    where: { officeLocationId: id, isDemo: false, status: 'Active', employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] } },
  });
  if (activeEmployees > 0) {
    throw new OrgConflictError(
      `Cannot archive office location while ${activeEmployees} active employee(s) are assigned.`,
      'LOCATION_IN_USE'
    );
  }

  const archived = await prisma.orgOfficeLocation.update({
    where: { id },
    data: { isActive: false, archivedAt: new Date() },
  });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_LOCATION_ARCHIVED',
    entityType: 'OrgOfficeLocation',
    entityId: id,
    summary: `Archived office location ${archived.name}`,
    request,
  });

  return archived;
}

// ---------------------------------------------------------------------------
// ORGANIZATION SETTINGS
// ---------------------------------------------------------------------------

export async function getOrgSettings() {
  const existing = await prisma.orgSettings.findFirst({ orderBy: { createdAt: 'asc' } });
  if (existing) return existing;
  return {
    id: null,
    companyName: 'Employee Portal Organization',
    defaultProbationDays: 90,
    defaultNoticeDays: 60,
    allowEmployeeDirectoryExport: false,
    showPhoneInDirectory: false,
    showPersonalEmailInDirectory: false,
    maxOrgChartDepth: 6,
  };
}

export async function updateOrgSettings(actor, input, request = null) {
  const data = {};
  if (input.companyName !== undefined) {
    data.companyName = normalizeName(input.companyName, 'Company name', 120);
  }
  if (input.defaultProbationDays !== undefined) {
    const days = Number(input.defaultProbationDays);
    if (!Number.isInteger(days) || days < 0 || days > 365) {
      throw new OrgValidationError('defaultProbationDays must be an integer between 0 and 365.');
    }
    data.defaultProbationDays = days;
  }
  if (input.defaultNoticeDays !== undefined) {
    const days = Number(input.defaultNoticeDays);
    if (!Number.isInteger(days) || days < 0 || days > 180) {
      throw new OrgValidationError('defaultNoticeDays must be an integer between 0 and 180.');
    }
    data.defaultNoticeDays = days;
  }
  if (input.maxOrgChartDepth !== undefined) {
    const depth = Number(input.maxOrgChartDepth);
    if (!Number.isInteger(depth) || depth < 2 || depth > 15) {
      throw new OrgValidationError('maxOrgChartDepth must be an integer between 2 and 15.');
    }
    data.maxOrgChartDepth = depth;
  }
  if (input.allowEmployeeDirectoryExport !== undefined) {
    data.allowEmployeeDirectoryExport = Boolean(input.allowEmployeeDirectoryExport);
  }
  if (input.showPhoneInDirectory !== undefined) {
    data.showPhoneInDirectory = Boolean(input.showPhoneInDirectory);
  }
  if (input.showPersonalEmailInDirectory !== undefined) {
    data.showPersonalEmailInDirectory = Boolean(input.showPersonalEmailInDirectory);
  }
  data.updatedById = actor.id;

  const existing = await prisma.orgSettings.findFirst({ orderBy: { createdAt: 'asc' } });
  const saved = existing
    ? await prisma.orgSettings.update({ where: { id: existing.id }, data })
    : await prisma.orgSettings.create({ data });

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_SETTINGS_UPDATED',
    entityType: 'OrgSettings',
    entityId: saved.id,
    summary: 'Updated organization settings',
    metadata: data,
    request,
  });

  return saved;
}
