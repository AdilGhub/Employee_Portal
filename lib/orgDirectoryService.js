import { prisma } from './prisma.js';
import { buildCsvDocument } from './leaveReportService.js';
import {
  OrgValidationError,
  OrgNotFoundError,
  assertObjectId,
  recordOrgAudit,
} from './orgRouteHelpers.js';
import { getOrgSettings } from './orgStructureService.js';

function isHrOrSuper(actor) {
  return actor?.role === 'HR_ADMIN' || actor?.role === 'SUPER_ADMIN';
}

function buildDirectoryWhere(query = {}, isAdminView = false) {
  const where = {
    isDemo: false,
    ...(isAdminView ? {} : { status: 'Active', employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] } }),
  };

  if (query.q && String(query.q).trim()) {
    const q = String(query.q).trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { employeeId: { contains: q, mode: 'insensitive' } },
      { email: { contains: q, mode: 'insensitive' } },
      { department: { contains: q, mode: 'insensitive' } },
      { designation: { contains: q, mode: 'insensitive' } },
    ];
  }

  if (query.departmentId) {
    assertObjectId(query.departmentId, 'departmentId');
    where.departmentId = query.departmentId;
  }
  if (query.teamId) {
    assertObjectId(query.teamId, 'teamId');
    where.teamId = query.teamId;
  }
  if (query.designationId) {
    assertObjectId(query.designationId, 'designationId');
    where.designationId = query.designationId;
  }
  if (query.jobGradeId) {
    assertObjectId(query.jobGradeId, 'jobGradeId');
    where.jobGradeId = query.jobGradeId;
  }
  if (query.officeLocationId) {
    assertObjectId(query.officeLocationId, 'officeLocationId');
    where.officeLocationId = query.officeLocationId;
  }
  if (query.managerId) {
    assertObjectId(query.managerId, 'managerId');
    where.managerId = query.managerId;
  }
  if (query.employmentType && String(query.employmentType).trim()) {
    where.employmentType = String(query.employmentType).trim();
  }
  if (query.employmentStatus && String(query.employmentStatus).trim()) {
    where.employmentStatus = String(query.employmentStatus).trim().toUpperCase();
  }

  return where;
}

function sanitizeDirectoryRow(emp, { isAdmin, showPhone }) {
  const row = {
    id: emp.id,
    employeeId: emp.employeeId,
    name: emp.name,
    email: emp.email,
    department: emp.departmentRef?.name || emp.department,
    departmentId: emp.departmentId || null,
    teamId: emp.teamId || null,
    teamName: emp.team?.name || null,
    designation: emp.designationRef?.title || emp.designation || null,
    designationId: emp.designationId || null,
    jobGradeId: emp.jobGradeId || null,
    jobGradeName: emp.jobGrade?.name || null,
    workLocation: emp.officeLocation?.name || emp.workLocation || null,
    officeLocationId: emp.officeLocationId || null,
    employmentType: emp.employmentType || 'Full-Time',
    employmentStatus: emp.employmentStatus || 'ACTIVE',
    joiningDate: emp.joiningDate || null,
    managerId: emp.managerId || null,
    manager: emp.manager
      ? {
          id: emp.manager.id,
          employeeId: emp.manager.employeeId,
          name: emp.manager.name,
          designation: emp.manager.designation || null,
        }
      : null,
    directReportCount: emp._count?.subordinates || 0,
  };

  if (isAdmin || showPhone) {
    row.phone = emp.phone || null;
  }
  if (isAdmin) {
    row.status = emp.status;
    row.role = emp.role;
    row.probationEndDateKey = emp.probationEndDateKey || null;
    row.noticeStartKey = emp.noticeStartKey || null;
    row.exitDateKey = emp.exitDateKey || null;
  }

  return row;
}

