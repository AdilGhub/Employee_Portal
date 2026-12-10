'use client';

import Link from 'next/link';
import {
  FileText,
  KeyRound,
  Laptop,
  LifeBuoy,
  Receipt,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { Card, DataTable, PageHeader, StatCard, StatusBadge } from '../ui';

const ROLE_DASHBOARD_META = {
  SUPER_ADMIN: {
    title: 'Super Admin Executive Dashboard',
    subtitle: 'System-wide governance, lifecycle, escalations, and cross-module administration.',
  },
  HR_ADMIN: {
    title: 'HR Admin Dashboard',
    subtitle: 'Employee onboarding, profile reviews, reporting hierarchy, leave, attendance, and HR tickets.',
  },
  FINANCE_ADMIN: {
    title: 'Finance Admin Dashboard',
    subtitle: 'Payroll runs, payslips, tax rules, expense claims, and Finance tickets.',
  },
  IT_ADMIN: {
    title: 'IT Admin Dashboard',
    subtitle: 'IT support queue, security incidents, IT asset inventory, and IT audit visibility.',
  },
};

export default function AdminDashboardClient({ user, stats = {}, recentAuditLogs = [] }) {
  const meta = ROLE_DASHBOARD_META[user.role] || ROLE_DASHBOARD_META.SUPER_ADMIN;
  const isHrOrSuper = user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN';
  const isFinOrSuper = user.role === 'FINANCE_ADMIN' || user.role === 'SUPER_ADMIN';
  const isItOrSuper = user.role === 'IT_ADMIN' || user.role === 'SUPER_ADMIN';

  return (
    <div>
      <PageHeader
        title={meta.title}
        subtitle={meta.subtitle}
        breadcrumbs={[{ label: 'Admin Portal' }, { label: 'Dashboard' }]}
        actions={
          <StatusBadge variant="teal" dot>
            {user.role}
          </StatusBadge>
        }
      />

      <div className="ds-stat-grid">
        {isHrOrSuper && (
          <>
            <StatCard label="Active Employees" value={stats.activeEmployees ?? 0} meta={`${stats.invitedEmployees ?? 0} invited • ${stats.totalEmployees ?? 0} total`} icon={Users} />
            <StatCard label="Departments" value={stats.departmentsCount ?? 0} meta="Active organization units" icon={KeyRound} accent="teal" />
            <StatCard label="Open HR Tickets" value={stats.openHrTickets ?? 0} meta={`${stats.pendingProfileChanges ?? 0} profile changes pending`} icon={LifeBuoy} />
            <StatCard label="HR Leave Escalations" value={stats.pendingLeaveEscalations ?? 0} meta="Pending HR leave review" icon={ShieldCheck} accent="teal" />
          </>
        )}

        {isFinOrSuper && (
          <>
            <StatCard label="Draft Payroll Runs" value={stats.draftPayrollRuns ?? 0} meta={`${stats.finalizedPayslips ?? 0} payslips generated`} icon={Wallet} accent="teal" />
            <StatCard label="Finance Expense Queue" value={stats.pendingFinanceExpenses ?? 0} meta={`${stats.flaggedExpenses ?? 0} returned for correction`} icon={Receipt} />
            <StatCard label="Open Finance Tickets" value={stats.openFinanceTickets ?? 0} meta="Finance helpdesk queue" icon={LifeBuoy} />
          </>
        )}

        {isItOrSuper && (
          <>
            <StatCard label="Open IT Tickets" value={stats.openItTickets ?? 0} meta={`${stats.highPriorityItTickets ?? 0} high/critical • ${stats.unassignedItTickets ?? 0} unassigned`} icon={LifeBuoy} accent="teal" />
            <StatCard label="IT Assets" value={stats.totalItAssets ?? 0} meta={`${stats.assignedItAssets ?? 0} assigned to employees`} icon={Laptop} />
          </>
        )}

        <StatCard label="Scoped Audit Events" value={recentAuditLogs.length} meta="Latest 10 events" icon={FileText} />
      </div>

      <div className="ds-grid-2" style={{ marginTop: '1.25rem' }}>
        <Card title="Quick Administrative Actions" subtitle="Direct links to your authorized workspaces.">
          <div className="ds-shortcut-grid">
            {isHrOrSuper && (
              <>
                <Link href="/admin/employees" className="ds-shortcut"><div className="ds-shortcut-label">Invite & Manage Employees</div><div className="ds-shortcut-desc">Onboarding & directory</div></Link>
                <Link href="/admin/organization" className="ds-shortcut"><div className="ds-shortcut-label">Manage Organization</div><div className="ds-shortcut-desc">Departments, grades & lifecycle</div></Link>
                <Link href="/admin/leave" className="ds-shortcut"><div className="ds-shortcut-label">Leave & Holidays</div><div className="ds-shortcut-desc">Policies, calendars & rollover</div></Link>
                <Link href="/admin/service-desk/hr" className="ds-shortcut"><div className="ds-shortcut-label">Open HR Tickets</div><div className="ds-shortcut-desc">HR helpdesk queue</div></Link>
              </>
            )}
            {isFinOrSuper && (
              <>
                <Link href="/admin/payroll" className="ds-shortcut"><div className="ds-shortcut-label">Manage Payroll & Tax</div><div className="ds-shortcut-desc">Runs, structures & tax config</div></Link>
                <Link href="/admin/travel-expenses" className="ds-shortcut"><div className="ds-shortcut-label">Review Expense Claims</div><div className="ds-shortcut-desc">Reimbursements & policies</div></Link>
                <Link href="/admin/service-desk/finance" className="ds-shortcut"><div className="ds-shortcut-label">Open Finance Tickets</div><div className="ds-shortcut-desc">Finance helpdesk queue</div></Link>
              </>
            )}
            {isItOrSuper && (
              <>
                <Link href="/admin/service-desk/it" className="ds-shortcut"><div className="ds-shortcut-label">Open IT Queue</div><div className="ds-shortcut-desc">Incidents & support</div></Link>
                <Link href="/admin/service-desk/it/assets" className="ds-shortcut"><div className="ds-shortcut-label">Manage IT Assets</div><div className="ds-shortcut-desc">Inventory & allocations</div></Link>
              </>
            )}
            <Link href="/admin/audit-logs" className="ds-shortcut"><div className="ds-shortcut-label">Audit Logs</div><div className="ds-shortcut-desc">Compliance & security trail</div></Link>
          </div>
        </Card>

        <Card title="Recent Scoped Audit Activity" subtitle="Latest immutable audit events within your role scope.">
          <DataTable
            rows={recentAuditLogs}
            rowKey="id"
            emptyTitle="No audit events yet"
            emptyDescription="Administrative actions will appear here."
            columns={[
              {
                key: 'action',
                label: 'Event',
                render: (row) => (
                  <div>
                    <div style={{ fontWeight: 600 }}>{row.action}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{row.summary}</div>
                  </div>
                ),
              },
              {
                key: 'actor',
                label: 'Actor',
                render: (row) => row.actor ? `${row.actor.name} (${row.actor.employeeId})` : 'System',
              },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}
