'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Mail, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import {
  Breadcrumbs,
  Button,
  Card,
  DataTable,
  FormInput,
  FormSelect,
  Modal,
  PageHeader,
  StatusBadge,
} from '../ui';

const ROLE_LABELS = {
  SUPER_ADMIN: 'Super Admin',
  HR_ADMIN: 'HR Admin',
  FINANCE_ADMIN: 'Finance Admin',
  IT_ADMIN: 'IT Admin',
  MANAGER: 'Manager',
  EMPLOYEE: 'Employee',
};

const DEFAULT_DEPARTMENT_NAMES = [
  'Engineering',
  'Human Resources',
  'Finance',
  'Operations',
  'IT',
  'Sales',
];

const INITIAL_FORM = {
  employeeId: '',
  name: '',
  gender: 'Male',
  email: '',
  phone: '',
  department: '',
  departmentId: '',
  designation: '',
  employmentType: 'Full-Time',
  address: '',
  role: 'EMPLOYEE',
};

export default function AdminEmployeesClient({
  employees: initialEmployees = [],
  departments = [],
  actorRole = 'HR_ADMIN',
}) {
  const router = useRouter();
  const [employees, setEmployees] = useState(initialEmployees);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resendingId, setResendingId] = useState('');
  const [form, setForm] = useState(INITIAL_FORM);

  const departmentOptions = (() => {
    const seen = new Set();
    const list = [];
    for (const d of departments) {
      if (d?.name && !seen.has(d.name.toLowerCase())) {
        seen.add(d.name.toLowerCase());
        list.push({ value: d.name, label: d.code ? `${d.name} (${d.code})` : d.name, id: d.id });
      }
    }
    for (const name of DEFAULT_DEPARTMENT_NAMES) {
      if (!seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        list.push({ value: name, label: name, id: '' });
      }
    }
    return list;
  })();

  const assignableRoles =
    actorRole === 'SUPER_ADMIN'
      ? ['EMPLOYEE', 'MANAGER', 'HR_ADMIN', 'FINANCE_ADMIN', 'IT_ADMIN']
      : ['EMPLOYEE', 'MANAGER'];

  async function refreshEmployees() {
    try {
      const res = await fetch('/api/admin/employees', { cache: 'no-store' });
      const data = await res.json();
      if (res.ok && Array.isArray(data.employees)) {
        setEmployees(
          data.employees.map((emp) => ({
            id: emp.id,
            employeeId: emp.employeeId,
            name: emp.name,
            email: emp.email,
            role: emp.role,
            status: emp.status,
            departmentName: emp.departmentRef?.name || emp.department || 'Unassigned',
          }))
        );
      }
    } catch {
      // ignore refresh error
    }
    router.refresh();
  }

  async function handleInviteSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to invite employee.');
      }
      if (data.emailSent) {
        toast.success(data.message || 'Employee created and invitation email sent.');
      } else {
        toast.warning(data.message || 'Employee created, but invitation email was not sent.');
      }
      setInviteOpen(false);
      setForm(INITIAL_FORM);
      await refreshEmployees();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendInvite(row) {
    setResendingId(row.id);
    try {
      const res = await fetch(`/api/admin/employees/${row.id}/resend-invite`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to resend invitation.');
      }
      toast.success(data.message || `Invitation email resent to ${row.email}.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setResendingId('');
    }
  }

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
    {
      key: 'actions',
      label: 'Actions',
      render: (row) =>
        row.status === 'Invited' ? (
          <Button
            variant="secondary"
            size="sm"
            loading={resendingId === row.id}
            onClick={() => handleResendInvite(row)}
          >
            <Mail size={14} /> Resend Invite
          </Button>
        ) : null,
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
        subtitle="Live employee accounts from MongoDB. Add new employees and send activation invites via email."
        badge={<StatusBadge status="success" label="Live DB Data" />}
        actions={
          <Button variant="primary" onClick={() => setInviteOpen(true)}>
            <UserPlus size={16} /> Add &amp; Invite Employee
          </Button>
        }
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

      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Add & Invite New Employee">
        <form onSubmit={handleInviteSubmit} style={{ display: 'grid', gap: '0.75rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
            <FormInput
              label="Employee ID"
              required
              value={form.employeeId}
              onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
              placeholder="EMP-102"
            />
            <FormInput
              label="Full Name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Priya Sharma"
            />
            <FormSelect
              label="Gender"
              required
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
              options={[
                { value: 'Male', label: 'Male' },
                { value: 'Female', label: 'Female' },
                { value: 'Other', label: 'Other' },
                { value: 'Prefer not to say', label: 'Prefer not to say' },
              ]}
            />
            <FormInput
              label="Work Email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="name@company.com"
            />
            <FormInput
              label="Mobile (10 digits)"
              required
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="9876543210"
            />
            <FormSelect
              label="Department"
              required
              value={form.department}
              onChange={(e) => {
                const selectedName = e.target.value;
                const matched = departmentOptions.find((d) => d.value === selectedName);
                setForm({
                  ...form,
                  department: selectedName,
                  departmentId: matched?.id || '',
                });
              }}
              options={[
                { value: '', label: 'Select Department' },
                ...departmentOptions.map((d) => ({ value: d.value, label: d.label })),
              ]}
            />
            <FormInput
              label="Designation"
              value={form.designation}
              onChange={(e) => setForm({ ...form, designation: e.target.value })}
              placeholder="Software Engineer"
            />
            <FormSelect
              label="Employment Type"
              value={form.employmentType}
              onChange={(e) => setForm({ ...form, employmentType: e.target.value })}
              options={[
                { value: 'Full-Time', label: 'Full-Time' },
                { value: 'Part-Time', label: 'Part-Time' },
                { value: 'Contract', label: 'Contract' },
                { value: 'Intern', label: 'Intern' },
              ]}
            />
            <FormSelect
              label="Role"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              options={assignableRoles.map((r) => ({ value: r, label: ROLE_LABELS[r] || r }))}
            />
          </div>
          <FormInput
            label="Address"
            required
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="City, State"
          />
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', marginTop: '0.25rem' }}>
            <Button type="button" variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              <Mail size={15} /> Create &amp; Send Invite
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
