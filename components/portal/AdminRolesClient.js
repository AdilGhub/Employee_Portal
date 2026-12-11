'use client';

import { useCallback, useEffect, useState } from 'react';
import { KeyRound, Lock, RefreshCw, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import {
  Breadcrumbs,
  Button,
  Card,
  FormInput,
  FormSelect,
  PageHeader,
  StatusBadge,
} from '../ui';

const ROLE_LABELS = {
  EMPLOYEE: 'Employee',
  MANAGER: 'Manager',
  HR_ADMIN: 'HR Admin',
  FINANCE_ADMIN: 'Finance Admin',
  IT_ADMIN: 'IT Admin',
  SUPER_ADMIN: 'Super Admin',
  DEMO_VIEWER: 'Demo Viewer',
};

const ROLE_BADGE_VARIANT = {
  SUPER_ADMIN: 'danger',
  HR_ADMIN: 'info',
  FINANCE_ADMIN: 'warning',
  IT_ADMIN: 'info',
  MANAGER: 'success',
  EMPLOYEE: 'neutral',
  DEMO_VIEWER: 'neutral',
};

const MODULE_COLUMNS = [
  { key: 'leave', label: 'Leave' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'payroll', label: 'Payroll' },
  { key: 'travelExpenses', label: 'Travel & Expenses' },
  { key: 'performance', label: 'Performance' },
  { key: 'learning', label: 'Learning' },
  { key: 'engagement', label: 'Engagement' },
  { key: 'organization', label: 'Organization' },
  { key: 'serviceDesk', label: 'Service Desk' },
  { key: 'auditLogs', label: 'Audit Logs' },
];

export default function AdminRolesClient({ actorRole = 'HR_ADMIN' }) {
  const [activeTab, setActiveTab] = useState('matrix');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [roleMatrix, setRoleMatrix] = useState([]);
  const [users, setUsers] = useState([]);
  const [audits, setAudits] = useState([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [pendingRoles, setPendingRoles] = useState({});
  const [savingUserId, setSavingUserId] = useState('');
  const [revokingUserId, setRevokingUserId] = useState('');

  const loadData = useCallback(async (qVal = '', roleVal = '') => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (qVal.trim()) params.set('q', qVal.trim());
      if (roleVal) params.set('role', roleVal);
      const res = await fetch(`/api/admin/roles?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load roles & access control data.');
      setRoleMatrix(data.roleMatrix || []);
      setUsers(data.users || []);
      setAudits(data.recentRoleAudits || []);
      const nextPending = {};
      for (const u of data.users || []) {
        nextPending[u.id] = u.role;
      }
      setPendingRoles(nextPending);
    } catch (err) {
      setError(err.message || 'Unable to load roles data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData('', '');
  }, [loadData]);

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    loadData(search, roleFilter);
  };

  const handleRoleUpdate = async (userRow) => {
    const nextRole = pendingRoles[userRow.id];
    if (!nextRole || nextRole === userRow.role) {
      toast.info('Select a different role before saving.');
      return;
    }
    setSavingUserId(userRow.id);
    try {
      const res = await fetch(`/api/admin/employees/${userRow.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update role.');
      toast.success(`Updated ${userRow.name}'s role to ${ROLE_LABELS[nextRole] || nextRole} and revoked active sessions.`);
      await loadData(search, roleFilter);
    } catch (err) {
      toast.error(err.message || 'Role update failed.');
    } finally {
      setSavingUserId('');
    }
  };

  const handleRevokeSessions = async (userRow) => {
    setRevokingUserId(userRow.id);
    try {
      const res = await fetch('/api/admin/roles/revoke-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employeeId: userRow.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to revoke sessions.');
      toast.success(data.message || `Revoked active sessions for ${userRow.name}.`);
      await loadData(search, roleFilter);
    } catch (err) {
      toast.error(err.message || 'Session revocation failed.');
    } finally {
      setRevokingUserId('');
    }
  };

  return (
    <div style={{ display: 'grid', gap: '1.25rem' }}>
      <Breadcrumbs
        items={[
          { label: 'Admin Portal', href: '/admin/dashboard' },
          { label: 'Roles & Access Control' },
        ]}
      />

      <PageHeader
        title="Roles & Access Control"
        subtitle="Manage role assignments, inspect module-level RBAC boundaries across all 7 roles, and revoke active sessions."
        actions={
          <Button variant="secondary" onClick={() => loadData(search, roleFilter)} disabled={loading}>
            <RefreshCw size={15} /> Refresh
          </Button>
        }
      />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.65rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.75rem 1rem',
          borderRadius: '0.75rem',
          border: '1px solid var(--border-subtle, #e2e8f0)',
          background: 'var(--surface-card, #ffffff)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <Button
            variant={activeTab === 'matrix' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('matrix')}
          >
            <ShieldCheck size={15} /> 7-Role Permission Matrix
          </Button>
          <Button
            variant={activeTab === 'assignments' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('assignments')}
          >
            <Users size={15} /> User Role Assignments ({users.length})
          </Button>
          <Button
            variant={activeTab === 'audits' ? 'primary' : 'secondary'}
            onClick={() => setActiveTab('audits')}
          >
            <KeyRound size={15} /> Access Audit Log ({audits.length})
          </Button>
        </div>
        <div style={{ fontSize: '0.82rem', color: 'var(--text-muted, #64748b)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <Lock size={14} />
          {actorRole === 'SUPER_ADMIN'
            ? 'SUPER_ADMIN: Full role assignment & session revocation authority.'
            : 'HR_ADMIN: Can assign EMPLOYEE/MANAGER roles; ADMIN_PORTAL_ROLES & payroll remain protected.'}
        </div>
      </div>

      {error && (
        <Card title="Error loading access control data">
          <p style={{ color: '#b91c1c', margin: 0 }}>{error}</p>
        </Card>
      )}

      {loading ? (
        <Card title="Loading Roles & Access Control...">
          <p style={{ color: 'var(--text-muted, #64748b)', margin: 0 }}>Fetching live role counts, assignments, and audit history...</p>
        </Card>
      ) : (
        <>
          {activeTab === 'matrix' && (
            <div style={{ display: 'grid', gap: '1rem' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                {roleMatrix.map((item) => (
                  <Card key={item.role}>
                    <div style={{ display: 'grid', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                        <StatusBadge variant={ROLE_BADGE_VARIANT[item.role] || 'neutral'}>
                          {ROLE_LABELS[item.role] || item.role}
                        </StatusBadge>
                        <strong style={{ fontSize: '1.1rem' }}>{item.userCount} users</strong>
                      </div>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted, #475569)', margin: 0, lineHeight: 1.45 }}>
                        {item.description}
                      </p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.25rem' }}>
                        {item.capabilities.canAccessAdminPortal && (
                          <StatusBadge variant="info">Admin Portal</StatusBadge>
                        )}
                        {item.capabilities.canAccessEmployeePortal && (
                          <StatusBadge variant="success">Employee Portal</StatusBadge>
                        )}
                        {item.capabilities.canAccessDemoPortal && (
                          <StatusBadge variant="warning">Isolated /demo</StatusBadge>
                        )}
                        {item.capabilities.canAccessPayrollAdmin && (
                          <StatusBadge variant="danger">Payroll Admin</StatusBadge>
                        )}
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              <Card
                title="Module & Action Permission Matrix"
                subtitle="Server-enforced boundaries across all 7 roles. UI visibility never replaces API authorization."
              >
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle, #e2e8f0)', textAlign: 'left' }}>
                        <th style={{ padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>Role</th>
                        {MODULE_COLUMNS.map((col) => (
                          <th key={col.key} style={{ padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {roleMatrix.map((item) => (
                        <tr key={item.role} style={{ borderBottom: '1px solid var(--border-subtle, #e2e8f0)' }}>
                          <td style={{ padding: '0.65rem 0.75rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {ROLE_LABELS[item.role] || item.role}
                          </td>
                          {MODULE_COLUMNS.map((col) => {
                            const val = item.moduleAccess?.[col.key] || '—';
                            const blocked = val.startsWith('NO ACCESS') || val === 'No access';
                            return (
                              <td
                                key={col.key}
                                style={{
                                  padding: '0.65rem 0.75rem',
                                  color: blocked ? '#b91c1c' : 'inherit',
                                  fontWeight: blocked ? 600 : 400,
                                }}
                              >
                                {val}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {activeTab === 'assignments' && (
            <Card
              title="Employee & Administrator Role Assignments"
              subtitle="Updating a role or revoking sessions increments tokenVersion and immediately invalidates active sessions."
            >
              <form
                onSubmit={handleFilterSubmit}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                  gap: '0.75rem',
                  marginBottom: '1rem',
                  alignItems: 'end',
                }}
              >
                <FormInput
                  label="Search employee"
                  placeholder="Name, ID, email, department..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <FormSelect
                  label="Filter by role"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  options={[
                    { value: '', label: 'All 7 Roles' },
                    ...Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label })),
                  ]}
                />
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <Button type="submit" variant="primary">Apply Filter</Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setSearch('');
                      setRoleFilter('');
                      loadData('', '');
                    }}
                  >
                    Reset
                  </Button>
                </div>
              </form>

              {users.length === 0 ? (
                <p style={{ color: 'var(--text-muted, #64748b)', margin: 0 }}>
                  No accounts match the selected filter.
                </p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle, #e2e8f0)', textAlign: 'left' }}>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Employee</th>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Department</th>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Status</th>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Current Role</th>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Active Sessions</th>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Assign Role</th>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => {
                        const canEdit = u.assignableRoles.length > 0;
                        return (
                          <tr key={u.id} style={{ borderBottom: '1px solid var(--border-subtle, #e2e8f0)' }}>
                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              <div style={{ fontWeight: 600 }}>{u.name}</div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #64748b)' }}>
                                {u.employeeId} • {u.email}
                              </div>
                            </td>
                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              {u.department || '—'}
                              {u.designation ? ` • ${u.designation}` : ''}
                            </td>
                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              <StatusBadge variant={u.status === 'Active' ? 'success' : 'warning'}>
                                {u.status}
                              </StatusBadge>
                            </td>
                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              <StatusBadge variant={ROLE_BADGE_VARIANT[u.role] || 'neutral'}>
                                {ROLE_LABELS[u.role] || u.role}
                              </StatusBadge>
                            </td>
                            <td style={{ padding: '0.65rem 0.75rem' }}>{u.activeSessionCount}</td>
                            <td style={{ padding: '0.65rem 0.75rem', minWidth: '170px' }}>
                              {canEdit ? (
                                <select
                                  aria-label={`Select role for ${u.name}`}
                                  value={pendingRoles[u.id] || u.role}
                                  onChange={(e) =>
                                    setPendingRoles((prev) => ({ ...prev, [u.id]: e.target.value }))
                                  }
                                  style={{
                                    width: '100%',
                                    padding: '0.4rem 0.55rem',
                                    borderRadius: '0.45rem',
                                    border: '1px solid var(--border-subtle, #cbd5e1)',
                                    background: 'var(--surface-card, #ffffff)',
                                  }}
                                >
                                  {!u.assignableRoles.includes(u.role) && (
                                    <option value={u.role}>{ROLE_LABELS[u.role] || u.role}</option>
                                  )}
                                  {u.assignableRoles.map((r) => (
                                    <option key={r} value={r}>
                                      {ROLE_LABELS[r] || r}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted, #64748b)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                  <ShieldAlert size={13} />
                                  {u.isSelf
                                    ? 'Self-protected'
                                    : u.isDemo || u.role === 'DEMO_VIEWER'
                                      ? 'Isolated demo'
                                      : 'Protected admin'}
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '0.65rem 0.75rem' }}>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                                {canEdit && (
                                  <Button
                                    variant="primary"
                                    disabled={savingUserId === u.id || pendingRoles[u.id] === u.role}
                                    onClick={() => handleRoleUpdate(u)}
                                  >
                                    {savingUserId === u.id ? 'Saving...' : 'Save Role'}
                                  </Button>
                                )}
                                {u.canRevokeSessions && (
                                  <Button
                                    variant="secondary"
                                    disabled={revokingUserId === u.id}
                                    onClick={() => handleRevokeSessions(u)}
                                  >
                                    {revokingUserId === u.id ? 'Revoking...' : 'Revoke Sessions'}
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {activeTab === 'audits' && (
            <Card
              title="Role & Session Governance Audit Trail"
              subtitle="Immutable audit log entries for role updates and forced session revocations."
            >
              {audits.length === 0 ? (
                <p style={{ color: 'var(--text-muted, #64748b)', margin: 0 }}>
                  No role or session governance events recorded yet.
                </p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle, #e2e8f0)', textAlign: 'left' }}>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Timestamp</th>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Actor</th>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Action</th>
                        <th style={{ padding: '0.6rem 0.75rem' }}>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {audits.map((a) => (
                        <tr key={a.id} style={{ borderBottom: '1px solid var(--border-subtle, #e2e8f0)' }}>
                          <td style={{ padding: '0.6rem 0.75rem', whiteSpace: 'nowrap' }}>
                            {a.createdAt ? new Date(a.createdAt).toLocaleString() : '—'}
                          </td>
                          <td style={{ padding: '0.6rem 0.75rem' }}>
                            {a.actor ? `${a.actor.name} (${a.actor.employeeId})` : 'System'}
                          </td>
                          <td style={{ padding: '0.6rem 0.75rem' }}>
                            <StatusBadge variant="info">{a.action}</StatusBadge>
                          </td>
                          <td style={{ padding: '0.6rem 0.75rem', fontSize: '0.78rem' }}>
                            {a.metadata?.previousRole && a.metadata?.newRole
                              ? `${a.metadata.previousRole} → ${a.metadata.newRole}`
                              : a.metadata?.targetEmployeeId
                                ? `Target ${a.metadata.targetEmployeeId} (${a.metadata.revokedSessions ?? 0} sessions revoked)`
                                : JSON.stringify(a.metadata || {})}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
