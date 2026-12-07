'use client';

import { Breadcrumbs, Card, DataTable, PageHeader, StatusBadge } from '../ui';

const ROLE_LABELS = {
  SUPER_ADMIN: 'Super Admin',
  HR_ADMIN: 'HR Admin',
  FINANCE_ADMIN: 'Finance Admin',
  IT_ADMIN: 'IT Admin',
  MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
};

export default function AdminEmployeesClient({ employees = [] }) {
  const columns = [
    { key: 'employeeId', label: 'ID' },
    { key: 'name', label: 'Name' },
    { key: 'email', label: 'Work Email' },
    {
      key: 'role',
      label: 'Role',
      render: (row) => <StatusBadge status="info" label={ROLE_LABELS[row.role] || row.role} />,
    },
    {
      key: 'departmentName',
      label: 'Department',
      render: (row) => row.departmentName || 'Unassigned',
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <StatusBadge status={row.status || 'Active'} />,
    },
  ];

  return (
    <div>
      <Breadcrumbs
        items={[
          { label: 'Admin Portal', href: '/admin/dashboard' },
          { label: 'Employees' },
        ]}
      />
      <PageHeader
        title="Employee Directory & Records"
        subtitle="Live Stage 1 employee accounts from MongoDB (credentials and sensitive tokens omitted)."
        badge={<StatusBadge status="success" label="Live DB Data" />}
      />
      <Card>
        <DataTable
          columns={columns}
          rows={employees}
          searchable
          searchPlaceholder="Search by ID, name, email, or role..."
          searchKeys={['employeeId', 'name', 'email', 'role', 'departmentName', 'status']}
          pageSize={10}
          emptyTitle="No employees found"
          emptyDescription="No employee records matched your search query."
        />
      </Card>
    </div>
  );
}