export async function listEmployeeDirectory(actor, query = {}) {
  const isAdmin = isHrOrSuper(actor);
  const settings = await getOrgSettings();

  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(query.pageSize, 10) || 20));
  const skip = (page - 1) * pageSize;

  const sortField = ['name', 'employeeId', 'joiningDate', 'department'].includes(query.sortBy)
    ? query.sortBy
    : 'name';
  const sortOrder = query.sortOrder === 'desc' ? 'desc' : 'asc';

  const where = buildDirectoryWhere(query, isAdmin && query.includeInactive === 'true');

  const [total, items] = await Promise.all([
    prisma.employee.count({ where }),
    prisma.employee.findMany({
      where,
      orderBy: [{ [sortField]: sortOrder }],
      skip,
      take: pageSize,
      select: {
        id: true,
        employeeId: true,
        name: true,
        email: true,
        phone: true,
        department: true,
        departmentId: true,
        departmentRef: { select: { id: true, name: true, code: true } },
        teamId: true,
        team: { select: { id: true, name: true, code: true } },
        designation: true,
        designationId: true,
        designationRef: { select: { id: true, title: true, code: true } },
        jobGradeId: true,
        jobGrade: { select: { id: true, name: true, code: true } },
        workLocation: true,
        officeLocationId: true,
        officeLocation: { select: { id: true, name: true, city: true } },
        employmentType: true,
        employmentStatus: true,
        status: true,
        role: true,
        joiningDate: true,
        probationEndDateKey: true,
        noticeStartKey: true,
        exitDateKey: true,
        managerId: true,
        manager: { select: { id: true, employeeId: true, name: true, designation: true } },
        _count: { select: { subordinates: true } },
      },
    }),
  ]);

  return {
    items: items.map((emp) =>
      sanitizeDirectoryRow(emp, {
        isAdmin,
        showPhone: Boolean(settings.showPhoneInDirectory),
      })
    ),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getEmployeeProfile(actor, targetId) {
  assertObjectId(targetId, 'employeeId');
  const isAdmin = isHrOrSuper(actor);
  const isSelf = actor.id === targetId;
  const settings = await getOrgSettings();

  const emp = await prisma.employee.findFirst({
    where: { id: targetId, isDemo: false },
    select: {
      id: true,
      employeeId: true,
      name: true,
      email: true,
      phone: true,
      address: true,
      gender: true,
      department: true,
      departmentId: true,
      departmentRef: { select: { id: true, name: true, code: true } },
      teamId: true,
      team: { select: { id: true, name: true, code: true } },
      designation: true,
      designationId: true,
      designationRef: { select: { id: true, title: true, code: true } },
      jobGradeId: true,
      jobGrade: { select: { id: true, name: true, code: true } },
      workLocation: true,
      officeLocationId: true,
      officeLocation: { select: { id: true, name: true, city: true, state: true, country: true } },
      employmentType: true,
      employmentStatus: true,
      status: true,
      role: true,
      joiningDate: true,
      probationEndDateKey: true,
      noticeStartKey: true,
      exitDateKey: true,
      managerId: true,
      manager: { select: { id: true, employeeId: true, name: true, designation: true } },
      subordinates: {
        where: { isDemo: false, status: 'Active', employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] } },
        select: { id: true, employeeId: true, name: true, designation: true, department: true },
        take: 50,
      },
      orgSkills: {
        orderBy: [{ name: 'asc' }],
        select: {
          id: true,
          name: true,
          category: true,
          proficiency: true,
          yearsExperience: true,
        },
      },
      orgCertifications: {
        orderBy: [{ issuedDateKey: 'desc' }],
        select: {
          id: true,
          name: true,
          issuingOrg: true,
          credentialId: true,
          issuedDateKey: true,
          expiryDateKey: true,
          fileAssetId: true,
          verificationStatus: true,
        },
      },
    },
  });

  if (!emp) {
    throw new OrgNotFoundError('Employee profile not found.');
  }

  const isDirectManager = actor.role === 'MANAGER' && emp.managerId === actor.id;
  if (!isAdmin && !isSelf && (emp.status !== 'Active' || ['EXITED', 'ARCHIVED'].includes(emp.employmentStatus))) {
    throw new OrgNotFoundError('Employee profile not found.');
  }

  const profile = {
    id: emp.id,
    employeeId: emp.employeeId,
    name: emp.name,
    email: emp.email,
    department: emp.departmentRef?.name || emp.department,
    departmentId: emp.departmentId || null,
    team: emp.team || null,
    designation: emp.designationRef?.title || emp.designation || null,
    designationId: emp.designationId || null,
    jobGrade: emp.jobGrade || null,
    workLocation: emp.officeLocation?.name || emp.workLocation || null,
    officeLocation: emp.officeLocation || null,
    employmentType: emp.employmentType || 'Full-Time',
    employmentStatus: emp.employmentStatus || 'ACTIVE',
    joiningDate: emp.joiningDate || null,
    manager: emp.manager || null,
    directReports: emp.subordinates || [],
    skills: emp.orgSkills || [],
    certifications: (emp.orgCertifications || [])
      .filter((c) => isAdmin || isSelf || isDirectManager || c.verificationStatus === 'VERIFIED')
      .map((c) => ({
        id: c.id,
        name: c.name,
        issuingOrg: c.issuingOrg,
        credentialId: isAdmin || isSelf ? c.credentialId : null,
        issuedDateKey: c.issuedDateKey,
        expiryDateKey: c.expiryDateKey,
        verificationStatus: c.verificationStatus,
        hasDocument: Boolean(c.fileAssetId),
        fileAssetId: isAdmin || isSelf ? c.fileAssetId : null,
      })),
  };

  if (isAdmin || isSelf || settings.showPhoneInDirectory) {
    profile.phone = emp.phone;
  }

  if (isAdmin || isSelf) {
    profile.address = emp.address;
    profile.probationEndDateKey = emp.probationEndDateKey || null;
    profile.noticeStartKey = emp.noticeStartKey || null;
    profile.exitDateKey = emp.exitDateKey || null;
    profile.lifecycleEvents = await prisma.orgLifecycleEvent.findMany({
      where: { employeeId: emp.id },
      orderBy: [{ createdAt: 'desc' }],
      take: 30,
      select: {
        id: true,
        eventType: true,
        effectiveDate: true,
        reason: true,
        notes: isAdmin ? true : false,
        previousJson: true,
        nextJson: true,
        createdAt: true,
      },
    });
  }

  if (isAdmin) {
    profile.status = emp.status;
    profile.role = emp.role;
    profile.gender = emp.gender;
  }

  return profile;
}

