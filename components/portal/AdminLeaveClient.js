'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Card,
  DataTable,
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

export default function AdminLeaveClient() {
  const [tab, setTab] = useState('requests');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [requests, setRequests] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [balances, setBalances] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [compOffReqs, setCompOffReqs] = useState([]);
  const [compOffCredits, setCompOffCredits] = useState([]);
  const [wfhReqs, setWfhReqs] = useState([]);
  const [wfhPolicies, setWfhPolicies] = useState([]);
  const [rolloverRuns, setRolloverRuns] = useState([]);
  const [rolloverPreview, setRolloverPreview] = useState(null);
  const [rolloverDetailModal, setRolloverDetailModal] = useState(null);
  const [employees, setEmployees] = useState([]);

  // HR-Assigned Eligibility
  const [eligLeaveTypeId, setEligLeaveTypeId] = useState('');
  const [eligEmployees, setEligEmployees] = useState([]);
  const [eligTargetEmployeeId, setEligTargetEmployeeId] = useState('');

  // Monthly Accrual
  const [accrualPeriod, setAccrualPeriod] = useState({
    year: String(new Date().getFullYear()),
    month: String(new Date().getMonth() + 1),
  });
  const [accrualPreview, setAccrualPreview] = useState(null);

  // Comp-Off Exception
  const [coExceptionForm, setCoExceptionForm] = useState({
    employeeId: '',
    workDateKey: '',
    requestedDays: 1,
    reason: '',
    hrOverrideReason: '',
  });

  // WFH Policy Form
  const [wfhPolicyForm, setWfhPolicyForm] = useState({
    id: '',
    name: 'Default WFH Policy',
    maxDaysPerMonth: 4,
    maxConsecutiveDays: 2,
    allowHalfDay: true,
    requiresApproval: true,
    allowExceptionWithApproval: false,
    isActive: true,
  });

  // Reports
  const [reportFilter, setReportFilter] = useState({
    reportType: 'BALANCE_REGISTER',
    year: String(new Date().getFullYear()),
    startDateKey: '',
    endDateKey: '',
    department: '',
    page: 1,
  });
  const [reportData, setReportData] = useState({ columns: [], rows: [], pagination: null });

  // Modals
  const [reassignModal, setReassignModal] = useState(null);
  const [newManagerId, setNewManagerId] = useState('');
  const [reassignComment, setReassignComment] = useState('');

  // Forms
  const [typeForm, setTypeForm] = useState({
    code: '',
    name: '',
    annualAllocation: 12,
    accrualFrequency: 'ANNUAL',
    eligibilityMode: 'ALL',
    isPaid: true,
    tracksBalance: true,
    carryForwardAllowed: true,
    maxCarryForwardDays: 5,
    compOffRequireAttendance: false,
    compOffMinWorkMinutes: '',
  });
  const [initYear, setInitYear] = useState(String(new Date().getFullYear()));
  const [adjForm, setAdjForm] = useState({
    employeeId: '',
    leaveTypeId: '',
    year: String(new Date().getFullYear()),
    deltaDays: '',
    reason: '',
  });
  const [holForm, setHolForm] = useState({
    name: '',
    dateKey: '',
    location: 'ALL',
    isOptional: false,
  });
  const [schedForm, setSchedForm] = useState({ location: 'ALL', weekendDays: '0,6' });
  const [rolloverYears, setRolloverYears] = useState({
    sourceYear: String(new Date().getFullYear() - 1),
    targetYear: String(new Date().getFullYear()),
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [reqRes, typeRes, balRes, holRes, schRes, coRes, coCredRes, wfhRes, wpRes, rollRes, empRes] =
        await Promise.all([
          fetch('/api/admin/leave/requests', { cache: 'no-store' }),
          fetch('/api/admin/leave/types', { cache: 'no-store' }),
          fetch('/api/admin/leave/balances', { cache: 'no-store' }),
          fetch('/api/admin/leave/holidays', { cache: 'no-store' }),
          fetch('/api/admin/leave/schedules', { cache: 'no-store' }),
          fetch('/api/admin/leave/comp-off', { cache: 'no-store' }),
          fetch('/api/admin/leave/comp-off/credits', { cache: 'no-store' }),
          fetch('/api/admin/leave/wfh', { cache: 'no-store' }),
          fetch('/api/admin/leave/wfh/policies', { cache: 'no-store' }),
          fetch('/api/admin/leave/rollover', { cache: 'no-store' }),
          fetch('/api/employees', { cache: 'no-store' }),
        ]);

      const reqJson = await reqRes.json();
      if (!reqRes.ok) throw new Error(reqJson.error || 'Failed to load leave admin data.');
      setRequests(reqJson.requests || []);
      if (typeRes.ok) setLeaveTypes((await typeRes.json()).leaveTypes || []);
      if (balRes.ok) setBalances((await balRes.json()).balances || []);
      if (holRes.ok) setHolidays((await holRes.json()).holidays || []);
      if (schRes.ok) setSchedules((await schRes.json()).schedules || []);
      if (coRes.ok) setCompOffReqs((await coRes.json()).requests || []);
      if (coCredRes.ok) setCompOffCredits((await coCredRes.json()).credits || []);
      if (wfhRes.ok) setWfhReqs((await wfhRes.json()).requests || []);
      if (wpRes.ok) setWfhPolicies((await wpRes.json()).policies || []);
      if (rollRes.ok) setRolloverRuns((await rollRes.json()).rolloverRuns || []);
      if (empRes.ok) setEmployees((await empRes.json()).employees || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function apiMutate(url, method, body, msg) {
    setSubmitting(true);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Operation failed.');
      toast.success(msg);
      await loadAll();
      return data;
    } catch (err) {
      toast.error(err.message);
      return null;
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePreviewRollover() {
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/admin/leave/rollover/preview?sourceYear=${encodeURIComponent(rolloverYears.sourceYear)}&targetYear=${encodeURIComponent(rolloverYears.targetYear)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Preview failed.');
      setRolloverPreview(data.preview);
      toast.success('Rollover preview generated.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const loadEligibility = useCallback(async (ltId) => {
    if (!ltId) {
      setEligEmployees([]);
      return;
    }
    try {
      const res = await fetch(`/api/admin/leave/types/${ltId}/eligibility`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load eligibility.');
      setEligEmployees(data.eligibilities || []);
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  const loadReport = useCallback(async (overridePage) => {
    try {
      const params = new URLSearchParams({
        reportType: reportFilter.reportType,
        year: reportFilter.year,
        page: String(overridePage ?? reportFilter.page),
        pageSize: '25',
      });
      if (reportFilter.startDateKey) params.set('startDateKey', reportFilter.startDateKey);
      if (reportFilter.endDateKey) params.set('endDateKey', reportFilter.endDateKey);
      if (reportFilter.department) params.set('department', reportFilter.department);
      const res = await fetch(`/api/admin/leave/reports?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load report.');
      setReportData({ columns: data.columns || [], rows: data.rows || [], pagination: data.pagination || null });
    } catch (err) {
      toast.error(err.message);
    }
  }, [reportFilter]);

  async function handlePreviewAccrual() {
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/admin/leave/accruals/preview?year=${encodeURIComponent(accrualPeriod.year)}&month=${encodeURIComponent(accrualPeriod.month)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to preview accrual.');
      setAccrualPreview(data.preview);
      toast.success('Monthly accrual preview ready.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleViewRolloverDetails(runId) {
    try {
      const res = await fetch(`/api/admin/leave/rollover/${runId}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load rollover run details.');
      setRolloverDetailModal(data);
    } catch (err) {
      toast.error(err.message);
    }
  }

  const tabs = [
    { id: 'requests', label: `Leave Requests (${requests.length})` },
    { id: 'types', label: 'Leave Types & Eligibility' },
    { id: 'balances', label: 'Balances & Accruals' },
    { id: 'calendar', label: 'Holidays & Schedules' },
    { id: 'compoff_wfh', label: 'Comp-Off & WFH' },
    { id: 'rollover', label: 'Annual Rollover' },
    { id: 'reports', label: 'Reports & CSV' },
  ];

  if (loading) {
    return (
      <div>
        <PageHeader
          title="Leave Administration"
          breadcrumbs={[{ label: 'Admin Portal', href: '/admin/dashboard' }, { label: 'Leave Administration' }]}
        />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader
          title="Leave Administration"
          breadcrumbs={[{ label: 'Admin Portal', href: '/admin/dashboard' }, { label: 'Leave Administration' }]}
        />
        <ErrorState message={error} onRetry={loadAll} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Leave Administration"
        subtitle="Configure leave types, annual balances, holidays, schedules, WFH policies, manager reassignments, and rollovers."
        breadcrumbs={[
          { label: 'Admin Portal', href: '/admin/dashboard' },
          { label: 'Leave Administration' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={loadAll}>
            <RefreshCw size={15} /> Refresh
          </Button>
        }
      />

      <div className="ds-stat-grid">
        <StatCard label="Leave Requests" value={requests.length} meta={`${requests.filter((r) => r.status.startsWith('PENDING')).length} pending`} icon={CalendarDays} accent="teal" />
        <StatCard label="Active Leave Types" value={leaveTypes.filter((t) => t.isActive).length} meta={`${leaveTypes.length} total`} icon={Sliders} />
        <StatCard label="Holidays Configured" value={holidays.length} meta={`${schedules.length} work schedules`} icon={CalendarDays} />
        <StatCard label="Rollover Runs" value={rolloverRuns.length} meta={rolloverRuns[0]?.status || 'None'} icon={RotateCcw} accent="teal" />
      </div>

      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} />

      <div style={{ marginTop: '1rem', display: 'grid', gap: '1.25rem' }}>
        {tab === 'requests' && (
          <Card title="Organization Leave Requests">
            <DataTable
              rows={requests}
              rowKey="id"
              searchable
              searchKeys={['startDateKey', 'status']}
              columns={[
                { key: 'employee', label: 'Employee', render: (r) => `${r.employee?.name || '—'} (${r.employee?.employeeId || ''})` },
                { key: 'leaveType', label: 'Type', render: (r) => r.leaveType?.name || '—' },
                { key: 'dates', label: 'Dates', render: (r) => `${r.startDateKey} → ${r.endDateKey} (${r.durationDays}d)` },
                { key: 'assignedManager', label: 'Assigned Manager', render: (r) => r.assignedManager?.name || 'HR Queue' },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge variant={r.status === 'APPROVED' ? 'success' : r.status.includes('PENDING') ? 'warning' : 'danger'}>{r.status}</StatusBadge> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (r) => (
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {['PENDING_MANAGER', 'PENDING_HR'].includes(r.status) && (
                        <>
                          <Button variant="primary" size="sm" onClick={() => apiMutate(`/api/leave/requests/${r.id}/decision`, 'PATCH', { decision: 'APPROVED', comment: 'HR Override Approved' }, 'Approved.')}>
                            Approve
                          </Button>
                          <Button variant="danger" size="sm" onClick={() => apiMutate(`/api/leave/requests/${r.id}/decision`, 'PATCH', { decision: 'REJECTED', comment: 'HR Override Rejected' }, 'Rejected.')}>
                            Reject
                          </Button>
                          {r.status === 'PENDING_MANAGER' && (
                            <Button variant="secondary" size="sm" onClick={() => { setReassignModal(r); setNewManagerId(''); setReassignComment(''); }}>
                              Reassign
                            </Button>
                          )}
                        </>
                      )}
                      {r.status === 'CANCELLATION_PENDING' && (
                        <>
                          <Button variant="primary" size="sm" onClick={() => apiMutate(`/api/leave/requests/${r.id}/decision`, 'PATCH', { decision: 'APPROVE_CANCELLATION', comment: 'HR Approved Cancellation' }, 'Cancellation approved.')}>
                            Approve Cancel
                          </Button>
                          <Button variant="secondary" size="sm" onClick={() => apiMutate(`/api/leave/requests/${r.id}/decision`, 'PATCH', { decision: 'REJECT_CANCELLATION', comment: 'HR Rejected Cancellation' }, 'Cancellation rejected.')}>
                            Reject Cancel
                          </Button>
                        </>
                      )}
                      {['APPROVED', 'CANCELLATION_PENDING'].includes(r.status) && (
                        <Button variant="danger" size="sm" onClick={() => apiMutate(`/api/admin/leave/requests/${r.id}/revoke`, 'PATCH', { comment: 'HR Revoked' }, 'Leave revoked.')}>
                          Revoke
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        )}

        {tab === 'types' && (
          <>
            <Card title="Create Leave Type">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await apiMutate(
                    '/api/admin/leave/types',
                    'POST',
                    {
                      ...typeForm,
                      annualAllocation: Number(typeForm.annualAllocation),
                      maxCarryForwardDays: Number(typeForm.maxCarryForwardDays),
                      compOffMinWorkMinutes: typeForm.compOffMinWorkMinutes ? Number(typeForm.compOffMinWorkMinutes) : null,
                    },
                    'Leave type created.'
                  );
                  if (ok) setTypeForm({ ...typeForm, code: '', name: '' });
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
              >
                <FormInput label="Code" required value={typeForm.code} onChange={(e) => setTypeForm({ ...typeForm, code: e.target.value })} placeholder="ANNUAL" />
                <FormInput label="Name" required value={typeForm.name} onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })} placeholder="Annual Leave" />
                <FormInput label="Annual Days" type="number" value={typeForm.annualAllocation} onChange={(e) => setTypeForm({ ...typeForm, annualAllocation: e.target.value })} />
                <FormSelect label="Accrual" value={typeForm.accrualFrequency} onChange={(e) => setTypeForm({ ...typeForm, accrualFrequency: e.target.value })} options={[{ value: 'ANNUAL', label: 'Annual' }, { value: 'MONTHLY', label: 'Monthly' }, { value: 'NONE', label: 'None' }]} />
                <FormSelect label="Eligibility" value={typeForm.eligibilityMode} onChange={(e) => setTypeForm({ ...typeForm, eligibilityMode: e.target.value })} options={[{ value: 'ALL', label: 'All' }, { value: 'EMPLOYMENT_TYPE', label: 'Employment Type' }, { value: 'TENURE', label: 'Tenure' }, { value: 'HR_ASSIGNED', label: 'HR Assigned' }]} />
                <FormInput label="Max Carry Forward" type="number" value={typeForm.maxCarryForwardDays} onChange={(e) => setTypeForm({ ...typeForm, maxCarryForwardDays: e.target.value })} />
                <FormSelect label="Paid" value={String(typeForm.isPaid)} onChange={(e) => setTypeForm({ ...typeForm, isPaid: e.target.value === 'true' })} options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} />
                <FormSelect label="Comp-Off Req Att." value={String(typeForm.compOffRequireAttendance)} onChange={(e) => setTypeForm({ ...typeForm, compOffRequireAttendance: e.target.value === 'true' })} options={[{ value: 'false', label: 'No' }, { value: 'true', label: 'Yes' }]} />
                <FormInput label="Comp-Off Min Mins" type="number" value={typeForm.compOffMinWorkMinutes} onChange={(e) => setTypeForm({ ...typeForm, compOffMinWorkMinutes: e.target.value })} placeholder="Optional (e.g. 240)" />
                <Button type="submit" variant="primary" loading={submitting}><Plus size={15} /> Create Type</Button>
              </form>
            </Card>

            <Card title="HR-Assigned Leave Eligibility">
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
                <FormSelect
                  label="HR-Assigned Leave Type"
                  value={eligLeaveTypeId}
                  onChange={(e) => {
                    setEligLeaveTypeId(e.target.value);
                    loadEligibility(e.target.value);
                  }}
                  options={[
                    { value: '', label: 'Select HR-Assigned Leave Type' },
                    ...leaveTypes.filter((t) => t.eligibilityMode === 'HR_ASSIGNED').map((t) => ({ value: t.id, label: `${t.name} (${t.code})` })),
                  ]}
                />
                {eligLeaveTypeId && (
                  <>
                    <FormSelect
                      label="Employee"
                      value={eligTargetEmployeeId}
                      onChange={(e) => setEligTargetEmployeeId(e.target.value)}
                      options={[{ value: '', label: 'Select Employee' }, ...employees.map((emp) => ({ value: emp.id, label: `${emp.name} (${emp.employeeId})` }))]}
                    />
                    <Button
                      variant="primary"
                      loading={submitting}
                      disabled={!eligTargetEmployeeId}
                      onClick={async () => {
                        const ok = await apiMutate(`/api/admin/leave/types/${eligLeaveTypeId}/eligibility`, 'POST', { employeeId: eligTargetEmployeeId }, 'Eligibility granted.');
                        if (ok) {
                          setEligTargetEmployeeId('');
                          await loadEligibility(eligLeaveTypeId);
                        }
                      }}
                    >
                      Grant Eligibility
                    </Button>
                  </>
                )}
              </div>
              {eligLeaveTypeId && (
                <DataTable
                  rows={eligEmployees}
                  rowKey="id"
                  columns={[
                    { key: 'employee', label: 'Employee', render: (row) => `${row.employee?.name || '—'} (${row.employee?.employeeId || ''})` },
                    { key: 'department', label: 'Department', render: (row) => row.employee?.department || '—' },
                    {
                      key: 'actions',
                      label: 'Revoke',
                      render: (row) => (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={async () => {
                            const ok = await apiMutate(`/api/admin/leave/types/${eligLeaveTypeId}/eligibility?employeeId=${encodeURIComponent(row.employeeId)}`, 'DELETE', null, 'Eligibility revoked.');
                            if (ok) await loadEligibility(eligLeaveTypeId);
                          }}
                        >
                          Revoke
                        </Button>
                      ),
                    },
                  ]}
                />
              )}
            </Card>

            <Card title="Configured Leave Types">
              <DataTable
                rows={leaveTypes}
                rowKey="id"
                columns={[
                  { key: 'code', label: 'Code' },
                  { key: 'name', label: 'Name' },
                  { key: 'annualAllocation', label: 'Annual Days' },
                  { key: 'isPaid', label: 'Paid', render: (t) => (t.isPaid ? 'Yes' : 'No') },
                  { key: 'carryForwardAllowed', label: 'Carry Forward', render: (t) => (t.carryForwardAllowed ? `Max ${t.maxCarryForwardDays}d` : 'No') },
                  {
                    key: 'isActive',
                    label: 'Status',
                    render: (t) => (
                      <Button variant="secondary" size="sm" onClick={() => apiMutate(`/api/admin/leave/types/${t.id}`, 'PATCH', { isActive: !t.isActive }, 'Leave type updated.')}>
                        {t.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    ),
                  },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'balances' && (
          <>
            <Card title="Initialize Annual Balances (Annual-Accrual Types)">
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <FormInput label="Year" type="number" value={initYear} onChange={(e) => setInitYear(e.target.value)} />
                <Button variant="primary" loading={submitting} onClick={() => apiMutate('/api/admin/leave/balances/initialize', 'POST', { year: Number(initYear) }, `Initialized balances for ${initYear}.`)}>
                  <CheckCircle2 size={15} /> Initialize All Active Employees
                </Button>
              </div>
            </Card>

            <Card title="Monthly Leave Accrual (Monthly-Accrual Types)" subtitle="Previews and executes idempotent monthly accrual for leave types with accrualFrequency = MONTHLY">
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <FormInput label="Year" type="number" value={accrualPeriod.year} onChange={(e) => setAccrualPeriod({ ...accrualPeriod, year: e.target.value })} />
                <FormInput label="Month (1-12)" type="number" min="1" max="12" value={accrualPeriod.month} onChange={(e) => setAccrualPeriod({ ...accrualPeriod, month: e.target.value })} />
                <Button variant="secondary" loading={submitting} onClick={handlePreviewAccrual}>Preview Monthly Accrual</Button>
                <Button variant="primary" loading={submitting} onClick={() => apiMutate('/api/admin/leave/accruals', 'POST', { year: Number(accrualPeriod.year), month: Number(accrualPeriod.month) }, 'Monthly accrual executed.')}>
                  Execute Monthly Accrual
                </Button>
              </div>
              {accrualPreview && (
                <div style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Period <strong>{accrualPreview.periodKey}</strong>: Eligible to Accrue: <strong>{accrualPreview.eligibleToAccrueCount}</strong> • Already Accrued: <strong>{accrualPreview.alreadyAccruedCount}</strong> • Total Days: <strong>{accrualPreview.totalDaysToAccrue}</strong>
                </div>
              )}
            </Card>

            <Card title="Adjust Employee Balance">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await apiMutate(
                    '/api/admin/leave/balances/adjust',
                    'POST',
                    {
                      ...adjForm,
                      year: Number(adjForm.year),
                      deltaDays: Number(adjForm.deltaDays),
                    },
                    'Balance adjusted.'
                  );
                  if (ok) setAdjForm({ ...adjForm, deltaDays: '', reason: '' });
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
              >
                <FormSelect label="Employee" required value={adjForm.employeeId} onChange={(e) => setAdjForm({ ...adjForm, employeeId: e.target.value })} options={[{ value: '', label: 'Select Employee' }, ...employees.map((e) => ({ value: e.id, label: `${e.name} (${e.employeeId})` }))]} />
                <FormSelect label="Leave Type" required value={adjForm.leaveTypeId} onChange={(e) => setAdjForm({ ...adjForm, leaveTypeId: e.target.value })} options={[{ value: '', label: 'Select Leave Type' }, ...leaveTypes.map((t) => ({ value: t.id, label: t.name }))]} />
                <FormInput label="Year" type="number" required value={adjForm.year} onChange={(e) => setAdjForm({ ...adjForm, year: e.target.value })} />
                <FormInput label="Delta Days (+/-)" type="number" step="0.5" required value={adjForm.deltaDays} onChange={(e) => setAdjForm({ ...adjForm, deltaDays: e.target.value })} />
                <FormInput label="Reason" required value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} />
                <Button type="submit" variant="primary" loading={submitting}>Apply Adjustment</Button>
              </form>
            </Card>

            <Card title="Leave Balances">
              <DataTable
                rows={balances}
                rowKey="id"
                columns={[
                  { key: 'employee', label: 'Employee', render: (b) => `${b.employee?.name || '—'} (${b.employee?.employeeId || ''})` },
                  { key: 'leaveType', label: 'Type', render: (b) => b.leaveType?.name || '—' },
                  { key: 'year', label: 'Year' },
                  { key: 'allocatedDays', label: 'Allocated' },
                  { key: 'carriedForwardDays', label: 'Carried Forward' },
                  { key: 'usedDays', label: 'Used' },
                  { key: 'availableDays', label: 'Available' },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'calendar' && (
          <>
            <Card title="Add Holiday">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await apiMutate('/api/admin/leave/holidays', 'POST', holForm, 'Holiday created.');
                  if (ok) setHolForm({ name: '', dateKey: '', location: 'ALL', isOptional: false });
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
              >
                <FormInput label="Name" required value={holForm.name} onChange={(e) => setHolForm({ ...holForm, name: e.target.value })} />
                <FormInput label="Date" type="date" required value={holForm.dateKey} onChange={(e) => setHolForm({ ...holForm, dateKey: e.target.value })} />
                <FormInput label="Location" value={holForm.location} onChange={(e) => setHolForm({ ...holForm, location: e.target.value })} />
                <FormSelect label="Optional" value={String(holForm.isOptional)} onChange={(e) => setHolForm({ ...holForm, isOptional: e.target.value === 'true' })} options={[{ value: 'false', label: 'Mandatory' }, { value: 'true', label: 'Optional' }]} />
                <Button type="submit" variant="primary" loading={submitting}>Add Holiday</Button>
              </form>
            </Card>

            <Card title="Holidays">
              <DataTable
                rows={holidays}
                rowKey="id"
                columns={[
                  { key: 'dateKey', label: 'Date' },
                  { key: 'name', label: 'Name' },
                  { key: 'location', label: 'Location' },
                  { key: 'isOptional', label: 'Type', render: (h) => (h.isOptional ? 'Optional' : 'Mandatory') },
                  {
                    key: 'actions',
                    label: 'Delete',
                    render: (h) => (
                      <Button variant="ghost" size="sm" onClick={() => apiMutate(`/api/admin/leave/holidays/${h.id}`, 'DELETE', null, 'Holiday deleted.')}>
                        <Trash2 size={14} />
                      </Button>
                    ),
                  },
                ]}
              />
            </Card>

            <Card title="Work Schedule Policies">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const days = schedForm.weekendDays.split(',').map((d) => Number(d.trim())).filter((n) => !Number.isNaN(n));
                  apiMutate('/api/admin/leave/schedules', 'POST', { location: schedForm.location, weekendDays: days, isActive: true }, 'Work schedule saved.');
                }}
                style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: '1rem' }}
              >
                <FormInput label="Location" required value={schedForm.location} onChange={(e) => setSchedForm({ ...schedForm, location: e.target.value })} />
                <FormInput label="Weekend Days (0=Sun..6=Sat)" required value={schedForm.weekendDays} onChange={(e) => setSchedForm({ ...schedForm, weekendDays: e.target.value })} />
                <Button type="submit" variant="primary" loading={submitting}>Save Schedule</Button>
              </form>
              <DataTable
                rows={schedules}
                rowKey="id"
                columns={[
                  { key: 'location', label: 'Location' },
                  { key: 'weekendDays', label: 'Weekend Days', render: (s) => (s.weekendDays || []).join(', ') },
                  { key: 'isActive', label: 'Active', render: (s) => (s.isActive ? 'Yes' : 'No') },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'compoff_wfh' && (
          <>
            <Card title="Grant Comp-Off Attendance Exception (HR Override)">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await apiMutate(
                    '/api/admin/leave/comp-off/exception',
                    'POST',
                    {
                      ...coExceptionForm,
                      requestedDays: Number(coExceptionForm.requestedDays),
                    },
                    'Comp-Off attendance exception created.'
                  );
                  if (ok) {
                    setCoExceptionForm({ employeeId: '', workDateKey: '', requestedDays: 1, reason: '', hrOverrideReason: '' });
                  }
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
              >
                <FormSelect label="Employee" required value={coExceptionForm.employeeId} onChange={(e) => setCoExceptionForm({ ...coExceptionForm, employeeId: e.target.value })} options={[{ value: '', label: 'Select Employee' }, ...employees.map((e) => ({ value: e.id, label: `${e.name} (${e.employeeId})` }))]} />
                <FormInput label="Work Date" type="date" required value={coExceptionForm.workDateKey} onChange={(e) => setCoExceptionForm({ ...coExceptionForm, workDateKey: e.target.value })} />
                <FormSelect label="Days" value={String(coExceptionForm.requestedDays)} onChange={(e) => setCoExceptionForm({ ...coExceptionForm, requestedDays: Number(e.target.value) })} options={[{ value: '1', label: '1.0' }, { value: '0.5', label: '0.5' }]} />
                <FormInput label="Work Reason" required value={coExceptionForm.reason} onChange={(e) => setCoExceptionForm({ ...coExceptionForm, reason: e.target.value })} placeholder="Weekend support" />
                <FormInput label="HR Override Reason" required value={coExceptionForm.hrOverrideReason} onChange={(e) => setCoExceptionForm({ ...coExceptionForm, hrOverrideReason: e.target.value })} placeholder="Biometric/punch missed; verified by manager" />
                <Button type="submit" variant="primary" loading={submitting}>Create Exception</Button>
              </form>
            </Card>

            <Card title="Comp-Off Requests (Admin)">
              <DataTable
                rows={compOffReqs}
                rowKey="id"
                columns={[
                  { key: 'employee', label: 'Employee', render: (r) => r.employee?.name || '—' },
                  { key: 'workDateKey', label: 'Work Date' },
                  { key: 'requestedDays', label: 'Days' },
                  { key: 'attendanceVerified', label: 'Att. Verified', render: (r) => (r.hrOverrideUsed ? 'HR Override' : r.attendanceVerified ? 'Yes' : 'No') },
                  { key: 'reason', label: 'Reason' },
                  { key: 'status', label: 'Status' },
                ]}
              />
            </Card>

            <Card title="Comp-Off Credits Ledger (Admin)">
              <DataTable
                rows={compOffCredits}
                rowKey="id"
                columns={[
                  { key: 'employee', label: 'Employee', render: (c) => `${c.employee?.name || '—'} (${c.employee?.employeeId || ''})` },
                  { key: 'earnedDateKey', label: 'Earned Date' },
                  { key: 'expiresAtKey', label: 'Expires At' },
                  { key: 'daysTotal', label: 'Total' },
                  { key: 'daysAvailable', label: 'Available' },
                  { key: 'daysUsed', label: 'Used' },
                  { key: 'daysExpired', label: 'Expired' },
                  { key: 'status', label: 'Status' },
                ]}
              />
            </Card>

            <Card title="WFH Requests (Admin)">
              <DataTable
                rows={wfhReqs}
                rowKey="id"
                columns={[
                  { key: 'employee', label: 'Employee', render: (r) => r.employee?.name || '—' },
                  { key: 'dates', label: 'Dates', render: (r) => `${r.startDateKey} → ${r.endDateKey}` },
                  { key: 'status', label: 'Status' },
                ]}
              />
            </Card>

            <Card title={wfhPolicyForm.id ? 'Edit WFH Policy' : 'Create WFH Policy'}>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const payload = {
                    name: wfhPolicyForm.name,
                    maxDaysPerMonth: Number(wfhPolicyForm.maxDaysPerMonth),
                    maxConsecutiveDays: Number(wfhPolicyForm.maxConsecutiveDays),
                    allowHalfDay: Boolean(wfhPolicyForm.allowHalfDay),
                    requiresApproval: Boolean(wfhPolicyForm.requiresApproval),
                    allowExceptionWithApproval: Boolean(wfhPolicyForm.allowExceptionWithApproval),
                    isActive: Boolean(wfhPolicyForm.isActive),
                  };
                  const ok = wfhPolicyForm.id
                    ? await apiMutate(`/api/admin/leave/wfh/policies/${wfhPolicyForm.id}`, 'PATCH', payload, 'WFH policy updated.')
                    : await apiMutate('/api/admin/leave/wfh/policies', 'POST', payload, 'WFH policy created.');
                  if (ok) {
                    setWfhPolicyForm({ id: '', name: 'Default WFH Policy', maxDaysPerMonth: 4, maxConsecutiveDays: 2, allowHalfDay: true, requiresApproval: true, allowExceptionWithApproval: false, isActive: true });
                  }
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '1rem' }}
              >
                <FormInput label="Policy Name" required value={wfhPolicyForm.name} onChange={(e) => setWfhPolicyForm({ ...wfhPolicyForm, name: e.target.value })} />
                <FormInput label="Max Days / Month" type="number" required value={wfhPolicyForm.maxDaysPerMonth} onChange={(e) => setWfhPolicyForm({ ...wfhPolicyForm, maxDaysPerMonth: e.target.value })} />
                <FormInput label="Max Consecutive" type="number" required value={wfhPolicyForm.maxConsecutiveDays} onChange={(e) => setWfhPolicyForm({ ...wfhPolicyForm, maxConsecutiveDays: e.target.value })} />
                <FormSelect label="Requires Approval" value={String(wfhPolicyForm.requiresApproval)} onChange={(e) => setWfhPolicyForm({ ...wfhPolicyForm, requiresApproval: e.target.value === 'true' })} options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'Auto-Approve' }]} />
                <FormSelect label="Active" value={String(wfhPolicyForm.isActive)} onChange={(e) => setWfhPolicyForm({ ...wfhPolicyForm, isActive: e.target.value === 'true' })} options={[{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }]} />
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <Button type="submit" variant="primary" loading={submitting}>{wfhPolicyForm.id ? 'Update Policy' : 'Create Policy'}</Button>
                  {wfhPolicyForm.id && (
                    <Button type="button" variant="secondary" onClick={() => setWfhPolicyForm({ id: '', name: 'Default WFH Policy', maxDaysPerMonth: 4, maxConsecutiveDays: 2, allowHalfDay: true, requiresApproval: true, allowExceptionWithApproval: false, isActive: true })}>Cancel</Button>
                  )}
                </div>
              </form>
              <DataTable
                rows={wfhPolicies}
                rowKey="id"
                columns={[
                  { key: 'name', label: 'Policy' },
                  { key: 'maxDaysPerMonth', label: 'Max Days/Month' },
                  { key: 'maxConsecutiveDays', label: 'Max Consecutive' },
                  { key: 'requiresApproval', label: 'Requires Approval', render: (p) => (p.requiresApproval ? 'Yes' : 'Auto-Approve') },
                  { key: 'isActive', label: 'Active', render: (p) => (p.isActive ? 'Active' : 'Inactive') },
                  {
                    key: 'edit',
                    label: 'Edit',
                    render: (p) => (
                      <Button variant="secondary" size="sm" onClick={() => setWfhPolicyForm({ id: p.id, name: p.name, maxDaysPerMonth: p.maxDaysPerMonth, maxConsecutiveDays: p.maxConsecutiveDays, allowHalfDay: p.allowHalfDay, requiresApproval: p.requiresApproval, allowExceptionWithApproval: p.allowExceptionWithApproval, isActive: p.isActive })}>
                        Edit
                      </Button>
                    ),
                  },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'rollover' && (
          <>
            <Card title="Annual Leave Rollover Preview & Execution">
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <FormInput label="Source Year" type="number" value={rolloverYears.sourceYear} onChange={(e) => setRolloverYears({ ...rolloverYears, sourceYear: e.target.value })} />
                <FormInput label="Target Year" type="number" value={rolloverYears.targetYear} onChange={(e) => setRolloverYears({ ...rolloverYears, targetYear: e.target.value })} />
                <Button variant="secondary" loading={submitting} onClick={handlePreviewRollover}>Preview Rollover</Button>
                <Button
                  variant="primary"
                  loading={submitting}
                  onClick={() =>
                    apiMutate(
                      '/api/admin/leave/rollover',
                      'POST',
                      { sourceYear: Number(rolloverYears.sourceYear), targetYear: Number(rolloverYears.targetYear), confirm: true },
                      'Annual rollover executed.'
                    )
                  }
                >
                  <ShieldCheck size={15} /> Execute Rollover
                </Button>
              </div>
              {rolloverPreview && (
                <div style={{ marginTop: '0.85rem', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                  Preview ({rolloverPreview.idempotencyKey}): Eligible Employees: <strong>{rolloverPreview.summary.totalEligibleEmployees}</strong> • Eligible Items: <strong>{rolloverPreview.summary.totalEligibleItems}</strong> • Total Expected Carry-Forward Days: <strong>{rolloverPreview.summary.totalExpectedRolloverDays}</strong>
                </div>
              )}
            </Card>

            <Card title="Rollover Runs History">
              <DataTable
                rows={rolloverRuns}
                rowKey="id"
                columns={[
                  { key: 'idempotencyKey', label: 'Run Key' },
                  { key: 'status', label: 'Status' },
                  { key: 'progress', label: 'Applied / Total', render: (r) => `${r.appliedItems} / ${r.totalItems} (Failed: ${r.failedItems})` },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (r) => (
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <Button variant="secondary" size="sm" onClick={() => handleViewRolloverDetails(r.id)}>
                          View Items
                        </Button>
                        {r.status !== 'COMPLETED' && (
                          <Button variant="primary" size="sm" onClick={() => apiMutate(`/api/admin/leave/rollover/${r.id}/resume`, 'POST', {}, 'Rollover resumed.')}>
                            Resume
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

        {tab === 'reports' && (
          <Card title="Leave Reports & CSV Exports">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '1rem' }}>
              <FormSelect
                label="Report Type"
                value={reportFilter.reportType}
                onChange={(e) => setReportFilter({ ...reportFilter, reportType: e.target.value, page: 1 })}
                options={[
                  { value: 'BALANCE_REGISTER', label: 'Leave Balance Register' },
                  { value: 'UTILIZATION', label: 'Leave Utilization Report' },
                  { value: 'DEPARTMENT_ABSENCE', label: 'Department-wise Absence' },
                  { value: 'PENDING_APPROVALS', label: 'Pending Approvals Report' },
                  { value: 'COMPOFF_REPORT', label: 'Comp-Off Credit & Usage' },
                  { value: 'WFH_UTILIZATION', label: 'WFH Utilization Report' },
                  { value: 'UNPAID_LOP_SUMMARY', label: 'Unpaid Leave / LOP Summary' },
                ]}
              />
              <FormInput label="Year" type="number" value={reportFilter.year} onChange={(e) => setReportFilter({ ...reportFilter, year: e.target.value, page: 1 })} />
              <FormInput label="Start Date" type="date" value={reportFilter.startDateKey} onChange={(e) => setReportFilter({ ...reportFilter, startDateKey: e.target.value, page: 1 })} />
              <FormInput label="End Date" type="date" value={reportFilter.endDateKey} onChange={(e) => setReportFilter({ ...reportFilter, endDateKey: e.target.value, page: 1 })} />
              <FormInput label="Department" value={reportFilter.department} onChange={(e) => setReportFilter({ ...reportFilter, department: e.target.value, page: 1 })} placeholder="Optional" />
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <Button variant="primary" onClick={() => loadReport(1)}>Run Report</Button>
                <a
                  href={`/api/admin/leave/reports?${new URLSearchParams({
                    reportType: reportFilter.reportType,
                    year: reportFilter.year,
                    ...(reportFilter.startDateKey ? { startDateKey: reportFilter.startDateKey } : {}),
                    ...(reportFilter.endDateKey ? { endDateKey: reportFilter.endDateKey } : {}),
                    ...(reportFilter.department ? { department: reportFilter.department } : {}),
                    format: 'csv',
                  }).toString()}`}
                  style={{ display: 'inline-flex', alignItems: 'center', padding: '0.45rem 0.8rem', borderRadius: '0.4rem', border: '1px solid var(--border-subtle, #cbd5e1)', fontSize: '0.85rem', textDecoration: 'none' }}
                >
                  Export CSV
                </a>
              </div>
            </div>
            {reportData.columns.length > 0 && (
              <>
                <DataTable
                  rows={reportData.rows}
                  rowKey="id"
                  columns={reportData.columns}
                />
                {reportData.pagination && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', fontSize: '0.85rem' }}>
                    <span>Page {reportData.pagination.page} of {reportData.pagination.totalPages} ({reportData.pagination.total} rows)</span>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <Button variant="secondary" size="sm" disabled={reportData.pagination.page <= 1} onClick={() => { const p = reportData.pagination.page - 1; setReportFilter({ ...reportFilter, page: p }); loadReport(p); }}>Prev</Button>
                      <Button variant="secondary" size="sm" disabled={reportData.pagination.page >= reportData.pagination.totalPages} onClick={() => { const p = reportData.pagination.page + 1; setReportFilter({ ...reportFilter, page: p }); loadReport(p); }}>Next</Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </Card>
        )}
      </div>

      <Modal open={Boolean(rolloverDetailModal)} onClose={() => setRolloverDetailModal(null)} title="Rollover Run Item Results">
        {rolloverDetailModal && (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              Run: <strong>{rolloverDetailModal.run?.idempotencyKey}</strong> • Status: <strong>{rolloverDetailModal.run?.status}</strong>
            </div>
            <DataTable
              rows={rolloverDetailModal.items || []}
              rowKey="id"
              columns={[
                { key: 'employee', label: 'Employee', render: (i) => `${i.employee?.name || '—'} (${i.employee?.employeeId || ''})` },
                { key: 'leaveType', label: 'Type', render: (i) => i.leaveType?.code || '—' },
                { key: 'sourceAvailableDays', label: 'Source Avail' },
                { key: 'carriedForwardDays', label: 'Carried' },
                { key: 'forfeitedDays', label: 'Forfeited' },
                { key: 'status', label: 'Status' },
              ]}
            />
          </div>
        )}
      </Modal>

      <Modal open={Boolean(reassignModal)} onClose={() => setReassignModal(null)} title="Reassign Leave Request Manager">
        {reassignModal && (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            <FormSelect
              label="New Manager"
              value={newManagerId}
              onChange={(e) => setNewManagerId(e.target.value)}
              options={[
                { value: '', label: 'Select Manager' },
                ...employees
                  .filter((e) => ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'].includes(e.role) && e.id !== reassignModal.employeeId)
                  .map((e) => ({ value: e.id, label: `${e.name} (${e.employeeId})` })),
              ]}
            />
            <FormTextarea label="Reason / Comment" value={reassignComment} onChange={(e) => setReassignComment(e.target.value)} />
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <Button variant="secondary" onClick={() => setReassignModal(null)}>Cancel</Button>
              <Button
                variant="primary"
                loading={submitting}
                onClick={async () => {
                  const ok = await apiMutate(
                    `/api/admin/leave/requests/${reassignModal.id}/reassign`,
                    'PATCH',
                    { newManagerId, comment: reassignComment || undefined },
                    'Leave request reassigned.'
                  );
                  if (ok) setReassignModal(null);
                }}
              >
                Reassign
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
