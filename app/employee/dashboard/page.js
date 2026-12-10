import { redirect } from 'next/navigation';
import { prisma } from '../../../lib/prisma';
import { getServerSessionUser } from '../../../lib/session';
import { getCompanyTodayKey } from '../../../lib/leaveDates';
import EmployeeDashboardClient from '../../../components/portal/EmployeeDashboardClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeDashboardPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (user.role === 'DEMO_VIEWER') redirect('/demo');

  const todayKey = getCompanyTodayKey();
  const currentYear = Number(todayKey.slice(0, 4)) || new Date().getFullYear();
  const monthPrefix = todayKey.slice(0, 7);
  const isManager = user.role === 'MANAGER';

  const [
    notifications,
    leaveBalances,
    todayAttendance,
    monthAttendance,
    upcomingHolidays,
    pendingLeaves,
    pendingRegularizations,
    pendingTravel,
    pendingExpenses,
    actionTickets,
    pendingEnrollments,
    announcements,
    teamPendingLeaves,
    teamPendingRegs,
    teamPendingTravel,
    teamPendingExpenses,
    teamPendingReviews,
  ] = await Promise.all([
    prisma.notification.findMany({
      where: { employeeId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
    prisma.leaveBalance.findMany({
      where: { employeeId: user.id, year: currentYear },
      include: { leaveType: { select: { name: true, code: true, isPaid: true } } },
      take: 10,
    }),
    prisma.attendanceRecord.findFirst({
      where: { employeeId: user.id, attendanceDateKey: todayKey },
      select: {
        id: true,
        status: true,
        checkInAt: true,
        checkOutAt: true,
        shift: { select: { name: true } },
      },
    }),
    prisma.attendanceRecord.findMany({
      where: { employeeId: user.id, attendanceDateKey: { startsWith: monthPrefix } },
      select: { status: true, isLate: true },
    }),
    prisma.holiday.findMany({
      where: { dateKey: { gte: todayKey }, year: currentYear },
      orderBy: { dateKey: 'asc' },
      take: 5,
      select: { id: true, name: true, dateKey: true, location: true, isOptional: true },
    }),
    prisma.leaveRequest.count({
      where: { employeeId: user.id, status: { in: ['PENDING_MANAGER', 'PENDING_HR'] } },
    }),
    prisma.attendanceRegularization.count({
      where: { employeeId: user.id, status: { in: ['PENDING_MANAGER', 'PENDING_HR'] } },
    }),
    prisma.travelRequisition.count({
      where: { employeeId: user.id, status: { in: ['SUBMITTED', 'MANAGER_APPROVED', 'FINANCE_REVIEW'] } },
    }),
    prisma.expenseClaim.count({
      where: { employeeId: user.id, status: { in: ['SUBMITTED', 'MANAGER_APPROVED', 'FINANCE_REVIEW'] } },
    }),
    prisma.serviceTicket.count({
      where: { requesterId: user.id, status: 'WAITING_FOR_EMPLOYEE', isDemo: false },
    }),
    prisma.courseEnrollment.findMany({
      where: { employeeId: user.id, status: { in: ['ENROLLED', 'IN_PROGRESS', 'OVERDUE'] } },
      include: { course: { select: { title: true, isMandatory: true } } },
      take: 5,
    }),
    prisma.engagementAnnouncement.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
      take: 4,
      select: { id: true, title: true, category: true, createdAt: true },
    }),
    isManager
      ? prisma.leaveRequest.count({ where: { assignedManagerId: user.id, status: 'PENDING_MANAGER' } })
      : Promise.resolve(0),
    isManager
      ? prisma.attendanceRegularization.count({ where: { assignedManagerId: user.id, status: 'PENDING_MANAGER' } })
      : Promise.resolve(0),
    isManager
      ? prisma.travelRequisition.count({ where: { assignedManagerId: user.id, status: 'SUBMITTED' } })
      : Promise.resolve(0),
    isManager
      ? prisma.expenseClaim.count({ where: { assignedManagerId: user.id, status: 'SUBMITTED' } })
      : Promise.resolve(0),
    isManager
      ? prisma.performanceReview.count({
          where: { reviewerId: user.id, status: { in: ['SELF_ASSESSMENT_SUBMITTED', 'MANAGER_EVALUATION_DRAFT'] } },
        })
      : Promise.resolve(0),
  ]);

  const monthStats = { present: 0, late: 0, wfh: 0, absent: 0 };
  for (const rec of monthAttendance) {
    if (rec.status === 'PRESENT' || rec.status === 'HALF_DAY') monthStats.present += 1;
    if (rec.status === 'WFH') monthStats.wfh += 1;
    if (rec.status === 'ABSENT') monthStats.absent += 1;
    if (rec.isLate) monthStats.late += 1;
  }

  return (
    <EmployeeDashboardClient
      user={user}
      todayKey={todayKey}
      notifications={notifications.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() }))}
      leaveBalances={leaveBalances.map((b) => ({
        id: b.id,
        name: b.leaveType?.name || 'Leave',
        code: b.leaveType?.code || '',
        available: Math.max(0, (b.allocatedDays || 0) + (b.carriedForwardDays || 0) + (b.adjustedDays || 0) - (b.usedDays || 0) - (b.pendingDays || 0)),
        used: b.usedDays || 0,
        pending: b.pendingDays || 0,
      }))}
      todayAttendance={
        todayAttendance
          ? {
              id: todayAttendance.id,
              status: todayAttendance.status,
              shiftName: todayAttendance.shift?.name || null,
              checkInAt: todayAttendance.checkInAt ? todayAttendance.checkInAt.toISOString() : null,
              checkOutAt: todayAttendance.checkOutAt ? todayAttendance.checkOutAt.toISOString() : null,
            }
          : null
      }
      monthStats={monthStats}
      upcomingHolidays={upcomingHolidays}
      pendingSummary={{
        leave: pendingLeaves,
        regularization: pendingRegularizations,
        travel: pendingTravel,
        expense: pendingExpenses,
        tickets: actionTickets,
      }}
      learningItems={pendingEnrollments.map((e) => ({
        id: e.id,
        title: e.course?.title || 'Assigned Course',
        status: e.status,
        isMandatory: Boolean(e.course?.isMandatory),
        dueDateKey: e.dueDateKey || null,
      }))}
      announcements={announcements.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() }))}
      managerApprovals={
        isManager
          ? {
              leave: teamPendingLeaves,
              regularization: teamPendingRegs,
              travel: teamPendingTravel,
              expense: teamPendingExpenses,
              performance: teamPendingReviews,
            }
          : null
      }
    />
  );
}
