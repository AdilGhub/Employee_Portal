import { prisma } from './prisma.js';
import { buildCsvDocument } from './leaveReportService.js';
import { getCompanyTodayKey } from './leaveDates.js';
import { isHrLearningAdmin } from './learningCourseService.js';

export const LEARNING_REPORT_TYPES = [
  'COURSE_CATALOG',
  'COURSE_ENROLLMENT',
  'EMPLOYEE_HISTORY',
  'MANDATORY_TRAINING',
  'COURSE_COMPLETION',
  'OVERDUE_TRAINING',
  'DEPARTMENT_WISE',
  'DESIGNATION_WISE',
  'ASSESSMENT_RESULTS',
  'ASSIGNMENT_COMPLETION',
  'CERTIFICATE_ISSUANCE',
  'CERTIFICATE_EXPIRY',
  'COURSE_FEEDBACK',
  'LEARNING_PATH_COMPLETION',
  'MANAGER_TEAM_LEARNING',
  'COURSE_POPULARITY',
  'LEARNING_PROGRESS',
  'RENEWAL_COMPLIANCE',
];

export async function generateLearningReport(
  {
    actor,
    reportType = 'COURSE_ENROLLMENT',
    courseId = null,
    category = null,
    department = null,
    designation = null,
    status = null,
    mandatory = null,
    page = 1,
    pageSize = 25,
    format = 'json',
  },
  db = prisma
) {
  if (!isHrLearningAdmin(actor.role)) {
    return { error: 'Forbidden: only HR Admin or Super Admin can access organization learning reports.', status: 403 };
  }
  if (!LEARNING_REPORT_TYPES.includes(reportType)) {
    return { error: `Unsupported reportType: ${reportType}`, status: 400 };
  }

  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(200, Math.max(1, Number(pageSize) || 25));
  const todayKey = getCompanyTodayKey();

  let columns = [];
  let rows = [];

  if (reportType === 'COURSE_CATALOG' || reportType === 'COURSE_POPULARITY') {
    const courses = await db.course.findMany({
      where: {
        ...(category ? { category } : {}),
        ...(mandatory === 'true' ? { isMandatory: true } : mandatory === 'false' ? { isMandatory: false } : {}),
      },
      include: { _count: { select: { enrollments: true } } },
      orderBy: { createdAt: 'desc' },
    });

    columns = [
      { key: 'courseCode', label: 'Course Code' },
      { key: 'title', label: 'Title' },
      { key: 'category', label: 'Category' },
      { key: 'difficulty', label: 'Difficulty' },
      { key: 'status', label: 'Status' },
      { key: 'isMandatory', label: 'Mandatory' },
      { key: 'enrollmentCount', label: 'Enrollments' },
    ];
    rows = courses
      .map((c) => ({
        courseCode: c.courseCode,
        title: c.title,
        category: c.category,
        difficulty: c.difficulty,
        status: c.status,
        isMandatory: c.isMandatory ? 'YES' : 'NO',
        enrollmentCount: c._count?.enrollments || 0,
      }))
      .sort((a, b) => (reportType === 'COURSE_POPULARITY' ? b.enrollmentCount - a.enrollmentCount : 0));
  } else if (reportType === 'DEPARTMENT_WISE' || reportType === 'DESIGNATION_WISE') {
    const enrollments = await db.courseEnrollment.findMany({
      where: {
        ...(courseId ? { courseId } : {}),
      },
      include: {
        employee: { select: { department: true, designation: true } },
      },
    });
    const keyField = reportType === 'DEPARTMENT_WISE' ? 'department' : 'designation';
    const map = new Map();
    for (const e of enrollments) {
      const group = e.employee?.[keyField] || 'Unassigned';
      const cur = map.get(group) || { group, total: 0, completed: 0, inProgress: 0, overdue: 0 };
      cur.total += 1;
      if (e.status === 'COMPLETED') cur.completed += 1;
      else if (e.status === 'IN_PROGRESS') cur.inProgress += 1;
      if (e.status === 'OVERDUE' || (e.dueDateKey && e.dueDateKey < todayKey && e.status !== 'COMPLETED')) {
        cur.overdue += 1;
      }
      map.set(group, cur);
    }
    columns = [
      { key: 'group', label: reportType === 'DEPARTMENT_WISE' ? 'Department' : 'Designation' },
      { key: 'total', label: 'Total Enrollments' },
      { key: 'completed', label: 'Completed' },
      { key: 'inProgress', label: 'In Progress' },
      { key: 'overdue', label: 'Overdue' },
      { key: 'completionRate', label: 'Completion Rate (%)' },
    ];
    rows = Array.from(map.values()).map((g) => ({
      ...g,
      completionRate: g.total > 0 ? Number(((g.completed / g.total) * 100).toFixed(1)) : 0,
    }));
  } else {
    const enrWhere = {};
    if (courseId) enrWhere.courseId = courseId;
    if (status) enrWhere.status = status;
    if (department || designation) {
      enrWhere.employee = {
        ...(department ? { department } : {}),
        ...(designation ? { designation } : {}),
      };
    }

    const enrollments = await db.courseEnrollment.findMany({
      where: enrWhere,
      include: {
        course: { select: { courseCode: true, title: true, category: true, isMandatory: true } },
        employee: { select: { employeeId: true, name: true, department: true, designation: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const filtered = enrollments.filter((e) => {
      if (category && e.course?.category !== category) return false;
      if (reportType === 'MANDATORY_TRAINING' && !e.isMandatorySnapshot && !e.course?.isMandatory) return false;
      if (reportType === 'COURSE_COMPLETION' && e.status !== 'COMPLETED') return false;
      if (
        reportType === 'OVERDUE_TRAINING' &&
        e.status !== 'OVERDUE' &&
        !(e.dueDateKey && e.dueDateKey < todayKey && e.status !== 'COMPLETED')
      ) {
        return false;
      }
      if (reportType === 'CERTIFICATE_ISSUANCE' && !e.certificateDataJson) return false;
      if (reportType === 'CERTIFICATE_EXPIRY' && !e.certificateDataJson?.expiresAt) return false;
      if (reportType === 'COURSE_FEEDBACK' && !e.feedbackJson) return false;
      if (reportType === 'RENEWAL_COMPLIANCE' && (!Array.isArray(e.renewalDataJson) || e.renewalDataJson.length === 0) && !e.expiresAt) {
        return false;
      }
      return true;
    });

    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'courseCode', label: 'Course Code' },
      { key: 'courseTitle', label: 'Course Title' },
      { key: 'status', label: 'Status' },
      { key: 'progressPercentage', label: 'Progress (%)' },
      { key: 'finalScore', label: 'Score (%)' },
      { key: 'certificateStatus', label: 'Certificate' },
      { key: 'dueDateKey', label: 'Due Date' },
    ];

    rows = filtered.map((e) => ({
      employeeCode: e.employee?.employeeId || '',
      employeeName: e.employee?.name || '',
      department: e.employee?.department || '',
      courseCode: e.course?.courseCode || '',
      courseTitle: e.course?.title || '',
      status: e.status,
      progressPercentage: e.progressPercentage,
      finalScore: e.finalScore ?? '-',
      certificateStatus: e.certificateDataJson?.status || 'NONE',
      dueDateKey: e.dueDateKey || '-',
    }));
  }

  if (format === 'csv') {
    const csv = buildCsvDocument(columns, rows);
    return { csv, filename: `learning-${reportType.toLowerCase()}.csv` };
  }

  const total = rows.length;
  const start = (safePage - 1) * safePageSize;
  const pagedRows = rows.slice(start, start + safePageSize);

  return {
    reportType,
    columns,
    rows: pagedRows,
    pagination: {
      page: safePage,
      pageSize: safePageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / safePageSize)),
    },
  };
}
