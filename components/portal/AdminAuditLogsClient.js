'use client';

import { Breadcrumbs, Card, DataTable, PageHeader, StatusBadge } from '../ui';

export default function AdminAuditLogsClient({ logs = [], role }) {
  const columns = [
    {
      key: 'createdAt',
      label: 'Timestamp',
      render: (row) => new Date(row.createdAt).toLocaleString(),
    },
    {
      key: 'module',
      label: 'Module',
      render: (row) => <StatusBadge status="info" label={row.module} />,
    },
    { key: 'action', label: 'Action' },
    {
      key: 'actorName',
      label: 'Actor',
      render: (row) => (row.actorName ? `${row.actorName} (${row.actorEmployeeId})` : 'System'),
    },
    {
      key: 'targetType',
      label: 'Target',
      render: (row) => (row.targetType ? `${row.targetType}` : '—'),
    },
  ];

  return (
    <div>
      <Breadcrumbs
        items={[
          { label: 'Admin Portal', href: '/admin/dashboard' },
          { label: 'Audit Logs' },
        ]}
      />
      <PageHeader
        title="Audit Logs"
        subtitle={`Role-scoped append-only security and operational audit trail (${role}).`}
        badge={<StatusBadge status="success" label="Live DB Data" />}
      />
      <Card>
        <DataTable
          columns={columns}
          rows={logs}
          searchable
          searchPlaceholder="Search module, action, or actor..."
          searchKeys={['module', 'action', 'actorName', 'actorEmployeeId', 'targetType']}
          pageSize={15}
          emptyTitle="No audit entries"
          emptyDescription="No audit logs are available for your role scope."
        />
      </Card>
    </div>
  );
}
