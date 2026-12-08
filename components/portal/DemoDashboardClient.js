'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Clock,
  Eye,
  LogOut,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  FormSelect,
  LoadingSkeleton,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
} from '../ui';

export default function DemoDashboardClient({ user }) {
  const router = useRouter();
  const [modules, setModules] = useState([]);
  const [selectedModuleId, setSelectedModuleId] = useState('leave');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [detailRecord, setDetailRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDemo = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/demo', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load demo dashboard.');
      setModules(data.modules || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDemo();
  }, [loadDemo]);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/');
  }

  const activeModule = useMemo(
    () => modules.find((m) => m.id === selectedModuleId) || modules[0] || null,
    [modules, selectedModuleId]
  );

  const filteredRecords = useMemo(() => {
    if (!activeModule?.records) return [];
    return activeModule.records.filter((r) => {
      if (categoryFilter && r.category !== categoryFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      return true;
    });
  }, [activeModule, categoryFilter, statusFilter]);

  if (loading) {
    return (
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem' }}>
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '1.5rem' }}>
        <ErrorState message={error} onRetry={loadDemo} />
      </div>
    );
  }

  const availableCount = modules.filter((m) => m.status === 'AVAILABLE').length;
  const totalSeeded = modules.reduce((sum, m) => sum + Number(m.totalRecords || 0), 0);

  return (
    <div style={{ maxWidth: 1240, margin: '0 auto', padding: '1.5rem' }}>
      <PageHeader
        title="Central Demo Dashboard"
        subtitle={`Signed in as ${user.name} (${user.role}) • Read-Only Demonstration Environment`}
        breadcrumbs={[{ label: 'Demo Portal' }, { label: 'Overview' }]}
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <StatusBadge variant="warning" dot>
              DEMONSTRATION DATA ONLY — READ-ONLY
            </StatusBadge>
            <Button variant="secondary" size="sm" onClick={loadDemo}>
              <RefreshCw size={14} /> Refresh
            </Button>
            <Button variant="secondary" size="sm" onClick={handleLogout}>
              <LogOut size={14} /> Sign Out
            </Button>
          </div>
        }
      />

      <div className="ds-stat-grid">
        <StatCard label="Access Mode" value="Read-Only" meta="No edits, approvals, or deletions permitted" icon={ShieldAlert} accent="teal" />
        <StatCard label="Implemented Modules" value={`${availableCount} / ${modules.length}`} meta="Live seeded data connected" icon={Eye} />
        <StatCard label="Total Seeded Records" value={totalSeeded} meta="Strictly isolated (isDemo: true)" icon={Clock} accent="teal" />
      </div>

      <Card title="All 9 Portal Modules" subtitle="Select any module to inspect its seeded records and status distribution.">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
          {modules.map((mod) => {
            const isSelected = mod.id === activeModule?.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => {
                  setSelectedModuleId(mod.id);
                  setCategoryFilter('');
                  setStatusFilter('');
                }}
                style={{
                  textAlign: 'left',
                  padding: '0.9rem',
                  borderRadius: '0.65rem',
                  border: isSelected ? '2px solid var(--accent-primary, #0f766e)' : '1px solid var(--border-subtle, #e2e8f0)',
                  background: isSelected ? 'var(--surface-elevated, #f8fafc)' : 'var(--surface-card, #ffffff)',
                  cursor: 'pointer',
                  display: 'grid',
                  gap: '0.35rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <strong style={{ fontSize: '0.95rem' }}>{mod.name}</strong>
                  <StatusBadge variant={mod.status === 'AVAILABLE' ? 'success' : 'neutral'}>
                    {mod.status === 'AVAILABLE' ? `${mod.totalRecords} records` : 'Awaiting Implementation'}
                  </StatusBadge>
                </div>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {mod.status === 'AVAILABLE'
                    ? mod.categories.slice(0, 3).join(' • ')
                    : 'Module not yet implemented'}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      {activeModule && (
        <div style={{ marginTop: '1.25rem' }}>
          <Card
            title={activeModule.name}
            subtitle={
              activeModule.status === 'AVAILABLE'
                ? `Seeded Records: ${activeModule.totalRecords} • Categories: ${activeModule.categories.join(', ')}`
                : 'This module is scheduled for a future stage.'
            }
            actions={
              <StatusBadge variant={activeModule.status === 'AVAILABLE' ? 'success' : 'warning'}>
                {activeModule.status === 'AVAILABLE' ? 'Live Seeded Data' : 'Awaiting Implementation'}
              </StatusBadge>
            }
          >
            {activeModule.status !== 'AVAILABLE' ? (
              <EmptyState
                icon={Clock}
                title="Awaiting Implementation"
                description={`${activeModule.name} has not been implemented yet. Seeded demo records will automatically appear here once the module is built.`}
              />
            ) : (
              <div style={{ display: 'grid', gap: '1rem' }}>
                {Object.keys(activeModule.statusDistribution || {}).length > 0 && (
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {Object.entries(activeModule.statusDistribution).map(([st, count]) => (
                      <StatusBadge key={st} variant="info">
                        {st}: {count}
                      </StatusBadge>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <FormSelect
                    label="Filter Category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    options={[
                      { value: '', label: 'All Categories' },
                      ...[...new Set(activeModule.records.map((r) => r.category))].map((c) => ({
                        value: c,
                        label: c,
                      })),
                    ]}
                  />
                  <FormSelect
                    label="Filter Status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    options={[
                      { value: '', label: 'All Statuses' },
                      ...Object.keys(activeModule.statusDistribution || {}).map((s) => ({
                        value: s,
                        label: s,
                      })),
                    ]}
                  />
                </div>

                <DataTable
                  rows={filteredRecords}
                  rowKey="id"
                  searchable
                  searchKeys={['title', 'employeeName', 'employeeCode', 'department', 'status']}
                  columns={[
                    { key: 'category', label: 'Category' },
                    { key: 'title', label: 'Record' },
                    { key: 'employeeName', label: 'Employee', render: (r) => `${r.employeeName} (${r.employeeCode})` },
                    { key: 'department', label: 'Department' },
                    { key: 'status', label: 'Status', render: (r) => <StatusBadge variant="info">{r.status}</StatusBadge> },
                    {
                      key: 'view',
                      label: 'Inspect',
                      render: (r) => (
                        <Button variant="secondary" size="sm" onClick={() => setDetailRecord(r)}>
                          Details
                        </Button>
                      ),
                    },
                  ]}
                />
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal open={Boolean(detailRecord)} onClose={() => setDetailRecord(null)} title="Demo Record Details (Read-Only)">
        {detailRecord && (
          <div style={{ display: 'grid', gap: '0.55rem', fontSize: '0.9rem' }}>
            <div><strong>Category:</strong> {detailRecord.category}</div>
            <div><strong>Title:</strong> {detailRecord.title}</div>
            <div><strong>Employee:</strong> {detailRecord.employeeName} ({detailRecord.employeeCode})</div>
            <div><strong>Department:</strong> {detailRecord.department}</div>
            <div><strong>Status:</strong> {detailRecord.status}</div>
            <div><strong>Details:</strong> {detailRecord.detail}</div>
          </div>
        )}
      </Modal>
    </div>
  );
}
