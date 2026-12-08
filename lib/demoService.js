import { prisma } from './prisma.js';

const DEMO_EMPLOYEE_SELECT = {
  id: true,
  employeeId: true,
  name: true,
  department: true,
  departmentId: true,
  designation: true,
  role: true,
  status: true,
  workLocation: true,
  joiningDate: true,
  employmentType: true,
};

function countByStatus(rows, field = 'status') {
  const dist = {};
  for (const r of rows) {
    const key = String(r?.[field] || 'UNKNOWN');
    dist[key] = (dist[key] || 0) + 1;
  }
  return dist;
}

export async function getDemoDashboardData(db = prisma) {
  const [
    departments,
    employees,
    leaveTypes,
    leaveBalances,
    leaveRequests,
    compOffRequests,
    wfhRequests,
    shifts,
    workLocations,
    attendanceRecords,
    regularizations,
  ] = await Promise.all([
    db.department.findMany({
      where: { isDemo: true },
      select: { id: true, name: true, code: true, isActive: true },
      orderBy: { name: 'asc' },
      take: 100,
    }),
    db.employee.findMany({
      where: { isDemo: true },
      select: DEMO_EMPLOYEE_SELECT,
      orderBy: { name: 'asc' },
      take: 100,
    }),
    db.leaveType.findMany({
      where: { isDemo: true },
      select: { id: true, code: true, name: true, isPaid: true, annualAllocation: true, isActive: true },
      take: 50,
    }),
    db.leaveBalance.findMany({
      where: { isDemo: true },
      select: {
        id: true,
        year: true,
        allocatedDays: true,
        carriedForwardDays: true,
        usedDays: true,
        pendingDays: true,
        availableDays: true,
        employee: { select: { id: true, employeeId: true, name: true, department: true } },
        leaveType: { select: { id: true, code: true, name: true } },
      },
      take: 100,
    }),
    db.leaveRequest.findMany({
      where: { isDemo: true },
      select: {
        id: true,
        startDateKey: true,
        endDateKey: true,
        dayMode: true,
        durationDays: true,
        reason: true,
        status: true,
        createdAt: true,
        employee: { select: { id: true, employeeId: true, name: true, department: true } },
        leaveType: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    db.compOffRequest.findMany({
      where: { isDemo: true },
      select: {
        id: true,
        workDateKey: true,
        requestedDays: true,
        reason: true,
        status: true,
        employee: { select: { id: true, employeeId: true, name: true, department: true } },
      },
      take: 50,
    }),
    db.wfhRequest.findMany({
      where: { isDemo: true },
      select: {
        id: true,
        startDateKey: true,
        endDateKey: true,
        durationDays: true,
        reason: true,
        status: true,
        employee: { select: { id: true, employeeId: true, name: true, department: true } },
      },
      take: 50,
    }),
    db.shift.findMany({
      where: { isDemo: true },
      select: { id: true, code: true, name: true, startTimeMinutes: true, endTimeMinutes: true, isActive: true },
      take: 50,
    }),
    db.workLocation.findMany({
      where: { isDemo: true },
      select: { id: true, code: true, name: true, radiusMeters: true, locationTag: true, isActive: true },
      take: 50,
    }),
    db.attendanceRecord.findMany({
      where: { isDemo: true },
      select: {
        id: true,
        attendanceDateKey: true,
        checkInAt: true,
        checkOutAt: true,
        workedMinutes: true,
        status: true,
        checkInGeoStatus: true,
        isLate: true,
        isRegularized: true,
        employee: { select: { id: true, employeeId: true, name: true, department: true } },
        shift: { select: { id: true, code: true, name: true } },
      },
      orderBy: { attendanceDateKey: 'desc' },
      take: 100,
    }),
    db.attendanceRegularization.findMany({
      where: { isDemo: true },
      select: {
        id: true,
        attendanceDateKey: true,
        type: true,
        reason: true,
        status: true,
        employee: { select: { id: true, employeeId: true, name: true, department: true } },
      },
      take: 50,
    }),
  ]);

  const leaveRecords = [
    ...leaveRequests.map((r) => ({
      id: r.id,
      category: 'Leave Request',
      title: `${r.leaveType?.name || 'Leave'} (${r.startDateKey} → ${r.endDateKey})`,
      employeeName: r.employee?.name || '—',
      employeeCode: r.employee?.employeeId || '—',
      department: r.employee?.department || '—',
      status: r.status,
      detail: `${r.durationDays}d • ${r.dayMode} • ${r.reason}`,
    })),
    ...compOffRequests.map((c) => ({
      id: c.id,
      category: 'Comp-Off',
      title: `Comp-Off (${c.workDateKey})`,
      employeeName: c.employee?.name || '—',
      employeeCode: c.employee?.employeeId || '—',
      department: c.employee?.department || '—',
      status: c.status,
      detail: `${c.requestedDays}d • ${c.reason}`,
    })),
    ...wfhRequests.map((w) => ({
      id: w.id,
      category: 'WFH',
      title: `WFH (${w.startDateKey} → ${w.endDateKey})`,
      employeeName: w.employee?.name || '—',
      employeeCode: w.employee?.employeeId || '—',
      department: w.employee?.department || '—',
      status: w.status,
      detail: `${w.durationDays}d • ${w.reason}`,
    })),
  ];

  const attendanceItems = [
    ...attendanceRecords.map((a) => ({
      id: a.id,
      category: 'Daily Attendance',
      title: `${a.attendanceDateKey} • ${a.shift?.name || 'Default Shift'}`,
      employeeName: a.employee?.name || '—',
      employeeCode: a.employee?.employeeId || '—',
      department: a.employee?.department || '—',
      status: a.status,
      detail: `Worked: ${a.workedMinutes}m • Geo: ${a.checkInGeoStatus} • Regularized: ${a.isRegularized ? 'Yes' : 'No'}`,
    })),
    ...regularizations.map((reg) => ({
      id: reg.id,
      category: 'Regularization',
      title: `${reg.attendanceDateKey} • ${reg.type}`,
      employeeName: reg.employee?.name || '—',
      employeeCode: reg.employee?.employeeId || '—',
      department: reg.employee?.department || '—',
      status: reg.status,
      detail: reg.reason,
    })),
  ];

  const orgItems = [
    ...departments.map((d) => ({
      id: d.id,
      category: 'Department',
      title: `${d.name} (${d.code})`,
      employeeName: 'Department Unit',
      employeeCode: d.code,
      department: d.name,
      status: d.isActive ? 'ACTIVE' : 'INACTIVE',
      detail: `Department code ${d.code}`,
    })),
    ...employees.map((e) => ({
      id: e.id,
      category: 'Employee',
      title: `${e.name} (${e.designation || e.role})`,
      employeeName: e.name,
      employeeCode: e.employeeId,
      department: e.department,
      status: e.status,
      detail: `Role: ${e.role} • Location: ${e.workLocation || '—'}`,
    })),
  ];

  const modules = [
    {
      id: 'leave',
      name: 'Leave Management',
      status: 'AVAILABLE',
      totalRecords: leaveRecords.length + leaveBalances.length + leaveTypes.length,
      categories: ['Leave Request', 'Comp-Off', 'WFH', `${leaveTypes.length} Leave Types`, `${leaveBalances.length} Balances`],
      statusDistribution: countByStatus(leaveRecords),
      records: leaveRecords,
    },
    {
      id: 'attendance',
      name: 'Attendance Management',
      status: 'AVAILABLE',
      totalRecords: attendanceItems.length + shifts.length + workLocations.length,
      categories: ['Daily Attendance', 'Regularization', `${shifts.length} Shifts`, `${workLocations.length} Locations`],
      statusDistribution: countByStatus(attendanceItems),
      records: attendanceItems,
    },
    {
      id: 'payroll',
      name: 'Payroll Management',
      status: 'AWAITING_IMPLEMENTATION',
      totalRecords: 0,
      categories: [],
      statusDistribution: {},
      records: [],
    },
    {
      id: 'travel',
      name: 'Travel & Expenses',
      status: 'AWAITING_IMPLEMENTATION',
      totalRecords: 0,
      categories: [],
      statusDistribution: {},
      records: [],
    },
    {
      id: 'performance',
      name: 'Performance Management',
      status: 'AWAITING_IMPLEMENTATION',
      totalRecords: 0,
      categories: [],
      statusDistribution: {},
      records: [],
    },
    {
      id: 'learning',
      name: 'Learning Management',
      status: 'AWAITING_IMPLEMENTATION',
      totalRecords: 0,
      categories: [],
      statusDistribution: {},
      records: [],
    },
    {
      id: 'engagement',
      name: 'Employee Engagement',
      status: 'AWAITING_IMPLEMENTATION',
      totalRecords: 0,
      categories: [],
      statusDistribution: {},
      records: [],
    },
    {
      id: 'organization',
      name: 'Organization Management',
      status: 'AVAILABLE',
      totalRecords: orgItems.length,
      categories: ['Department', 'Employee'],
      statusDistribution: countByStatus(orgItems),
      records: orgItems,
    },
    {
      id: 'service_desk',
      name: 'Service Desk',
      status: 'AWAITING_IMPLEMENTATION',
      totalRecords: 0,
      categories: [],
      statusDistribution: {},
      records: [],
    },
  ];

  return { modules };
}
