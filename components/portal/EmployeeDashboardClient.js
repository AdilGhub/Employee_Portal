'use client';

import Link from 'next/link';
import {
  Award,
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock,
  GraduationCap,
  LifeBuoy,
  Megaphone,
  Network,
  Plane,
  Target,
  Wallet,
} from 'lucide-react';
import { Card, DataTable, EmptyState, PageHeader, StatCard, StatusBadge } from '../ui';

const MODULE_SHORTCUTS = [
  { label: 'Apply Leave', href: '/employee/leave', icon: CalendarDays, desc: 'Balances & requests' },
  { label: 'Attendance', href: '/employee/attendance', icon: Clock, desc: 'Check-in & shifts' },
  { label: 'View Payslips', href: '/employee/payroll', icon: Wallet, desc: 'Payslips & tax sheets' },
  { label: 'Submit Expenses', href: '/employee/travel-expenses', icon: Plane, desc: 'Requisitions & claims' },
  { label: 'Performance', href: '/employee/performance', icon: Target, desc: 'OKRs, KPIs & reviews' },
  { label: 'Learning', href: '/employee/learning', icon: GraduationCap, desc: 'Courses & compliance' },
  { label: 'Engagement', href: '/employee/engagement', icon: Award, desc: 'Recognition & surveys' },
  { label: 'Organization', href: '/employee/organization', icon: Network, desc: 'Directory & org chart' },
  { label: 'Service Desk', href: '/employee/service-desk', icon: LifeBuoy, desc: 'HR, IT & Finance tickets' },
];

