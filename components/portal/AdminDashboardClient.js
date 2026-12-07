'use client';

import Link from 'next/link';
import {
  FileText,
  KeyRound,
  LifeBuoy,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { Card, DataTable, PageHeader, StatCard, StatusBadge } from '../ui';

const ROLE_DASHBOARD_META = {
  SUPER_ADMIN: {
    title: 'Super Admin Dashboard',
    subtitle: 'System-wide governance, user access, and cross-module administration.',
  },
  HR_ADMIN: {
    title: 'HR Admin Dashboard',
    subtitle: 'Employee onboarding, reporting hierarchy, leave, attendance, learning, and HR tickets.',
  },
  FINANCE_ADMIN: {
    title: 'Finance Admin Dashboard',
    subtitle: 'Payroll processing, configurable tax rules, expense claims, and Finance tickets.',
  },
  IT_ADMIN: {
    title: 'IT Admin Dashboard',
    subtitle: 'IT support ticket queue, system health, and IT audit visibility.',
  },
};

export default function AdminDashboardClient({ user, stats, recentAuditLogs = [] }) {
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
            <StatCard
              label="Total Employees"
              value={stats.totalEmployees}
              meta="Live DB count"
              icon={Users}
            />
            <StatCard
              label="Active Accounts"
              value={stats.activeEmployees}
              meta={`${stats.invitedEmployees} invited (Live DB)`}
              icon={ShieldCheck}
              accent="teal"
            />
            <StatCard
              label="Departments"
              value={stats.departmentsCount}
              meta="Live DB count"
              icon={KeyRound}
            />
          </>
        )}

        {isFinOrSuper && (
          <StatCard
            label="Payroll & Tax"
            value="Stage 5"
            meta="Finance workspace preview"
            icon={Wallet}
            accent="teal"
          />
        )}

        {isItOrSuper && !isHrOrSuper && (
          <StatCard
            label="IT Support Queue"
            value="Stage 11"
            meta="Ticket administration preview"
            icon={LifeBuoy}
            accent="teal"
          />
        )}

        <StatCard
          label="Scoped Audit Events"
          value={recentAuditLogs.length}
          meta="Latest 10 events (Live DB)"
          icon={FileText}
        />
      </div>

      <div className="ds-grid-2">
        <Card
          title="Recent Audit Activity"
          subtitle="Role-scoped append-only security and administrative log."
          actions={
            <Link href="/admin/audit-logs" className="btn btn-secondary btn-sm">
              View All
            </Link>
          }
        >
          <DataTable
            rows={recentAuditLogs}
            columns={[
              { key: 'action', label: 'Action' },
              { key: 'module', label: 'Module' },
              {
                key: 'actor',
                label: 'Actor',
                render: (row) => row.actor?.name || 'System',
              },
            ]}
            pageSize={5}
            emptyTitle="No audit events"
            emptyDescription="Administrative and authentication actions will appear here."
          />
        </Card>

        <Card
          title="Authorized Admin Shortcuts"
          subtitle="Operations permitted for your current role."
        >
          <div className="detail-list">
            {isHrOrSuper && (
              <>
                <div className="detail-row">
                  <span>Employee Provisioning & Invites</span>
                  <Link href="/admin/employees" className="btn btn-secondary btn-sm">
                    Open
                  </Link>
                </div>
                <div className="detail-row">
                  <span>Role & Access Control</span>
                  <Link href="/admin/roles" className="btn btn-secondary btn-sm">
                    Open
                  </Link>
                </div>
                <div className="detail-row">
                  <span>Departments & Hierarchy</span>
                  <Link href="/admin/organization" className="btn btn-secondary btn-sm">
                    Open
                  </Link>
                </div>
              </>
            )}
            {isFinOrSuper && (
              <div className="detail-row">
                <span>Payroll & Tax Configuration</span>
                <Link href="/admin/payroll" className="btn btn-secondary btn-sm">
                  Open
                </Link>
              </div>
            )}
            <div className="detail-row">
              <span>Ticket Administration</span>
              <Link href="/admin/tickets" className="btn btn-secondary btn-sm">
                Open
              </Link>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
