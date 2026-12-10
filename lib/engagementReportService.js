import { prisma } from './prisma.js';
import { buildCsvDocument } from './leaveReportService.js';
import { isHrEngagementAdmin } from './engagementRouteHelpers.js';

export const ENGAGEMENT_REPORT_TYPES = [
  'RECOGNITION_SUMMARY',
  'BADGE_DISTRIBUTION',
  'POINTS_LEDGER',
  'SURVEY_PARTICIPATION',
  'ENPS_SUMMARY',
  'SUGGESTIONS_SUMMARY',
  'ANNOUNCEMENT_ACKNOWLEDGEMENTS',
  'EVENT_ATTENDANCE',
  'ACTION_PLANS',
  'DEPARTMENT_ENGAGEMENT',
];

export async function generateEngagementReport(
  {
    actor,
    reportType = 'RECOGNITION_SUMMARY',
    department = null,
    page = 1,
    pageSize = 25,
    format = 'json',
  },
  db = prisma
) {
  if (!isHrEngagementAdmin(actor.role)) {
    return { error: 'Forbidden: only HR Admin or Super Admin can access engagement reports.', status: 403 };
  }
  if (!ENGAGEMENT_REPORT_TYPES.includes(reportType)) {
    return { error: `Unsupported reportType: ${reportType}`, status: 400 };
  }

  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(200, Math.max(1, Number(pageSize) || 25));

  let columns = [];
  let rows = [];

  if (reportType === 'RECOGNITION_SUMMARY' || reportType === 'DEPARTMENT_ENGAGEMENT') {
    const items = await db.recognition.findMany({
      where: {
        ...(department ? { recipient: { department } } : {}),
      },
      include: {
        recognizer: { select: { employeeId: true, name: true, department: true } },
        recipient: { select: { employeeId: true, name: true, department: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    columns = [
      { key: 'recipientCode', label: 'Recipient ID' },
      { key: 'recipientName', label: 'Recipient' },
      { key: 'department', label: 'Department' },
      { key: 'recognizerName', label: 'Recognized By' },
      { key: 'category', label: 'Category' },
      { key: 'visibility', label: 'Visibility' },
      { key: 'pointsAwarded', label: 'Points' },
      { key: 'moderationStatus', label: 'Moderation' },
    ];
    rows = items.map((r) => ({
      recipientCode: r.recipient?.employeeId || '',
      recipientName: r.recipient?.name || '',
      department: r.recipient?.department || '',
      recognizerName: r.recognizer?.name || '',
      category: r.category,
      visibility: r.visibility,
      pointsAwarded: r.pointsAwarded,
      moderationStatus: r.moderationStatus,
    }));
  } else if (reportType === 'SURVEY_PARTICIPATION' || reportType === 'ENPS_SUMMARY') {
    const surveys = await db.engagementSurvey.findMany({
      where: reportType === 'ENPS_SUMMARY' ? { surveyKind: 'ENPS' } : {},
      include: { _count: { select: { participations: true, responses: true } } },
      orderBy: { createdAt: 'desc' },
    });
    columns = [
      { key: 'title', label: 'Title' },
      { key: 'surveyKind', label: 'Type' },
      { key: 'status', label: 'Status' },
      { key: 'isAnonymous', label: 'Anonymous' },
      { key: 'totalResponses', label: 'Total Responses' },
      { key: 'startDateKey', label: 'Start Date' },
      { key: 'endDateKey', label: 'End Date' },
    ];
    rows = surveys.map((s) => ({
      title: s.title,
      surveyKind: s.surveyKind,
      status: s.status,
      isAnonymous: s.isAnonymous ? 'YES' : 'NO',
      totalResponses: s._count?.responses ?? 0,
      startDateKey: s.startDateKey,
      endDateKey: s.endDateKey,
    }));
  } else if (reportType === 'SUGGESTIONS_SUMMARY') {
    const suggestions = await db.engagementSuggestion.findMany({
      orderBy: { createdAt: 'desc' },
    });
    columns = [
      { key: 'title', label: 'Suggestion Title' },
      { key: 'category', label: 'Category' },
      { key: 'status', label: 'Status' },
      { key: 'priority', label: 'Priority' },
      { key: 'anonymous', label: 'Anonymous' },
    ];
    // Never expose submitterId in suggestions report
    rows = suggestions.map((s) => ({
      title: s.title,
      category: s.category,
      status: s.status,
      priority: s.priority,
      anonymous: s.isAnonymous ? 'YES' : 'NO',
    }));
  } else if (reportType === 'EVENT_ATTENDANCE') {
    const events = await db.engagementEvent.findMany({
      include: { _count: { select: { registrations: true } } },
      orderBy: { eventDateKey: 'desc' },
    });
    columns = [
      { key: 'title', label: 'Event' },
      { key: 'category', label: 'Category' },
      { key: 'eventDateKey', label: 'Date' },
      { key: 'status', label: 'Status' },
      { key: 'capacity', label: 'Capacity' },
      { key: 'registrations', label: 'Registrations' },
    ];
    rows = events.map((e) => ({
      title: e.title,
      category: e.category,
      eventDateKey: e.eventDateKey,
      status: e.status,
      capacity: e.capacity || 'Unlimited',
      registrations: e._count?.registrations ?? 0,
    }));
  } else if (reportType === 'ACTION_PLANS') {
    const plans = await db.engagementActionPlan.findMany({
      where: department ? { department } : {},
      orderBy: { dueDateKey: 'asc' },
    });
    columns = [
      { key: 'title', label: 'Action Plan' },
      { key: 'category', label: 'Category' },
      { key: 'department', label: 'Department' },
      { key: 'priority', label: 'Priority' },
      { key: 'status', label: 'Status' },
      { key: 'dueDateKey', label: 'Due Date' },
    ];
    rows = plans.map((p) => ({
      title: p.title,
      category: p.category,
      department: p.department || 'Organization',
      priority: p.priority,
      status: p.status,
      dueDateKey: p.dueDateKey,
    }));
  } else {
    const txns = await db.pointTransaction.findMany({
      include: { employee: { select: { employeeId: true, name: true, department: true } } },
      orderBy: { createdAt: 'desc' },
    });
    columns = [
      { key: 'employeeCode', label: 'Employee ID' },
      { key: 'employeeName', label: 'Employee' },
      { key: 'department', label: 'Department' },
      { key: 'transactionType', label: 'Type' },
      { key: 'points', label: 'Points' },
      { key: 'reason', label: 'Reason' },
    ];
    rows = txns.map((t) => ({
      employeeCode: t.employee?.employeeId || '',
      employeeName: t.employee?.name || '',
      department: t.employee?.department || '',
      transactionType: t.transactionType,
      points: t.points,
      reason: t.reason,
    }));
  }

  if (format === 'csv') {
    const csv = buildCsvDocument(columns, rows);
    return { csv, filename: `engagement-${reportType.toLowerCase()}.csv` };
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