export default function EmployeeDashboardClient({
  user,
  todayKey,
  notifications = [],
  leaveBalances = [],
  todayAttendance = null,
  monthStats = { present: 0, late: 0, wfh: 0, absent: 0 },
  upcomingHolidays = [],
  pendingSummary = {},
  learningItems = [],
  announcements = [],
  managerApprovals = null,
}) {
  const isManager = user.role === 'MANAGER';
  const totalAvailableLeave = leaveBalances.reduce((acc, b) => acc + (b.available || 0), 0);
  const totalPendingRequests =
    (pendingSummary.leave || 0) +
    (pendingSummary.regularization || 0) +
    (pendingSummary.travel || 0) +
    (pendingSummary.expense || 0) +
    (pendingSummary.tickets || 0);
  const totalManagerPending = managerApprovals
    ? (managerApprovals.leave || 0) +
      (managerApprovals.regularization || 0) +
      (managerApprovals.travel || 0) +
      (managerApprovals.expense || 0) +
      (managerApprovals.performance || 0)
    : 0;

  return (
    <div>
      <PageHeader
        title={`Welcome, ${user.displayName || user.name}`}
        subtitle={`${user.designation || user.role} • ${user.department} (${user.employeeId}) • ${todayKey}`}
        breadcrumbs={[{ label: 'Employee Portal' }, { label: 'Dashboard' }]}
        actions={
          <StatusBadge variant="success" dot>
            Account {user.status}
          </StatusBadge>
        }
      />

      <div className="ds-stat-grid">
        <StatCard
          label="Today's Attendance"
          value={todayAttendance?.status || 'Not Checked In'}
          meta={todayAttendance?.shiftName ? `Shift: ${todayAttendance.shiftName}` : 'Go to Attendance to check in'}
          icon={Clock}
          accent="teal"
        />
        <StatCard
          label="Available Leave"
          value={`${totalAvailableLeave} d`}
          meta={`${leaveBalances.length} active leave types`}
          icon={CalendarDays}
        />
        <StatCard
          label="Pending My Actions"
          value={totalPendingRequests}
          meta={`${pendingSummary.tickets || 0} tickets awaiting response`}
          icon={Bell}
        />
        <StatCard
          label={isManager ? 'Team Approvals' : 'This Month Present'}
          value={isManager ? totalManagerPending : `${monthStats.present} d`}
          meta={
            isManager
              ? `${managerApprovals?.leave || 0} leave • ${managerApprovals?.regularization || 0} reg`
              : `${monthStats.wfh} WFH • ${monthStats.late} Late • ${monthStats.absent} Absent`
          }
          icon={CheckCircle2}
          accent="teal"
        />
      </div>

      {isManager && managerApprovals && (
        <Card
          title="Manager Team Approvals"
          subtitle="Pending items across your authorized direct reports."
          actions={<StatusBadge variant="info">Manager Queue</StatusBadge>}
          className="mb-4"
        >
          <div className="ds-shortcut-grid">
            <Link href="/employee/leave" className="ds-shortcut">
              <div className="ds-shortcut-label">Leave Requests: {managerApprovals.leave}</div>
              <div className="ds-shortcut-desc">Review team leave</div>
            </Link>
            <Link href="/employee/attendance/regularization" className="ds-shortcut">
              <div className="ds-shortcut-label">Regularizations: {managerApprovals.regularization}</div>
              <div className="ds-shortcut-desc">Review attendance</div>
            </Link>
            <Link href="/employee/travel-expenses" className="ds-shortcut">
              <div className="ds-shortcut-label">Travel & Expenses: {managerApprovals.travel + managerApprovals.expense}</div>
              <div className="ds-shortcut-desc">First-level approvals</div>
            </Link>
            <Link href="/employee/team-performance" className="ds-shortcut">
              <div className="ds-shortcut-label">Performance Reviews: {managerApprovals.performance}</div>
              <div className="ds-shortcut-desc">Team evaluations</div>
            </Link>
          </div>
        </Card>
      )}

      <div className="ds-grid-2" style={{ marginTop: '1.25rem' }}>
        <Card
          title="Leave Balances"
          subtitle="Current year balances from Leave Management."
          actions={<Link href="/employee/leave" style={{ fontSize: '0.78rem', fontWeight: 600 }}>Open Leave →</Link>}
        >
          {leaveBalances.length === 0 ? (
            <EmptyState icon={CalendarDays} title="No leave balances initialized" description="HR will initialize your annual leave policies." />
          ) : (
            <div className="detail-list">
              {leaveBalances.map((b) => (
                <div key={b.id} className="detail-row">
                  <span>{b.name}</span>
                  <span><strong>{b.available}</strong> avail ({b.used} used, {b.pending} pending)</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          title="Upcoming Holidays & Learning"
          subtitle="Company holiday calendar & assigned compliance training."
        >
          {upcomingHolidays.length === 0 && learningItems.length === 0 ? (
            <EmptyState icon={GraduationCap} title="All caught up" description="No upcoming holidays or overdue training." />
          ) : (
            <div className="detail-list">
              {upcomingHolidays.map((h) => (
                <div key={h.id} className="detail-row">
                  <span>{h.name}{h.isOptional ? ' (Optional)' : ''}</span>
                  <span>{h.dateKey}</span>
                </div>
              ))}
              {learningItems.map((c) => (
                <div key={c.id} className="detail-row">
                  <span>{c.title}{c.isMandatory ? ' • Compliance' : ''}</span>
                  <StatusBadge variant={c.status === 'OVERDUE' ? 'danger' : 'info'}>{c.status}</StatusBadge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="ds-grid-2" style={{ marginTop: '1.25rem' }}>
        <Card
          title="Recent Notifications"
          subtitle="Live updates across your HRMS modules."
          actions={<StatusBadge variant="success">Live DB</StatusBadge>}
        >
          <DataTable
            rows={notifications}
            rowKey="id"
            emptyTitle="No notifications yet"
            emptyDescription="Account, leave, attendance, payroll, and ticket notifications appear here."
            columns={[
              {
                key: 'title',
                label: 'Notification',
                render: (row) => (
                  <div>
                    <div style={{ fontWeight: 600 }}>{row.title}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{row.message}</div>
                  </div>
                ),
              },
              {
                key: 'isRead',
                label: 'State',
                render: (row) => (
                  <StatusBadge variant={row.isRead ? 'neutral' : 'info'}>
                    {row.isRead ? 'Read' : 'Unread'}
                  </StatusBadge>
                ),
              },
            ]}
          />
        </Card>

        <Card
          title="Company Announcements & Quick Shortcuts"
          subtitle="Published Engagement announcements & module links."
          actions={<Megaphone size={16} />}
        >
          {announcements.length > 0 && (
            <div className="detail-list" style={{ marginBottom: '1rem' }}>
              {announcements.map((a) => (
                <div key={a.id} className="detail-row">
                  <span>{a.title}</span>
                  <StatusBadge variant="teal">{a.category}</StatusBadge>
                </div>
              ))}
            </div>
          )}
          <div className="ds-shortcut-grid">
            {MODULE_SHORTCUTS.map((mod) => {
              const Icon = mod.icon;
              return (
                <Link key={mod.href} href={mod.href} className="ds-shortcut">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <Icon size={15} style={{ color: 'var(--brand-primary)' }} aria-hidden="true" />
                    <span className="ds-shortcut-label">{mod.label}</span>
                  </div>
                  <div className="ds-shortcut-desc">{mod.desc}</div>
                </Link>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
