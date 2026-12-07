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
  Network,
  Plane,
  Target,
  Wallet,
} from 'lucide-react';
import { Card, DataTable, EmptyState, PageHeader, StatCard, StatusBadge } from '../ui';

const MODULE_SHORTCUTS = [
  { label: 'Leave Management', href: '/employee/leave', icon: CalendarDays, desc: 'Balances & requests' },
  { label: 'Attendance', href: '/employee/attendance', icon: Clock, desc: 'Check-in & shifts' },
  { label: 'Payroll', href: '/employee/payroll', icon: Wallet, desc: 'Payslips & tax sheets' },
  { label: 'Travel & Expenses', href: '/employee/travel-expenses', icon: Plane, desc: 'Requisitions & claims' },
  { label: 'Performance', href: '/employee/performance', icon: Target, desc: 'OKRs, KPIs & reviews' },
  { label: 'Learning', href: '/employee/learning', icon: GraduationCap, desc: 'Courses & compliance' },
  { label: 'Engagement', href: '/employee/engagement', icon: Award, desc: 'Recognition & surveys' },
  { label: 'Organization', href: '/employee/organization', icon: Network, desc: 'Directory & org chart' },
  { label: 'Service Desk', href: '/employee/service-desk', icon: LifeBuoy, desc: 'HR, IT & Finance tickets' },
];

export default function EmployeeDashboardClient({ user, notifications = [] }) {
  const isManager = user.role === 'MANAGER';

  return (
    <div>
      <PageHeader
        title={`Welcome, ${user.name}`}
        subtitle={`${user.designation || user.role} • ${user.department} (${user.employeeId})`}
        breadcrumbs={[{ label: 'Employee Portal' }, { label: 'Dashboard' }]}
        actions={
          <StatusBadge variant="success" dot>
            Account {user.status}
          </StatusBadge>
        }
      />

      <div className="ds-stat-grid">
        <StatCard
          label="Account Status"
          value={user.status}
          meta={`Role: ${user.role} (Live DB)`}
          icon={CheckCircle2}
          accent="teal"
        />
        <StatCard
          label="Unread Notifications"
          value={notifications.filter((n) => !n.isRead).length}
          meta={`${notifications.length} total (Live DB)`}
          icon={Bell}
        />
        <StatCard
          label="Leave Balance"
          value="—"
          meta="Layout preview (Stage 3)"
          icon={CalendarDays}
        />
        <StatCard
          label={isManager ? 'Team Approvals' : 'Attendance Today'}
          value="—"
          meta={isManager ? 'Layout preview (Stage 3–6)' : 'Layout preview (Stage 4)'}
          icon={Clock}
          accent="teal"
        />
      </div>

      {isManager && (
        <Card
          title="Manager Approval Queue"
          subtitle="Layout preview — live approval items will populate as Leave, Attendance, and Expense modules are implemented."
          actions={<StatusBadge variant="info">Manager View</StatusBadge>}
          className="mb-4"
        >
          <div style={{ marginBottom: '0.25rem' }}>
            <EmptyState
              icon={CheckCircle2}
              title="No pending team approvals"
              description="Pending Leave, Regularization, Travel, and Expense requests from your direct reports will appear here."
            />
          </div>
        </Card>
      )}

      <div className="ds-grid-2" style={{ marginTop: isManager ? '1.25rem' : 0 }}>
        <Card
          title="Recent Notifications"
          subtitle="Live records from your MongoDB Notification collection."
          actions={<StatusBadge variant="success">Live DB</StatusBadge>}
        >
          <DataTable
            rows={notifications}
            columns={[
              { key: 'title', label: 'Title' },
              { key: 'message', label: 'Message' },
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
            pageSize={5}
            emptyTitle="No notifications"
            emptyDescription="You are all caught up."
          />
        </Card>

        <Card
          title="Upcoming Holidays & Attendance Overview"
          subtitle="Layout preview — populated in Stage 3 (Leave) and Stage 4 (Attendance)."
          actions={<StatusBadge variant="warning">Preview</StatusBadge>}
        >
          <div className="detail-list">
            <div className="detail-row">
              <span>Holiday Calendar</span>
              <span>Configured in Stage 3</span>
            </div>
            <div className="detail-row">
              <span>Shift Schedule</span>
              <span>Configured in Stage 4</span>
            </div>
            <div className="detail-row">
              <span>Department</span>
              <span>{user.department}</span>
            </div>
            <div className="detail-row">
              <span>Employment Type</span>
              <span>{user.employmentType || 'Full-Time'}</span>
            </div>
          </div>
        </Card>
      </div>

      <Card title="Portal Modules" subtitle="Quick shortcuts to all nine approved HRMS modules.">
        <div className="shortcut-grid">
          {MODULE_SHORTCUTS.map((mod) => {
            const Icon = mod.icon;
            return (
              <Link key={mod.href} href={mod.href} className="shortcut-card">
                <div className="shortcut-icon" aria-hidden="true">
                  <Icon size={17} />
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{mod.label}</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{mod.desc}</div>
                </div>
              </Link>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