// ---------------------------------------------------------------------------
// INTERACTIVE ORG CHART (DYNAMIC, DB-BACKED, CYCLE-SAFE)
// ---------------------------------------------------------------------------

export async function getOrgChart(actor, options = {}) {
  const mode = ['REPORTING', 'DEPARTMENT', 'DEPARTMENT_FOCUSED', 'MANAGER_FOCUSED'].includes(options.mode)
    ? options.mode
    : 'REPORTING';
  const settings = await getOrgSettings();
  const maxDepth = Math.min(
    settings.maxOrgChartDepth || 6,
    Math.max(2, Number.parseInt(options.maxDepth, 10) || settings.maxOrgChartDepth || 6)
  );
  const search = options.search ? String(options.search).trim().toLowerCase() : '';

  if (options.focusDepartmentId) assertObjectId(options.focusDepartmentId, 'focusDepartmentId');
  if (options.focusManagerId) assertObjectId(options.focusManagerId, 'focusManagerId');

  const employees = await prisma.employee.findMany({
    where: {
      isDemo: false,
      status: 'Active',
      employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] },
      ...(mode === 'DEPARTMENT_FOCUSED' && options.focusDepartmentId
        ? { departmentId: options.focusDepartmentId }
        : {}),
    },
    orderBy: [{ name: 'asc' }],
    take: 1000,
    select: {
      id: true,
      employeeId: true,
      name: true,
      designation: true,
      designationRef: { select: { title: true } },
      department: true,
      departmentId: true,
      departmentRef: { select: { id: true, name: true, code: true } },
      team: { select: { id: true, name: true } },
      workLocation: true,
      officeLocation: { select: { name: true } },
      employmentStatus: true,
      managerId: true,
    },
  });

  const nodesById = new Map();
  for (const emp of employees) {
    const label = `${emp.name} ${emp.employeeId} ${emp.designationRef?.title || emp.designation || ''} ${emp.departmentRef?.name || emp.department || ''}`.toLowerCase();
    nodesById.set(emp.id, {
      id: emp.id,
      employeeId: emp.employeeId,
      name: emp.name,
      designation: emp.designationRef?.title || emp.designation || 'Team Member',
      department: emp.departmentRef?.name || emp.department || 'Unassigned',
      departmentId: emp.departmentId || null,
      teamName: emp.team?.name || null,
      workLocation: emp.officeLocation?.name || emp.workLocation || null,
      employmentStatus: emp.employmentStatus || 'ACTIVE',
      managerId: emp.managerId || null,
      matchedSearch: search ? label.includes(search) : false,
      children: [],
    });
  }

  if (mode === 'DEPARTMENT') {
    const depts = await prisma.department.findMany({
      where: { isDemo: false, isActive: true },
      orderBy: [{ name: 'asc' }],
      select: {
        id: true,
        name: true,
        code: true,
        unitType: true,
        parentDepartmentId: true,
        headEmployeeId: true,
      },
    });
    const deptMap = new Map();
    for (const d of depts) {
      deptMap.set(d.id, {
        id: d.id,
        type: 'DEPARTMENT',
        name: d.name,
        code: d.code,
        unitType: d.unitType || 'DEPARTMENT',
        parentDepartmentId: d.parentDepartmentId || null,
        head: d.headEmployeeId ? nodesById.get(d.headEmployeeId) || null : null,
        employees: employees
          .filter((e) => e.departmentId === d.id)
          .map((e) => nodesById.get(e.id)),
        children: [],
      });
    }
    const roots = [];
    const visited = new Set();
    let cycleDetected = false;
    for (const d of deptMap.values()) {
      if (d.parentDepartmentId && deptMap.has(d.parentDepartmentId) && d.parentDepartmentId !== d.id) {
        deptMap.get(d.parentDepartmentId).children.push(d);
      } else {
        roots.push(d);
      }
    }
    const prune = (node, depth, path) => {
      if (path.has(node.id)) {
        cycleDetected = true;
        return null;
      }
      visited.add(node.id);
      if (depth >= maxDepth) {
        return { ...node, truncated: node.children.length > 0, children: [] };
      }
      const nextPath = new Set(path);
      nextPath.add(node.id);
      return {
        ...node,
        children: node.children.map((c) => prune(c, depth + 1, nextPath)).filter(Boolean),
      };
    };
    return {
      mode,
      maxDepth,
      totalNodes: employees.length,
      cycleDetected,
      roots: roots.map((r) => prune(r, 1, new Set())).filter(Boolean),
    };
  }

  // REPORTING / DEPARTMENT_FOCUSED / MANAGER_FOCUSED
  const childrenByManager = new Map();
  const roots = [];
  for (const node of nodesById.values()) {
    if (
      mode === 'MANAGER_FOCUSED' &&
      options.focusManagerId &&
      node.id === options.focusManagerId
    ) {
      roots.push(node);
      continue;
    }
    if (node.managerId && nodesById.has(node.managerId) && node.managerId !== node.id) {
      if (!childrenByManager.has(node.managerId)) {
        childrenByManager.set(node.managerId, []);
      }
      childrenByManager.get(node.managerId).push(node);
    } else if (mode !== 'MANAGER_FOCUSED') {
      roots.push(node);
    }
  }

  let cycleDetected = false;
  const buildTree = (node, depth, path) => {
    if (path.has(node.id)) {
      cycleDetected = true;
      return null;
    }
    const nextPath = new Set(path);
    nextPath.add(node.id);
    const rawChildren = childrenByManager.get(node.id) || [];
    const builtChildren =
      depth >= maxDepth
        ? []
        : rawChildren.map((child) => buildTree(child, depth + 1, nextPath)).filter(Boolean);

    return {
      ...node,
      directReportCount: rawChildren.length,
      truncated: depth >= maxDepth && rawChildren.length > 0,
      children: builtChildren,
    };
  };

  return {
    mode,
    maxDepth,
    totalNodes: employees.length,
    cycleDetected,
    roots: roots.map((r) => buildTree(r, 1, new Set())).filter(Boolean),
  };
}

