'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  Calendar,
  Download,
  HeartHandshake,
  Lightbulb,
  Plus,
  RefreshCw,
  ShieldAlert,
  Vote,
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

const REPORT_TYPES = [
  { value: 'RECOGNITION_SUMMARY', label: 'Recognition Summary' },
  { value: 'DEPARTMENT_ENGAGEMENT', label: 'Department Engagement Report' },
  { value: 'SURVEY_PARTICIPATION', label: 'Survey Participation Report' },
  { value: 'ENPS_SUMMARY', label: 'eNPS Summary Report' },
  { value: 'SUGGESTIONS_SUMMARY', label: 'Employee Suggestions Report' },
  { value: 'EVENT_ATTENDANCE', label: 'Event Registration & Attendance Report' },
  { value: 'ACTION_PLANS', label: 'Engagement Action Plans Report' },
  { value: 'POINTS_LEDGER', label: 'Points Transaction Report' },
];

export default function AdminEngagementClient() {
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [overview, setOverview] = useState({
    config: {},
    recognitions: [],
    badges: [],
    rewards: [],
    surveys: [],
    announcements: [],
    events: [],
    suggestions: [],
    actionPlans: [],
  });
  const [reportData, setReportData] = useState(null);
  const [analyticsModal, setAnalyticsModal] = useState(null);

  // Modals
  const [badgeModal, setBadgeModal] = useState(false);
  const [surveyModal, setSurveyModal] = useState(false);
  const [annModal, setAnnModal] = useState(false);
  const [eventModal, setEventModal] = useState(false);
  const [planModal, setPlanModal] = useState(false);

  const [badgeForm, setBadgeForm] = useState({ code: '', name: '', description: '', category: 'Culture', pointsValue: '25' });
  const [surveyForm, setSurveyForm] = useState({
    title: '',
    surveyKind: 'ENPS',
    category: 'Culture',
    isAnonymous: true,
    startDateKey: '',
    endDateKey: '',
    pollOptionsCsv: 'Option A, Option B, Option C',
  });
  const [annForm, setAnnForm] = useState({
    title: '',
    summary: '',
    content: '',
    category: 'Company news',
    isPinned: false,
    requiresAcknowledgement: false,
  });
  const [eventForm, setEventForm] = useState({
    title: '',
    description: '',
    category: 'Company event',
    venue: '',
    eventDateKey: '',
    capacity: '50',
  });
  const [planForm, setPlanForm] = useState({
    title: '',
    description: '',
    category: 'Communication',
    department: '',
    dueDateKey: '',
    expectedOutcome: '',
  });
  const [reportFilter, setReportFilter] = useState({
    reportType: 'RECOGNITION_SUMMARY',
    department: '',
    page: 1,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/engagement/overview', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load engagement administration.');
      setOverview(data);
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
      if (reportFilter.department) params.set('department', reportFilter.department);
      const res = await fetch(`/api/admin/engagement/reports?${params.toString()}`, { cache: 'no-store' });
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
    if (tab === 'reports') loadReport();
  }, [tab, loadReport]);

  async function handleCreateBadge(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/engagement/badges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...badgeForm, pointsValue: Number(badgeForm.pointsValue || 0) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create badge.');
      toast.success('Badge created.');
      setBadgeModal(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleModerate(recId, status) {
    try {
      const res = await fetch(`/api/admin/engagement/recognitions/${recId}/moderate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, reason: `HR moderation: ${status}` }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Moderation failed.');
      toast.success(`Recognition marked ${status}.`);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleCreateSurvey(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const questionsJson =
        surveyForm.surveyKind === 'POLL'
          ? [
              {
                questionId: 'q-poll',
                prompt: surveyForm.title,
                options: surveyForm.pollOptionsCsv.split(',').map((s) => s.trim()).filter(Boolean),
              },
            ]
          : surveyForm.surveyKind === 'ENPS'
            ? []
            : [{ questionId: 'q-1', prompt: 'Share your feedback', type: 'TEXT' }];

      const res = await fetch('/api/admin/engagement/surveys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...surveyForm, questionsJson }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create survey.');
      toast.success('Survey created in DRAFT status.');
      setSurveyModal(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSurveyStatus(id, status) {
    try {
      const res = await fetch(`/api/admin/engagement/surveys/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update survey.');
      toast.success(`Survey moved to ${status}.`);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function openSurveyAnalytics(id) {
    try {
      const res = await fetch(`/api/admin/engagement/surveys/${id}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load analytics.');
      setAnalyticsModal(data);
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleCreateAnnouncement(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/engagement/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...annForm, status: 'PUBLISHED' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to publish announcement.');
      toast.success('Announcement published.');
      setAnnModal(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateEvent(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/engagement/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...eventForm, capacity: Number(eventForm.capacity || 0) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create event.');
      toast.success('Event published.');
      setEventModal(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreatePlan(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/engagement/action-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(planForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create action plan.');
      toast.success('Engagement action plan created.');
      setPlanModal(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSuggestionDecision(sugId, status) {
    try {
      const res = await fetch(`/api/engagement/suggestions/${sugId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, publicUpdate: `Status updated to ${status} by HR.` }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update suggestion.');
      toast.success(`Suggestion marked ${status}.`);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  function handleDownloadCsv() {
    const params = new URLSearchParams({ reportType: reportFilter.reportType, format: 'csv' });
    if (reportFilter.department) params.set('department', reportFilter.department);
    window.open(`/api/admin/engagement/reports?${params.toString()}`, '_blank', 'noopener,noreferrer');
  }

  const tabs = [
    { key: 'overview', label: 'Recognition & Badges' },
    { key: 'surveys', label: `Surveys, Polls & eNPS (${overview.surveys?.length || 0})` },
    { key: 'communications', label: 'Announcements, Events & Suggestions' },
    { key: 'plans', label: `Action Plans (${overview.actionPlans?.length || 0})` },
    { key: 'reports', label: 'Reports & Export' },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Engagement Administration" subtitle="Recognition programs, surveys, eNPS, announcements, events, and action plans." />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Unable to load engagement administration" message={error} onRetry={loadAll} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Engagement Administration"
        subtitle="Manage recognition moderation, badges, surveys, eNPS, announcements, events, and action plans."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={loadAll}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
            </Button>
            <Button size="sm" onClick={() => setSurveyModal(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> New Survey / Poll
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Recognitions" value={overview.recognitions?.length || 0} icon={HeartHandshake} />
        <StatCard label="Active Badges" value={overview.badges?.length || 0} icon={Award} />
        <StatCard label="Surveys & Polls" value={overview.surveys?.length || 0} icon={Vote} />
        <StatCard label="Action Plans" value={overview.actionPlans?.length || 0} icon={BarChart3} />
      </div>

      <Tabs items={tabs} activeKey={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="space-y-6">
          <Card className="p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-slate-900">Badges ({overview.badges?.length || 0})</h3>
              <Button size="xs" onClick={() => setBadgeModal(true)}>
                <Plus className="mr-1 h-3.5 w-3.5" /> Add Badge
              </Button>
            </div>
            <DataTable
              columns={[
                { key: 'code', label: 'Code' },
                { key: 'name', label: 'Name' },
                { key: 'category', label: 'Category' },
                { key: 'pointsValue', label: 'Points' },
              ]}
              rows={overview.badges || []}
            />
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="font-semibold text-slate-900">Recognition Moderation</h3>
            <DataTable
              columns={[
                { key: 'recognizer', label: 'From', render: (r) => r.recognizer?.name || '-' },
                { key: 'recipient', label: 'To', render: (r) => r.recipient?.name || '-' },
                { key: 'category', label: 'Category' },
                { key: 'message', label: 'Message' },
                { key: 'moderationStatus', label: 'Status', render: (r) => <StatusBadge status={r.moderationStatus} /> },
                {
                  key: 'actions',
                  label: 'Moderate',
                  render: (r) => (
                    <div className="flex gap-1.5">
                      {r.moderationStatus !== 'HIDDEN' && (
                        <Button size="xs" variant="secondary" onClick={() => handleModerate(r.id, 'HIDDEN')}>
                          <ShieldAlert className="mr-1 h-3 w-3" /> Hide
                        </Button>
                      )}
                      {r.moderationStatus !== 'APPROVED' && (
                        <Button size="xs" onClick={() => handleModerate(r.id, 'APPROVED')}>Approve</Button>
                      )}
                    </div>
                  ),
                },
              ]}
              rows={overview.recognitions || []}
            />
          </Card>
        </div>
      )}

      {tab === 'surveys' && (
        <Card className="p-5">
          {overview.surveys?.length === 0 ? (
            <EmptyState title="No surveys created" description="Create an eNPS check-in, poll, pulse survey, or full engagement survey." />
          ) : (
            <DataTable
              columns={[
                { key: 'title', label: 'Title' },
                { key: 'surveyKind', label: 'Kind' },
                { key: 'isAnonymous', label: 'Anonymous', render: (s) => (s.isAnonymous ? 'Yes' : 'No') },
                { key: 'responses', label: 'Responses', render: (s) => s._count?.responses ?? 0 },
                { key: 'status', label: 'Status', render: (s) => <StatusBadge status={s.status} /> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (s) => (
                    <div className="flex gap-1.5">
                      {s.status === 'DRAFT' && (
                        <Button size="xs" onClick={() => handleSurveyStatus(s.id, 'ACTIVE')}>Publish</Button>
                      )}
                      {s.status === 'ACTIVE' && (
                        <Button size="xs" variant="secondary" onClick={() => handleSurveyStatus(s.id, 'COMPLETED')}>Close</Button>
                      )}
                      <Button size="xs" variant="secondary" onClick={() => openSurveyAnalytics(s.id)}>Analytics</Button>
                    </div>
                  ),
                },
              ]}
              rows={overview.surveys || []}
            />
          )}
        </Card>
      )}

      {tab === 'communications' && (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setAnnModal(true)}>
              <Bell className="mr-1.5 h-4 w-4" /> New Announcement
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setEventModal(true)}>
              <Calendar className="mr-1.5 h-4 w-4" /> New Event
            </Button>
          </div>

          <Card className="p-5 space-y-3">
            <h3 className="font-semibold text-slate-900">Employee Suggestions Review</h3>
            <DataTable
              columns={[
                { key: 'title', label: 'Title' },
                { key: 'category', label: 'Category' },
                { key: 'isAnonymous', label: 'Anonymous', render: (s) => (s.isAnonymous ? 'Yes' : 'No') },
                { key: 'status', label: 'Status', render: (s) => <StatusBadge status={s.status} /> },
                {
                  key: 'actions',
                  label: 'Decision',
                  render: (s) => (
                    <div className="flex gap-1.5">
                      <Button size="xs" onClick={() => handleSuggestionDecision(s.id, 'ACCEPTED')}>Accept</Button>
                      <Button size="xs" variant="secondary" onClick={() => handleSuggestionDecision(s.id, 'IMPLEMENTED')}>Implemented</Button>
                    </div>
                  ),
                },
              ]}
              rows={overview.suggestions || []}
            />
          </Card>
        </div>
      )}

      {tab === 'plans' && (
        <Card className="p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-slate-900">Engagement Action Plans</h3>
            <Button size="sm" onClick={() => setPlanModal(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> New Action Plan
            </Button>
          </div>
          <DataTable
            columns={[
              { key: 'title', label: 'Action' },
              { key: 'department', label: 'Department', render: (p) => p.department || 'Organization' },
              { key: 'priority', label: 'Priority' },
              { key: 'dueDateKey', label: 'Due Date' },
              { key: 'status', label: 'Status', render: (p) => <StatusBadge status={p.status} /> },
            ]}
            rows={overview.actionPlans || []}
          />
        </Card>
      )}

      {tab === 'reports' && (
        <Card className="p-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormSelect
              label="Report Type"
              value={reportFilter.reportType}
              onChange={(e) => setReportFilter({ ...reportFilter, reportType: e.target.value, page: 1 })}
              options={REPORT_TYPES}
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
            <DataTable columns={reportData.columns.map((c) => ({ key: c.key, label: c.label }))} rows={reportData.rows} />
          ) : (
            <EmptyState title="No report rows" description="Adjust filters or collect engagement activity." />
          )}
        </Card>
      )}

      {/* Modals */}
      <Modal open={badgeModal} onClose={() => setBadgeModal(false)} title="Create Badge">
        <form onSubmit={handleCreateBadge} className="space-y-3">
          <FormInput label="Code" value={badgeForm.code} onChange={(e) => setBadgeForm({ ...badgeForm, code: e.target.value })} required />
          <FormInput label="Name" value={badgeForm.name} onChange={(e) => setBadgeForm({ ...badgeForm, name: e.target.value })} required />
          <FormInput label="Description" value={badgeForm.description} onChange={(e) => setBadgeForm({ ...badgeForm, description: e.target.value })} required />
          <FormInput label="Points Value" type="number" min="0" value={badgeForm.pointsValue} onChange={(e) => setBadgeForm({ ...badgeForm, pointsValue: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setBadgeModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Save Badge</Button>
          </div>
        </form>
      </Modal>

      <Modal open={surveyModal} onClose={() => setSurveyModal(false)} title="Create Survey / Poll / eNPS">
        <form onSubmit={handleCreateSurvey} className="space-y-3">
          <FormInput label="Title" value={surveyForm.title} onChange={(e) => setSurveyForm({ ...surveyForm, title: e.target.value })} required />
          <FormSelect
            label="Type"
            value={surveyForm.surveyKind}
            onChange={(e) => setSurveyForm({ ...surveyForm, surveyKind: e.target.value })}
            options={[
              { value: 'ENPS', label: 'eNPS Survey (0-10)' },
              { value: 'POLL', label: 'Quick Poll' },
              { value: 'PULSE', label: 'Pulse Survey' },
              { value: 'SURVEY', label: 'Engagement Survey' },
            ]}
          />
          {surveyForm.surveyKind === 'POLL' && (
            <FormInput label="Options (comma-separated)" value={surveyForm.pollOptionsCsv} onChange={(e) => setSurveyForm({ ...surveyForm, pollOptionsCsv: e.target.value })} required />
          )}
          <div className="grid grid-cols-2 gap-3">
            <FormInput label="Start Date" type="date" value={surveyForm.startDateKey} onChange={(e) => setSurveyForm({ ...surveyForm, startDateKey: e.target.value })} required />
            <FormInput label="End Date" type="date" value={surveyForm.endDateKey} onChange={(e) => setSurveyForm({ ...surveyForm, endDateKey: e.target.value })} required />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={surveyForm.isAnonymous} onChange={(e) => setSurveyForm({ ...surveyForm, isAnonymous: e.target.checked })} />
            Anonymous Responses (Identity Separated)
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSurveyModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Create</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(analyticsModal)} onClose={() => setAnalyticsModal(null)} title={analyticsModal?.survey?.title || 'Analytics'}>
        {analyticsModal && (
          <div className="space-y-3 text-sm">
            <div>Total Responses: <strong>{analyticsModal.totalResponses}</strong></div>
            {analyticsModal.privacySuppressed ? (
              <p className="text-amber-700 bg-amber-50 p-3 rounded">{analyticsModal.message}</p>
            ) : (
              <>
                {analyticsModal.enpsSummary && (
                  <div className="rounded bg-indigo-50 p-3 space-y-1">
                    <div className="text-base font-bold text-indigo-900">eNPS Score: {analyticsModal.enpsSummary.enps}</div>
                    <div className="text-xs text-slate-700">
                      Promoters: {analyticsModal.enpsSummary.promoterPct}% · Passives: {analyticsModal.enpsSummary.passivePct}% · Detractors: {analyticsModal.enpsSummary.detractorPct}%
                    </div>
                  </div>
                )}
                {analyticsModal.pollBreakdown && (
                  <div className="space-y-1.5">
                    {analyticsModal.pollBreakdown.map((opt) => (
                      <div key={opt.option} className="flex justify-between text-xs border-b pb-1">
                        <span>{opt.option}</span>
                        <span className="font-semibold">{opt.count} ({opt.percentage}%)</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal open={annModal} onClose={() => setAnnModal(false)} title="Publish Announcement">
        <form onSubmit={handleCreateAnnouncement} className="space-y-3">
          <FormInput label="Title" value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} required />
          <FormInput label="Summary" value={annForm.summary} onChange={(e) => setAnnForm({ ...annForm, summary: e.target.value })} required />
          <FormInput label="Content" value={annForm.content} onChange={(e) => setAnnForm({ ...annForm, content: e.target.value })} required />
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={annForm.requiresAcknowledgement} onChange={(e) => setAnnForm({ ...annForm, requiresAcknowledgement: e.target.checked })} />
            Require Employee Acknowledgement
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAnnModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Publish</Button>
          </div>
        </form>
      </Modal>

      <Modal open={eventModal} onClose={() => setEventModal(false)} title="Create Company Event">
        <form onSubmit={handleCreateEvent} className="space-y-3">
          <FormInput label="Event Title" value={eventForm.title} onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })} required />
          <FormInput label="Description" value={eventForm.description} onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <FormInput label="Date" type="date" value={eventForm.eventDateKey} onChange={(e) => setEventForm({ ...eventForm, eventDateKey: e.target.value })} required />
            <FormInput label="Capacity (0 = unlimited)" type="number" min="0" value={eventForm.capacity} onChange={(e) => setEventForm({ ...eventForm, capacity: e.target.value })} />
          </div>
          <FormInput label="Venue / Link" value={eventForm.venue} onChange={(e) => setEventForm({ ...eventForm, venue: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEventModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Publish Event</Button>
          </div>
        </form>
      </Modal>

      <Modal open={planModal} onClose={() => setPlanModal(false)} title="Create Engagement Action Plan">
        <form onSubmit={handleCreatePlan} className="space-y-3">
          <FormInput label="Title" value={planForm.title} onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })} required />
          <FormInput label="Description" value={planForm.description} onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <FormInput label="Department" value={planForm.department} onChange={(e) => setPlanForm({ ...planForm, department: e.target.value })} />
            <FormInput label="Due Date" type="date" value={planForm.dueDateKey} onChange={(e) => setPlanForm({ ...planForm, dueDateKey: e.target.value })} required />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPlanModal(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Create Action Plan</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
