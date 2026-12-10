import { prisma } from './prisma.js';
import { buildCsvDocument } from './leaveReportService.js';
import { getCompanyTodayKey } from './leaveDates.js';
import { isHrOrSuperAdmin } from './performanceReviewService.js';

export const PERFORMANCE_REPORT_TYPES = [
  'CYCLE_COMPLETION',
  'SELF_ASSESSMENT_STATUS',
  'MANAGER_EVALUATION_STATUS',
  'PENDING_OVERDUE_REVIEWS',
  'GOAL_PROGRESS_SUMMARY',
  'RATING_DISTRIBUTION',
  'DEPARTMENT_SUMMARY',
  'DEVELOPMENT_PLAN_PROGRESS',
];

export async function generatePerformanceReport(
  {
    actor,
    reportType = 'CYCLE_COMPLETION',
    cycleId = null,
    department = null,
    page = 1,
    pageSize = 25,
    format = 'json',
  },
  db = prisma
) {
  if (!isHrOrSuperAdmin(actor.role)) {
    return { error: 'Forbidden: only HR Admin or Super Admin can access organization performance reports.', status: 403 };
  }
  if (!PERFORMANCE_REPORT_TYPES.includes(reportType)) {
    return { error: `Unsupported reportType: ${reportType}`, status: 400 };
  }

  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(200, Math.max(1, Number(pageSize) || 25));
  const todayKey = getCompanyTodayKey();

  const reviewWhere = {};
  if (cycleId) reviewWhere.cycleId = cycleId;
  if (department) reviewWhere.employee = { department };

  let columns = [];
  let rows = [];

  if (
    reportType === 'CYCLE_COMPLETION' ||
    reportType === 'SELF_ASSESSMENT_STATUS' ||
    reportType === 'MANAGER_EVALUATION_STATUS' ||
    reportType === 'PENDING_OVERDUE_REVIEWS'
  ) {
    const reviews = await db.performanceReview.findMany({
      where: reviewWhere,
      include: {
        employee: { select: { employeeId: true, name: true, department: true, designation: true } },
        cycle: {
          select: {
            id: true,
            name: true,
            selfAssessmentDeadlineKey: true,
            managerReviewDeadlineKey: true,
          },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const filtered = reviews.filter((r) => {
      if (reportType === 'PENDING_OVERDUE_REVIEWS') {
        const selfPending = ['NOT_STARTED', 'SELF_ASSESSMENT_DRAFT', 'RETURNED_FOR_CORRECTION'].includes(r.status);
        const mgrPending = ['SELF_ASSESSMENT_SUBMITTED', 'MANAGER_EVALUATION_DRAFT'].includes(r.status);
        const selfOverdue = selfPending && r.cycle?.selfAssessmentDeadlineKey < todayKey;
        const mgrOverdue = mgrPending && r.cycle?.managerReviewDeadlineKey < todayKey;
        return selfPending || mgrPending || selfOverdue || mgrOverdue;
      }
      return true;
    });

    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'cycleName', label: 'Cycle' },
      { key: 'status', label: 'Review Status' },
      { key: 'overallRatingLabel', label: 'Overall Rating' },
      { key: 'calculatedScore', label: 'Calculated Score' },
      { key: 'overdueFlag', label: 'Overdue' },
    ];

    rows = filtered.map((r) => {
      const selfOverdue =
        ['NOT_STARTED', 'SELF_ASSESSMENT_DRAFT', 'RETURNED_FOR_CORRECTION'].includes(r.status) &&
        r.cycle?.selfAssessmentDeadlineKey < todayKey;
      const mgrOverdue =
        ['SELF_ASSESSMENT_SUBMITTED', 'MANAGER_EVALUATION_DRAFT'].includes(r.status) &&
        r.cycle?.managerReviewDeadlineKey < todayKey;
      return {
        employeeCode: r.employee?.employeeId || '',
        employeeName: r.employee?.name || '',
        department: r.employee?.department || '',
        cycleName: r.cycle?.name || '',
        status: r.status,
        overallRatingLabel: r.overallRatingLabel || '-',
        calculatedScore: r.calculatedScore ?? '-',
        overdueFlag: selfOverdue ? 'SELF_OVERDUE' : mgrOverdue ? 'MANAGER_OVERDUE' : 'ON_TRACK',
      };
    });
  } else if (reportType === 'GOAL_PROGRESS_SUMMARY') {
    const goalWhere = {};
    if (cycleId) goalWhere.cycleId = cycleId;
    if (department) goalWhere.employee = { department };

    const goals = await db.performanceGoal.findMany({
      where: goalWhere,
      include: {
        employee: { select: { employeeId: true, name: true, department: true } },
        cycle: { select: { name: true } },
        category: { select: { name: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'cycleName', label: 'Cycle' },
      { key: 'category', label: 'Category' },
      { key: 'title', label: 'Goal Title' },
      { key: 'status', label: 'Status' },
      { key: 'weightPercent', label: 'Weight (%)' },
      { key: 'progressPercent', label: 'Progress (%)' },
    ];

    rows = goals.map((g) => ({
      employeeCode: g.employee?.employeeId || '',
      employeeName: g.employee?.name || '',
      department: g.employee?.department || '',
      cycleName: g.cycle?.name || '',
      category: g.category?.name || '',
      title: g.title,
      status: g.status,
      weightPercent: g.weightPercent ?? '-',
      progressPercent: g.progressPercent,
    }));
  } else if (reportType === 'RATING_DISTRIBUTION') {
    const reviews = await db.performanceReview.findMany({
      where: { ...reviewWhere, overallRatingValue: { not: null } },
      select: { overallRatingValue: true, overallRatingLabel: true },
    });
    const buckets = new Map();
    for (const r of reviews) {
      const key = `${r.overallRatingValue}:${r.overallRatingLabel || r.overallRatingValue}`;
      const cur = buckets.get(key) || {
        ratingValue: r.overallRatingValue,
        ratingLabel: r.overallRatingLabel || String(r.overallRatingValue),
        count: 0,
      };
      cur.count += 1;
      buckets.set(key, cur);
    }
    const total = reviews.length || 1;
    columns = [
      { key: 'ratingValue', label: 'Rating Value' },
      { key: 'ratingLabel', label: 'Rating Label' },
      { key: 'count', label: 'Employee Count' },
      { key: 'percentage', label: 'Share (%)' },
    ];
    rows = Array.from(buckets.values())
      .sort((a, b) => a.ratingValue - b.ratingValue)
      .map((b) => ({
        ...b,
        percentage: Number(((b.count / total) * 100).toFixed(1)),
      }));
  } else if (reportType === 'DEPARTMENT_SUMMARY') {
    const reviews = await db.performanceReview.findMany({
      where: reviewWhere,
      include: { employee: { select: { department: true } } },
    });
    const deptMap = new Map();
    for (const r of reviews) {
      const dept = r.employee?.department || 'Unassigned';
      const entry = deptMap.get(dept) || {
        department: dept,
        totalReviews: 0,
        finalizedCount: 0,
        acknowledgedCount: 0,
        scoreSum: 0,
        scoredCount: 0,
      };
      entry.totalReviews += 1;
      if (['FINALIZED', 'ACKNOWLEDGED', 'DISAGREED'].includes(r.status)) entry.finalizedCount += 1;
      if (r.status === 'ACKNOWLEDGED') entry.acknowledgedCount += 1;
      if (typeof r.calculatedScore === 'number') {
        entry.scoreSum += r.calculatedScore;
        entry.scoredCount += 1;
      }
      deptMap.set(dept, entry);
    }
    columns = [
      { key: 'department', label: 'Department' },
      { key: 'totalReviews', label: 'Total Reviews' },
      { key: 'finalizedCount', label: 'Finalized' },
      { key: 'acknowledgedCount', label: 'Acknowledged' },
      { key: 'averageScore', label: 'Average Score' },
    ];
    rows = Array.from(deptMap.values()).map((d) => ({
      department: d.department,
      totalReviews: d.totalReviews,
      finalizedCount: d.finalizedCount,
      acknowledgedCount: d.acknowledgedCount,
      averageScore: d.scoredCount > 0 ? Number((d.scoreSum / d.scoredCount).toFixed(2)) : '-',
    }));
  } else if (reportType === 'DEVELOPMENT_PLAN_PROGRESS') {
    const devWhere = {};
    if (cycleId) devWhere.cycleId = cycleId;
    if (department) devWhere.employee = { department };
    const actions = await db.performanceDevelopmentAction.findMany({
      where: devWhere,
      include: {
        employee: { select: { employeeId: true, name: true, department: true } },
        cycle: { select: { name: true } },
      },
      orderBy: { targetDateKey: 'asc' },
    });
    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee Name' },
      { key: 'department', label: 'Department' },
      { key: 'cycleName', label: 'Cycle' },
      { key: 'objective', label: 'Objective' },
      { key: 'priority', label: 'Priority' },
      { key: 'status', label: 'Status' },
      { key: 'targetDateKey', label: 'Target Date' },
    ];
    rows = actions.map((a) => ({
      employeeCode: a.employee?.employeeId || '',
      employeeName: a.employee?.name || '',
      department: a.employee?.department || '',
      cycleName: a.cycle?.name || '-',
      objective: a.objective,
      priority: a.priority,
      status: a.status,
      targetDateKey: a.targetDateKey,
    }));
  }

  if (format === 'csv') {
    const csv = buildCsvDocument(columns, rows);
    return { csv, filename: `performance-${reportType.toLowerCase()}.csv` };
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