// ---------------------------------------------------------------------------
// CSV DIRECTORY EXPORT (HR_ADMIN / SUPER_ADMIN)
// ---------------------------------------------------------------------------

export async function exportDirectoryCsv(actor, query = {}, request = null) {
  const where = buildDirectoryWhere(query, query.includeInactive === 'true');
  const rows = await prisma.employee.findMany({
    where,
    orderBy: [{ name: 'asc' }],
    take: 5000,
    select: {
      employeeId: true,
      name: true,
      email: true,
      department: true,
      departmentRef: { select: { name: true } },
      team: { select: { name: true } },
      designation: true,
      designationRef: { select: { title: true } },
      jobGrade: { select: { name: true } },
      workLocation: true,
      officeLocation: { select: { name: true } },
      employmentType: true,
      employmentStatus: true,
      joiningDate: true,
      manager: { select: { employeeId: true, name: true } },
    },
  });

  const columns = [
    { key: 'employeeId', label: 'Employee ID' },
    { key: 'name', label: 'Name' },
    { key: 'email', label: 'Work Email' },
    { key: 'department', label: 'Department' },
    { key: 'team', label: 'Team' },
    { key: 'designation', label: 'Designation' },
    { key: 'jobGrade', label: 'Job Grade' },
    { key: 'workLocation', label: 'Office Location' },
    { key: 'employmentType', label: 'Employment Type' },
    { key: 'employmentStatus', label: 'Employment Status' },
    { key: 'manager', label: 'Reporting Manager' },
    { key: 'joiningDate', label: 'Joining Date' },
  ];

  const mapped = rows.map((r) => ({
    employeeId: r.employeeId,
    name: r.name,
    email: r.email,
    department: r.departmentRef?.name || r.department || '',
    team: r.team?.name || '',
    designation: r.designationRef?.title || r.designation || '',
    jobGrade: r.jobGrade?.name || '',
    workLocation: r.officeLocation?.name || r.workLocation || '',
    employmentType: r.employmentType || '',
    employmentStatus: r.employmentStatus || 'ACTIVE',
    manager: r.manager ? `${r.manager.name} (${r.manager.employeeId})` : '',
    joiningDate: r.joiningDate ? new Date(r.joiningDate).toISOString().slice(0, 10) : '',
  }));

  const csv = buildCsvDocument(columns, mapped);

  await recordOrgAudit({
    actorId: actor.id,
    action: 'ORG_DIRECTORY_EXPORTED',
    entityType: 'Employee',
    summary: `Exported organization directory CSV (${mapped.length} records)`,
    metadata: { count: mapped.length, filters: query },
    request,
  });

  return { csv, count: mapped.length };
}

