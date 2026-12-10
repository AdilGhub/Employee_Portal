'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Plane,
  Plus,
  Receipt,
  RefreshCw,
  Send,
  Trash2,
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

const EMPTY_TRAVEL = {
  id: '',
  purpose: '',
  justification: '',
  origin: '',
  destination: '',
  cityTier: '',
  startDateKey: '',
  endDateKey: '',
  travelType: 'DOMESTIC',
  transportMode: 'Flight',
  accommodationRequired: false,
  accommodationDetails: '',
  estimatedAmount: '',
  currency: 'INR',
  supportingAssetId: '',
};

const EMPTY_ITEM = {
  categoryId: '',
  expenseDateKey: '',
  description: '',
  businessPurpose: '',
  distanceKm: '',
  nights: '',
  mealType: 'COMBINED',
  amount: '',
  currency: 'INR',
  receiptAssetId: '',
  receiptName: '',
};

export default function EmployeeTravelExpensesClient({ user }) {
  const isManager = ['MANAGER', 'SUPER_ADMIN'].includes(user.role);
  const [tab, setTab] = useState('travel');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [categories, setCategories] = useState([]);
  const [activePolicy, setActivePolicy] = useState(null);
  const [travelReqs, setTravelReqs] = useState([]);
  const [claims, setClaims] = useState([]);
  const [teamTravel, setTeamTravel] = useState([]);
  const [teamClaims, setTeamClaims] = useState([]);

  const [travelForm, setTravelForm] = useState(EMPTY_TRAVEL);
  const [claimForm, setClaimForm] = useState({
    id: '',
    title: '',
    travelRequisitionId: '',
    cityTier: '',
    exceptionJustification: '',
    items: [{ ...EMPTY_ITEM }],
  });

  const [detailModal, setDetailModal] = useState(null); // { kind: 'travel'|'claim', data, history }
  const [decisionModal, setDecisionModal] = useState(null); // { kind: 'travel'|'claim', item }
  const [decisionComment, setDecisionComment] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cfgRes, trRes, clRes] = await Promise.all([
        fetch('/api/travel-expenses/config', { cache: 'no-store' }),
        fetch('/api/travel-expenses/travel', { cache: 'no-store' }),
        fetch('/api/travel-expenses/claims', { cache: 'no-store' }),
      ]);

      const trJson = await trRes.json();
      if (!trRes.ok) throw new Error(trJson.error || 'Failed to load travel requisitions.');
      setTravelReqs(trJson.requisitions || []);

      if (cfgRes.ok) {
        const cfg = await cfgRes.json();
        setCategories(cfg.categories || []);
        setActivePolicy(cfg.activePolicy || null);
      }
      if (clRes.ok) {
        const clJson = await clRes.json();
        setClaims(clJson.claims || []);
      }

      if (isManager) {
        const [ttRes, tcRes] = await Promise.all([
          fetch('/api/travel-expenses/travel?scope=team', { cache: 'no-store' }),
          fetch('/api/travel-expenses/claims?scope=team', { cache: 'no-store' }),
        ]);
        if (ttRes.ok) setTeamTravel((await ttRes.json()).requisitions || []);
        if (tcRes.ok) setTeamClaims((await tcRes.json()).claims || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isManager]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function uploadReceiptFile(file) {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/travel-expenses/receipts', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to upload receipt.');
    return data.asset;
  }

  async function saveTravel(submit) {
    setSubmitting(true);
    try {
      const estPaise = Math.round(Number(travelForm.estimatedAmount || 0) * 100);
      const payload = {
        purpose: travelForm.purpose,
        justification: travelForm.justification,
        origin: travelForm.origin,
        destination: travelForm.destination,
        cityTier: travelForm.cityTier || null,
        startDateKey: travelForm.startDateKey,
        endDateKey: travelForm.endDateKey,
        travelType: travelForm.travelType,
        transportMode: travelForm.transportMode,
        accommodationRequired: Boolean(travelForm.accommodationRequired),
        accommodationDetails: travelForm.accommodationDetails || null,
        estimatedAmountPaise: estPaise,
        currency: travelForm.currency || 'INR',
        supportingAssetId: travelForm.supportingAssetId || null,
        submit,
      };
      const url = travelForm.id
        ? `/api/travel-expenses/travel/${travelForm.id}`
        : '/api/travel-expenses/travel';
      const method = travelForm.id ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save travel requisition.');
      toast.success(submit ? 'Travel requisition submitted.' : 'Travel draft saved.');
      setTravelForm(EMPTY_TRAVEL);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function saveClaim(submit) {
    setSubmitting(true);
    try {
      const payload = {
        title: claimForm.title,
        travelRequisitionId: claimForm.travelRequisitionId || null,
        cityTier: claimForm.cityTier || null,
        exceptionJustification: claimForm.exceptionJustification || null,
        submit,
        items: claimForm.items.map((it) => ({
          categoryId: it.categoryId,
          expenseDateKey: it.expenseDateKey,
          description: it.description,
          businessPurpose: it.businessPurpose,
          distanceKm: it.distanceKm ? Number(it.distanceKm) : null,
          nights: it.nights ? Number(it.nights) : null,
          mealType: it.mealType || null,
          amountSmallestUnit: it.amount ? Math.round(Number(it.amount) * 100) : undefined,
          currency: it.currency || 'INR',
          receiptAssetId: it.receiptAssetId || null,
        })),
      };
      const url = claimForm.id
        ? `/api/travel-expenses/claims/${claimForm.id}`
        : '/api/travel-expenses/claims';
      const method = claimForm.id ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save expense claim.');
      toast.success(submit ? 'Expense claim submitted.' : 'Expense claim draft saved.');
      setClaimForm({ id: '', title: '', travelRequisitionId: '', cityTier: '', exceptionJustification: '', items: [{ ...EMPTY_ITEM }] });
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function openDetail(kind, id) {
    try {
      const url = kind === 'travel' ? `/api/travel-expenses/travel/${id}` : `/api/travel-expenses/claims/${id}`;
      const res = await fetch(url, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load details.');
      setDetailModal({
        kind,
        data: kind === 'travel' ? data.requisition : data.claim,
        history: data.history || [],
      });
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleCancel(kind, id) {
    setSubmitting(true);
    try {
      const url =
        kind === 'travel'
          ? `/api/travel-expenses/travel/${id}/cancel`
          : `/api/travel-expenses/claims/${id}/cancel`;
      const res = await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ comment: 'Cancelled by employee' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cancellation failed.');
      toast.success('Request cancelled.');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleManagerDecision(decision) {
    if (!decisionModal) return;
    setSubmitting(true);
    try {
      const { kind, item } = decisionModal;
      const url =
        kind === 'travel'
          ? `/api/travel-expenses/travel/${item.id}/decision`
          : `/api/travel-expenses/claims/${item.id}/decision`;
      const res = await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, comment: decisionComment || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Decision failed.');
      toast.success(`Decision (${decision}) recorded.`);
      setDecisionModal(null);
      setDecisionComment('');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const approvedTravels = travelReqs.filter((t) => t.status === 'APPROVED');
  const pendingManagerCount =
    teamTravel.filter((t) => t.status === 'SUBMITTED').length +
    teamClaims.filter((c) => c.status === 'SUBMITTED').length;

  const tabs = [
    { id: 'travel', label: `Travel Requisitions (${travelReqs.length})` },
    { id: 'claims', label: `Expense Claims (${claims.length})` },
    ...(isManager ? [{ id: 'team', label: `Team Approvals (${pendingManagerCount})` }] : []),
  ];

  if (loading) {
    return (
      <div>
        <PageHeader
          title="Travel & Expenses"
          breadcrumbs={[{ label: 'Employee Portal', href: '/employee/dashboard' }, { label: 'Travel & Expenses' }]}
        />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader
          title="Travel & Expenses"
          breadcrumbs={[{ label: 'Employee Portal', href: '/employee/dashboard' }, { label: 'Travel & Expenses' }]}
        />
        <ErrorState message={error} onRetry={loadAll} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Travel & Expenses"
        subtitle="Request travel authorization, submit multi-entry expense claims with private receipts, and track reimbursements."
        breadcrumbs={[
          { label: 'Employee Portal', href: '/employee/dashboard' },
          { label: 'Travel & Expenses' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={loadAll}>
            <RefreshCw size={15} /> Refresh
          </Button>
        }
      />

      <div className="ds-stat-grid">
        <StatCard label="Travel Requests" value={travelReqs.length} meta={`${approvedTravels.length} approved`} icon={Plane} accent="teal" />
        <StatCard label="Expense Claims" value={claims.length} meta={`${claims.filter((c) => c.status === 'PAID').length} paid`} icon={Receipt} />
        <StatCard
          label="Total Claimed"
          value={fmtMoney(claims.reduce((s, c) => s + Number(c.totalBaseAmountPaise || 0), 0), activePolicy?.baseCurrency || 'INR')}
          meta={activePolicy ? `Policy v${activePolicy.version}` : 'No active policy'}
          icon={FileText}
        />
      </div>

      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} />

      {activePolicy ? (
        <div style={{ marginTop: '0.85rem', padding: '0.85rem 1rem', borderRadius: '0.5rem', border: '1px solid var(--border-subtle, #cbd5e1)', background: 'var(--surface-muted, rgba(148,163,184,0.08))', fontSize: '0.84rem', display: 'grid', gap: '0.35rem' }}>
          <div>
            <strong>Applicable Spending Limits ({activePolicy.name} v{activePolicy.version} • {activePolicy.baseCurrency}):</strong>{' '}
            {activePolicy.hotelPerNightLimitPaise ? `Hotel: ${fmtMoney(activePolicy.hotelPerNightLimitPaise, activePolicy.baseCurrency)}/night${activePolicy.maxHotelNights ? ` (max ${activePolicy.maxHotelNights} nights)` : ''}` : 'Hotel: Not capped'}{' '}
            •{' '}
            {activePolicy.mealLimitMode === 'PER_MEAL'
              ? `Meals (Per-Meal): B ${activePolicy.breakfastLimitPaise ? fmtMoney(activePolicy.breakfastLimitPaise, activePolicy.baseCurrency) : '—'} / L ${activePolicy.lunchLimitPaise ? fmtMoney(activePolicy.lunchLimitPaise, activePolicy.baseCurrency) : '—'} / D ${activePolicy.dinnerLimitPaise ? fmtMoney(activePolicy.dinnerLimitPaise, activePolicy.baseCurrency) : '—'}`
              : `Daily Meal Limit: ${activePolicy.dailyMealLimitPaise ? fmtMoney(activePolicy.dailyMealLimitPaise, activePolicy.baseCurrency) : 'Not capped'}`}
            {activePolicy.mileageRatePaisePerKm ? ` • Mileage: ${fmtMoney(activePolicy.mileageRatePaisePerKm, activePolicy.baseCurrency)}/km` : ''}
            {activePolicy.localTransportLimitPaise ? ` • Local Transit: ${fmtMoney(activePolicy.localTransportLimitPaise, activePolicy.baseCurrency)}` : ''}
            {activePolicy.receiptThresholdPaise !== null && activePolicy.receiptThresholdPaise !== undefined ? ` • Receipt Req > ${fmtMoney(activePolicy.receiptThresholdPaise, activePolicy.baseCurrency)}` : ''}
            {activePolicy.submissionDeadlineDays ? ` • Deadline: ${activePolicy.submissionDeadlineDays}d` : ''}
          </div>
          <div style={{ color: 'var(--text-muted)' }}>
            Standalone Claims: <strong>{activePolicy.allowStandaloneClaims ? 'Permitted' : 'Requires Approved Travel Requisition'}</strong> • Over-limit items are capped at policy limit unless an exception is explicitly approved.
          </div>
        </div>
      ) : (
        <div style={{ marginTop: '0.85rem', padding: '0.85rem 1rem', borderRadius: '0.5rem', border: '1px solid #f59e0b', background: 'rgba(245,158,11,0.08)', fontSize: '0.85rem', color: '#b45309' }}>
          No active Expense Policy is configured by Finance Admin. Expense claim submission is disabled until a policy is published.
        </div>
      )}

      <div style={{ marginTop: '1rem', display: 'grid', gap: '1.25rem' }}>
        {tab === 'travel' && (
          <>
            <Card title={travelForm.id ? 'Edit Travel Requisition' : 'New Travel Requisition'}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveTravel(true);
                }}
                style={{ display: 'grid', gap: '0.75rem' }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
                  <FormInput label="Purpose" required value={travelForm.purpose} onChange={(e) => setTravelForm({ ...travelForm, purpose: e.target.value })} placeholder="Client onboarding visit" />
                  <FormInput label="Origin" required value={travelForm.origin} onChange={(e) => setTravelForm({ ...travelForm, origin: e.target.value })} placeholder="Bengaluru" />
                  <FormInput label="Destination" required value={travelForm.destination} onChange={(e) => setTravelForm({ ...travelForm, destination: e.target.value })} placeholder="Mumbai" />
                  <FormSelect label="City Tier" value={travelForm.cityTier} onChange={(e) => setTravelForm({ ...travelForm, cityTier: e.target.value })} options={[{ value: '', label: 'Default' }, { value: 'TIER_1', label: 'Tier 1 Metro' }, { value: 'TIER_2', label: 'Tier 2' }, { value: 'TIER_3', label: 'Tier 3' }, { value: 'INTERNATIONAL', label: 'International' }]} />
                  <FormInput label="Start Date" type="date" required value={travelForm.startDateKey} onChange={(e) => setTravelForm({ ...travelForm, startDateKey: e.target.value })} />
                  <FormInput label="End Date" type="date" required value={travelForm.endDateKey} onChange={(e) => setTravelForm({ ...travelForm, endDateKey: e.target.value })} />
                  <FormSelect label="Travel Type" value={travelForm.travelType} onChange={(e) => setTravelForm({ ...travelForm, travelType: e.target.value })} options={[{ value: 'DOMESTIC', label: 'Domestic' }, { value: 'INTERNATIONAL', label: 'International' }]} />
                  <FormInput label="Transport Mode" required value={travelForm.transportMode} onChange={(e) => setTravelForm({ ...travelForm, transportMode: e.target.value })} placeholder="Flight / Train / Cab" />
                  <FormInput label="Estimated Amount" type="number" step="0.01" required value={travelForm.estimatedAmount} onChange={(e) => setTravelForm({ ...travelForm, estimatedAmount: e.target.value })} placeholder="15000.00" />
                  <FormInput label="Currency" required value={travelForm.currency} onChange={(e) => setTravelForm({ ...travelForm, currency: e.target.value.toUpperCase() })} maxLength={3} />
                </div>
                <FormTextarea label="Business Justification" required value={travelForm.justification} onChange={(e) => setTravelForm({ ...travelForm, justification: e.target.value })} placeholder="Explain the business need for travel..." />
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', fontSize: '0.85rem' }}>
                    <input type="checkbox" checked={travelForm.accommodationRequired} onChange={(e) => setTravelForm({ ...travelForm, accommodationRequired: e.target.checked })} />
                    Accommodation Required
                  </label>
                  {travelForm.accommodationRequired && (
                    <FormInput label="Accommodation Details" value={travelForm.accommodationDetails} onChange={(e) => setTravelForm({ ...travelForm, accommodationDetails: e.target.value })} placeholder="Hotel preference / nights" />
                  )}
                  <label style={{ fontSize: '0.85rem' }}>
                    Optional Supporting Doc (PDF/Image):
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const asset = await uploadReceiptFile(file);
                          setTravelForm((p) => ({ ...p, supportingAssetId: asset.id }));
                          toast.success(`Uploaded ${asset.originalName}`);
                        } catch (err) {
                          toast.error(err.message);
                        }
                        e.target.value = '';
                      }}
                      style={{ display: 'block', marginTop: '0.2rem' }}
                    />
                  </label>
                </div>
                <FormTextarea
                  label="Over-Limit Exception Justification (required if any item exceeds policy limit)"
                  value={claimForm.exceptionJustification}
                  onChange={(e) => setClaimForm({ ...claimForm, exceptionJustification: e.target.value })}
                  placeholder="Explain why an over-limit exception is requested (if applicable)..."
                />
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <Button type="button" variant="secondary" loading={submitting} onClick={() => saveTravel(false)}>Save Draft</Button>
                  <Button type="submit" variant="primary" loading={submitting}><Send size={15} /> Submit Requisition</Button>
                  {travelForm.id && (
                    <Button type="button" variant="ghost" onClick={() => setTravelForm(EMPTY_TRAVEL)}>Cancel Edit</Button>
                  )}
                </div>
              </form>
            </Card>

            <Card title="My Travel Requisitions">
              <DataTable
                rows={travelReqs}
                rowKey="id"
                columns={[
                  { key: 'requisitionNumber', label: 'Req #' },
                  { key: 'purpose', label: 'Purpose' },
                  { key: 'route', label: 'Route', render: (r) => `${r.origin} → ${r.destination}` },
                  { key: 'dates', label: 'Dates', render: (r) => `${r.startDateKey} → ${r.endDateKey}` },
                  { key: 'estimatedAmountPaise', label: 'Estimated', render: (r) => fmtMoney(r.estimatedAmountPaise, r.currency) },
                  { key: 'status', label: 'Status', render: (r) => <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge> },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (r) => (
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <Button variant="secondary" size="sm" onClick={() => openDetail('travel', r.id)}>Details</Button>
                        {['DRAFT', 'RETURNED_FOR_CORRECTION'].includes(r.status) && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() =>
                              setTravelForm({
                                id: r.id,
                                purpose: r.purpose,
                                justification: r.justification,
                                origin: r.origin,
                                destination: r.destination,
                                startDateKey: r.startDateKey,
                                endDateKey: r.endDateKey,
                                travelType: r.travelType,
                                transportMode: r.transportMode,
                                accommodationRequired: r.accommodationRequired,
                                accommodationDetails: r.accommodationDetails || '',
                                estimatedAmount: (r.estimatedAmountPaise / 100).toFixed(2),
                                currency: r.currency,
                                supportingAssetId: r.supportingAssetId || '',
                              })
                            }
                          >
                            Edit / Resubmit
                          </Button>
                        )}
                        {['DRAFT', 'SUBMITTED', 'RETURNED_FOR_CORRECTION', 'MANAGER_APPROVED'].includes(r.status) && (
                          <Button variant="danger" size="sm" onClick={() => handleCancel('travel', r.id)}>Cancel</Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'claims' && (
          <>
            <Card
              title={claimForm.id ? 'Edit Expense Claim' : 'Create Expense Claim'}
              subtitle={activePolicy ? `Policy: ${activePolicy.name} (v${activePolicy.version}) • Base Currency: ${activePolicy.baseCurrency} • Standalone: ${activePolicy.allowStandaloneClaims ? 'Allowed' : 'Travel Requisition Required'}` : 'No active expense policy configured.'}
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveClaim(true);
                }}
                style={{ display: 'grid', gap: '0.85rem' }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
                  <FormInput label="Claim Title" required value={claimForm.title} onChange={(e) => setClaimForm({ ...claimForm, title: e.target.value })} placeholder="Mumbai client trip expenses" />
                  <FormSelect
                    label="Linked Travel Requisition"
                    value={claimForm.travelRequisitionId}
                    onChange={(e) => setClaimForm({ ...claimForm, travelRequisitionId: e.target.value })}
                    options={[
                      { value: '', label: activePolicy?.allowStandaloneClaims ? 'Standalone (No Travel Req)' : 'Select Approved Travel Req' },
                      ...approvedTravels.map((t) => ({ value: t.id, label: `${t.requisitionNumber} — ${t.purpose}` })),
                    ]}
                  />
                </div>

                <div style={{ display: 'grid', gap: '0.75rem' }}>
                  {claimForm.items.map((item, idx) => (
                    <div key={idx} style={{ padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid var(--border-subtle, #cbd5e1)', display: 'grid', gap: '0.5rem' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.6rem' }}>
                        <FormSelect
                          label={`Item #${idx + 1} Category`}
                          required
                          value={item.categoryId}
                          onChange={(e) => {
                            const next = [...claimForm.items];
                            next[idx] = { ...next[idx], categoryId: e.target.value };
                            setClaimForm({ ...claimForm, items: next });
                          }}
                          options={[
                            { value: '', label: 'Select Category' },
                            ...categories.map((c) => ({ value: c.id, label: `${c.name}${c.requiresReceipt ? ' *Receipt' : ''}` })),
                          ]}
                        />
                        <FormInput
                          label="Expense Date"
                          type="date"
                          required
                          value={item.expenseDateKey}
                          onChange={(e) => {
                            const next = [...claimForm.items];
                            next[idx] = { ...next[idx], expenseDateKey: e.target.value };
                            setClaimForm({ ...claimForm, items: next });
                          }}
                        />
                        <FormInput
                          label="Amount"
                          type="number"
                          step="0.01"
                          value={item.amount}
                          onChange={(e) => {
                            const next = [...claimForm.items];
                            next[idx] = { ...next[idx], amount: e.target.value };
                            setClaimForm({ ...claimForm, items: next });
                          }}
                          placeholder="500.00"
                        />
                        <FormInput
                          label="Currency"
                          value={item.currency}
                          maxLength={3}
                          onChange={(e) => {
                            const next = [...claimForm.items];
                            next[idx] = { ...next[idx], currency: e.target.value.toUpperCase() };
                            setClaimForm({ ...claimForm, items: next });
                          }}
                        />
                        <FormInput
                          label="Distance (km, mileage)"
                          type="number"
                          step="0.1"
                          value={item.distanceKm}
                          onChange={(e) => {
                            const next = [...claimForm.items];
                            next[idx] = { ...next[idx], distanceKm: e.target.value };
                            setClaimForm({ ...claimForm, items: next });
                          }}
                        />
                        <FormInput
                          label="Hotel Nights"
                          type="number"
                          min="1"
                          value={item.nights}
                          onChange={(e) => {
                            const next = [...claimForm.items];
                            next[idx] = { ...next[idx], nights: e.target.value };
                            setClaimForm({ ...claimForm, items: next });
                          }}
                          placeholder="If hotel"
                        />
                        <FormSelect
                          label="Meal Type"
                          value={item.mealType}
                          onChange={(e) => {
                            const next = [...claimForm.items];
                            next[idx] = { ...next[idx], mealType: e.target.value };
                            setClaimForm({ ...claimForm, items: next });
                          }}
                          options={[
                            { value: 'COMBINED', label: 'Combined / Other' },
                            { value: 'BREAKFAST', label: 'Breakfast' },
                            { value: 'LUNCH', label: 'Lunch' },
                            { value: 'DINNER', label: 'Dinner' },
                          ]}
                        />
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.6rem', alignItems: 'end' }}>
                        <FormInput
                          label="Description"
                          required
                          value={item.description}
                          onChange={(e) => {
                            const next = [...claimForm.items];
                            next[idx] = { ...next[idx], description: e.target.value };
                            setClaimForm({ ...claimForm, items: next });
                          }}
                        />
                        <FormInput
                          label="Business Purpose"
                          required
                          value={item.businessPurpose}
                          onChange={(e) => {
                            const next = [...claimForm.items];
                            next[idx] = { ...next[idx], businessPurpose: e.target.value };
                            setClaimForm({ ...claimForm, items: next });
                          }}
                        />
                        <label style={{ fontSize: '0.82rem' }}>
                          Receipt (PDF/Image):
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.webp"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const asset = await uploadReceiptFile(file);
                                const next = [...claimForm.items];
                                next[idx] = { ...next[idx], receiptAssetId: asset.id, receiptName: asset.originalName };
                                setClaimForm({ ...claimForm, items: next });
                                toast.success(`Uploaded ${asset.originalName}`);
                              } catch (err) {
                                toast.error(err.message);
                              }
                              e.target.value = '';
                            }}
                            style={{ display: 'block', marginTop: '0.2rem' }}
                          />
                          {item.receiptName && <span style={{ color: 'var(--text-muted)' }}>Attached: {item.receiptName}</span>}
                        </label>
                        {claimForm.items.length > 1 && (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() =>
                              setClaimForm({
                                ...claimForm,
                                items: claimForm.items.filter((_, i) => i !== idx),
                              })
                            }
                          >
                            <Trash2 size={14} /> Remove
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <FormTextarea
                  label="Over-Limit Exception Justification (required if any item exceeds policy limit)"
                  value={claimForm.exceptionJustification}
                  onChange={(e) => setClaimForm({ ...claimForm, exceptionJustification: e.target.value })}
                  placeholder="Explain why an over-limit exception is requested (if applicable)..."
                />
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <Button type="button" variant="secondary" onClick={() => setClaimForm({ ...claimForm, items: [...claimForm.items, { ...EMPTY_ITEM }] })}>
                    <Plus size={15} /> Add Expense Item
                  </Button>
                  <Button type="button" variant="secondary" loading={submitting} onClick={() => saveClaim(false)}>Save Draft</Button>
                  <Button type="submit" variant="primary" loading={submitting} disabled={!activePolicy}><Send size={15} /> Submit Claim</Button>
                </div>
              </form>
            </Card>

            <Card title="My Expense Claims">
              <DataTable
                rows={claims}
                rowKey="id"
                columns={[
                  { key: 'claimNumber', label: 'Claim #' },
                  { key: 'title', label: 'Title' },
                  { key: 'totalBaseAmountPaise', label: 'Claimed', render: (c) => fmtMoney(c.totalBaseAmountPaise, c.baseCurrency) },
                  { key: 'netPayablePaise', label: 'Net Payable', render: (c) => fmtMoney(c.netPayablePaise, c.baseCurrency) },
                  { key: 'status', label: 'Status', render: (c) => <StatusBadge variant={statusVariant(c.status)}>{c.status}</StatusBadge> },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (c) => (
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <Button variant="secondary" size="sm" onClick={() => openDetail('claim', c.id)}>Details</Button>
                        {['DRAFT', 'RETURNED_FOR_CORRECTION'].includes(c.status) && (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() =>
                              setClaimForm({
                                id: c.id,
                                title: c.title,
                                travelRequisitionId: c.travelRequisitionId || '',
                                items: (c.items || []).map((it) => ({
                                  categoryId: it.categoryId,
                                  expenseDateKey: it.expenseDateKey,
                                  description: it.description,
                                  businessPurpose: it.businessPurpose,
                                  distanceKm: it.distanceKm ?? '',
                                  amount: (it.amountSmallestUnit / 100).toFixed(2),
                                  currency: it.currency,
                                  receiptAssetId: it.receiptAssetId || '',
                                  receiptName: it.receiptAssetId ? 'Existing receipt' : '',
                                })),
                              })
                            }
                          >
                            Edit / Resubmit
                          </Button>
                        )}
                        {['DRAFT', 'SUBMITTED', 'RETURNED_FOR_CORRECTION'].includes(c.status) && (
                          <Button variant="danger" size="sm" onClick={() => handleCancel('claim', c.id)}>Cancel</Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>
          </>
        )}

        {tab === 'team' && isManager && (
          <>
            <Card title="Team Travel Requisitions" actions={<StatusBadge variant="info"><Users size={13} /> Manager Queue</StatusBadge>}>
              <DataTable
                rows={teamTravel}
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
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <Button variant="secondary" size="sm" onClick={() => openDetail('travel', r.id)}>Details</Button>
                        {r.status === 'SUBMITTED' && (
                          <Button variant="primary" size="sm" onClick={() => setDecisionModal({ kind: 'travel', item: r })}>Review</Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>

            <Card title="Team Expense Claims">
              <DataTable
                rows={teamClaims}
                rowKey="id"
                columns={[
                  { key: 'claimNumber', label: 'Claim #' },
                  { key: 'employee', label: 'Employee', render: (c) => `${c.employee?.name || '—'} (${c.employee?.employeeId || ''})` },
                  { key: 'title', label: 'Title' },
                  { key: 'totalBaseAmountPaise', label: 'Amount', render: (c) => fmtMoney(c.totalBaseAmountPaise, c.baseCurrency) },
                  { key: 'status', label: 'Status', render: (c) => <StatusBadge variant={statusVariant(c.status)}>{c.status}</StatusBadge> },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (c) => (
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <Button variant="secondary" size="sm" onClick={() => openDetail('claim', c.id)}>Details</Button>
                        {c.status === 'SUBMITTED' && (
                          <Button variant="primary" size="sm" onClick={() => setDecisionModal({ kind: 'claim', item: c })}>Review</Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            </Card>
          </>
        )}
      </div>

      <Modal open={Boolean(detailModal)} onClose={() => setDetailModal(null)} title={detailModal?.kind === 'travel' ? 'Travel Requisition Details' : 'Expense Claim Details'}>
        {detailModal && (
          <div style={{ display: 'grid', gap: '0.65rem', fontSize: '0.88rem' }}>
            {detailModal.kind === 'travel' ? (
              <>
                <div><strong>Req #:</strong> {detailModal.data.requisitionNumber} • <strong>Status:</strong> {detailModal.data.status}</div>
                <div><strong>Purpose:</strong> {detailModal.data.purpose}</div>
                <div><strong>Justification:</strong> {detailModal.data.justification}</div>
                <div><strong>Route:</strong> {detailModal.data.origin} → {detailModal.data.destination} ({detailModal.data.startDateKey} to {detailModal.data.endDateKey})</div>
                <div><strong>Estimated:</strong> {fmtMoney(detailModal.data.estimatedAmountPaise, detailModal.data.currency)}</div>
                {detailModal.data.returnReason && <div style={{ color: '#b91c1c' }}><strong>Return Reason:</strong> {detailModal.data.returnReason}</div>}
                {detailModal.data.supportingAssetId && (
                  <div>
                    <a href={`/api/travel-expenses/receipts/${detailModal.data.supportingAssetId}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>
                      View Supporting Document
                    </a>
                  </div>
                )}
              </>
            ) : (
              <>
                <div><strong>Claim #:</strong> {detailModal.data.claimNumber} • <strong>Status:</strong> {detailModal.data.status}</div>
                <div><strong>Title:</strong> {detailModal.data.title}</div>
                <div><strong>Claimed:</strong> {fmtMoney(detailModal.data.totalBaseAmountPaise, detailModal.data.baseCurrency)} • <strong>Net Payable:</strong> {fmtMoney(detailModal.data.netPayablePaise, detailModal.data.baseCurrency)}</div>
                {detailModal.data.returnReason && <div style={{ color: '#b91c1c' }}><strong>Return Reason:</strong> {detailModal.data.returnReason}</div>}
                {detailModal.data.exceptionReasons?.length > 0 && (
                  <div style={{ color: '#b45309' }}><strong>Policy Exceptions:</strong> {detailModal.data.exceptionReasons.join('; ')}</div>
                )}
                <div>
                  <strong>Items:</strong>
                  <ul style={{ marginTop: '0.25rem', paddingLeft: '1.1rem' }}>
                    {(detailModal.data.items || []).map((it) => (
                      <li key={it.id}>
                        {it.expenseDateKey} — {it.category?.name}: {fmtMoney(it.baseAmountPaise, detailModal.data.baseCurrency)} ({it.description})
                        {it.receiptAssetId && (
                          <> {' '}• <a href={`/api/travel-expenses/receipts/${it.receiptAssetId}`} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline' }}>View Receipt</a></>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
                {detailModal.data.reimbursement?.isImmutable && (
                  <div style={{ padding: '0.5rem', borderRadius: '0.4rem', background: 'rgba(16,185,129,0.08)' }}>
                    <strong>Reimbursement Paid:</strong> {fmtMoney(detailModal.data.reimbursement.finalPayablePaise, detailModal.data.reimbursement.currency)} • Ref: {detailModal.data.reimbursement.paymentReference} • Date: {detailModal.data.reimbursement.paymentDateKey} ({detailModal.data.reimbursement.paymentMethod})
                  </div>
                )}
              </>
            )}
            {detailModal.history?.length > 0 && (
              <div>
                <strong>Approval History:</strong>
                <ul style={{ marginTop: '0.25rem', paddingLeft: '1.1rem' }}>
                  {detailModal.history.map((h) => (
                    <li key={h.id}>{h.action} ({h.actorRole}) {h.fromStatus} → {h.toStatus}{h.comment ? `: ${h.comment}` : ''}</li>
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
            <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              Employee: <strong>{decisionModal.item.employee?.name}</strong>
            </div>
            <FormTextarea label="Comment (required for rejection/return)" value={decisionComment} onChange={(e) => setDecisionComment(e.target.value)} />
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <Button variant="primary" loading={submitting} onClick={() => handleManagerDecision('MANAGER_APPROVE')}>
                <CheckCircle2 size={15} /> Approve
              </Button>
              {decisionModal.kind === 'claim' && decisionModal.item.hasPolicyException && decisionModal.item.exceptionStatus === 'PENDING' && (
                <>
                  <Button variant="secondary" loading={submitting} onClick={() => handleManagerDecision('APPROVE_EXCEPTION')}>
                    Approve Exception
                  </Button>
                  <Button variant="secondary" loading={submitting} onClick={() => handleManagerDecision('REJECT_EXCEPTION')}>
                    Reject Exception
                  </Button>
                </>
              )}
              <Button variant="secondary" loading={submitting} onClick={() => handleManagerDecision('RETURN_FOR_CORRECTION')}>
                Return for Correction
              </Button>
              <Button variant="danger" loading={submitting} onClick={() => handleManagerDecision('REJECT')}>
                <XCircle size={15} /> Reject
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
