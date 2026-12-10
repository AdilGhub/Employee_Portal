'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Target,
  TrendingUp,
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

const MANAGER_ROLES = ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'];

export default function EmployeePerformanceClient({ userRole = 'EMPLOYEE', initialTab = 'overview' }) {
  const isManager = MANAGER_ROLES.includes(userRole);
  const [tab, setTab] = useState(initialTab === 'team' && isManager ? 'team' : 'overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [cycles, setCycles] = useState([]);
  const [goalCategories, setGoalCategories] = useState([]);
  const [competencies, setCompetencies] = useState([]);
  const [goals, setGoals] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [devActions, setDevActions] = useState([]);
  const [teamGoals, setTeamGoals] = useState([]);
  const [teamReviews, setTeamReviews] = useState([]);

  // Modals
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [progressGoal, setProgressGoal] = useState(null);
  const [selfReview, setSelfReview] = useState(null);
  const [ackReview, setAckReview] = useState(null);
  const [mgrReview, setMgrReview] = useState(null);
  const [mgrReviewGoals, setMgrReviewGoals] = useState([]);
  const [devModalOpen, setDevModalOpen] = useState(false);

  // Forms
  const [goalForm, setGoalForm] = useState({
    cycleId: '',
    categoryId: '',
    title: '',
    description: '',
    measurementMethod: '',
    targetValue: '',
    startDateKey: '',
    dueDateKey: '',
    priority: 'MEDIUM',
    weightPercent: '25',
    submit: true,
  });

  const [progressForm, setProgressForm] = useState({
    progressPercent: '50',
    actualValue: '',
    progressNote: '',
    blockers: '',
  });

  const [selfForm, setSelfForm] = useState({
    keyAchievements: '',
    challenges: '',
    developmentNeeds: '',
    overallComment: '',
    goalRatings: {},
    compRatings: {},
  });

  const [ackForm, setAckForm] = useState({
    status: 'ACKNOWLEDGED',
    comment: '',
  });

  const [mgrForm, setMgrForm] = useState({
    strengths: '',
    improvements: '',
    keyAchievements: '',
    developmentRecs: '',
    overallComment: '',
    goalRatings: {},
    compRatings: {},
    discussionDateKey: '',
    discussionMeetingNotes: '',
    returnReason: '',
  });

  const [devForm, setDevForm] = useState({
    objective: '',
    actionDescription: '',
    trainingRecommendation: '',
    targetDateKey: '',
    priority: 'MEDIUM',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const reqs = [
        fetch('/api/performance/cycles', { cache: 'no-store' }),
        fetch('/api/performance/goals', { cache: 'no-store' }),
        fetch('/api/performance/reviews', { cache: 'no-store' }),
        fetch('/api/performance/development-actions', { cache: 'no-store' }),
      ];
      if (isManager) {
        reqs.push(fetch('/api/performance/goals?scope=team', { cache: 'no-store' }));
        reqs.push(fetch('/api/performance/reviews?scope=team', { cache: 'no-store' }));
      }
      const resList = await Promise.all(reqs);
      const [cycleJson, goalJson, reviewJson, devJson] = await Promise.all([
        resList[0].json(),
        resList[1].json(),
        resList[2].json(),
        resList[3].json(),
      ]);

      if (!resList[0].ok) throw new Error(cycleJson.error || 'Failed to load performance cycles.');
      setCycles(cycleJson.cycles || []);
      setGoalCategories(cycleJson.goalCategories || []);
      setCompetencies(cycleJson.competencies || []);
      setGoals(goalJson.goals || []);
      setReviews(reviewJson.reviews || []);
      setDevActions(devJson.actions || []);

      if (isManager && resList[4] && resList[5]) {
        const [tgJson, trJson] = await Promise.all([resList[4].json(), resList[5].json()]);
        setTeamGoals(tgJson.goals || []);
        setTeamReviews(trJson.reviews || []);
      }

      if ((cycleJson.cycles || []).length > 0) {
        const c = cycleJson.cycles[0];
        setGoalForm((prev) => ({
          ...prev,
          cycleId: prev.cycleId || c.id,
          startDateKey: prev.startDateKey || c.periodStartKey,
          dueDateKey: prev.dueDateKey || c.goalDeadlineKey || c.periodEndKey,
          categoryId: prev.categoryId || cycleJson.goalCategories?.[0]?.id || '',
        }));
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

  const stats = useMemo(() => {
    const activeGoals = goals.filter((g) => g.status !== 'CANCELLED');
    const avgProgress =
      activeGoals.length > 0
        ? Math.round(activeGoals.reduce((sum, g) => sum + Number(g.progressPercent || 0), 0) / activeGoals.length)
        : 0;
    const activeReview = reviews[0] || null;
    const openDev = devActions.filter((d) => !['COMPLETED', 'CANCELLED'].includes(d.status)).length;
    return {
      totalGoals: activeGoals.length,
      avgProgress,
      reviewStatus: activeReview?.status || 'NO_ACTIVE_REVIEW',
      openDev,
    };
  }, [goals, reviews, devActions]);

  async function handleCreateGoal(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/performance/goals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...goalForm,
          weightPercent: goalForm.weightPercent ? Number(goalForm.weightPercent) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save goal.');
      toast.success(goalForm.submit ? 'Goal submitted for manager review.' : 'Goal saved as draft.');
      setGoalModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddProgress(e) {
    e.preventDefault();
    if (!progressGoal) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/performance/goals/${progressGoal.id}/progress`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          progressPercent: Number(progressForm.progressPercent),
          actualValue: progressForm.actualValue,
          progressNote: progressForm.progressNote,
          blockers: progressForm.blockers,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update progress.');
      toast.success('Goal progress updated.');
      setProgressGoal(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoalDecision(goalId, decision, comment = '') {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/performance/goals/${goalId}/decision`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, comment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update goal.');
      toast.success(`Goal updated (${decision}).`);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function openSelfAssessment(review) {
    setSelfReview(review);
    const goalRatings = {};
    if (Array.isArray(review.selfGoalAssessmentsJson)) {
      for (const g of review.selfGoalAssessmentsJson) goalRatings[g.goalId] = g.rating || 3;
    }
    const compRatings = {};
    if (Array.isArray(review.selfCompetencyAssessmentsJson)) {
      for (const c of review.selfCompetencyAssessmentsJson) compRatings[c.competencyId] = c.rating || 3;
    }
    setSelfForm({
      keyAchievements: review.selfKeyAchievements || '',
      challenges: review.selfChallenges || '',
      developmentNeeds: review.selfDevelopmentNeeds || '',
      overallComment: review.selfOverallComment || '',
      goalRatings,
      compRatings,
    });
  }

  async function handleSaveSelfAssessment(submit) {
    if (!selfReview) return;
    setSubmitting(true);
    try {
      const cycleGoals = goals.filter((g) => g.cycleId === selfReview.cycleId && g.status !== 'CANCELLED');
      const goalAssessments = cycleGoals.map((g) => ({
        goalId: g.id,
        title: g.title,
        rating: Number(selfForm.goalRatings[g.id] || 3),
      }));
      const cycleComps = Array.isArray(selfReview.cycle?.competenciesSnapshot)
        ? selfReview.cycle.competenciesSnapshot
        : competencies;
      const competencyAssessments = cycleComps.map((c) => ({
        competencyId: c.id,
        name: c.name,
        rating: Number(selfForm.compRatings[c.id] || 3),
      }));

      const res = await fetch(`/api/performance/reviews/${selfReview.id}/self-assessment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keyAchievements: selfForm.keyAchievements,
          challenges: selfForm.challenges,
          developmentNeeds: selfForm.developmentNeeds,
          overallComment: selfForm.overallComment,
          goalAssessments,
          competencyAssessments,
          submit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save self-assessment.');
      toast.success(submit ? 'Self-assessment submitted.' : 'Self-assessment draft saved.');
      setSelfReview(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAcknowledge(e) {
    e.preventDefault();
    if (!ackReview) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/performance/reviews/${ackReview.id}/acknowledge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ackForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit acknowledgement.');
      toast.success(`Review marked as ${ackForm.status}.`);
      setAckReview(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function openManagerReview(review) {
    setMgrReview(review);
    try {
      const res = await fetch(`/api/performance/reviews/${review.id}`, { cache: 'no-store' });
      const data = await res.json();
      if (res.ok) {
        setMgrReviewGoals(data.goals || []);
        const r = data.review || review;
        const goalRatings = {};
        if (Array.isArray(r.managerGoalEvaluationsJson)) {
          for (const g of r.managerGoalEvaluationsJson) goalRatings[g.goalId] = g.rating || 3;
        }
        const compRatings = {};
        if (Array.isArray(r.managerCompetencyEvaluationsJson)) {
          for (const c of r.managerCompetencyEvaluationsJson) compRatings[c.competencyId] = c.rating || 3;
        }
        setMgrForm({
          strengths: r.managerStrengths || '',
          improvements: r.managerImprovements || '',
          keyAchievements: r.managerKeyAchievements || '',
          developmentRecs: r.managerDevelopmentRecs || '',
          overallComment: r.managerOverallComment || '',
          goalRatings,
          compRatings,
          discussionDateKey: r.discussionDateKey || '',
          discussionMeetingNotes: r.discussionMeetingNotes || '',
          returnReason: '',
        });
      }
    } catch {
      setMgrReviewGoals([]);
    }
  }

  async function handleSaveManagerEval(submit) {
    if (!mgrReview) return;
    setSubmitting(true);
    try {
      const goalEvaluations = mgrReviewGoals.map((g) => ({
        goalId: g.id,
        title: g.title,
        rating: Number(mgrForm.goalRatings[g.id] || 3),
      }));
      const cycleComps = Array.isArray(mgrReview.cycle?.competenciesSnapshot)
        ? mgrReview.cycle.competenciesSnapshot
        : competencies;
      const competencyEvaluations = cycleComps.map((c) => ({
        competencyId: c.id,
        name: c.name,
        rating: Number(mgrForm.compRatings[c.id] || 3),
      }));

      const res = await fetch(`/api/performance/reviews/${mgrReview.id}/manager-evaluation`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          strengths: mgrForm.strengths,
          improvements: mgrForm.improvements,
          keyAchievements: mgrForm.keyAchievements,
          developmentRecs: mgrForm.developmentRecs,
          overallComment: mgrForm.overallComment,
          goalEvaluations,
          competencyEvaluations,
          submit,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save manager evaluation.');
      toast.success(submit ? 'Manager evaluation submitted.' : 'Manager evaluation draft saved.');
      setMgrReview(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDiscussionAction(complete) {
    if (!mgrReview) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/performance/reviews/${mgrReview.id}/discussion`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discussionDateKey: mgrForm.discussionDateKey || undefined,
          meetingNotes: mgrForm.discussionMeetingNotes,
          complete,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update discussion.');
      toast.success(complete ? 'Discussion marked completed.' : 'Discussion scheduled.');
      setMgrReview(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFinalizeReview() {
    if (!mgrReview) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/performance/reviews/${mgrReview.id}/finalize`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to finalize review.');
      toast.success('Performance review finalized.');
      setMgrReview(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReturnReview() {
    if (!mgrReview) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/performance/reviews/${mgrReview.id}/return`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: mgrForm.returnReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to return review.');
      toast.success('Self-assessment returned to employee.');
      setMgrReview(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateDevAction(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/performance/development-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(devForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add development action.');
      toast.success('Development action added.');
      setDevModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateDevStatus(actionId, status) {
    try {
      const res = await fetch(`/api/performance/development-actions/${actionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update action.');
      toast.success('Development action updated.');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  const tabs = [
    { key: 'overview', label: 'My Reviews' },
    { key: 'goals', label: `Goals (${goals.length})` },
    { key: 'development', label: `Development Plan (${devActions.length})` },
    ...(isManager ? [{ key: 'team', label: `Team Performance (${teamReviews.length})` }] : []),
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Performance Management" subtitle="Goals, appraisals, feedback discussions, and development plans." />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Unable to load performance data" message={error} onRetry={loadAll} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Performance Management"
        subtitle="Manage your cycle goals, track progress, complete self-assessments, and grow your career."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={loadAll}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
            </Button>
            {cycles.length > 0 && (
              <Button size="sm" onClick={() => setGoalModalOpen(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> New Goal
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active Goals" value={stats.totalGoals} icon={Target} />
        <StatCard label="Average Progress" value={`${stats.avgProgress}%`} icon={TrendingUp} />
        <StatCard label="Latest Review" value={stats.reviewStatus.replaceAll('_', ' ')} icon={ClipboardCheck} />
        <StatCard label="Open Dev Actions" value={stats.openDev} icon={Award} />
      </div>

      <Tabs items={tabs} activeKey={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="space-y-4">
          {reviews.length === 0 ? (
            <EmptyState
              title="No active performance reviews"
              description="Once HR launches a performance cycle for your department or location, your review will appear here."
            />
          ) : (
            reviews.map((rev) => (
              <Card key={rev.id} className="p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{rev.cycle?.name}</h3>
                      <StatusBadge status={rev.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Period: {rev.cycle?.periodStartKey} to {rev.cycle?.periodEndKey} · Self-Assessment Due:{' '}
                      {rev.cycle?.selfAssessmentDeadlineKey}
                    </p>
                    {rev.overallRatingLabel && (
                      <p className="mt-2 text-sm font-medium text-indigo-700">
                        Final Rating: {rev.overallRatingLabel} ({rev.overallRatingValue}) · Score: {rev.calculatedScore}
                      </p>
                    )}
                    {rev.managerOverallComment && (
                      <p className="mt-1 text-sm text-slate-600">Manager Summary: {rev.managerOverallComment}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {['NOT_STARTED', 'SELF_ASSESSMENT_DRAFT', 'RETURNED_FOR_CORRECTION'].includes(rev.status) && (
                      <Button size="sm" onClick={() => openSelfAssessment(rev)}>
                        <Send className="mr-1.5 h-4 w-4" />
                        {rev.status === 'NOT_STARTED' ? 'Start Self-Assessment' : 'Continue Self-Assessment'}
                      </Button>
                    )}
                    {rev.status === 'FINALIZED' && (
                      <Button size="sm" onClick={() => setAckReview(rev)}>
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Acknowledge Review
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'goals' && (
        <Card className="p-5">
          {goals.length === 0 ? (
            <EmptyState
              title="No goals created yet"
              description="Create SMART goals for your active performance cycle and submit them for manager approval."
              action={
                cycles.length > 0 && (
                  <Button size="sm" onClick={() => setGoalModalOpen(true)}>
                    <Plus className="mr-1.5 h-4 w-4" /> Create Goal
                  </Button>
                )
              }
            />
          ) : (
            <DataTable
              columns={[
                { key: 'title', label: 'Goal', render: (g) => <span className="font-medium text-slate-900">{g.title}</span> },
                { key: 'category', label: 'Category', render: (g) => g.category?.name || '-' },
                { key: 'weightPercent', label: 'Weight', render: (g) => (g.weightPercent ? `${g.weightPercent}%` : '-') },
                { key: 'progressPercent', label: 'Progress', render: (g) => `${g.progressPercent}%` },
                { key: 'dueDateKey', label: 'Due Date' },
                { key: 'status', label: 'Status', render: (g) => <StatusBadge status={g.status} /> },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (g) => (
                    <div className="flex gap-2">
                      {['DRAFT', 'CHANGES_REQUESTED'].includes(g.status) && (
                        <Button size="xs" variant="secondary" onClick={() => handleGoalDecision(g.id, 'SUBMIT')}>
                          Submit
                        </Button>
                      )}
                      {['DRAFT', 'SUBMITTED', 'CHANGES_REQUESTED'].includes(g.status) && (
                        <Button size="xs" variant="secondary" onClick={() => handleGoalDecision(g.id, 'CANCEL')}>
                          Cancel
                        </Button>
                      )}
                      {['APPROVED', 'IN_PROGRESS', 'COMPLETED'].includes(g.status) && (
                        <Button
                          size="xs"
                          onClick={() => {
                            setProgressGoal(g);
                            setProgressForm({
                              progressPercent: String(g.progressPercent || 0),
                              actualValue: g.actualValue || '',
                              progressNote: '',
                              blockers: '',
                            });
                          }}
                        >
                          Update Progress
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
              rows={goals}
            />
          )}
        </Card>
      )}

      {tab === 'development' && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">Individual Development Plan</h3>
            <Button size="sm" onClick={() => setDevModalOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Add Development Action
            </Button>
          </div>
          {devActions.length === 0 ? (
            <EmptyState
              title="No development actions"
              description="Add skill-building or training goals to track your professional development."
            />
          ) : (
            <DataTable
              columns={[
                { key: 'objective', label: 'Objective' },
                { key: 'actionDescription', label: 'Action Plan' },
                { key: 'targetDateKey', label: 'Target Date' },
                { key: 'priority', label: 'Priority' },
                { key: 'status', label: 'Status', render: (a) => <StatusBadge status={a.status} /> },
                {
                  key: 'actions',
                  label: 'Update',
                  render: (a) => (
                    <div className="flex gap-1.5">
                      {a.status === 'NOT_STARTED' && (
                        <Button size="xs" variant="secondary" onClick={() => handleUpdateDevStatus(a.id, 'IN_PROGRESS')}>
                          Start
                        </Button>
                      )}
                      {a.status === 'IN_PROGRESS' && (
                        <Button size="xs" onClick={() => handleUpdateDevStatus(a.id, 'COMPLETED')}>
                          Complete
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
              rows={devActions}
            />
          )}
        </Card>
      )}

      {tab === 'team' && isManager && (
        <div className="space-y-6">
          <Card className="p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-indigo-600" />
              <h3 className="text-base font-semibold text-slate-900">Team Goals Pending Approval</h3>
            </div>
            {teamGoals.length === 0 ? (
              <EmptyState title="No team goals found" description="Goals submitted by your direct reports will appear here." />
            ) : (
              <DataTable
                columns={[
                  { key: 'employee', label: 'Employee', render: (g) => g.employee?.name || '-' },
                  { key: 'title', label: 'Goal' },
                  { key: 'weightPercent', label: 'Weight', render: (g) => (g.weightPercent ? `${g.weightPercent}%` : '-') },
                  { key: 'status', label: 'Status', render: (g) => <StatusBadge status={g.status} /> },
                  {
                    key: 'actions',
                    label: 'Decision',
                    render: (g) =>
                      g.status === 'SUBMITTED' ? (
                        <div className="flex gap-2">
                          <Button size="xs" onClick={() => handleGoalDecision(g.id, 'APPROVE')}>
                            Approve
                          </Button>
                          <Button
                            size="xs"
                            variant="secondary"
                            onClick={() => handleGoalDecision(g.id, 'REQUEST_CHANGES', 'Please refine measurable target.')}
                          >
                            Request Changes
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Reviewed</span>
                      ),
                  },
                ]}
                rows={teamGoals}
              />
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">Team Appraisals & Discussions</h3>
            {teamReviews.length === 0 ? (
              <EmptyState title="No team reviews assigned" description="Assigned direct-report reviews appear here." />
            ) : (
              <DataTable
                columns={[
                  { key: 'employee', label: 'Employee', render: (r) => r.employee?.name || '-' },
                  { key: 'cycle', label: 'Cycle', render: (r) => r.cycle?.name || '-' },
                  { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                  { key: 'overallRatingLabel', label: 'Rating', render: (r) => r.overallRatingLabel || '-' },
                  {
                    key: 'actions',
                    label: 'Action',
                    render: (r) => (
                      <Button size="xs" onClick={() => openManagerReview(r)}>
                        <MessageSquare className="mr-1 h-3.5 w-3.5" /> Open Review
                      </Button>
                    ),
                  },
                ]}
                rows={teamReviews}
              />
            )}
          </Card>
        </div>
      )}

      {/* Create Goal Modal */}
      <Modal open={goalModalOpen} onClose={() => setGoalModalOpen(false)} title="Create Performance Goal">
        <form onSubmit={handleCreateGoal} className="space-y-4">
          <FormSelect
            label="Performance Cycle"
            value={goalForm.cycleId}
            onChange={(e) => setGoalForm({ ...goalForm, cycleId: e.target.value })}
            options={cycles.map((c) => ({ value: c.id, label: c.name }))}
            required
          />
          <FormSelect
            label="Category"
            value={goalForm.categoryId}
            onChange={(e) => setGoalForm({ ...goalForm, categoryId: e.target.value })}
            options={goalCategories.map((c) => ({ value: c.id, label: c.name }))}
            required
          />
          <FormInput
            label="Goal Title"
            value={goalForm.title}
            onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })}
            required
          />
          <FormInput
            label="Description & Success Criteria"
            value={goalForm.description}
            onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <FormInput
              label="Start Date"
              type="date"
              value={goalForm.startDateKey}
              onChange={(e) => setGoalForm({ ...goalForm, startDateKey: e.target.value })}
              required
            />
            <FormInput
              label="Due Date"
              type="date"
              value={goalForm.dueDateKey}
              onChange={(e) => setGoalForm({ ...goalForm, dueDateKey: e.target.value })}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormInput
              label="Weight (%)"
              type="number"
              min="1"
              max="100"
              value={goalForm.weightPercent}
              onChange={(e) => setGoalForm({ ...goalForm, weightPercent: e.target.value })}
            />
            <FormSelect
              label="Priority"
              value={goalForm.priority}
              onChange={(e) => setGoalForm({ ...goalForm, priority: e.target.value })}
              options={[
                { value: 'LOW', label: 'Low' },
                { value: 'MEDIUM', label: 'Medium' },
                { value: 'HIGH', label: 'High' },
                { value: 'CRITICAL', label: 'Critical' },
              ]}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setGoalModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              Save & Submit Goal
            </Button>
          </div>
        </form>
      </Modal>

      {/* Progress Update Modal */}
      <Modal open={Boolean(progressGoal)} onClose={() => setProgressGoal(null)} title="Update Goal Progress">
        <form onSubmit={handleAddProgress} className="space-y-4">
          <FormInput
            label="Progress (%)"
            type="number"
            min="0"
            max="100"
            value={progressForm.progressPercent}
            onChange={(e) => setProgressForm({ ...progressForm, progressPercent: e.target.value })}
            required
          />
          <FormInput
            label="Actual Value / Milestone"
            value={progressForm.actualValue}
            onChange={(e) => setProgressForm({ ...progressForm, actualValue: e.target.value })}
          />
          <FormInput
            label="Progress Note"
            value={progressForm.progressNote}
            onChange={(e) => setProgressForm({ ...progressForm, progressNote: e.target.value })}
            required
          />
          <FormInput
            label="Blockers (if any)"
            value={progressForm.blockers}
            onChange={(e) => setProgressForm({ ...progressForm, blockers: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setProgressGoal(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              Save Progress
            </Button>
          </div>
        </form>
      </Modal>

      {/* Self-Assessment Modal */}
      <Modal open={Boolean(selfReview)} onClose={() => setSelfReview(null)} title="Employee Self-Assessment">
        {selfReview && (
          <div className="space-y-4">
            <FormInput
              label="Key Achievements"
              value={selfForm.keyAchievements}
              onChange={(e) => setSelfForm({ ...selfForm, keyAchievements: e.target.value })}
              required
            />
            <FormInput
              label="Challenges Faced"
              value={selfForm.challenges}
              onChange={(e) => setSelfForm({ ...selfForm, challenges: e.target.value })}
            />
            <FormInput
              label="Development Needs"
              value={selfForm.developmentNeeds}
              onChange={(e) => setSelfForm({ ...selfForm, developmentNeeds: e.target.value })}
            />
            <FormInput
              label="Overall Self-Assessment Summary"
              value={selfForm.overallComment}
              onChange={(e) => setSelfForm({ ...selfForm, overallComment: e.target.value })}
              required
            />
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" disabled={submitting} onClick={() => handleSaveSelfAssessment(false)}>
                Save Draft
              </Button>
              <Button type="button" disabled={submitting} onClick={() => handleSaveSelfAssessment(true)}>
                Submit Self-Assessment
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Acknowledgement Modal */}
      <Modal open={Boolean(ackReview)} onClose={() => setAckReview(null)} title="Acknowledge Finalized Review">
        <form onSubmit={handleAcknowledge} className="space-y-4">
          <FormSelect
            label="Decision"
            value={ackForm.status}
            onChange={(e) => setAckForm({ ...ackForm, status: e.target.value })}
            options={[
              { value: 'ACKNOWLEDGED', label: 'Acknowledge Review' },
              { value: 'DISAGREED', label: 'Record Disagreement' },
            ]}
          />
          <FormInput
            label="Employee Comments"
            value={ackForm.comment}
            onChange={(e) => setAckForm({ ...ackForm, comment: e.target.value })}
            required={ackForm.status === 'DISAGREED'}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAckReview(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              Confirm
            </Button>
          </div>
        </form>
      </Modal>

      {/* Manager Evaluation & Discussion Modal */}
      <Modal open={Boolean(mgrReview)} onClose={() => setMgrReview(null)} title="Team Member Review">
        {mgrReview && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-sm">
              <div className="font-medium text-slate-900">{mgrReview.employee?.name}</div>
              <div className="text-xs text-slate-500">Status: {mgrReview.status}</div>
              {mgrReview.selfKeyAchievements && (
                <p className="mt-2 text-xs text-slate-700">
                  <strong>Self Achievements:</strong> {mgrReview.selfKeyAchievements}
                </p>
              )}
            </div>

            {mgrReviewGoals.map((g) => (
              <FormSelect
                key={g.id}
                label={`Goal Rating: ${g.title} (${g.progressPercent}%)`}
                value={String(mgrForm.goalRatings[g.id] || 3)}
                onChange={(e) =>
                  setMgrForm({
                    ...mgrForm,
                    goalRatings: { ...mgrForm.goalRatings, [g.id]: Number(e.target.value) },
                  })
                }
                options={(mgrReview.cycle?.ratingScaleSnapshot?.levels || [
                  { value: 1, label: '1 - Needs Improvement' },
                  { value: 2, label: '2 - Developing' },
                  { value: 3, label: '3 - Meets Expectations' },
                  { value: 4, label: '4 - Exceeds Expectations' },
                  { value: 5, label: '5 - Outstanding' },
                ]).map((l) => ({ value: String(l.value), label: `${l.value} - ${l.label}` }))}
              />
            ))}

            <FormInput
              label="Strengths"
              value={mgrForm.strengths}
              onChange={(e) => setMgrForm({ ...mgrForm, strengths: e.target.value })}
            />
            <FormInput
              label="Areas for Improvement"
              value={mgrForm.improvements}
              onChange={(e) => setMgrForm({ ...mgrForm, improvements: e.target.value })}
            />
            <FormInput
              label="Manager Overall Comment"
              value={mgrForm.overallComment}
              onChange={(e) => setMgrForm({ ...mgrForm, overallComment: e.target.value })}
            />

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {['SELF_ASSESSMENT_SUBMITTED', 'MANAGER_EVALUATION_DRAFT'].includes(mgrReview.status) && (
                <>
                  <Button type="button" variant="secondary" disabled={submitting} onClick={() => handleSaveManagerEval(false)}>
                    Save Draft
                  </Button>
                  <Button type="button" disabled={submitting} onClick={() => handleSaveManagerEval(true)}>
                    Submit Evaluation
                  </Button>
                </>
              )}
              {['MANAGER_EVALUATION_SUBMITTED', 'DISCUSSION_SCHEDULED'].includes(mgrReview.status) && (
                <>
                  <Button type="button" variant="secondary" disabled={submitting} onClick={() => handleDiscussionAction(false)}>
                    Schedule Discussion
                  </Button>
                  <Button type="button" disabled={submitting} onClick={() => handleDiscussionAction(true)}>
                    Complete Discussion
                  </Button>
                </>
              )}
              {mgrReview.status === 'DISCUSSION_COMPLETED' && !mgrReview.cycle?.templateSnapshot?.requireHrSignoff && (
                <Button type="button" disabled={submitting} onClick={handleFinalizeReview}>
                  Finalize Review
                </Button>
              )}
            </div>

            {['SELF_ASSESSMENT_SUBMITTED', 'MANAGER_EVALUATION_DRAFT'].includes(mgrReview.status) && (
              <div className="border-t pt-3 space-y-2">
                <FormInput
                  label="Return Reason (if returning to employee)"
                  value={mgrForm.returnReason}
                  onChange={(e) => setMgrForm({ ...mgrForm, returnReason: e.target.value })}
                />
                <Button type="button" variant="secondary" size="sm" disabled={submitting} onClick={handleReturnReview}>
                  Return Self-Assessment for Correction
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Add Development Action Modal */}
      <Modal open={devModalOpen} onClose={() => setDevModalOpen(false)} title="Add Development Action">
        <form onSubmit={handleCreateDevAction} className="space-y-4">
          <FormInput
            label="Objective"
            value={devForm.objective}
            onChange={(e) => setDevForm({ ...devForm, objective: e.target.value })}
            required
          />
          <FormInput
            label="Action Description"
            value={devForm.actionDescription}
            onChange={(e) => setDevForm({ ...devForm, actionDescription: e.target.value })}
            required
          />
          <FormInput
            label="Training / Mentoring Recommendation"
            value={devForm.trainingRecommendation}
            onChange={(e) => setDevForm({ ...devForm, trainingRecommendation: e.target.value })}
          />
          <FormInput
            label="Target Date"
            type="date"
            value={devForm.targetDateKey}
            onChange={(e) => setDevForm({ ...devForm, targetDateKey: e.target.value })}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDevModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              Save Action
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