// ---------------------------------------------------------------------------
// ADMIN ORGANIZATION DASHBOARD METRICS (REAL DB QUERIES ONLY)
// ---------------------------------------------------------------------------

export async function getOrgDashboardOverview() {
  const [
    employees,
    departments,
    teamsCount,
    designationsCount,
    gradesCount,
    locationsCount,
    pendingCertifications,
    recentEvents,
  ] = await Promise.all([
    prisma.employee.findMany({
      where: { isDemo: false },
      select: {
        id: true,
        status: true,
        employmentStatus: true,
        employmentType: true,
        department: true,
        departmentId: true,
        managerId: true,
        role: true,
        workLocation: true,
        officeLocation: { select: { name: true } },
        jobGrade: { select: { name: true } },
      },
    }),
    prisma.department.findMany({
      where: { isDemo: false, isActive: true },
      select: { id: true, name: true, code: true, headEmployeeId: true },
    }),
    prisma.orgTeam.count({ where: { isActive: true } }),
    prisma.orgDesignation.count({ where: { isActive: true } }),
    prisma.orgJobGrade.count({ where: { isActive: true } }),
    prisma.orgOfficeLocation.count({ where: { isActive: true } }),
    prisma.orgCertification.count({ where: { verificationStatus: 'PENDING' } }),
    prisma.orgLifecycleEvent.findMany({
      orderBy: [{ createdAt: 'desc' }],
      take: 10,
      include: {
        employee: { select: { id: true, employeeId: true, name: true } },
      },
    }),
  ]);

  let active = 0;
  let probation = 0;
  let noticePeriod = 0;
  let exited = 0;
  let invited = 0;
  let missingManager = 0;

  const byDepartment = new Map();
  const byLocation = new Map();
  const byGrade = new Map();
  const byEmploymentType = new Map();

  for (const emp of employees) {
    if (emp.status === 'Invited') invited += 1;
    const est = emp.employmentStatus || 'ACTIVE';
    if (est === 'EXITED' || est === 'ARCHIVED' || emp.status === 'Inactive') {
      exited += 1;
      continue;
    }
    if (emp.status === 'Active') {
      active += 1;
      if (est === 'PROBATION') probation += 1;
      if (est === 'NOTICE_PERIOD') noticePeriod += 1;
      if (!emp.managerId && emp.role !== 'SUPER_ADMIN') missingManager += 1;
    }

    const deptKey = emp.department || 'Unassigned';
    byDepartment.set(deptKey, (byDepartment.get(deptKey) || 0) + 1);

    const locKey = emp.officeLocation?.name || emp.workLocation || 'Unassigned';
    byLocation.set(locKey, (byLocation.get(locKey) || 0) + 1);

    const gradeKey = emp.jobGrade?.name || 'Unassigned';
    byGrade.set(gradeKey, (byGrade.get(gradeKey) || 0) + 1);

    const typeKey = emp.employmentType || 'Full-Time';
    byEmploymentType.set(typeKey, (byEmploymentType.get(typeKey) || 0) + 1);
  }

  const departmentsWithoutHead = departments.filter((d) => !d.headEmployeeId).length;

  const mapToSortedArray = (m) =>
    Array.from(m.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);

  return {
    metrics: {
      totalEmployees: employees.length,
      activeEmployees: active,
      invitedEmployees: invited,
      probationEmployees: probation,
      noticePeriodEmployees: noticePeriod,
      exitedEmployees: exited,
      missingManagerCount: missingManager,
      activeDepartments: departments.length,
      departmentsWithoutHead,
      activeTeams: teamsCount,
      activeDesignations: designationsCount,
      activeGrades: gradesCount,
      activeLocations: locationsCount,
      pendingCertifications,
    },
    breakdowns: {
      byDepartment: mapToSortedArray(byDepartment),
      byLocation: mapToSortedArray(byLocation),
      byGrade: mapToSortedArray(byGrade),
      byEmploymentType: mapToSortedArray(byEmploymentType),
    },
    recentEvents,
  };
}
