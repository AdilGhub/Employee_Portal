'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  IndianRupee,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Card,
  DataTable,
  ErrorState,
  FormInput,
  FormSelect,
  LoadingSkeleton,
  PageHeader,
  StatCard,
  StatusBadge,
  Tabs,
} from '../ui';

function fmtInr(paise) {
  const inr = Math.round(Number(paise || 0)) / 100;
  return `₹${inr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function AdminPayrollClient() {
  const [tab, setTab] = useState('runs');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [runs, setRuns] = useState([]);
  const [preview, setPreview] = useState(null);
  const [structures, setStructures] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [settings, setSettings] = useState(null);
  const [taxConfigs, setTaxConfigs] = useState([]);
  const [declarations, setDeclarations] = useState([]);
  const [report, setReport] = useState(null);

  const now = new Date();
  const defaultPeriod = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const [periodKey, setPeriodKey] = useState(defaultPeriod);

  const [structForm, setStructForm] = useState({
    employeeId: '',
    effectiveFromDateKey: '',
    basicInr: '',
    hraInr: '0',
    specialAllowanceInr: '0',
    otherEarningsInr: '0',
    pfEligible: true,
    esiEligible: false,
    ptEligible: false,
    revisionReason: '',
  });

  const [profileForm, setProfileForm] = useState({
    employeeId: '',
    pan: '',
    bankAccount: '',
    bankName: '',
    ifscCode: '',
  });

  const [adjForm, setAdjForm] = useState({
    runId: '',
    employeeId: '',
    type: 'ARREARS',
    deltaNetInr: '',
    reason: '',
  });

  const [settingsForm, setSettingsForm] = useState({
    name: 'Default Indian Payroll Policy',
    pfEnabled: true,
    pfEmployeeRateBps: 1200,
    pfEmployerRateBps: 1200,
    pfWageCeilingInr: 15000,
    esiEnabled: true,
    esiEmployeeRateBps: 75,
    esiEmployerRateBps: 325,
    esiGrossCeilingInr: 21000,
    ptEnabled: false,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [runRes, strRes, empRes, setRes, taxRes, repRes] = await Promise.all([
        fetch('/api/admin/payroll/runs', { cache: 'no-store' }),
        fetch('/api/admin/payroll/structures?currentOnly=false', { cache: 'no-store' }),
        fetch('/api/employees', { cache: 'no-store' }),
        fetch('/api/admin/payroll/settings', { cache: 'no-store' }),
        fetch('/api/admin/payroll/tax', { cache: 'no-store' }),
        fetch('/api/admin/payroll/reports', { cache: 'no-store' }),
      ]);

      const runJson = await runRes.json();
      if (!runRes.ok) throw new Error(runJson.error || 'Failed to load payroll runs.');
      setRuns(runJson.runs || []);
      if (strRes.ok) setStructures((await strRes.json()).structures || []);
      if (empRes.ok) setEmployees((await empRes.json()).employees || []);
      if (setRes.ok) {
        const sj = await setRes.json();
        setSettings(sj.settings || null);
      }
      if (taxRes.ok) {
        const tj = await taxRes.json();
        setTaxConfigs(tj.taxConfigs || []);
        setDeclarations(tj.declarations || []);
      }
      if (repRes.ok) setReport(await repRes.json());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function apiMutate(url, method, body, okMsg) {
    setSubmitting(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed.');
      toast.success(okMsg);
      await loadAll();
      return data;
    } catch (err) {
      toast.error(err.message);
      return null;
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePreview() {
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/payroll/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ periodKey, previewOnly: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Preview failed.');
      setPreview(data.preview);
      toast.success(`Preview calculated for ${periodKey}.`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const tabs = [
    { id: 'runs', label: `Payroll Runs (${runs.length})` },
    { id: 'structures', label: 'Salary Structures & Profiles' },
    { id: 'tax', label: `Tax Management (${declarations.length})` },
    { id: 'reports', label: 'Reports & Settings' },
  ];

  if (loading) {
    return (
      <div>
        <PageHeader title="Payroll Management" breadcrumbs={[{ label: 'Admin Portal', href: '/admin/dashboard' }, { label: 'Payroll' }]} />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader title="Payroll Management" breadcrumbs={[{ label: 'Admin Portal', href: '/admin/dashboard' }, { label: 'Payroll' }]} />
        <ErrorState message={error} onRetry={loadAll} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Payroll Management"
        subtitle="Restricted: FINANCE_ADMIN & SUPER_ADMIN • Salary structures, Indian statutory payroll runs, payslips, tax, and CSV exports."
        breadcrumbs={[
          { label: 'Admin Portal', href: '/admin/dashboard' },
          { label: 'Payroll' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={loadAll}>
            <RefreshCw size={15} /> Refresh
          </Button>
        }
      />

      <div className="ds-stat-grid">
        <StatCard label="Payroll Runs" value={runs.length} meta={`${runs.filter((r) => r.status === 'FINALIZED').length} finalized`} icon={Play} accent="teal" />
        <StatCard label="Current Structures" value={structures.filter((s) => s.isCurrent).length} meta={`${structures.length} total revisions`} icon={Sliders} />
        <StatCard label="Total Net Disbursed" value={`₹${Number(report?.summary?.totalNetPayInr || 0).toLocaleString('en-IN')}`} meta={`LOP: ${report?.summary?.totalLopDays || 0} days`} icon={IndianRupee} />
        <StatCard label="Statutory Policy" value={settings ? settings.name : 'Not Configured'} meta={settings ? `PF ${settings.pfEnabled ? 'On' : 'Off'} • ESI ${settings.esiEnabled ? 'On' : 'Off'}` : 'Configure below'} icon={ShieldCheck} accent="teal" />
      </div>

      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} />

      <div style={{ marginTop: '1rem', display: 'grid', gap: '1.25rem' }}>
        {tab === 'runs' && (
          <>
            <Card title="Process Monthly Payroll Run">
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <FormInput label="Period (YYYY-MM)" value={periodKey} onChange={(e) => setPeriodKey(e.target.value)} placeholder="2026-04" />
                <Button variant="secondary" loading={submitting} onClick={handlePreview}>Preview Run</Button>
                <Button
                  variant="primary"
                  loading={submitting}
                  onClick={() => apiMutate('/api/admin/payroll/runs', 'POST', { periodKey, previewOnly: false }, `Payroll run computed for ${periodKey}.`)}
                >
                  <Play size={15} /> Compute / Save Draft Run
                </Button>
              </div>
              {preview && (
                <div style={{ marginTop: '0.85rem', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
                  Preview {preview.periodKey} (FY {preview.financialYear}): Employees <strong>{preview.totals.totalEmployees}</strong> • Gross <strong>{fmtInr(preview.totals.totalGrossPaise)}</strong> • Net <strong>{fmtInr(preview.totals.totalNetPayPaise)}</strong> • LOP Days <strong>{preview.totals.totalLopDays}</strong>
                </div>
              )}
            </Card>

            <Card title="Payroll Runs">
              <DataTable
                rows={runs}
                rowKey="id"
                columns={[
                  { key: 'periodKey', label: 'Period' },
                  { key: 'financialYear', label: 'FY' },
                  { key: 'totalEmployees', label: 'Employees' },
                  { key: 'totalGrossPaise', label: 'Gross', render: (r) => fmtInr(r.totalGrossPaise) },
                  { key: 'totalNetPayPaise', label: 'Net Pay', render: (r) => fmtInr(r.totalNetPayPaise) },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (r) => <StatusBadge variant={r.status === 'FINALIZED' ? 'success' : 'warning'}>{r.status}</StatusBadge>,
                  },
                  {
                    key: 'actions',
                    label: 'Workflow',
                    render: (r) => (
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {r.status === 'DRAFT' && (
                          <Button variant="secondary" size="sm" onClick={() => apiMutate(`/api/admin/payroll/runs/${r.id}/status`, 'PATCH', { status: 'IN_REVIEW' }, 'Moved to review.')}>
                            Submit Review
                          </Button>
                        )}
                        {['DRAFT', 'IN_REVIEW'].includes(r.status) && (
                          <Button variant="secondary" size="sm" onClick={() => apiMutate(`/api/admin/payroll/runs/${r.id}/status`, 'PATCH', { status: 'APPROVED' }, 'Run approved.')}>
                            Approve
                          </Button>
                        )}
                        {r.status === 'APPROVED' && (
                          <Button variant="primary" size="sm" onClick={() => apiMutate(`/api/admin/payroll/runs/${r.id}/status`, 'PATCH', { status: 'FINALIZED' }, 'Run finalized & payslips generated.')}>
                            Finalize &amp; Issue Payslips
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>

            <Card title="Controlled Post-Finalization Adjustment">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!adjForm.runId) return;
                  const ok = await apiMutate(
                    `/api/admin/payroll/runs/${adjForm.runId}/adjustments`,
                    'POST',
                    {
                      employeeId: adjForm.employeeId,
                      type: adjForm.type,
                      deltaNetInr: Number(adjForm.deltaNetInr),
                      reason: adjForm.reason,
                    },
                    'Payroll adjustment recorded.'
                  );
                  if (ok) setAdjForm({ ...adjForm, deltaNetInr: '', reason: '' });
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
              >
                <FormSelect
                  label="Finalized Run"
                  required
                  value={adjForm.runId}
                  onChange={(e) => setAdjForm({ ...adjForm, runId: e.target.value })}
                  options={[
                    { value: '', label: 'Select Run' },
                    ...runs.filter((r) => r.status === 'FINALIZED').map((r) => ({ value: r.id, label: r.periodKey })),
                  ]}
                />
                <FormSelect
                  label="Employee"
                  required
                  value={adjForm.employeeId}
                  onChange={(e) => setAdjForm({ ...adjForm, employeeId: e.target.value })}
                  options={[
                    { value: '', label: 'Select Employee' },
                    ...employees.map((emp) => ({ value: emp.id, label: `${emp.name} (${emp.employeeId})` })),
                  ]}
                />
                <FormSelect
                  label="Type"
                  value={adjForm.type}
                  onChange={(e) => setAdjForm({ ...adjForm, type: e.target.value })}
                  options={[
                    { value: 'ARREARS', label: 'Arrears' },
                    { value: 'BONUS', label: 'Bonus' },
                    { value: 'RECOVERY', label: 'Recovery' },
                    { value: 'STATUTORY_CORRECTION', label: 'Statutory Correction' },
                    { value: 'OTHER', label: 'Other' },
                  ]}
                />
                <FormInput label="Delta Net (INR)" type="number" step="0.01" required value={adjForm.deltaNetInr} onChange={(e) => setAdjForm({ ...adjForm, deltaNetInr: e.target.value })} />
                <FormInput label="Reason" required value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} />
                <Button type="submit" variant="primary" loading={submitting}>Add Adjustment</Button>
              </form>
            </Card>
          </>
        )}

        {tab === 'structures' && (
          <>
            <Card title="Create / Revise Employee Salary Structure">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await apiMutate(
                    '/api/admin/payroll/structures',
                    'POST',
                    {
                      ...structForm,
                      basicInr: Number(structForm.basicInr),
                      hraInr: Number(structForm.hraInr || 0),
                      specialAllowanceInr: Number(structForm.specialAllowanceInr || 0),
                      otherEarningsInr: Number(structForm.otherEarningsInr || 0),
                    },
                    'Salary structure saved.'
                  );
                  if (ok) setStructForm({ ...structForm, basicInr: '', revisionReason: '' });
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
              >
                <FormSelect
                  label="Employee"
                  required
                  value={structForm.employeeId}
                  onChange={(e) => setStructForm({ ...structForm, employeeId: e.target.value })}
                  options={[
                    { value: '', label: 'Select Employee' },
                    ...employees.map((emp) => ({ value: emp.id, label: `${emp.name} (${emp.employeeId})` })),
                  ]}
                />
                <FormInput label="Effective From" type="date" required value={structForm.effectiveFromDateKey} onChange={(e) => setStructForm({ ...structForm, effectiveFromDateKey: e.target.value })} />
                <FormInput label="Basic (INR)" type="number" required value={structForm.basicInr} onChange={(e) => setStructForm({ ...structForm, basicInr: e.target.value })} />
                <FormInput label="HRA (INR)" type="number" value={structForm.hraInr} onChange={(e) => setStructForm({ ...structForm, hraInr: e.target.value })} />
                <FormInput label="Special Allow (INR)" type="number" value={structForm.specialAllowanceInr} onChange={(e) => setStructForm({ ...structForm, specialAllowanceInr: e.target.value })} />
                <FormInput label="Other Earn (INR)" type="number" value={structForm.otherEarningsInr} onChange={(e) => setStructForm({ ...structForm, otherEarningsInr: e.target.value })} />
                <FormInput label="Revision Reason" value={structForm.revisionReason} onChange={(e) => setStructForm({ ...structForm, revisionReason: e.target.value })} />
                <Button type="submit" variant="primary" loading={submitting}><Plus size={15} /> Save Structure</Button>
              </form>
            </Card>

            <Card title="Update Employee Masked Financial Profile (PAN / Bank)">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  apiMutate('/api/admin/payroll/financial-profiles', 'POST', profileForm, 'Financial profile updated.');
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
              >
                <FormSelect
                  label="Employee"
                  required
                  value={profileForm.employeeId}
                  onChange={(e) => setProfileForm({ ...profileForm, employeeId: e.target.value })}
                  options={[
                    { value: '', label: 'Select Employee' },
                    ...employees.map((emp) => ({ value: emp.id, label: `${emp.name} (${emp.employeeId})` })),
                  ]}
                />
                <FormInput label="PAN (stored masked)" value={profileForm.pan} onChange={(e) => setProfileForm({ ...profileForm, pan: e.target.value })} placeholder="ABCDE1234F" />
                <FormInput label="Bank A/C (stored masked)" value={profileForm.bankAccount} onChange={(e) => setProfileForm({ ...profileForm, bankAccount: e.target.value })} />
                <FormInput label="Bank Name" value={profileForm.bankName} onChange={(e) => setProfileForm({ ...profileForm, bankName: e.target.value })} />
                <FormInput label="IFSC" value={profileForm.ifscCode} onChange={(e) => setProfileForm({ ...profileForm, ifscCode: e.target.value })} />
                <Button type="submit" variant="secondary" loading={submitting}>Save Profile</Button>
              </form>
            </Card>

            <Card title="Salary Structure History">
              <DataTable
                rows={structures}
                rowKey="id"
                columns={[
                  { key: 'employee', label: 'Employee', render: (s) => `${s.employee?.name || '—'} (${s.employee?.employeeId || ''})` },
                  { key: 'effectiveFromDateKey', label: 'Effective From' },
                  { key: 'basicPaise', label: 'Basic', render: (s) => fmtInr(s.basicPaise) },
                  { key: 'monthlyGrossPaise', label: 'Monthly Gross', render: (s) => fmtInr(s.monthlyGrossPaise) },
                  { key: 'annualCtcPaise', label: 'Annual CTC', render: (s) => fmtInr(s.annualCtcPaise) },
                  { key: 'isCurrent', label: 'Current', render: (s) => <StatusBadge variant={s.isCurrent ? 'success' : 'neutral'}>{s.isCurrent ? 'Current' : 'Historical'}</StatusBadge> },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'tax' && (
          <Card title="Employee Tax Declarations">
            <DataTable
              rows={declarations}
              rowKey="id"
              columns={[
                { key: 'employee', label: 'Employee', render: (d) => `${d.employee?.name || '—'} (${d.employee?.employeeId || ''})` },
                { key: 'financialYear', label: 'FY' },
                { key: 'regime', label: 'Regime' },
                { key: 'section80CPaise', label: '80C', render: (d) => fmtInr(d.section80CPaise) },
                { key: 'status', label: 'Status' },
                {
                  key: 'actions',
                  label: 'Review',
                  render: (d) =>
                    d.status === 'SUBMITTED' ? (
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <Button variant="primary" size="sm" onClick={() => apiMutate(`/api/admin/payroll/tax/${d.id}/review`, 'PATCH', { status: 'VERIFIED' }, 'Declaration verified.')}>Verify</Button>
                        <Button variant="danger" size="sm" onClick={() => apiMutate(`/api/admin/payroll/tax/${d.id}/review`, 'PATCH', { status: 'REJECTED', comment: 'Proof required' }, 'Declaration rejected.')}>Reject</Button>
                      </div>
                    ) : null,
                },
              ]}
            />
          </Card>
        )}

        {tab === 'reports' && (
          <>
            <Card
              title="Payroll Reports & CSV Export"
              actions={
                <a href="/api/admin/payroll/reports?format=csv">
                  <Button variant="primary" size="sm"><Download size={15} /> Export CSV</Button>
                </a>
              }
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', fontSize: '0.9rem' }}>
                <div><strong>Runs Count:</strong> {report?.summary?.runCount || 0}</div>
                <div><strong>Total Gross:</strong> ₹{Number(report?.summary?.totalGrossInr || 0).toLocaleString('en-IN')}</div>
                <div><strong>Total Deductions:</strong> ₹{Number(report?.summary?.totalDeductionsInr || 0).toLocaleString('en-IN')}</div>
                <div><strong>Total Net Pay:</strong> ₹{Number(report?.summary?.totalNetPayInr || 0).toLocaleString('en-IN')}</div>
                <div><strong>Total LOP Days:</strong> {report?.summary?.totalLopDays || 0}</div>
              </div>
            </Card>

            <Card title="Statutory Payroll Settings (PF / ESI / PT)">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  apiMutate(
                    '/api/admin/payroll/settings',
                    'POST',
                    {
                      ...settingsForm,
                      pfEmployeeRateBps: Number(settingsForm.pfEmployeeRateBps),
                      pfEmployerRateBps: Number(settingsForm.pfEmployerRateBps),
                      pfWageCeilingInr: Number(settingsForm.pfWageCeilingInr),
                      esiEmployeeRateBps: Number(settingsForm.esiEmployeeRateBps),
                      esiEmployerRateBps: Number(settingsForm.esiEmployerRateBps),
                      esiGrossCeilingInr: Number(settingsForm.esiGrossCeilingInr),
                    },
                    'Payroll settings saved.'
                  );
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
              >
                <FormInput label="Policy Name" required value={settingsForm.name} onChange={(e) => setSettingsForm({ ...settingsForm, name: e.target.value })} />
                <FormSelect label="PF Enabled" value={String(settingsForm.pfEnabled)} onChange={(e) => setSettingsForm({ ...settingsForm, pfEnabled: e.target.value === 'true' })} options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} />
                <FormInput label="PF Wage Ceiling (INR)" type="number" value={settingsForm.pfWageCeilingInr} onChange={(e) => setSettingsForm({ ...settingsForm, pfWageCeilingInr: e.target.value })} />
                <FormSelect label="ESI Enabled" value={String(settingsForm.esiEnabled)} onChange={(e) => setSettingsForm({ ...settingsForm, esiEnabled: e.target.value === 'true' })} options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} />
                <FormInput label="ESI Gross Ceiling (INR)" type="number" value={settingsForm.esiGrossCeilingInr} onChange={(e) => setSettingsForm({ ...settingsForm, esiGrossCeilingInr: e.target.value })} />
                <FormSelect label="PT Enabled" value={String(settingsForm.ptEnabled)} onChange={(e) => setSettingsForm({ ...settingsForm, ptEnabled: e.target.value === 'true' })} options={[{ value: 'false', label: 'No' }, { value: 'true', label: 'Yes' }]} />
                <Button type="submit" variant="primary" loading={submitting}><CheckCircle2 size={15} /> Save Settings</Button>
              </form>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
