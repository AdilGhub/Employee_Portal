'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Plane,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Wallet,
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

function fmtMoney(paise, currency = 'INR') {
  return `${currency} ${(Number(paise || 0) / 100).toFixed(2)}`;
}

function statusVariant(status) {
  if (!status) return 'info';
  if (status === 'APPROVED' || status === 'PAID' || status === 'MANAGER_APPROVED') return 'success';
  if (status.includes('SUBMITTED') || status.includes('REVIEW') || status === 'PROCESSING') return 'warning';
  if (status === 'REJECTED' || status === 'RETURNED_FOR_CORRECTION') return 'danger';
  return 'info';
}

export default function AdminTravelExpensesClient() {
  const [tab, setTab] = useState('travel');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [travelReqs, setTravelReqs] = useState([]);
  const [claims, setClaims] = useState([]);
  const [categories, setCategories] = useState([]);
  const [policies, setPolicies] = useState([]);

  // Forms
  const [catForm, setCatForm] = useState({ code: '', name: '', isMileage: false, requiresReceipt: true });
  const [polForm, setPolForm] = useState({
    name: 'Standard Travel & Expense Policy',
    effectiveFromKey: new Date().toISOString().slice(0, 10),
    effectiveToKey: '',
    baseCurrency: 'INR',
    allowedCurrencies: 'INR,USD',
    usdBps: '840000',
    allowStandaloneClaims: true,
    requireManagerApprovalForClaims: true,
    mealLimitMode: 'COMBINED_DAILY',
    dailyMealLimit: '',
    breakfastLimit: '',
    lunchLimit: '',
    dinnerLimit: '',
    hotelPerNightLimit: '',
    maxHotelNights: '',
    localTransportLimit: '',
    parkingTollsLimit: '',
    communicationLimit: '',
    mileageRate: '',
    receiptThreshold: '',
    submissionDeadlineDays: '',
    destinationTier: '',
    applicableGrades: '',
  });

  // Modals
  const [detailModal, setDetailModal] = useState(null);
  const [financeModal, setFinanceModal] = useState(null); // { kind: 'travel'|'claim', item }
  const [financeComment, setFinanceComment] = useState('');
  const [deductionAmt, setDeductionAmt] = useState('');
  const [exceptionAmt, setExceptionAmt] = useState('');

  const [payModal, setPayModal] = useState(null);
  const [payForm, setPayForm] = useState({
    paymentReference: '',
    paymentDateKey: new Date().toISOString().slice(0, 10),
    paymentMethod: 'BANK_TRANSFER',
  });

  const [adjModal, setAdjModal] = useState(null);
  const [adjForm, setAdjForm] = useState({ type: 'DEDUCTION', deltaAmount: '', reason: '' });

  // Reports
  const [reportFilter, setReportFilter] = useState({
    reportType: 'TRAVEL_BY_STATUS',
    year: String(new Date().getFullYear()),
    startDateKey: '',
    endDateKey: '',
    department: '',
    page: 1,
  });
  const [reportData, setReportData] = useState({ columns: [], rows: [], pagination: null });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [trRes, clRes, catRes, polRes] = await Promise.all([
        fetch('/api/admin/travel-expenses/travel', { cache: 'no-store' }),
        fetch('/api/admin/travel-expenses/claims', { cache: 'no-store' }),
        fetch('/api/admin/travel-expenses/categories', { cache: 'no-store' }),
        fetch('/api/admin/travel-expenses/policies', { cache: 'no-store' }),
      ]);

      const trJson = await trRes.json();
      if (!trRes.ok) throw new Error(trJson.error || 'Failed to load Finance Travel & Expenses data.');
      setTravelReqs(trJson.requisitions || []);
      if (clRes.ok) setClaims((await clRes.json()).claims || []);
      if (catRes.ok) setCategories((await catRes.json()).categories || []);
      if (polRes.ok) setPolicies((await polRes.json()).policies || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function apiMutate(url, method, body, successMsg) {
    setSubmitting(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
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

  async function handleFinanceDecision(decision) {
    if (!financeModal) return;
    const { kind, item } = financeModal;
    const url =
      kind === 'travel'
        ? `/api/travel-expenses/travel/${item.id}/decision`
        : `/api/travel-expenses/claims/${item.id}/decision`;
    const body = {
      decision,
      comment: financeComment || undefined,
      ...(kind === 'claim' && deductionAmt
        ? { approvedDeductionPaise: Math.round(Number(deductionAmt) * 100) }
        : {}),
      ...(kind === 'claim' && exceptionAmt
        ? { approvedExceptionPaise: Math.round(Number(exceptionAmt) * 100) }
        : {}),
    };
    const ok = await apiMutate(url, 'PATCH', body, `Decision ${decision} saved.`);
    if (ok) {
      setFinanceModal(null);
      setFinanceComment('');
      setDeductionAmt('');
      setExceptionAmt('');
    }
  }

  const loadReport = useCallback(
    async (overridePage) => {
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
        const res = await fetch(`/api/admin/travel-expenses/reports?${params.toString()}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load report.');
        setReportData({
          columns: data.columns || [],
          rows: data.rows || [],
          pagination: data.pagination || null,
        });
      } catch (err) {
        toast.error(err.message);
      }
    },
    [reportFilter]
  );

  const tabs = [
    { id: 'travel', label: `Travel Queue (${travelReqs.length})` },
    { id: 'claims', label: `Claims & Reimbursements (${claims.length})` },
    { id: 'policies', label: 'Policies & Categories' },
    { id: 'reports', label: 'Finance Reports & CSV' },
  ];

  if (loading) {
    return (
      <div>
        <PageHeader
          title="Travel & Expense Administration"
          breadcrumbs={[{ label: 'Admin Portal', href: '/admin/dashboard' }, { label: 'Travel & Expenses' }]}
        />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader
          title="Travel & Expense Administration"
          breadcrumbs={[{ label: 'Admin Portal', href: '/admin/dashboard' }, { label: 'Travel & Expenses' }]}
        />
        <ErrorState message={error} onRetry={loadAll} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Travel & Expense Settlement"
        subtitle="Finance verification, receipt inspection, reimbursement payouts, policy configuration, and financial exports."
        breadcrumbs={[
          { label: 'Admin Portal', href: '/admin/dashboard' },
          { label: 'Travel & Expenses' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={loadAll}>
            <RefreshCw size={15} /> Refresh
          </Button>
        }
      />

      <div className="ds-stat-grid">
        <StatCard label="Travel Queue" value={travelReqs.filter((t) => ['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(t.status)).length} meta={`${travelReqs.length} total`} icon={Plane} accent="teal" />
        <StatCard label="Claims for Verification" value={claims.filter((c) => ['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(c.status)).length} meta="Awaiting Finance review" icon={Receipt} />
        <StatCard label="Awaiting Payout" value={claims.filter((c) => ['APPROVED', 'PROCESSING'].includes(c.status)).length} meta="Approved / Processing" icon={Wallet} accent="teal" />
        <StatCard label="Active Policies" value={policies.filter((p) => p.isActive).length} meta={`${categories.filter((c) => c.isActive).length} active categories`} icon={Sliders} />
      </div>

      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} />

      <div style={{ marginTop: '1rem', display: 'grid', gap: '1.25rem' }}>
        {tab === 'travel' && (
          <Card title="Finance Travel Requisition Queue">
            <DataTable
              rows={travelReqs}
              rowKey="id"
              columns={[
                { key: 'requisitionNumber', label: 'Req #' },
                { key: 'employee', label: 'Employee', render: (r) => `${r.employee?.name || '—'} (${r.employee?.employeeId || ''})` },
                { key: 'route', label: 'Route', render: (r) => `${r.origin} → ${r.destination}` },
                { key: 'estimatedAmountPaise', label: 'Estimated', render: (r) => fmtMoney(r.estimatedAmountPaise, r.currency) },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (r) => (
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {r.supportingAssetId && (
                        <a href={`/api/travel-expenses/receipts/${r.supportingAssetId}`} target="_blank" rel="noreferrer" style={{ fontSize: '0.8rem', textDecoration: 'underline', alignSelf: 'center' }}>
                          Doc
                        </a>
                      )}
                      {r.status === 'MANAGER_APPROVED' && (
                        <Button variant="secondary" size="sm" onClick={() => apiMutate(`/api/travel-expenses/travel/${r.id}/decision`, 'PATCH', { decision: 'START_FINANCE_REVIEW' }, 'Finance review started.')}>
                          Start Review
                        </Button>
                      )}
                      {['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(r.status) && (
                        <Button variant="primary" size="sm" onClick={() => setFinanceModal({ kind: 'travel', item: r })}>
                          Decide
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        )}

        {tab === 'claims' && (
          <Card title="Expense Claims & Reimbursement Processing">
            <DataTable
              rows={claims}
              rowKey="id"
              columns={[
                { key: 'claimNumber', label: 'Claim #' },
                { key: 'employee', label: 'Employee', render: (c) => `${c.employee?.name || '—'} (${c.employee?.employeeId || ''})` },
                { key: 'title', label: 'Title' },
                { key: 'totalBaseAmountPaise', label: 'Claimed', render: (c) => fmtMoney(c.totalBaseAmountPaise, c.baseCurrency) },
                { key: 'netPayablePaise', label: 'Net Payable', render: (c) => fmtMoney(c.netPayablePaise, c.baseCurrency) },
                { key: 'status', label: 'Status', render: (c) => <StatusBadge variant={statusVariant(c.status)}>{c.status}</StatusBadge> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (c) => (
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                      <Button variant="secondary" size="sm" onClick={() => setDetailModal(c)}>Inspect</Button>
                      {c.status === 'MANAGER_APPROVED' && (
                        <Button variant="secondary" size="sm" onClick={() => apiMutate(`/api/travel-expenses/claims/${c.id}/decision`, 'PATCH', { decision: 'START_FINANCE_REVIEW' }, 'Finance review started.')}>
                          Start Review
                        </Button>
                      )}
                      {['MANAGER_APPROVED', 'FINANCE_REVIEW'].includes(c.status) && (
                        <Button variant="primary" size="sm" onClick={() => setFinanceModal({ kind: 'claim', item: c })}>
                          Verify / Decide
                        </Button>
                      )}
                      {c.status === 'APPROVED' && (
                        <Button variant="secondary" size="sm" onClick={() => apiMutate(`/api/admin/travel-expenses/claims/${c.id}/reimburse`, 'PATCH', { action: 'START_PROCESSING' }, 'Moved to PROCESSING.')}>
                          Process
                        </Button>
                      )}
                      {['APPROVED', 'PROCESSING'].includes(c.status) && (
                        <Button variant="primary" size="sm" onClick={() => { setPayModal(c); setPayForm({ paymentReference: '', paymentDateKey: new Date().toISOString().slice(0, 10), paymentMethod: 'BANK_TRANSFER' }); }}>
                          Mark Paid
                        </Button>
                      )}
                      {c.status === 'PAID' && (
                        <Button variant="secondary" size="sm" onClick={() => { setAdjModal(c); setAdjForm({ type: 'DEDUCTION', deltaAmount: '', reason: '' }); }}>
                          Post-Pay Adj
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        )}

        {tab === 'policies' && (
          <>
            <Card title="Create Expense Category">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await apiMutate('/api/admin/travel-expenses/categories', 'POST', catForm, 'Expense category created.');
                  if (ok) setCatForm({ code: '', name: '', isMileage: false, requiresReceipt: true });
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
              >
                <FormInput label="Code" required value={catForm.code} onChange={(e) => setCatForm({ ...catForm, code: e.target.value })} placeholder="MEALS" />
                <FormInput label="Name" required value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} placeholder="Meals & Per Diem" />
                <FormSelect label="Mileage Category" value={String(catForm.isMileage)} onChange={(e) => setCatForm({ ...catForm, isMileage: e.target.value === 'true' })} options={[{ value: 'false', label: 'No' }, { value: 'true', label: 'Yes (Km)' }]} />
                <FormSelect label="Requires Receipt" value={String(catForm.requiresReceipt)} onChange={(e) => setCatForm({ ...catForm, requiresReceipt: e.target.value === 'true' })} options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} />
                <Button type="submit" variant="primary" loading={submitting}><Plus size={15} /> Create Category</Button>
              </form>
              <div style={{ marginTop: '1rem' }}>
                <DataTable
                  rows={categories}
                  rowKey="id"
                  columns={[
                    { key: 'code', label: 'Code' },
                    { key: 'name', label: 'Name' },
                    { key: 'isMileage', label: 'Mileage', render: (c) => (c.isMileage ? 'Yes' : 'No') },
                    { key: 'requiresReceipt', label: 'Receipt Req', render: (c) => (c.requiresReceipt ? 'Yes' : 'No') },
                    {
                      key: 'isActive',
                      label: 'Status',
                      render: (c) => (
                        <Button variant="secondary" size="sm" onClick={() => apiMutate(`/api/admin/travel-expenses/categories/${c.id}`, 'PATCH', { isActive: !c.isActive }, 'Category updated.')}>
                          {c.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      ),
                    },
                  ]}
                />
              </div>
            </Card>

            <Card title="Create Versioned Expense Policy">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const allowedCurrencies = polForm.allowedCurrencies.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
                  const payload = {
                    name: polForm.name,
                    effectiveFromKey: polForm.effectiveFromKey,
                    effectiveToKey: polForm.effectiveToKey || null,
                    baseCurrency: polForm.baseCurrency,
                    allowedCurrencies,
                    currencyRatesJson: polForm.usdBps ? { USD: Number(polForm.usdBps) } : {},
                    allowStandaloneClaims: Boolean(polForm.allowStandaloneClaims),
                    requireManagerApprovalForClaims: Boolean(polForm.requireManagerApprovalForClaims),
                    mealLimitMode: polForm.mealLimitMode,
                    dailyMealLimitPaise: polForm.dailyMealLimit ? Math.round(Number(polForm.dailyMealLimit) * 100) : null,
                    breakfastLimitPaise: polForm.breakfastLimit ? Math.round(Number(polForm.breakfastLimit) * 100) : null,
                    lunchLimitPaise: polForm.lunchLimit ? Math.round(Number(polForm.lunchLimit) * 100) : null,
                    dinnerLimitPaise: polForm.dinnerLimit ? Math.round(Number(polForm.dinnerLimit) * 100) : null,
                    hotelPerNightLimitPaise: polForm.hotelPerNightLimit ? Math.round(Number(polForm.hotelPerNightLimit) * 100) : null,
                    maxHotelNights: polForm.maxHotelNights ? Number(polForm.maxHotelNights) : null,
                    localTransportLimitPaise: polForm.localTransportLimit ? Math.round(Number(polForm.localTransportLimit) * 100) : null,
                    parkingTollsLimitPaise: polForm.parkingTollsLimit ? Math.round(Number(polForm.parkingTollsLimit) * 100) : null,
                    communicationLimitPaise: polForm.communicationLimit ? Math.round(Number(polForm.communicationLimit) * 100) : null,
                    mileageRatePaisePerKm: polForm.mileageRate ? Math.round(Number(polForm.mileageRate) * 100) : null,
                    receiptThresholdPaise: polForm.receiptThreshold ? Math.round(Number(polForm.receiptThreshold) * 100) : null,
                    submissionDeadlineDays: polForm.submissionDeadlineDays ? Number(polForm.submissionDeadlineDays) : null,
                    destinationTier: polForm.destinationTier || null,
                    applicableGrades: polForm.applicableGrades ? polForm.applicableGrades.split(',').map((s) => s.trim()).filter(Boolean) : [],
                  };
                  await apiMutate('/api/admin/travel-expenses/policies', 'POST', payload, 'New policy version created.');
                }}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
              >
                <FormInput label="Policy Name" required value={polForm.name} onChange={(e) => setPolForm({ ...polForm, name: e.target.value })} />
                <FormInput label="Effective From" type="date" required value={polForm.effectiveFromKey} onChange={(e) => setPolForm({ ...polForm, effectiveFromKey: e.target.value })} />
                <FormInput label="Effective To" type="date" value={polForm.effectiveToKey} onChange={(e) => setPolForm({ ...polForm, effectiveToKey: e.target.value })} />
                <FormInput label="Base Currency" required value={polForm.baseCurrency} onChange={(e) => setPolForm({ ...polForm, baseCurrency: e.target.value.toUpperCase() })} maxLength={3} />
                <FormInput label="Allowed Currencies" value={polForm.allowedCurrencies} onChange={(e) => setPolForm({ ...polForm, allowedCurrencies: e.target.value })} />
                <FormInput label="USD Rate (bps, 840000=84x)" type="number" value={polForm.usdBps} onChange={(e) => setPolForm({ ...polForm, usdBps: e.target.value })} />
                <FormInput label="Hotel / Night Limit" type="number" step="0.01" value={polForm.hotelPerNightLimit} onChange={(e) => setPolForm({ ...polForm, hotelPerNightLimit: e.target.value })} placeholder="Optional" />
                <FormInput label="Max Hotel Nights" type="number" value={polForm.maxHotelNights} onChange={(e) => setPolForm({ ...polForm, maxHotelNights: e.target.value })} placeholder="Optional" />
                <FormSelect label="Meal Limit Mode" value={polForm.mealLimitMode} onChange={(e) => setPolForm({ ...polForm, mealLimitMode: e.target.value })} options={[{ value: 'COMBINED_DAILY', label: 'Combined Daily' }, { value: 'PER_MEAL', label: 'Per Meal (B/L/D)' }]} />
                <FormInput label="Daily Meal Limit" type="number" step="0.01" value={polForm.dailyMealLimit} onChange={(e) => setPolForm({ ...polForm, dailyMealLimit: e.target.value })} placeholder="Optional" />
                <FormInput label="Breakfast Limit" type="number" step="0.01" value={polForm.breakfastLimit} onChange={(e) => setPolForm({ ...polForm, breakfastLimit: e.target.value })} placeholder="If Per-Meal" />
                <FormInput label="Lunch Limit" type="number" step="0.01" value={polForm.lunchLimit} onChange={(e) => setPolForm({ ...polForm, lunchLimit: e.target.value })} placeholder="If Per-Meal" />
                <FormInput label="Dinner Limit" type="number" step="0.01" value={polForm.dinnerLimit} onChange={(e) => setPolForm({ ...polForm, dinnerLimit: e.target.value })} placeholder="If Per-Meal" />
                <FormInput label="Local Transit Limit" type="number" step="0.01" value={polForm.localTransportLimit} onChange={(e) => setPolForm({ ...polForm, localTransportLimit: e.target.value })} placeholder="Optional" />
                <FormInput label="Parking/Tolls Limit" type="number" step="0.01" value={polForm.parkingTollsLimit} onChange={(e) => setPolForm({ ...polForm, parkingTollsLimit: e.target.value })} placeholder="Optional" />
                <FormInput label="Communication Limit" type="number" step="0.01" value={polForm.communicationLimit} onChange={(e) => setPolForm({ ...polForm, communicationLimit: e.target.value })} placeholder="Optional" />
                <FormInput label="Mileage Rate / Km" type="number" step="0.01" value={polForm.mileageRate} onChange={(e) => setPolForm({ ...polForm, mileageRate: e.target.value })} placeholder="Optional" />
                <FormInput label="Receipt Threshold" type="number" step="0.01" value={polForm.receiptThreshold} onChange={(e) => setPolForm({ ...polForm, receiptThreshold: e.target.value })} placeholder="Optional" />
                <FormInput label="Deadline (Days)" type="number" value={polForm.submissionDeadlineDays} onChange={(e) => setPolForm({ ...polForm, submissionDeadlineDays: e.target.value })} placeholder="Optional" />
                <FormSelect label="City Tier Scope" value={polForm.destinationTier} onChange={(e) => setPolForm({ ...polForm, destinationTier: e.target.value })} options={[{ value: '', label: 'All Cities' }, { value: 'TIER_1', label: 'Tier 1' }, { value: 'TIER_2', label: 'Tier 2' }, { value: 'TIER_3', label: 'Tier 3' }, { value: 'INTERNATIONAL', label: 'International' }]} />
                <FormInput label="Grades (comma-sep)" value={polForm.applicableGrades} onChange={(e) => setPolForm({ ...polForm, applicableGrades: e.target.value })} placeholder="All or L4,L5" />
                <FormSelect label="Standalone Claims" value={String(polForm.allowStandaloneClaims)} onChange={(e) => setPolForm({ ...polForm, allowStandaloneClaims: e.target.value === 'true' })} options={[{ value: 'true', label: 'Allowed' }, { value: 'false', label: 'Travel Req Required' }]} />
                <FormSelect label="Manager Approval" value={String(polForm.requireManagerApprovalForClaims)} onChange={(e) => setPolForm({ ...polForm, requireManagerApprovalForClaims: e.target.value === 'true' })} options={[{ value: 'true', label: 'Required' }, { value: 'false', label: 'Optional' }]} />
                <Button type="submit" variant="primary" loading={submitting}><ShieldCheck size={15} /> Publish Policy Version</Button>
              </form>
              <div style={{ marginTop: '1rem' }}>
                <DataTable
                  rows={policies}
                  rowKey="id"
                  columns={[
                    { key: 'name', label: 'Policy' },
                    { key: 'version', label: 'Ver' },
                    { key: 'effective', label: 'Effective Window', render: (p) => `${p.effectiveFromKey} → ${p.effectiveToKey || 'Open'}` },
                    { key: 'baseCurrency', label: 'Base' },
                    {
                      key: 'isActive',
                      label: 'Active',
                      render: (p) => (
                        <Button variant="secondary" size="sm" onClick={() => apiMutate(`/api/admin/travel-expenses/policies/${p.id}`, 'PATCH', { isActive: !p.isActive }, 'Policy updated.')}>
                          {p.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      ),
                    },
                  ]}
                />
              </div>
            </Card>
          </>
        )}

        {tab === 'reports' && (
          <Card title="Finance Travel & Expense Reports">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '1rem' }}>
              <FormSelect
                label="Report Type"
                value={reportFilter.reportType}
                onChange={(e) => setReportFilter({ ...reportFilter, reportType: e.target.value, page: 1 })}
                options={[
                  { value: 'TRAVEL_BY_STATUS', label: 'Travel Requisitions by Status' },
                  { value: 'EXPENSES_BY_EMPLOYEE', label: 'Expenses by Employee' },
                  { value: 'EXPENSES_BY_DEPARTMENT', label: 'Expenses by Department' },
                  { value: 'CATEGORY_BREAKDOWN', label: 'Category Breakdown' },
                  { value: 'PENDING_APPROVALS', label: 'Pending Approvals' },
                  { value: 'PENDING_REIMBURSEMENTS', label: 'Pending Reimbursements' },
                  { value: 'PAID_REIMBURSEMENTS', label: 'Paid Reimbursements' },
                  { value: 'POLICY_VIOLATIONS', label: 'Policy Violations' },
                  { value: 'POLICY_EXCEPTIONS', label: 'Policy Exceptions' },
                  { value: 'MONTHLY_SUMMARY', label: 'Monthly Expense Summary' },
                  { value: 'ANNUAL_SUMMARY', label: 'Annual Expense Summary' },
                ]}
              />
              <FormInput label="Year" type="number" value={reportFilter.year} onChange={(e) => setReportFilter({ ...reportFilter, year: e.target.value, page: 1 })} />
              <FormInput label="Start Date" type="date" value={reportFilter.startDateKey} onChange={(e) => setReportFilter({ ...reportFilter, startDateKey: e.target.value, page: 1 })} />
              <FormInput label="End Date" type="date" value={reportFilter.endDateKey} onChange={(e) => setReportFilter({ ...reportFilter, endDateKey: e.target.value, page: 1 })} />
              <FormInput label="Department" value={reportFilter.department} onChange={(e) => setReportFilter({ ...reportFilter, department: e.target.value, page: 1 })} placeholder="Optional" />
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <Button variant="primary" onClick={() => loadReport(1)}>Run Report</Button>
                <a
                  href={`/api/admin/travel-expenses/reports?${new URLSearchParams({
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
                <DataTable rows={reportData.rows} rowKey="id" columns={reportData.columns} />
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

      <Modal open={Boolean(detailModal)} onClose={() => setDetailModal(null)} title="Inspect Expense Claim & Receipts">
        {detailModal && (
          <div style={{ display: 'grid', gap: '0.6rem', fontSize: '0.88rem' }}>
            <div><strong>Claim #:</strong> {detailModal.claimNumber} • <strong>Employee:</strong> {detailModal.employee?.name}</div>
            <div>
              <strong>Submitted Bill:</strong> {fmtMoney(detailModal.totalBaseAmountPaise, detailModal.baseCurrency)} •{' '}
              <strong>Eligible:</strong> {fmtMoney(detailModal.totalEligibleAmountPaise || detailModal.totalBaseAmountPaise, detailModal.baseCurrency)} •{' '}
              <strong>Approved Exception:</strong> {fmtMoney(detailModal.approvedExceptionPaise, detailModal.baseCurrency)} ({detailModal.exceptionStatus || 'NONE'}) •{' '}
              <strong>Deductions:</strong> {fmtMoney(detailModal.approvedDeductionPaise, detailModal.baseCurrency)} •{' '}
              <strong>Final Payable:</strong> {fmtMoney(detailModal.netPayablePaise, detailModal.baseCurrency)}
            </div>
            {detailModal.exceptionJustification && <div><strong>Employee Exception Justification:</strong> {detailModal.exceptionJustification}</div>}
            {detailModal.discrepancyFlagged && <div style={{ color: '#b91c1c' }}><strong>Discrepancy Flagged:</strong> {detailModal.discrepancyNote}</div>}
            {detailModal.exceptionReasons?.length > 0 && <div style={{ color: '#b45309' }}><strong>Policy Exceptions:</strong> {detailModal.exceptionReasons.join('; ')}</div>}
            <ul style={{ paddingLeft: '1.1rem' }}>
              {(detailModal.items || []).map((it) => (
                <li key={it.id}>
                  {it.expenseDateKey} — {it.category?.name}: Bill {fmtMoney(it.baseAmountPaise, detailModal.baseCurrency)} | Limit {it.policyLimitPaise !== null && it.policyLimitPaise !== undefined ? fmtMoney(it.policyLimitPaise, detailModal.baseCurrency) : 'None'} | Eligible {fmtMoney(it.eligibleAmountPaise || it.baseAmountPaise, detailModal.baseCurrency)} ({it.description})
                  {it.receiptAssetId && (
                    <> {' '}• <a href={`/api/travel-expenses/receipts/${it.receiptAssetId}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>View Receipt</a></>
                  )}
                </li>
              ))}
            </ul>
            {detailModal.reimbursement?.adjustments?.length > 0 && (
              <div>
                <strong>Post-Payment Adjustments:</strong>
                <ul style={{ paddingLeft: '1.1rem' }}>
                  {detailModal.reimbursement.adjustments.map((a) => (
                    <li key={a.id}>{a.type}: {fmtMoney(a.deltaPaise, detailModal.baseCurrency)} — {a.reason}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={Boolean(financeModal)} onClose={() => setFinanceModal(null)} title="Finance Review Decision">
        {financeModal && (
          <div style={{ display: 'grid', gap: '0.75rem' }}>
            {financeModal.kind === 'claim' && (
              <>
                <FormInput label="Approved Deduction (optional)" type="number" step="0.01" value={deductionAmt} onChange={(e) => setDeductionAmt(e.target.value)} placeholder="0.00" />
                {financeModal.item.hasPolicyException && (
                  <FormInput label="Approved Exception Amount (optional, defaults to full over-limit)" type="number" step="0.01" value={exceptionAmt} onChange={(e) => setExceptionAmt(e.target.value)} placeholder="0.00" />
                )}
              </>
            )}
            <FormTextarea label="Comment / Reason" value={financeComment} onChange={(e) => setFinanceComment(e.target.value)} />
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <Button variant="primary" loading={submitting} onClick={() => handleFinanceDecision('FINANCE_APPROVE')}>
                <CheckCircle2 size={15} /> Approve
              </Button>
              {financeModal.kind === 'claim' && financeModal.item.hasPolicyException && (
                <>
                  <Button variant="secondary" loading={submitting} onClick={() => handleFinanceDecision('APPROVE_EXCEPTION')}>
                    Approve Exception
                  </Button>
                  <Button variant="secondary" loading={submitting} onClick={() => handleFinanceDecision('REJECT_EXCEPTION')}>
                    Reject Exception
                  </Button>
                </>
              )}
              {financeModal.kind === 'claim' && (
                <Button variant="secondary" loading={submitting} onClick={() => handleFinanceDecision('FLAG_DISCREPANCY')}>
                  Flag Discrepancy
                </Button>
              )}
              <Button variant="secondary" loading={submitting} onClick={() => handleFinanceDecision('RETURN_FOR_CORRECTION')}>
                Return for Correction
              </Button>
              <Button variant="danger" loading={submitting} onClick={() => handleFinanceDecision('REJECT')}>
                Reject
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(payModal)} onClose={() => setPayModal(null)} title="Record Reimbursement Payment">
        {payModal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await apiMutate(
                `/api/admin/travel-expenses/claims/${payModal.id}/reimburse`,
                'PATCH',
                { action: 'MARK_PAID', ...payForm },
                'Reimbursement marked PAID.'
              );
              if (ok) setPayModal(null);
            }}
            style={{ display: 'grid', gap: '0.75rem' }}
          >
            <div style={{ fontSize: '0.88rem' }}>
              Payable: <strong>{fmtMoney(payModal.netPayablePaise, payModal.baseCurrency)}</strong>
            </div>
            <FormInput label="Payment Reference #" required value={payForm.paymentReference} onChange={(e) => setPayForm({ ...payForm, paymentReference: e.target.value })} placeholder="UTR123456789" />
            <FormInput label="Payment Date" type="date" required value={payForm.paymentDateKey} onChange={(e) => setPayForm({ ...payForm, paymentDateKey: e.target.value })} />
            <FormSelect
              label="Payment Method"
              value={payForm.paymentMethod}
              onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value })}
              options={[
                { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
                { value: 'NEFT', label: 'NEFT' },
                { value: 'IMPS', label: 'IMPS' },
                { value: 'RTGS', label: 'RTGS' },
                { value: 'UPI', label: 'UPI' },
                { value: 'CHEQUE', label: 'Cheque' },
                { value: 'PAYROLL_ADJUSTMENT', label: 'Payroll Adjustment' },
              ]}
            />
            <Button type="submit" variant="primary" loading={submitting}>Confirm Paid (Immutable)</Button>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(adjModal)} onClose={() => setAdjModal(null)} title="Post-Payment Adjustment / Reversal">
        {adjModal && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await apiMutate(
                `/api/admin/travel-expenses/claims/${adjModal.id}/reimburse`,
                'POST',
                {
                  type: adjForm.type,
                  deltaPaise: Math.round(Number(adjForm.deltaAmount || 0) * 100),
                  reason: adjForm.reason,
                },
                'Post-payment adjustment recorded.'
              );
              if (ok) setAdjModal(null);
            }}
            style={{ display: 'grid', gap: '0.75rem' }}
          >
            <FormSelect label="Adjustment Type" value={adjForm.type} onChange={(e) => setAdjForm({ ...adjForm, type: e.target.value })} options={[{ value: 'DEDUCTION', label: 'Deduction' }, { value: 'ADDITION', label: 'Addition' }, { value: 'REVERSAL', label: 'Reversal' }]} />
            <FormInput label="Amount" type="number" step="0.01" required value={adjForm.deltaAmount} onChange={(e) => setAdjForm({ ...adjForm, deltaAmount: e.target.value })} />
            <FormTextarea label="Reason" required value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} />
            <Button type="submit" variant="primary" loading={submitting}>Record Auditable Adjustment</Button>
          </form>
        )}
      </Modal>
    </div>
  );
}
