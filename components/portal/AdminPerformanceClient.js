'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Download,
  LockOpen,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Users,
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
  LoadingSkeleton,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
  Tabs,
} from '../ui';

const REPORT_TYPE_OPTIONS = [
  { value: 'CYCLE_COMPLETION', label: 'Cycle Completion Status' },
  { value: 'SELF_ASSESSMENT_STATUS', label: 'Self-Assessment Status' },
  { value: 'MANAGER_EVALUATION_STATUS', label: 'Manager Evaluation Status' },
  { value: 'PENDING_OVERDUE_REVIEWS', label: 'Pending & Overdue Reviews' },
  { value: 'GOAL_PROGRESS_SUMMARY', label: 'Goal Progress Summary' },
  { value: 'RATING_DISTRIBUTION', label: 'Rating Distribution' },
  { value: 'DEPARTMENT_SUMMARY', label: 'Department Performance Summary' },
  { value: 'DEVELOPMENT_PLAN_PROGRESS', label: 'Development Plan Progress' },
];

export default function AdminPerformanceClient() {
  const [tab, setTab] = useState('cycles');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [cycles, setCycles] = useState([]);
  const [setup, setSetup] = useState({
    ratingScales: [],
    competencies: [],
    goalCategories: [],
    templates: [],
  });
  const [reviews, setReviews] = useState([]);
  const [reportData, setReportData] = useState(null);

  // Modals
  const [cycleModalOpen, setCycleModalOpen] = useState(false);
  const [participantCycle, setParticipantCycle] = useState(null);
  const [participantsPreview, setParticipantsPreview] = useState([]);
  const [reopenReview, setReopenReview] = useState(null);
  const [reopenReason, setReopenReason] = useState('');

  // Setup modals
  const [setupKind, setSetupKind] = useState(null);
  const [setupForm, setSetupForm] = useState({
    name: '',
    code: '',
    description: '',
    category: 'CORE',
    ratingScaleId: '',
    requireGoalWeights: false,
    requireHrSignoff: false,
  });

  // Cycle form
  const [cycleForm, setCycleForm] = useState({
    name: '',
    description: '',
    cycleType: 'QUARTERLY',
    templateId: '',
    periodStartKey: '',
    periodEndKey: '',
    goalStartKey: '',
    goalDeadlineKey: '',
    selfAssessmentStartKey: '',
    selfAssessmentDeadlineKey: '',
    managerReviewStartKey: '',
    managerReviewDeadlineKey: '',
    applicableDepartments: '',
    applicableLocations: '',
  });

  // Report filters
  const [reportFilter, setReportFilter] = useState({
    reportType: 'CYCLE_COMPLETION',
    cycleId: '',
    department: '',
    page: 1,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cyclesRes, setupRes, reviewsRes] = await Promise.all([
        fetch('/api/admin/performance/cycles', { cache: 'no-store' }),
        fetch('/api/admin/performance/setup', { cache: 'no-store' }),
        fetch('/api/admin/performance/reviews', { cache: 'no-store' }),
      ]);
      const [cyclesJson, setupJson, reviewsJson] = await Promise.all([
        cyclesRes.json(),
        setupRes.json(),
        reviewsRes.json(),
      ]);
      if (!cyclesRes.ok) throw new Error(cyclesJson.error || 'Failed to load performance administration.');
      setCycles(cyclesJson.cycles || []);
      setSetup(setupJson || { ratingScales: [], competencies: [], goalCategories: [], templates: [] });
      setReviews(reviewsJson.reviews || []);

      if (setupJson?.templates?.length > 0) {
        setCycleForm((prev) => ({ ...prev, templateId: prev.templateId || setupJson.templates[0].id }));
      }
      if (setupJson?.ratingScales?.length > 0) {
        setSetupForm((prev) => ({ ...prev, ratingScaleId: prev.ratingScaleId || setupJson.ratingScales[0].id }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadReport = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        reportType: reportFilter.reportType,
        page: String(reportFilter.page),
        pageSize: '25',
      });
      if (reportFilter.cycleId) params.set('cycleId', reportFilter.cycleId);
      if (reportFilter.department) params.set('department', reportFilter.department);
      const res = await fetch(`/api/admin/performance/reports?${params.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) setReportData(data);
    } catch {
      // handled in UI
    }
  }, [reportFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (tab === 'reports') {
      loadReport();
    }
  }, [tab, loadReport]);

  async function handleCreateCycle(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/performance/cycles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...cycleForm,
          applicableDepartments: cycleForm.applicableDepartments
            ? cycleForm.applicableDepartments.split(',').map((s) => s.trim()).filter(Boolean)
            : [],
          applicableLocations: cycleForm.applicableLocations
            ? cycleForm.applicableLocations.split(',').map((s) => s.trim()).filter(Boolean)
            : [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create cycle.');
      toast.success('Performance cycle created.');
      setCycleModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTransitionCycle(cycleId, nextStatus) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/performance/cycles/${cycleId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update cycle status.');
      toast.success(`Cycle moved to ${nextStatus}.`);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function openParticipants(cycle) {
    setParticipantCycle(cycle);
    try {
      const res = await fetch(`/api/admin/performance/cycles/${cycle.id}/participants`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) setParticipantsPreview(data.participants || []);
    } catch {
      setParticipantsPreview([]);
    }
  }

  async function handleToggleParticipant(empId, currentStatus) {
    if (!participantCycle) return;
    try {
      const nextStatus = currentStatus === 'INCLUDED' ? 'EXCLUDED' : 'INCLUDED';
      const res = await fetch(`/api/admin/performance/cycles/${participantCycle.id}/participants`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: empId,
          status: nextStatus,
          exclusionReason: nextStatus === 'EXCLUDED' ? 'Excluded by HR Administrator' : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update participant.');
      toast.success(`Participant updated to ${nextStatus}.`);
      await openParticipants(participantCycle);
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleCreateSetup(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = { kind: setupKind, name: setupForm.name, description: setupForm.description };
      if (setupKind === 'RATING_SCALE') {
        payload.levels = [
          { value: 1, label: 'Needs Improvement' },
          { value: 2, label: 'Developing' },
          { value: 3, label: 'Meets Expectations' },
          { value: 4, label: 'Exceeds Expectations' },
          { value: 5, label: 'Outstanding' },
        ];
      } else if (setupKind === 'COMPETENCY') {
        payload.code = setupForm.code;
        payload.category = setupForm.category;
      } else if (setupKind === 'GOAL_CATEGORY') {
        payload.code = setupForm.code;
      } else if (setupKind === 'TEMPLATE') {
        payload.ratingScaleId = setupForm.ratingScaleId;
        payload.requireGoalWeights = Boolean(setupForm.requireGoalWeights);
        payload.requireHrSignoff = Boolean(setupForm.requireHrSignoff);
      }

      const res = await fetch('/api/admin/performance/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save setup item.');
      toast.success('Performance configuration saved.');
      setSetupKind(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReopenReview(e) {
    e.preventDefault();
    if (!reopenReview) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/performance/reviews/${reopenReview.id}/reopen`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reopenReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to reopen review.');
      toast.success('Finalized review reopened with audit snapshot.');
      setReopenReview(null);
      setReopenReason('');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleDownloadCsv() {
    const params = new URLSearchParams({
      reportType: reportFilter.reportType,
      format: 'csv',
    });
    if (reportFilter.cycleId) params.set('cycleId', reportFilter.cycleId);
    if (reportFilter.department) params.set('department', reportFilter.department);
    window.open(`/api/admin/performance/reports?${params.toString()}`, '_blank', 'noopener,noreferrer');
  }

  const tabs = [
    { key: 'cycles', label: `Cycles (${cycles.length})` },
    { key: 'setup', label: 'Scales, Competencies & Templates' },
    { key: 'reviews', label: `Reviews (${reviews.length})` },
    { key: 'reports', label: 'Reports & Export' },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Performance Administration" subtitle="Configure cycles, rating scales, templates, and HR oversight." />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Unable to load performance administration" message={error} onRetry={loadAll} />;
  }

  const activeCount = cycles.filter((c) => ['ACTIVE', 'REVIEW_IN_PROGRESS'].includes(c.status)).length;
  const finalizedCount = reviews.filter((r) => ['FINALIZED', 'ACKNOWLEDGED', 'DISAGREED'].includes(r.status)).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Administration"
        subtitle="Manage review cycles, rating scales, competencies, participant assignments, and HR reports."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={loadAll}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
            </Button>
            <Button size="sm" onClick={() => setCycleModalOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> New Cycle
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Cycles" value={cycles.length} icon={Calendar} />
        <StatCard label="Active Cycles" value={activeCount} icon={Play} />
        <StatCard label="Review Templates" value={setup.templates.length} icon={Settings} />
        <StatCard label="Finalized Reviews" value={finalizedCount} icon={BarChart3} />
      </div>

      <Tabs items={tabs} activeKey={tab} onChange={setTab} />

      {tab === 'cycles' && (
        <Card className="p-5">
          {cycles.length === 0 ? (
            <EmptyState
              title="No performance cycles created"
              description="Create a rating scale and template first, then configure your quarterly or annual performance cycle."
            />
          ) : (
            <DataTable
              columns={[
                { key: 'name', label: 'Cycle Name' },
                { key: 'cycleType', label: 'Type' },
                { key: 'period', label: 'Period', render: (c) => `${c.periodStartKey} → ${c.periodEndKey}` },
                { key: 'status', label: 'Status', render: (c) => <StatusBadge status={c.status} /> },
                { key: 'participants', label: 'Participants', render: (c) => c._count?.participants ?? 0 },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (c) => (
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="xs" variant="secondary" onClick={() => openParticipants(c)}>
                        <Users className="mr-1 h-3.5 w-3.5" /> Participants
                      </Button>
                      {c.status === 'DRAFT' && (
                        <Button size="xs" onClick={() => handleTransitionCycle(c.id, 'ACTIVE')} disabled={submitting}>
                          Launch Active
                        </Button>
                      )}
                      {c.status === 'SCHEDULED' && (
                        <Button size="xs" onClick={() => handleTransitionCycle(c.id, 'ACTIVE')} disabled={submitting}>
                          Launch Active
                        </Button>
                      )}
                      {c.status === 'ACTIVE' && (
                        <Button size="xs" onClick={() => handleTransitionCycle(c.id, 'REVIEW_IN_PROGRESS')} disabled={submitting}>
                          Start Reviews
                        </Button>
                      )}
                      {c.status === 'REVIEW_IN_PROGRESS' && (
                        <Button size="xs" onClick={() => handleTransitionCycle(c.id, 'COMPLETED')} disabled={submitting}>
                          Complete Cycle
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
              rows={cycles}
            />
          )}
        </Card>
      )}

      {tab === 'setup' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Rating Scales ({setup.ratingScales.length})</h3>
              <Button size="xs" onClick={() => setSetupKind('RATING_SCALE')}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Add Scale
              </Button>
            </div>
            {setup.ratingScales.map((s) => (
              <div key={s.id} className="rounded-lg border p-3 text-sm">
                <div className="font-medium text-slate-900">{s.name}</div>
                <div className="text-xs text-slate-500">{s.description || '5-point rating scale'}</div>
              </div>
            ))}
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Review Templates ({setup.templates.length})</h3>
              <Button size="xs" onClick={() => setSetupKind('TEMPLATE')}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Add Template
              </Button>
            </div>
            {setup.templates.map((t) => (
              <div key={t.id} className="rounded-lg border p-3 text-sm">
                <div className="font-medium text-slate-900">{t.name}</div>
                <div className="text-xs text-slate-500">
                  Scale: {t.ratingScale?.name} · Goal Weights: {t.requireGoalWeights ? 'Required' : 'Optional'} · HR Signoff:{' '}
                  {t.requireHrSignoff ? 'Yes' : 'No'}
                </div>
              </div>
            ))}
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Competencies ({setup.competencies.length})</h3>
              <Button size="xs" onClick={() => setSetupKind('COMPETENCY')}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Add Competency
              </Button>
            </div>
            {setup.competencies.map((c) => (
              <div key={c.id} className="rounded-lg border p-3 text-sm">
                <div className="font-medium text-slate-900">
                  {c.code} — {c.name}
                </div>
                <div className="text-xs text-slate-500">{c.category}</div>
              </div>
            ))}
          </Card>

          <Card className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Goal Categories ({setup.goalCategories.length})</h3>
              <Button size="xs" onClick={() => setSetupKind('GOAL_CATEGORY')}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Add Category
              </Button>
            </div>
            {setup.goalCategories.map((g) => (
              <div key={g.id} className="rounded-lg border p-3 text-sm">
                <div className="font-medium text-slate-900">
                  {g.code} — {g.name}
                </div>
              </div>
            ))}
          </Card>
        </div>
      )}

      {tab === 'reviews' && (
        <Card className="p-5">
          {reviews.length === 0 ? (
            <EmptyState title="No reviews found" description="Launch a performance cycle to initialize employee reviews." />
          ) : (
            <DataTable
              columns={[
                { key: 'employee', label: 'Employee', render: (r) => r.employee?.name || '-' },
                { key: 'department', label: 'Department', render: (r) => r.employee?.department || '-' },
                { key: 'cycle', label: 'Cycle', render: (r) => r.cycle?.name || '-' },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                { key: 'rating', label: 'Rating', render: (r) => r.overallRatingLabel || '-' },
                { key: 'score', label: 'Score', render: (r) => r.calculatedScore ?? '-' },
                {
                  key: 'actions',
                  label: 'HR Actions',
                  render: (r) => (
                    <div className="flex flex-wrap gap-1.5">
                      {r.status === 'DISCUSSION_COMPLETED' && (
                        <Button
                          size="xs"
                          onClick={async () => {
                            try {
                              const res = await fetch(`/api/performance/reviews/${r.id}/finalize`, { method: 'POST' });
                              const data = await res.json();
                              if (!res.ok) throw new Error(data.error || 'Failed to finalize.');
                              toast.success('Review finalized.');
                              await loadAll();
                            } catch (err) {
                              toast.error(err.message);
                            }
                          }}
                        >
                          Finalize
                        </Button>
                      )}
                      {['FINALIZED', 'ACKNOWLEDGED', 'DISAGREED'].includes(r.status) && (
                        <Button size="xs" variant="secondary" onClick={() => setReopenReview(r)}>
                          <LockOpen className="mr-1 h-3.5 w-3.5" /> Reopen
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
              rows={reviews}
            />
          )}
        </Card>
      )}

      {tab === 'reports' && (
        <Card className="p-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <FormSelect
              label="Report Type"
              value={reportFilter.reportType}
              onChange={(e) => setReportFilter({ ...reportFilter, reportType: e.target.value, page: 1 })}
              options={REPORT_TYPE_OPTIONS}
            />
            <FormSelect
              label="Cycle"
              value={reportFilter.cycleId}
              onChange={(e) => setReportFilter({ ...reportFilter, cycleId: e.target.value, page: 1 })}
              options={[{ value: '', label: 'All Cycles' }, ...cycles.map((c) => ({ value: c.id, label: c.name }))]}
            />
            <FormInput
              label="Department"
              value={reportFilter.department}
              onChange={(e) => setReportFilter({ ...reportFilter, department: e.target.value, page: 1 })}
              placeholder="Optional"
            />
            <div className="flex items-end">
              <Button variant="secondary" onClick={handleDownloadCsv}>
                <Download className="mr-1.5 h-4 w-4" /> Export CSV
              </Button>
            </div>
          </div>

          {reportData && reportData.rows?.length > 0 ? (
            <div className="space-y-3">
              <DataTable
                columns={reportData.columns.map((c) => ({ key: c.key, label: c.label }))}
                rows={reportData.rows}
              />
              {reportData.pagination && (
                <div className="flex items-center justify-between text-xs text-slate-600 pt-2">
                  <span>
                    Page {reportData.pagination.page} of {reportData.pagination.totalPages} ({reportData.pagination.total} rows)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      size="xs"
                      variant="secondary"
                      disabled={reportData.pagination.page <= 1}
                      onClick={() => setReportFilter((p) => ({ ...p, page: Math.max(1, p.page - 1) }))}
                    >
                      Previous
                    </Button>
                    <Button
                      size="xs"
                      variant="secondary"
                      disabled={reportData.pagination.page >= reportData.pagination.totalPages}
                      onClick={() => setReportFilter((p) => ({ ...p, page: p.page + 1 }))}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <EmptyState title="No report rows" description="Adjust filters or launch a performance cycle to see report metrics." />
          )}
        </Card>
      )}

      {/* Create Cycle Modal */}
      <Modal open={cycleModalOpen} onClose={() => setCycleModalOpen(false)} title="Create Performance Cycle">
        <form onSubmit={handleCreateCycle} className="space-y-3">
          <FormInput label="Cycle Name" value={cycleForm.name} onChange={(e) => setCycleForm({ ...cycleForm, name: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <FormSelect
              label="Cycle Type"
              value={cycleForm.cycleType}
              onChange={(e) => setCycleForm({ ...cycleForm, cycleType: e.target.value })}
              options={[
                { value: 'QUARTERLY', label: 'Quarterly' },
                { value: 'HALF_YEARLY', label: 'Half-Yearly' },
                { value: 'ANNUAL', label: 'Annual' },
                { value: 'CUSTOM', label: 'Custom' },
              ]}
            />
            <FormSelect
              label="Review Template"
              value={cycleForm.templateId}
              onChange={(e) => setCycleForm({ ...cycleForm, templateId: e.target.value })}
              options={setup.templates.map((t) => ({ value: t.id, label: t.name }))}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormInput label="Period Start" type="date" value={cycleForm.periodStartKey} onChange={(e) => setCycleForm({ ...cycleForm, periodStartKey: e.target.value })} required />
            <FormInput label="Period End" type="date" value={cycleForm.periodEndKey} onChange={(e) => setCycleForm({ ...cycleForm, periodEndKey: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormInput label="Goal Start" type="date" value={cycleForm.goalStartKey} onChange={(e) => setCycleForm({ ...cycleForm, goalStartKey: e.target.value })} required />
            <FormInput label="Goal Deadline" type="date" value={cycleForm.goalDeadlineKey} onChange={(e) => setCycleForm({ ...cycleForm, goalDeadlineKey: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormInput label="Self-Assessment Start" type="date" value={cycleForm.selfAssessmentStartKey} onChange={(e) => setCycleForm({ ...cycleForm, selfAssessmentStartKey: e.target.value })} required />
            <FormInput label="Self-Assessment Deadline" type="date" value={cycleForm.selfAssessmentDeadlineKey} onChange={(e) => setCycleForm({ ...cycleForm, selfAssessmentDeadlineKey: e.target.value })} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormInput label="Manager Review Start" type="date" value={cycleForm.managerReviewStartKey} onChange={(e) => setCycleForm({ ...cycleForm, managerReviewStartKey: e.target.value })} required />
            <FormInput label="Manager Review Deadline" type="date" value={cycleForm.managerReviewDeadlineKey} onChange={(e) => setCycleForm({ ...cycleForm, managerReviewDeadlineKey: e.target.value })} required />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCycleModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Create Cycle</Button>
          </div>
        </form>
      </Modal>

      {/* Setup Modal */}
      <Modal open={Boolean(setupKind)} onClose={() => setSetupKind(null)} title={`Add ${setupKind || ''}`}>
        <form onSubmit={handleCreateSetup} className="space-y-4">
          <FormInput label="Name" value={setupForm.name} onChange={(e) => setSetupForm({ ...setupForm, name: e.target.value })} required />
          {(setupKind === 'COMPETENCY' || setupKind === 'GOAL_CATEGORY') && (
            <FormInput label="Code" value={setupForm.code} onChange={(e) => setSetupForm({ ...setupForm, code: e.target.value })} required />
          )}
          {setupKind === 'COMPETENCY' && (
            <FormInput label="Category" value={setupForm.category} onChange={(e) => setSetupForm({ ...setupForm, category: e.target.value })} required />
          )}
          {setupKind === 'TEMPLATE' && (
            <FormSelect
              label="Rating Scale"
              value={setupForm.ratingScaleId}
              onChange={(e) => setSetupForm({ ...setupForm, ratingScaleId: e.target.value })}
              options={setup.ratingScales.map((s) => ({ value: s.id, label: s.name }))}
              required
            />
          )}
          <FormInput label="Description" value={setupForm.description} onChange={(e) => setSetupForm({ ...setupForm, description: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSetupKind(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Save</Button>
          </div>
        </form>
      </Modal>

      {/* Participants Modal */}
      <Modal open={Boolean(participantCycle)} onClose={() => setParticipantCycle(null)} title="Cycle Participants">
        <div className="space-y-3 max-h-96 overflow-y-auto">
          {participantsPreview.map((p) => (
            <div key={p.employeeId} className="flex items-center justify-between rounded-lg border p-2.5 text-sm">
              <div>
                <div className="font-medium text-slate-900">{p.employee?.name || p.employeeId}</div>
                <div className="text-xs text-slate-500">
                  {p.employee?.department} · Status: {p.status} · Basis: {p.reviewerAssignmentBasis}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="xs"
                  variant="secondary"
                  onClick={async () => {
                    const newReviewerId = window.prompt('Enter new Reviewer Employee ID (ObjectId) or leave blank to clear:', p.reviewerId || '');
                    if (newReviewerId === null) return;
                    try {
                      const res = await fetch(`/api/admin/performance/cycles/${participantCycle.id}/participants`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          employeeId: p.employeeId,
                          reviewerId: newReviewerId.trim() || null,
                          basis: 'HR reassignment',
                        }),
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || 'Failed to reassign reviewer.');
                      toast.success('Reviewer updated.');
                      await openParticipants(participantCycle);
                    } catch (err) {
                      toast.error(err.message);
                    }
                  }}
                >
                  Reassign
                </Button>
                <Button size="xs" variant="secondary" onClick={() => handleToggleParticipant(p.employeeId, p.status)}>
                  {p.status === 'INCLUDED' ? 'Exclude' : 'Include'}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Modal>

      {/* Reopen Review Modal */}
      <Modal open={Boolean(reopenReview)} onClose={() => setReopenReview(null)} title="Reopen Finalized Review">
        <form onSubmit={handleReopenReview} className="space-y-4">
          <FormInput
            label="Audit Reason (min 10 characters)"
            value={reopenReason}
            onChange={(e) => setReopenReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setReopenReview(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Confirm Reopen</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
