'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Home,
  Laptop,
  Plus,
  RefreshCw,
  Send,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  FormInput,
  FormSelect,
  FormTextarea,
  LoadingSkeleton,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
  Tabs,
} from '../ui';

function statusVariant(status) {
  if (!status) return 'info';
  if (status.includes('APPROVED') || status === 'ACTIVE') return 'success';
  if (status.includes('PENDING')) return 'warning';
  if (status.includes('REJECTED') || status.includes('REVOKED') || status === 'EXPIRED') return 'danger';
  return 'info';
}

export default function EmployeeLeaveClient({ user }) {
  const isManager = ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'].includes(user.role);
  const [tab, setTab] = useState('leave');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Employee data
  const [balances, setBalances] = useState([]);
  const [balanceYear, setBalanceYear] = useState(new Date().getFullYear());
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [compOff, setCompOff] = useState({ summary: null, credits: [], requests: [] });
  const [wfhRequests, setWfhRequests] = useState([]);
  const [wfhPolicy, setWfhPolicy] = useState(null);

  // Manager data
  const [teamLeave, setTeamLeave] = useState([]);
  const [teamCompOff, setTeamCompOff] = useState([]);
  const [teamWfh, setTeamWfh] = useState([]);

  // Forms
  const [leaveForm, setLeaveForm] = useState({
    leaveTypeId: '',
    startDateKey: '',
    endDateKey: '',
    dayMode: 'FULL_DAY',
    reason: '',
    attachmentAssetId: '',
  });
  const [leavePreview, setLeavePreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [uploadedDoc, setUploadedDoc] = useState(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [compOffForm, setCompOffForm] = useState({ workDateKey: '', requestedDays: 1, reason: '' });
  const [wfhForm, setWfhForm] = useState({
    startDateKey: '',
    endDateKey: '',
    dayMode: 'FULL_DAY',
    reason: '',
  });

  // Manager calendar
  const [calendarMonth, setCalendarMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [teamCalendar, setTeamCalendar] = useState({ teamMembers: [], entries: [], holidays: [], startDateKey: '', endDateKey: '' });

  // Detail & decision modal
  const [detailModal, setDetailModal] = useState(null);
  const [decisionModal, setDecisionModal] = useState(null); // { kind: 'leave'|'compoff'|'wfh', item }
  const [decisionComment, setDecisionComment] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [balRes, typeRes, reqRes, holRes, coRes, wfhRes, wfhPolRes] = await Promise.all([
        fetch('/api/leave/balances', { cache: 'no-store' }),
        fetch('/api/leave/types', { cache: 'no-store' }),
        fetch('/api/leave/requests', { cache: 'no-store' }),
        fetch('/api/leave/holidays', { cache: 'no-store' }),
        fetch('/api/leave/comp-off', { cache: 'no-store' }),
        fetch('/api/leave/wfh', { cache: 'no-store' }),
        fetch('/api/leave/wfh/policy', { cache: 'no-store' }),
      ]);

      const balJson = await balRes.json();
      if (!balRes.ok) throw new Error(balJson.error || 'Failed to load leave balances.');
      setBalances(balJson.balances || []);
      if (balJson.year) setBalanceYear(balJson.year);

      if (typeRes.ok) {
        const tj = await typeRes.json();
        setLeaveTypes(tj.leaveTypes || []);
      }
      if (reqRes.ok) setLeaveRequests((await reqRes.json()).requests || []);
      if (holRes.ok) setHolidays((await holRes.json()).holidays || []);
      if (coRes.ok) {
        const cj = await coRes.json();
        setCompOff({ summary: cj.summary || null, credits: cj.credits || [], requests: cj.requests || [] });
      }
      if (wfhRes.ok) setWfhRequests((await wfhRes.json()).requests || []);
      if (wfhPolRes.ok) setWfhPolicy((await wfhPolRes.json()).policy || null);

      if (isManager) {
        const [tlRes, tcRes, twRes, calRes] = await Promise.all([
          fetch('/api/leave/team-requests', { cache: 'no-store' }),
          fetch('/api/leave/team-comp-off', { cache: 'no-store' }),
          fetch('/api/leave/team-wfh', { cache: 'no-store' }),
          fetch(`/api/leave/team-calendar?month=${encodeURIComponent(calendarMonth)}`, { cache: 'no-store' }),
        ]);
        if (tlRes.ok) setTeamLeave((await tlRes.json()).requests || []);
        if (tcRes.ok) setTeamCompOff((await tcRes.json()).requests || []);
        if (twRes.ok) setTeamWfh((await twRes.json()).requests || []);
        if (calRes.ok) setTeamCalendar(await calRes.json());
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isManager, calendarMonth]);

  useEffect(() => {
    if (!leaveForm.leaveTypeId || !leaveForm.startDateKey || !leaveForm.endDateKey || leaveForm.startDateKey > leaveForm.endDateKey) {
      setLeavePreview(null);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    fetch('/api/leave/requests/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leaveTypeId: leaveForm.leaveTypeId,
        startDateKey: leaveForm.startDateKey,
        endDateKey: leaveForm.endDateKey,
        dayMode: leaveForm.dayMode,
        attachmentAssetId: leaveForm.attachmentAssetId || null,
      }),
    })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!cancelled) {
          setLeavePreview(ok ? d.preview : null);
        }
      })
      .catch(() => {
        if (!cancelled) setLeavePreview(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [leaveForm.leaveTypeId, leaveForm.startDateKey, leaveForm.endDateKey, leaveForm.dayMode, leaveForm.attachmentAssetId]);

  async function handleDocUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/leave/attachments', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload document.');
      setUploadedDoc(data.asset);
      setLeaveForm((prev) => ({ ...prev, attachmentAssetId: data.asset.id }));
      toast.success(`Uploaded ${data.asset.originalName}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploadingDoc(false);
      e.target.value = '';
    }
  }

  function shiftCalendarMonth(delta) {
    const [y, m] = calendarMonth.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    setCalendarMonth(`${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`);
  }

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function apiMutate(url, method, body, successMsg) {
    setSubmitting(true);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Operation failed.');
      toast.success(successMsg);
      await loadAll();
      return data;
    } catch (err) {
      toast.error(err.message);
      return null;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleViewLeaveDetail(id) {
    try {
      const res = await fetch(`/api/leave/requests/${id}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load request details.');
      setDetailModal(data);
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleTeamDecision(action) {
    if (!decisionModal) return;
    const { kind, item } = decisionModal;
    let url = '';
    if (kind === 'leave') url = `/api/leave/requests/${item.id}/decision`;
    if (kind === 'compoff') url = `/api/leave/comp-off/${item.id}/decision`;
    if (kind === 'wfh') url = `/api/leave/wfh/${item.id}/decision`;

    const res = await apiMutate(
      url,
      'PATCH',
      { decision: action, comment: decisionComment || undefined },
      `Request ${action.toLowerCase()} processed.`
    );
    if (res) {
      setDecisionModal(null);
      setDecisionComment('');
    }
  }

  const totalAvailable = balances.reduce((s, b) => s + Number(b.availableDays || 0), 0);
  const totalPending = balances.reduce((s, b) => s + Number(b.pendingDays || 0), 0);
  const totalUsed = balances.reduce((s, b) => s + Number(b.usedDays || 0), 0);
  const pendingApprovalsCount =
    teamLeave.filter((r) => r.status.startsWith('PENDING')).length +
    teamCompOff.filter((r) => r.status.startsWith('PENDING')).length +
    teamWfh.filter((r) => r.status.startsWith('PENDING')).length;

  const tabs = [
    { id: 'leave', label: 'Leave & Balances' },
    { id: 'compoff', label: 'Comp-Off' },
    { id: 'wfh', label: 'Work From Home' },
    { id: 'holidays', label: `Holidays (${holidays.length})` },
    ...(isManager ? [{ id: 'team', label: `Team Approvals (${pendingApprovalsCount})` }] : []),
  ];

  if (loading) {
    return (
      <div>
        <PageHeader
          title="Leave Management"
          breadcrumbs={[{ label: 'Employee Portal', href: '/employee/dashboard' }, { label: 'Leave Management' }]}
        />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader
          title="Leave Management"
          breadcrumbs={[{ label: 'Employee Portal', href: '/employee/dashboard' }, { label: 'Leave Management' }]}
        />
        <ErrorState message={error} onRetry={loadAll} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Leave Management"
        subtitle={`Year ${balanceYear} • Apply for leave, track balances, Comp-Off credits, and WFH requests.`}
        breadcrumbs={[
          { label: 'Employee Portal', href: '/employee/dashboard' },
          { label: 'Leave Management' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={loadAll}>
            <RefreshCw size={15} />
            Refresh
          </Button>
        }
      />

      <div className="ds-stat-grid">
        <StatCard label="Available Leave" value={`${totalAvailable} d`} meta={`Year ${balanceYear}`} icon={CalendarDays} accent="teal" />
        <StatCard label="Pending Requests" value={`${totalPending} d`} meta={`${leaveRequests.filter((r) => r.status.startsWith('PENDING')).length} open`} icon={Clock} />
        <StatCard label="Used Leave" value={`${totalUsed} d`} meta="Approved & consumed" icon={CheckCircle2} />
        <StatCard label="Comp-Off Available" value={`${compOff.summary?.availableDays ?? 0} d`} meta={`Pending: ${compOff.summary?.pendingDays ?? 0} d`} icon={Laptop} accent="teal" />
      </div>

      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} />

      <div style={{ marginTop: '1rem', display: 'grid', gap: '1.25rem' }}>
        {tab === 'leave' && (
          <>
            <Card title={`Leave Balances (${balanceYear})`}>
              {balances.length === 0 ? (
                <EmptyState icon={CalendarDays} title="No leave balances initialized" description="Ask HR to initialize your annual leave balances." />
              ) : (
                <DataTable
                  rows={balances}
                  rowKey="id"
                  columns={[
                    { key: 'leaveType', label: 'Leave Type', render: (b) => `${b.leaveType?.name || '—'} (${b.leaveType?.code || ''})` },
                    { key: 'allocatedDays', label: 'Allocated' },
                    { key: 'carriedForwardDays', label: 'Carried Forward' },
                    { key: 'adjustedDays', label: 'Adjusted' },
                    { key: 'usedDays', label: 'Used' },
                    { key: 'pendingDays', label: 'Pending' },
                    { key: 'availableDays', label: 'Available' },
                  ]}
                />
              )}
            </Card>

            <Card title="Apply for Leave">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (leavePreview?.requiresDocument && !leaveForm.attachmentAssetId) {
                    toast.error('Please upload a supporting document before submitting.');
                    return;
                  }
                  const ok = await apiMutate('/api/leave/requests', 'POST', leaveForm, 'Leave request submitted.');
                  if (ok) {
                    setLeaveForm({ leaveTypeId: '', startDateKey: '', endDateKey: '', dayMode: 'FULL_DAY', reason: '', attachmentAssetId: '' });
                    setUploadedDoc(null);
                    setLeavePreview(null);
                  }
                }}
                style={{ display: 'grid', gap: '0.75rem' }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
                  <FormSelect
                    label="Leave Type"
                    required
                    value={leaveForm.leaveTypeId}
                    onChange={(e) => setLeaveForm({ ...leaveForm, leaveTypeId: e.target.value })}
                    options={[
                      { value: '', label: 'Select Leave Type' },
                      ...leaveTypes.map((lt) => ({ value: lt.id, label: `${lt.name} (${lt.code})` })),
                    ]}
                  />
                  <FormInput label="Start Date" type="date" required value={leaveForm.startDateKey} onChange={(e) => setLeaveForm({ ...leaveForm, startDateKey: e.target.value })} />
                  <FormInput label="End Date" type="date" required value={leaveForm.endDateKey} onChange={(e) => setLeaveForm({ ...leaveForm, endDateKey: e.target.value })} />
                  <FormSelect
                    label="Day Mode"
                    value={leaveForm.dayMode}
                    onChange={(e) => setLeaveForm({ ...leaveForm, dayMode: e.target.value })}
                    options={[
                      { value: 'FULL_DAY', label: 'Full Day' },
                      { value: 'FIRST_HALF', label: 'First Half' },
                      { value: 'SECOND_HALF', label: 'Second Half' },
                    ]}
                  />
                </div>
                <FormTextarea label="Reason" required value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} placeholder="Reason for leave..." />
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <label style={{ fontSize: '0.85rem', fontWeight: 500 }}>
                    Supporting Document (PDF/JPG/PNG/WEBP, max 5MB){leavePreview?.requiresDocument ? ' *Required' : ' (Optional)'}:
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                      onChange={handleDocUpload}
                      disabled={uploadingDoc}
                      style={{ display: 'block', marginTop: '0.25rem' }}
                    />
                  </label>
                  {uploadedDoc && (
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      Attached: <strong>{uploadedDoc.originalName}</strong>{' '}
                      <a href={`/api/leave/attachments/${uploadedDoc.id}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>
                        View
                      </a>
                    </span>
                  )}
                </div>
                {previewLoading && <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Calculating working days &amp; balance preview...</div>}
                {leavePreview && (
                  <div style={{ padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid var(--border-subtle, #e2e8f0)', background: 'var(--surface-muted, rgba(148,163,184,0.08))', fontSize: '0.85rem', display: 'grid', gap: '0.4rem' }}>
                    <div>
                      <strong>Preview:</strong> {leavePreview.durationDays} working day(s) • Excluded Weekends: {leavePreview.excludedWeekends} • Excluded Holidays: {leavePreview.excludedHolidays}
                    </div>
                    {leavePreview.balances?.length > 0 && (
                      <div>
                        <strong>Balance Impact:</strong>{' '}
                        {leavePreview.balances.map((b) => `${b.year}: ${b.availableDays}d → ${b.projectedAvailableDays}d`).join(' | ')}
                      </div>
                    )}
                    {leavePreview.compOffSummary && (
                      <div>
                        <strong>Comp-Off Credits:</strong> {leavePreview.compOffSummary.availableDays}d → {leavePreview.compOffSummary.projectedAvailableDays}d
                      </div>
                    )}
                    {leavePreview.warnings?.map((w, idx) => (
                      <div key={idx} style={{ color: '#b45309' }}>⚠ {w}</div>
                    ))}
                    {leavePreview.errors?.map((errMsg, idx) => (
                      <div key={idx} style={{ color: '#b91c1c' }}>✕ {errMsg}</div>
                    ))}
                  </div>
                )}
                <div>
                  <Button type="submit" variant="primary" loading={submitting || uploadingDoc} disabled={Boolean(leavePreview && !leavePreview.valid)}>
                    <Send size={15} />
                    Submit Leave Request
                  </Button>
                </div>
              </form>
            </Card>

            <Card title="My Leave Requests">
              <DataTable
                rows={leaveRequests}
                rowKey="id"
                columns={[
                  { key: 'leaveType', label: 'Type', render: (r) => r.leaveType?.name || '—' },
                  { key: 'dates', label: 'Dates', render: (r) => `${r.startDateKey} → ${r.endDateKey}` },
                  { key: 'durationDays', label: 'Days' },
                  { key: 'status', label: 'Status', render: (r) => <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge> },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (r) => (
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <Button variant="secondary" size="sm" onClick={() => handleViewLeaveDetail(r.id)}>Details</Button>
                        {['PENDING_MANAGER', 'PENDING_HR'].includes(r.status) && (
                          <Button variant="ghost" size="sm" onClick={() => apiMutate(`/api/leave/requests/${r.id}/withdraw`, 'PATCH', {}, 'Leave request withdrawn.')}>
                            Withdraw
                          </Button>
                        )}
                        {r.status === 'APPROVED' && (
                          <Button variant="ghost" size="sm" onClick={() => apiMutate(`/api/leave/requests/${r.id}/cancel`, 'PATCH', { comment: 'Employee requested cancellation' }, 'Cancellation requested.')}>
                            Request Cancel
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'compoff' && (
          <>
            <Card title="Request Comp-Off Credit" subtitle={`Available: ${compOff.summary?.availableDays ?? 0}d • Used: ${compOff.summary?.usedDays ?? 0}d • Expired: ${compOff.summary?.expiredDays ?? 0}d`}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await apiMutate('/api/leave/comp-off', 'POST', { ...compOffForm, requestedDays: Number(compOffForm.requestedDays) }, 'Comp-Off request submitted.');
                  if (ok) setCompOffForm({ workDateKey: '', requestedDays: 1, reason: '' });
                }}
                style={{ display: 'grid', gap: '0.75rem' }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
                  <FormInput label="Extra Work Date" type="date" required value={compOffForm.workDateKey} onChange={(e) => setCompOffForm({ ...compOffForm, workDateKey: e.target.value })} />
                  <FormSelect
                    label="Days Claimed"
                    value={String(compOffForm.requestedDays)}
                    onChange={(e) => setCompOffForm({ ...compOffForm, requestedDays: Number(e.target.value) })}
                    options={[
                      { value: '1', label: '1.0 Day (Full Day)' },
                      { value: '0.5', label: '0.5 Day (Half Day)' },
                    ]}
                  />
                  <FormInput label="Reason" required value={compOffForm.reason} onChange={(e) => setCompOffForm({ ...compOffForm, reason: e.target.value })} placeholder="Weekend deployment / support" />
                </div>
                <div>
                  <Button type="submit" variant="primary" loading={submitting}><Plus size={15} /> Submit Comp-Off</Button>
                </div>
              </form>
            </Card>

            <Card title="Comp-Off Requests">
              <DataTable
                rows={compOff.requests}
                rowKey="id"
                columns={[
                  { key: 'workDateKey', label: 'Work Date' },
                  { key: 'reason', label: 'Reason' },
                  { key: 'status', label: 'Status', render: (r) => <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge> },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (r) =>
                      r.status === 'PENDING' ? (
                        <Button variant="ghost" size="sm" onClick={() => apiMutate(`/api/leave/comp-off/${r.id}/withdraw`, 'PATCH', {}, 'Comp-Off withdrawn.')}>
                          Withdraw
                        </Button>
                      ) : null,
                  },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'wfh' && (
          <>
            <Card
              title="Submit Work From Home (WFH) Request"
              subtitle={
                wfhPolicy
                  ? `Active Policy: ${wfhPolicy.name} • Max ${wfhPolicy.maxDaysPerMonth} days/month • ${wfhPolicy.requiresApproval ? 'Manager approval required' : 'Auto-approved'}`
                  : 'No active WFH policy configured.'
              }
            >
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await apiMutate('/api/leave/wfh', 'POST', wfhForm, 'WFH request submitted.');
                  if (ok) setWfhForm({ startDateKey: '', endDateKey: '', dayMode: 'FULL_DAY', reason: '' });
                }}
                style={{ display: 'grid', gap: '0.75rem' }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
                  <FormInput label="Start Date" type="date" required value={wfhForm.startDateKey} onChange={(e) => setWfhForm({ ...wfhForm, startDateKey: e.target.value })} />
                  <FormInput label="End Date" type="date" required value={wfhForm.endDateKey} onChange={(e) => setWfhForm({ ...wfhForm, endDateKey: e.target.value })} />
                  <FormSelect
                    label="Day Mode"
                    value={wfhForm.dayMode}
                    onChange={(e) => setWfhForm({ ...wfhForm, dayMode: e.target.value })}
                    options={[
                      { value: 'FULL_DAY', label: 'Full Day' },
                      { value: 'FIRST_HALF', label: 'First Half' },
                      { value: 'SECOND_HALF', label: 'Second Half' },
                    ]}
                  />
                </div>
                <FormTextarea label="Reason" required value={wfhForm.reason} onChange={(e) => setWfhForm({ ...wfhForm, reason: e.target.value })} />
                <div>
                  <Button type="submit" variant="primary" disabled={!wfhPolicy} loading={submitting}>
                    <Home size={15} />
                    Submit WFH Request
                  </Button>
                </div>
              </form>
            </Card>

            <Card title="My WFH Requests">
              <DataTable
                rows={wfhRequests}
                rowKey="id"
                columns={[
                  { key: 'dates', label: 'Dates', render: (r) => `${r.startDateKey} → ${r.endDateKey}` },
                  { key: 'durationDays', label: 'Days' },
                  { key: 'status', label: 'Status', render: (r) => <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge> },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (r) => (
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        {['PENDING_MANAGER', 'PENDING_HR'].includes(r.status) && (
                          <Button variant="ghost" size="sm" onClick={() => apiMutate(`/api/leave/wfh/${r.id}/withdraw`, 'PATCH', {}, 'WFH withdrawn.')}>
                            Withdraw
                          </Button>
                        )}
                        {r.status === 'APPROVED' && (
                          <Button variant="ghost" size="sm" onClick={() => apiMutate(`/api/leave/wfh/${r.id}/cancel`, 'PATCH', { comment: 'Employee requested cancellation' }, 'WFH cancellation requested.')}>
                            Request Cancel
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'holidays' && (
          <Card title="Company Holiday Calendar">
            <DataTable
              rows={holidays}
              rowKey="id"
              columns={[
                { key: 'dateKey', label: 'Date' },
                { key: 'name', label: 'Holiday' },
                { key: 'location', label: 'Location' },
                { key: 'isOptional', label: 'Optional', render: (h) => (h.isOptional ? 'Optional' : 'Mandatory') },
              ]}
            />
          </Card>
        )}

        {tab === 'team' && isManager && (
          <>
            <Card
              title={`Team Leave Calendar (${calendarMonth})`}
              subtitle="Approved & pending team absences (reasons and attachments are hidden for privacy)"
              actions={
                <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                  <Button variant="secondary" size="sm" onClick={() => shiftCalendarMonth(-1)}>Prev</Button>
                  <FormInput type="month" value={calendarMonth} onChange={(e) => e.target.value && setCalendarMonth(e.target.value)} />
                  <Button variant="secondary" size="sm" onClick={() => shiftCalendarMonth(1)}>Next</Button>
                </div>
              }
            >
              {teamCalendar.holidays?.length > 0 && (
                <div style={{ marginBottom: '0.75rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <strong>Holidays:</strong>{' '}
                  {teamCalendar.holidays.map((h) => `${h.dateKey} (${h.name}${h.isOptional ? ' - Optional' : ''})`).join(' • ')}
                </div>
              )}
              <DataTable
                rows={teamCalendar.teamMembers || []}
                rowKey="id"
                columns={[
                  { key: 'name', label: 'Team Member', render: (m) => `${m.name} (${m.employeeId})` },
                  { key: 'department', label: 'Department', render: (m) => m.department || '—' },
                  {
                    key: 'absences',
                    label: 'Leave / WFH Schedule',
                    render: (m) => {
                      const items = (teamCalendar.entries || []).filter((e) => e.employeeId === m.id);
                      if (items.length === 0) return <span style={{ color: 'var(--text-muted)' }}>Available all month</span>;
                      return (
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          {items.map((item) => (
                            <StatusBadge key={item.id} variant={item.status === 'APPROVED' ? 'success' : 'warning'}>
                              {item.label} {item.startDateKey === item.endDateKey ? item.startDateKey : `${item.startDateKey}→${item.endDateKey}`}
                              {item.dayMode !== 'FULL_DAY' ? ` (${item.dayMode === 'FIRST_HALF' ? 'AM' : 'PM'})` : ''} [{item.status === 'APPROVED' ? 'Approved' : 'Pending'}]
                            </StatusBadge>
                          ))}
                        </div>
                      );
                    },
                  },
                ]}
              />
            </Card>

            <Card title="Team Leave Requests" actions={<StatusBadge variant="info"><Users size={13} /> Manager Queue</StatusBadge>}>
              <DataTable
                rows={teamLeave}
                rowKey="id"
                columns={[
                  { key: 'employee', label: 'Employee', render: (r) => `${r.employee?.name || '—'} (${r.employee?.employeeId || ''})` },
                  { key: 'leaveType', label: 'Type', render: (r) => r.leaveType?.name || '—' },
                  { key: 'dates', label: 'Dates', render: (r) => `${r.startDateKey} → ${r.endDateKey} (${r.durationDays}d)` },
                  { key: 'status', label: 'Status', render: (r) => <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge> },
                  {
                    key: 'actions',
                    label: 'Decision',
                    render: (r) =>
                      ['PENDING_MANAGER', 'CANCELLATION_PENDING'].includes(r.status) ? (
                        <Button variant="primary" size="sm" onClick={() => setDecisionModal({ kind: 'leave', item: r })}>
                          Review
                        </Button>
                      ) : null,
                  },
                ]}
              />
            </Card>

            <Card title="Team Comp-Off Requests">
              <DataTable
                rows={teamCompOff}
                rowKey="id"
                columns={[
                  { key: 'employee', label: 'Employee', render: (r) => `${r.employee?.name || '—'} (${r.employee?.employeeId || ''})` },
                  { key: 'workDateKey', label: 'Work Date' },
                  { key: 'reason', label: 'Reason' },
                  { key: 'status', label: 'Status', render: (r) => <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge> },
                  {
                    key: 'actions',
                    label: 'Decision',
                    render: (r) =>
                      r.status === 'PENDING' ? (
                        <Button variant="primary" size="sm" onClick={() => setDecisionModal({ kind: 'compoff', item: r })}>
                          Review
                        </Button>
                      ) : null,
                  },
                ]}
              />
            </Card>

            <Card title="Team WFH Requests">
              <DataTable
                rows={teamWfh}
                rowKey="id"
                columns={[
                  { key: 'employee', label: 'Employee', render: (r) => `${r.employee?.name || '—'} (${r.employee?.employeeId || ''})` },
                  { key: 'dates', label: 'Dates', render: (r) => `${r.startDateKey} → ${r.endDateKey} (${r.durationDays}d)` },
                  { key: 'status', label: 'Status', render: (r) => <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge> },
                  {
                    key: 'actions',
                    label: 'Decision',
                    render: (r) =>
                      ['PENDING_MANAGER', 'CANCELLATION_PENDING'].includes(r.status) ? (
                        <Button variant="primary" size="sm" onClick={() => setDecisionModal({ kind: 'wfh', item: r })}>
                          Review
                        </Button>
                      ) : null,
                  },
                ]}
              />
            </Card>
          </>
        )}
      </div>

      <Modal open={Boolean(detailModal)} onClose={() => setDetailModal(null)} title="Leave Request Details">
        {detailModal?.leaveRequest && (
          <div style={{ display: 'grid', gap: '0.6rem', fontSize: '0.9rem' }}>
            <div><strong>Type:</strong> {detailModal.leaveRequest.leaveType?.name}</div>
            <div><strong>Dates:</strong> {detailModal.leaveRequest.startDateKey} → {detailModal.leaveRequest.endDateKey} ({detailModal.leaveRequest.durationDays}d)</div>
            <div><strong>Status:</strong> {detailModal.leaveRequest.status}</div>
            <div><strong>Reason:</strong> {detailModal.leaveRequest.reason}</div>
            {detailModal.leaveRequest.attachmentAssetId && (
              <div>
                <strong>Supporting Document:</strong>{' '}
                <a href={`/api/leave/attachments/${detailModal.leaveRequest.attachmentAssetId}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>
                  View / Download Attachment
                </a>
              </div>
            )}
            {detailModal.workflowHistory?.length > 0 && (
              <div>
                <strong>History:</strong>
                <ul style={{ marginTop: '0.35rem', paddingLeft: '1.25rem' }}>
                  {detailModal.workflowHistory.map((h) => (
                    <li key={h.id}>{h.action} ({h.actorRole}) → {h.toStatus}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(decisionModal)} onClose={() => setDecisionModal(null)} title="Manager Review">
        {decisionModal && (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              Employee: <strong>{decisionModal.item.employee?.name}</strong> • Status: <strong>{decisionModal.item.status}</strong>
            </div>
            <FormTextarea label="Comment (required for rejection)" value={decisionComment} onChange={(e) => setDecisionComment(e.target.value)} />
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              {decisionModal.item.status === 'CANCELLATION_PENDING' ? (
                <>
                  <Button variant="primary" loading={submitting} onClick={() => handleTeamDecision('APPROVE_CANCELLATION')}>
                    <CheckCircle2 size={15} /> Approve Cancellation
                  </Button>
                  <Button variant="danger" loading={submitting} onClick={() => handleTeamDecision('REJECT_CANCELLATION')}>
                    <XCircle size={15} /> Reject Cancellation
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="primary" loading={submitting} onClick={() => handleTeamDecision('APPROVED')}>
                    <CheckCircle2 size={15} /> Approve
                  </Button>
                  <Button variant="danger" loading={submitting} onClick={() => handleTeamDecision('REJECTED')}>
                    <XCircle size={15} /> Reject
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
