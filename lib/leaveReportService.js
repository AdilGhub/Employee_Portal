import { prisma } from './prisma.js';
import { getCompanyCurrentYear, isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';

export const REPORT_TYPES = [
  'BALANCE_REGISTER',
  'UTILIZATION',
  'DEPARTMENT_ABSENCE',
  'PENDING_APPROVALS',
  'COMPOFF_REPORT',
  'WFH_UTILIZATION',
  'UNPAID_LOP_SUMMARY',
];

export function sanitizeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(columns, rows) {
  const headerLine = columns.map((c) => sanitizeCsvCell(c.label)).join(',');
  const dataLines = rows.map((row) =>
    columns.map((c) => sanitizeCsvCell(row[c.key])).join(',')
  );
  return [headerLine, ...dataLines].join('\r\n');
}

function paginateRows(rows, pageInput, pageSizeInput) {
  const page = Math.max(1, Number.parseInt(pageInput || '1', 10) || 1);
  const pageSize = Math.min(200, Math.max(1, Number.parseInt(pageSizeInput || '50', 10) || 50));
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    rows: rows.slice(start, start + pageSize),
    pagination: {
      page: safePage,
      pageSize,
      total,
      totalPages,
    },
  };
}

export async function generateLeaveReport(
  {
    actorRole,
    reportType,
    year: rawYear,
    startDateKey: rawStart,
    endDateKey: rawEnd,
    department: rawDept,
    employeeId: rawEmpId,
    page = 1,
    pageSize = 50,
    forExport = false,
  },
  db = prisma
) {
  const type = String(reportType || 'BALANCE_REGISTER').trim().toUpperCase();
  if (!REPORT_TYPES.includes(type)) {
    return { error: `reportType must be one of: ${REPORT_TYPES.join(', ')}.`, status: 400 };
  }

  if (type === 'UNPAID_LOP_SUMMARY') {
    if (!['HR_ADMIN', 'SUPER_ADMIN', 'FINANCE_ADMIN'].includes(actorRole)) {
      return { error: 'Not authorized to view Unpaid/LOP summary.', status: 403 };
    }
  } else if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(actorRole)) {
    return { error: 'Only HR_ADMIN or SUPER_ADMIN can access leave reports.', status: 403 };
  }

  const year = rawYear ? Number(rawYear) : getCompanyCurrentYear();
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return { error: 'Invalid year parameter.', status: 400 };
  }

  const startDateKey = rawStart && isValidDateKey(rawStart) ? rawStart : `${year}-01-01`;
  const endDateKey = rawEnd && isValidDateKey(rawEnd) ? rawEnd : `${year}-12-31`;
  if (startDateKey > endDateKey) {
    return { error: 'startDateKey must be on or before endDateKey.', status: 400 };
  }

  const department = rawDept ? String(rawDept).trim() : null;
  const employeeId = rawEmpId ? String(rawEmpId).trim() : null;
  if (employeeId && !isValidObjectId(employeeId)) {
    return { error: 'Invalid employeeId filter.', status: 400 };
  }

  const empFilter = {
    ...(department ? { department } : {}),
    ...(employeeId ? { id: employeeId } : {}),
  };

  let columns = [];
  let allRows = [];

  if (type === 'BALANCE_REGISTER') {
    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'leaveTypeCode', label: 'Leave Code' },
      { key: 'leaveTypeName', label: 'Leave Type' },
      { key: 'year', label: 'Year' },
      { key: 'allocatedDays', label: 'Allocated' },
      { key: 'carriedForwardDays', label: 'Carried Forward' },
      { key: 'adjustedDays', label: 'Adjusted' },
      { key: 'usedDays', label: 'Used' },
      { key: 'pendingDays', label: 'Pending' },
      { key: 'availableDays', label: 'Available' },
    ];
    const balances = await db.leaveBalance.findMany({
      where: {
        year,
        ...(Object.keys(empFilter).length ? { employee: empFilter } : {}),
      },
      orderBy: [{ employee: { name: 'asc' } }, { leaveType: { code: 'asc' } }],
      include: {
        employee: { select: { employeeId: true, name: true, department: true } },
        leaveType: { select: { code: true, name: true } },
      },
    });
    allRows = balances.map((b) => ({
      id: b.id,
      employeeCode: b.employee?.employeeId || '',
      employeeName: b.employee?.name || '',
      department: b.employee?.department || '',
      leaveTypeCode: b.leaveType?.code || '',
      leaveTypeName: b.leaveType?.name || '',
      year: b.year,
      allocatedDays: b.allocatedDays,
      carriedForwardDays: b.carriedForwardDays,
      adjustedDays: b.adjustedDays,
      usedDays: b.usedDays,
      pendingDays: b.pendingDays,
      availableDays: b.availableDays,
    }));
  } else if (type === 'UTILIZATION') {
    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'leaveTypeCode', label: 'Leave Code' },
      { key: 'isPaid', label: 'Paid' },
      { key: 'startDateKey', label: 'Start Date' },
      { key: 'endDateKey', label: 'End Date' },
      { key: 'dayMode', label: 'Day Mode' },
      { key: 'durationDays', label: 'Days' },
      { key: 'status', label: 'Status' },
    ];
    const reqs = await db.leaveRequest.findMany({
      where: {
        status: 'APPROVED',
        startDateKey: { lte: endDateKey },
        endDateKey: { gte: startDateKey },
        ...(Object.keys(empFilter).length ? { employee: empFilter } : {}),
      },
      orderBy: [{ startDateKey: 'desc' }],
      include: {
        employee: { select: { employeeId: true, name: true, department: true } },
        leaveType: { select: { code: true, isPaid: true } },
      },
    });
    allRows = reqs.map((r) => ({
      id: r.id,
      employeeCode: r.employee?.employeeId || '',
      employeeName: r.employee?.name || '',
      department: r.employee?.department || '',
      leaveTypeCode: r.leaveType?.code || '',
      isPaid: r.leaveType?.isPaid ? 'Yes' : 'No',
      startDateKey: r.startDateKey,
      endDateKey: r.endDateKey,
      dayMode: r.dayMode,
      durationDays: r.durationDays,
      status: r.status,
    }));
  } else if (type === 'DEPARTMENT_ABSENCE') {
    columns = [
      { key: 'department', label: 'Department' },
      { key: 'leaveRequestsCount', label: 'Approved Leave Requests' },
      { key: 'paidLeaveDays', label: 'Paid Leave Days' },
      { key: 'unpaidLeaveDays', label: 'Unpaid Leave Days' },
      { key: 'wfhDays', label: 'Approved WFH Days' },
    ];
    const [leaves, wfhs] = await Promise.all([
      db.leaveRequest.findMany({
        where: {
          status: 'APPROVED',
          startDateKey: { lte: endDateKey },
          endDateKey: { gte: startDateKey },
          ...(Object.keys(empFilter).length ? { employee: empFilter } : {}),
        },
        select: {
          durationDays: true,
          employee: { select: { department: true } },
          leaveType: { select: { isPaid: true } },
        },
      }),
      db.wfhRequest.findMany({
        where: {
          status: 'APPROVED',
          startDateKey: { lte: endDateKey },
          endDateKey: { gte: startDateKey },
          ...(Object.keys(empFilter).length ? { employee: empFilter } : {}),
        },
        select: {
          durationDays: true,
          employee: { select: { department: true } },
        },
      }),
    ]);

    const deptMap = new Map();
    const ensureDept = (d) => {
      const key = d || 'Unassigned';
      if (!deptMap.has(key)) {
        deptMap.set(key, {
          id: key,
          department: key,
          leaveRequestsCount: 0,
          paidLeaveDays: 0,
          unpaidLeaveDays: 0,
          wfhDays: 0,
        });
      }
      return deptMap.get(key);
    };

    for (const l of leaves) {
      const row = ensureDept(l.employee?.department);
      row.leaveRequestsCount += 1;
      if (l.leaveType?.isPaid === false) row.unpaidLeaveDays += l.durationDays;
      else row.paidLeaveDays += l.durationDays;
    }
    for (const w of wfhs) {
      const row = ensureDept(w.employee?.department);
      row.wfhDays += w.durationDays;
    }
    allRows = Array.from(deptMap.values()).sort((a, b) => a.department.localeCompare(b.department));
  } else if (type === 'PENDING_APPROVALS') {
    columns = [
      { key: 'kind', label: 'Request Type' },
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'dateRange', label: 'Date / Range' },
      { key: 'days', label: 'Days' },
      { key: 'status', label: 'Status' },
      { key: 'assignedManager', label: 'Assigned Manager' },
    ];
    const [pendingLeaves, pendingWfh, pendingCompOff] = await Promise.all([
      db.leaveRequest.findMany({
        where: {
          status: { in: ['PENDING_MANAGER', 'PENDING_HR', 'CANCELLATION_PENDING'] },
          ...(Object.keys(empFilter).length ? { employee: empFilter } : {}),
        },
        include: {
          employee: { select: { employeeId: true, name: true, department: true } },
          assignedManager: { select: { name: true } },
          leaveType: { select: { code: true } },
        },
      }),
      db.wfhRequest.findMany({
        where: {
          status: { in: ['PENDING_MANAGER', 'PENDING_HR', 'CANCELLATION_PENDING'] },
          ...(Object.keys(empFilter).length ? { employee: empFilter } : {}),
        },
        include: {
          employee: { select: { employeeId: true, name: true, department: true } },
          assignedManager: { select: { name: true } },
        },
      }),
      db.compOffRequest.findMany({
        where: {
          status: 'PENDING',
          ...(Object.keys(empFilter).length ? { employee: empFilter } : {}),
        },
        include: {
          employee: { select: { employeeId: true, name: true, department: true } },
          assignedManager: { select: { name: true } },
        },
      }),
    ]);

    allRows = [
      ...pendingLeaves.map((r) => ({
        id: `L-${r.id}`,
        kind: `LEAVE (${r.leaveType?.code || ''})`,
        employeeCode: r.employee?.employeeId || '',
        employeeName: r.employee?.name || '',
        department: r.employee?.department || '',
        dateRange: `${r.startDateKey} to ${r.endDateKey}`,
        days: r.durationDays,
        status: r.status,
        assignedManager: r.assignedManager?.name || 'HR Queue',
      })),
      ...pendingWfh.map((w) => ({
        id: `W-${w.id}`,
        kind: 'WFH',
        employeeCode: w.employee?.employeeId || '',
        employeeName: w.employee?.name || '',
        department: w.employee?.department || '',
        dateRange: `${w.startDateKey} to ${w.endDateKey}`,
        days: w.durationDays,
        status: w.status,
        assignedManager: w.assignedManager?.name || 'HR Queue',
      })),
      ...pendingCompOff.map((c) => ({
        id: `C-${c.id}`,
        kind: 'COMP_OFF',
        employeeCode: c.employee?.employeeId || '',
        employeeName: c.employee?.name || '',
        department: c.employee?.department || '',
        dateRange: c.workDateKey,
        days: c.requestedDays,
        status: c.status,
        assignedManager: c.assignedManager?.name || 'HR Queue',
      })),
    ];
  } else if (type === 'COMPOFF_REPORT') {
    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'earnedDateKey', label: 'Earned Date' },
      { key: 'expiresAtKey', label: 'Expires At' },
      { key: 'daysTotal', label: 'Total' },
      { key: 'daysAvailable', label: 'Available' },
      { key: 'daysPending', label: 'Pending' },
      { key: 'daysUsed', label: 'Used' },
      { key: 'daysExpired', label: 'Expired' },
      { key: 'status', label: 'Status' },
    ];
    const credits = await db.compOffCredit.findMany({
      where: {
        earnedDateKey: { gte: startDateKey, lte: endDateKey },
        ...(Object.keys(empFilter).length ? { employee: empFilter } : {}),
      },
      orderBy: [{ earnedDateKey: 'desc' }],
      include: {
        employee: { select: { employeeId: true, name: true, department: true } },
      },
    });
    allRows = credits.map((c) => ({
      id: c.id,
      employeeCode: c.employee?.employeeId || '',
      employeeName: c.employee?.name || '',
      department: c.employee?.department || '',
      earnedDateKey: c.earnedDateKey,
      expiresAtKey: c.expiresAtKey,
      daysTotal: c.daysTotal,
      daysAvailable: c.daysAvailable,
      daysPending: c.daysPending,
      daysUsed: c.daysUsed,
      daysExpired: c.daysExpired,
      status: c.status,
    }));
  } else if (type === 'WFH_UTILIZATION') {
    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'startDateKey', label: 'Start Date' },
      { key: 'endDateKey', label: 'End Date' },
      { key: 'dayMode', label: 'Day Mode' },
      { key: 'durationDays', label: 'Days' },
      { key: 'isException', label: 'Policy Exception' },
      { key: 'status', label: 'Status' },
    ];
    const wfhs = await db.wfhRequest.findMany({
      where: {
        startDateKey: { lte: endDateKey },
        endDateKey: { gte: startDateKey },
        ...(Object.keys(empFilter).length ? { employee: empFilter } : {}),
      },
      orderBy: [{ startDateKey: 'desc' }],
      include: {
        employee: { select: { employeeId: true, name: true, department: true } },
      },
    });
    allRows = wfhs.map((w) => ({
      id: w.id,
      employeeCode: w.employee?.employeeId || '',
      employeeName: w.employee?.name || '',
      department: w.employee?.department || '',
      startDateKey: w.startDateKey,
      endDateKey: w.endDateKey,
      dayMode: w.dayMode,
      durationDays: w.durationDays,
      isException: w.isException ? 'Yes' : 'No',
      status: w.status,
    }));
  } else if (type === 'UNPAID_LOP_SUMMARY') {
    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'leaveTypeCode', label: 'Leave Code' },
      { key: 'startDateKey', label: 'Start Date' },
      { key: 'endDateKey', label: 'End Date' },
      { key: 'durationDays', label: 'Unpaid LOP Days' },
    ];
    const unpaidLeaves = await db.leaveRequest.findMany({
      where: {
        status: 'APPROVED',
        startDateKey: { lte: endDateKey },
        endDateKey: { gte: startDateKey },
        leaveType: { isPaid: false },
        ...(Object.keys(empFilter).length ? { employee: empFilter } : {}),
      },
      orderBy: [{ startDateKey: 'desc' }],
      include: {
        employee: { select: { employeeId: true, name: true, department: true } },
        leaveType: { select: { code: true } },
      },
    });
    allRows = unpaidLeaves.map((u) => ({
      id: u.id,
      employeeCode: u.employee?.employeeId || '',
      employeeName: u.employee?.name || '',
      department: u.employee?.department || '',
      leaveTypeCode: u.leaveType?.code || '',
      startDateKey: u.startDateKey,
      endDateKey: u.endDateKey,
      durationDays: u.durationDays,
    }));
  }

  if (forExport) {
    return {
      status: 200,
      reportType: type,
      columns,
      rows: allRows,
      csv: buildCsvDocument(columns, allRows),
    };
  }

  const paged = paginateRows(allRows, page, pageSize);
  return {
    status: 200,
    reportType: type,
    columns,
    rows: paged.rows,
    pagination: paged.pagination,
  };
}
