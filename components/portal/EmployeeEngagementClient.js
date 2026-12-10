'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Bell,
  Calendar,
  CheckCircle2,
  Gift,
  HeartHandshake,
  Lightbulb,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Trophy,
  Users,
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

const MANAGER_ROLES = ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'];

export default function EmployeeEngagementClient({ userRole = 'EMPLOYEE', initialTab = 'feed' }) {
  const isManager = MANAGER_ROLES.includes(userRole);
  const [tab, setTab] = useState(initialTab === 'team' && isManager ? 'team' : 'feed');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [data, setData] = useState({
    config: {},
    pointsBalance: 0,
    badges: [],
    rewards: [],
    recognitions: [],
    surveys: [],
    announcements: [],
    celebrations: { anniversaries: [] },
    suggestions: [],
    events: [],
    leaderboard: { enabled: false, entries: [] },
    colleagues: [],
    activeBadges: [],
  });
  const [teamData, setTeamData] = useState({
    directReports: [],
    teamRecognitions: [],
    assignedSuggestions: [],
    actionPlans: [],
  });

  // Modals
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [surveyModal, setSurveyModal] = useState(null);
  const [sugModalOpen, setSugModalOpen] = useState(false);

  const [recForm, setRecForm] = useState({
    recipientId: '',
    category: 'Teamwork',
    visibility: 'PUBLIC',
    badgeId: '',
    message: '',
  });
  const [surveyAnswers, setSurveyAnswers] = useState({
    enpsScore: '9',
    selectedOptions: [],
    textAnswer: '',
  });
  const [sugForm, setSugForm] = useState({
    title: '',
    category: 'Workplace improvements',
    description: '',
    isAnonymous: false,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const reqs = [fetch('/api/engagement/dashboard', { cache: 'no-store' })];
      if (isManager) reqs.push(fetch('/api/engagement/team', { cache: 'no-store' }));

      const resList = await Promise.all(reqs);
      const dashJson = await resList[0].json();
      if (!resList[0].ok) throw new Error(dashJson.error || 'Failed to load engagement dashboard.');
      setData(dashJson);

      if (dashJson.colleagues?.length > 0) {
        setRecForm((prev) => ({ ...prev, recipientId: prev.recipientId || dashJson.colleagues[0].id }));
      }
      if (isManager && resList[1]) {
        const teamJson = await resList[1].json();
        if (resList[1].ok) setTeamData(teamJson);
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

  async function handleSendRecognition(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/engagement/recognitions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...recForm,
          badgeId: recForm.badgeId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to send recognition.');
      toast.success('Recognition sent!');
      setRecModalOpen(false);
      setRecForm((p) => ({ ...p, message: '', badgeId: '' }));
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitSurvey(e) {
    e.preventDefault();
    if (!surveyModal) return;
    setSubmitting(true);
    try {
      const payload =
        surveyModal.surveyKind === 'ENPS'
          ? { enpsScore: Number(surveyAnswers.enpsScore), answersJson: { comment: surveyAnswers.textAnswer } }
          : surveyModal.surveyKind === 'POLL'
            ? { selectedOptions: surveyAnswers.selectedOptions }
            : { answersJson: { response: surveyAnswers.textAnswer } };

      const res = await fetch(`/api/engagement/surveys/${surveyModal.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Submission failed.');
      toast.success('Thank you for your response!');
      setSurveyModal(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitSuggestion(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/engagement/suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sugForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit suggestion.');
      toast.success('Suggestion submitted.');
      setSugModalOpen(false);
      setSugForm({ title: '', category: 'Workplace improvements', description: '', isAnonymous: false });
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAckAnnouncement(annId) {
    try {
      const res = await fetch(`/api/engagement/announcements/${annId}/acknowledge`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Acknowledgement failed.');
      toast.success('Announcement acknowledged.');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleEventToggle(ev) {
    const reg = ev.registrations?.[0];
    const isReg = reg && reg.status !== 'CANCELLED';
    try {
      const res = await fetch(`/api/engagement/events/${ev.id}/register`, {
        method: isReg ? 'DELETE' : 'POST',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Event action failed.');
      toast.success(isReg ? 'Registration cancelled.' : `Event status: ${json.registration?.status || 'REGISTERED'}`);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleRedeemReward(rewardId) {
    try {
      const res = await fetch('/api/engagement/rewards/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rewardId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Redemption failed.');
      toast.success('Reward redemption requested!');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  }

  const tabs = [
    { key: 'feed', label: `Recognition (${data.recognitions?.length || 0})` },
    { key: 'surveys', label: `Surveys & Polls (${data.surveys?.length || 0})` },
    { key: 'announcements', label: `Announcements (${data.announcements?.length || 0})` },
    { key: 'events', label: `Events (${data.events?.length || 0})` },
    { key: 'suggestions', label: `Suggestions (${data.suggestions?.length || 0})` },
    { key: 'achievements', label: 'Badges & Rewards' },
    ...(isManager ? [{ key: 'team', label: 'Team Engagement' }] : []),
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Employee Engagement" subtitle="Recognition, surveys, polls, announcements, celebrations, and events." />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Unable to load engagement portal" message={error} onRetry={loadAll} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Engagement"
        subtitle="Celebrate colleagues, share feedback, participate in polls and events, and earn recognition."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={loadAll}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
            </Button>
            <Button size="sm" onClick={() => setRecModalOpen(true)}>
              <Send className="mr-1.5 h-4 w-4" /> Recognize Colleague
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Points Balance" value={data.pointsBalance ?? 0} icon={Trophy} />
        <StatCard label="Earned Badges" value={data.badges?.length ?? 0} icon={Award} />
        <StatCard label="Active Surveys/Polls" value={(data.surveys || []).filter((s) => !s.alreadySubmitted).length} icon={Vote} />
        <StatCard label="Upcoming Events" value={data.events?.length ?? 0} icon={Calendar} />
      </div>

      <Tabs items={tabs} activeKey={tab} onChange={setTab} />

      {tab === 'feed' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-3">
            {data.recognitions?.length === 0 ? (
              <EmptyState
                title="No recognitions yet"
                description="Be the first to appreciate a colleague for great teamwork or innovation!"
                action={<Button size="sm" onClick={() => setRecModalOpen(true)}>Send Recognition</Button>}
              />
            ) : (
              data.recognitions.map((r) => (
                <Card key={r.id} className="p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>
                      <strong className="text-slate-900">{r.recognizer?.name}</strong> recognized{' '}
                      <strong className="text-indigo-700">{r.recipient?.name}</strong>
                    </span>
                    <span className="rounded bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700">{r.category}</span>
                  </div>
                  <p className="text-sm text-slate-700">{r.message}</p>
                  {r.pointsAwarded > 0 && (
                    <div className="text-xs font-medium text-emerald-700">+{r.pointsAwarded} points awarded</div>
                  )}
                </Card>
              ))
            )}
          </div>

          <div className="space-y-4">
            <Card className="p-4 space-y-3">
              <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
                <HeartHandshake className="h-4 w-4 text-rose-500" /> Work Anniversaries This Month
              </div>
              {data.celebrations?.anniversaries?.length === 0 ? (
                <p className="text-xs text-slate-500">No upcoming anniversaries this month.</p>
              ) : (
                data.celebrations.anniversaries.map((a) => (
                  <div key={a.employeeId} className="text-xs flex justify-between border-b pb-1.5">
                    <span className="font-medium text-slate-800">{a.name} ({a.department})</span>
                    <span className="text-indigo-700 font-semibold">{a.years} Yr(s)</span>
                  </div>
                ))
              )}
            </Card>

            {data.leaderboard?.enabled && data.leaderboard.entries?.length > 0 && (
              <Card className="p-4 space-y-2">
                <div className="font-semibold text-slate-900 text-sm">Recognition Leaderboard</div>
                {data.leaderboard.entries.slice(0, 5).map((entry, idx) => (
                  <div key={entry.employeeId} className="flex justify-between text-xs">
                    <span>#{idx + 1} {entry.name}</span>
                    <span className="font-semibold text-indigo-700">{entry.points} pts</span>
                  </div>
                ))}
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === 'surveys' && (
        <div className="space-y-3">
          {data.surveys?.length === 0 ? (
            <EmptyState title="No active surveys or polls" description="Check back when HR publishes a new survey, poll, or eNPS check-in." />
          ) : (
            data.surveys.map((s) => (
              <Card key={s.id} className="p-4 flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-slate-900">{s.title}</h3>
                    <StatusBadge status={s.surveyKind} />
                    {s.isAnonymous && (
                      <span className="rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        ANONYMOUS
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{s.description || 'Share your honest feedback.'} · Closes {s.endDateKey}</p>
                </div>
                {s.alreadySubmitted ? (
                  <span className="text-xs font-semibold text-emerald-700">Submitted</span>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => {
                      setSurveyModal(s);
                      setSurveyAnswers({ enpsScore: '9', selectedOptions: [], textAnswer: '' });
                    }}
                  >
                    Participate
                  </Button>
                )}
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'announcements' && (
        <div className="space-y-3">
          {data.announcements?.length === 0 ? (
            <EmptyState title="No active announcements" description="Company updates and notices will appear here." />
          ) : (
            data.announcements.map((a) => (
              <Card key={a.id} className="p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-indigo-600" />
                    <h3 className="font-semibold text-slate-900">{a.title}</h3>
                    {a.isPinned && <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">PINNED</span>}
                  </div>
                  <span className="text-xs text-slate-500">{a.category}</span>
                </div>
                <p className="text-sm text-slate-700">{a.content}</p>
                {a.requiresAcknowledgement && (
                  <div className="pt-2">
                    {a.acknowledged ? (
                      <span className="text-xs font-semibold text-emerald-700">Acknowledged</span>
                    ) : (
                      <Button size="xs" onClick={() => handleAckAnnouncement(a.id)}>
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Acknowledge
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      )}

      {tab === 'events' && (
        <div className="space-y-3">
          {data.events?.length === 0 ? (
            <EmptyState title="No upcoming events" description="Company town halls, workshops, and celebrations will appear here." />
          ) : (
            data.events.map((ev) => {
              const reg = ev.registrations?.[0];
              const isReg = reg && reg.status !== 'CANCELLED';
              return (
                <Card key={ev.id} className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-slate-900">{ev.title}</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {ev.eventDateKey} {ev.startTime || ''} · {ev.venue || 'Online'} · Registered: {ev._count?.registrations || 0}
                      {ev.capacity > 0 ? ` / ${ev.capacity}` : ''}
                    </p>
                    <p className="text-sm text-slate-600 mt-1">{ev.description}</p>
                  </div>
                  <Button size="sm" variant={isReg ? 'secondary' : 'primary'} onClick={() => handleEventToggle(ev)}>
                    {isReg ? `Cancel (${reg.status})` : 'Register'}
                  </Button>
                </Card>
              );
            })
          )}
        </div>
      )}

      {tab === 'suggestions' && (
        <Card className="p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-slate-900">My Suggestions &amp; Ideas</h3>
            <Button size="sm" onClick={() => setSugModalOpen(true)}>
              <Lightbulb className="mr-1.5 h-4 w-4" /> Submit Suggestion
            </Button>
          </div>
          {data.suggestions?.length === 0 ? (
            <EmptyState title="No suggestions submitted" description="Share workplace improvement ideas openly or anonymously." />
          ) : (
            <DataTable
              columns={[
                { key: 'title', label: 'Title' },
                { key: 'category', label: 'Category' },
                { key: 'status', label: 'Status', render: (s) => <StatusBadge status={s.status} /> },
                { key: 'publicUpdate', label: 'HR Update', render: (s) => s.publicUpdate || '-' },
              ]}
              rows={data.suggestions}
            />
          )}
        </Card>
      )}

      {tab === 'achievements' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <h3 className="font-semibold text-slate-900">Earned Badges</h3>
            {data.badges?.length === 0 ? (
              <EmptyState title="No badges earned yet" description="Badges awarded by colleagues, managers, or milestones appear here." />
            ) : (
              data.badges.map((b) => (
                <div key={b.id} className="rounded-lg border p-3 text-sm">
                  <div className="font-semibold text-slate-900">{b.badge?.name}</div>
                  <div className="text-xs text-slate-500">{b.reason}</div>
                </div>
              ))
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="font-semibold text-slate-900">Available Rewards</h3>
            {data.rewards?.length === 0 ? (
              <EmptyState title="No rewards configured" description="HR-approved non-financial rewards will appear here." />
            ) : (
              data.rewards.map((rw) => (
                <div key={rw.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                  <div>
                    <div className="font-semibold text-slate-900">{rw.name}</div>
                    <div className="text-xs text-slate-500">{rw.pointsRequired} points · {rw.description}</div>
                  </div>
                  <Button size="xs" onClick={() => handleRedeemReward(rw.id)}>
                    <Gift className="mr-1 h-3.5 w-3.5" /> Redeem
                  </Button>
                </div>
              ))
            )}
          </Card>
        </div>
      )}

      {tab === 'team' && isManager && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Users className="h-5 w-5 text-indigo-600" /> Team Recognition Activity
          </div>
          {teamData.teamRecognitions?.length === 0 ? (
            <EmptyState title="No team recognition yet" description="Recognitions received by your direct reports appear here." />
          ) : (
            <DataTable
              columns={[
                { key: 'recipient', label: 'Team Member', render: (r) => r.recipient?.name || '-' },
                { key: 'recognizer', label: 'Recognized By', render: (r) => r.recognizer?.name || '-' },
                { key: 'category', label: 'Category' },
                { key: 'message', label: 'Message' },
              ]}
              rows={teamData.teamRecognitions}
            />
          )}
        </Card>
      )}

      {/* Send Recognition Modal */}
      <Modal open={recModalOpen} onClose={() => setRecModalOpen(false)} title="Recognize a Colleague">
        <form onSubmit={handleSendRecognition} className="space-y-4">
          <FormSelect
            label="Colleague"
            value={recForm.recipientId}
            onChange={(e) => setRecForm({ ...recForm, recipientId: e.target.value })}
            options={(data.colleagues || []).map((c) => ({ value: c.id, label: `${c.name} (${c.department})` }))}
            required
          />
          <FormSelect
            label="Category"
            value={recForm.category}
            onChange={(e) => setRecForm({ ...recForm, category: e.target.value })}
            options={(data.config?.recognitionCategoriesJson || ['Teamwork', 'Leadership', 'Innovation', 'Ownership']).map((c) => ({
              value: c,
              label: c,
            }))}
          />
          <FormSelect
            label="Visibility"
            value={recForm.visibility}
            onChange={(e) => setRecForm({ ...recForm, visibility: e.target.value })}
            options={[
              { value: 'PUBLIC', label: 'Public Feed' },
              { value: 'MANAGER_VISIBLE', label: 'Recipient & Manager' },
              { value: 'PRIVATE', label: 'Private (Recipient Only)' },
            ]}
          />
          {data.activeBadges?.length > 0 && (
            <FormSelect
              label="Attach Badge (Optional)"
              value={recForm.badgeId}
              onChange={(e) => setRecForm({ ...recForm, badgeId: e.target.value })}
              options={[{ value: '', label: 'None' }, ...data.activeBadges.map((b) => ({ value: b.id, label: b.name }))]}
            />
          )}
          <FormInput
            label="Appreciation Message (min 10 chars)"
            value={recForm.message}
            onChange={(e) => setRecForm({ ...recForm, message: e.target.value })}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRecModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Send Recognition</Button>
          </div>
        </form>
      </Modal>

      {/* Survey / Poll / eNPS Modal */}
      <Modal open={Boolean(surveyModal)} onClose={() => setSurveyModal(null)} title={surveyModal?.title || 'Participate'}>
        {surveyModal && (
          <form onSubmit={handleSubmitSurvey} className="space-y-4">
            {surveyModal.surveyKind === 'ENPS' && (
              <>
                <p className="text-sm text-slate-700">
                  On a scale of 0 to 10, how likely are you to recommend this company as a place to work?
                </p>
                <FormSelect
                  label="eNPS Score (0–10)"
                  value={surveyAnswers.enpsScore}
                  onChange={(e) => setSurveyAnswers({ ...surveyAnswers, enpsScore: e.target.value })}
                  options={Array.from({ length: 11 }, (_, i) => ({ value: String(i), label: String(i) }))}
                />
              </>
            )}
            {surveyModal.surveyKind === 'POLL' && (
              <div className="space-y-2">
                <div className="text-sm font-medium">{surveyModal.questionsJson?.[0]?.prompt || 'Select option(s)'}</div>
                {(surveyModal.questionsJson?.[0]?.options || []).map((opt) => (
                  <label key={opt} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={surveyAnswers.selectedOptions.includes(opt)}
                      onChange={(e) => {
                        const next = e.target.checked
                          ? [...surveyAnswers.selectedOptions, opt]
                          : surveyAnswers.selectedOptions.filter((o) => o !== opt);
                        setSurveyAnswers({ ...surveyAnswers, selectedOptions: next });
                      }}
                    />
                    {opt}
                  </label>
                ))}
              </div>
            )}
            <FormInput
              label={surveyModal.surveyKind === 'ENPS' ? 'Optional Comment' : 'Your Response'}
              value={surveyAnswers.textAnswer}
              onChange={(e) => setSurveyAnswers({ ...surveyAnswers, textAnswer: e.target.value })}
              required={!['ENPS', 'POLL'].includes(surveyModal.surveyKind)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setSurveyModal(null)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>Submit Response</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Submit Suggestion Modal */}
      <Modal open={sugModalOpen} onClose={() => setSugModalOpen(false)} title="Submit Suggestion / Idea">
        <form onSubmit={handleSubmitSuggestion} className="space-y-4">
          <FormInput label="Title" value={sugForm.title} onChange={(e) => setSugForm({ ...sugForm, title: e.target.value })} required />
          <FormInput label="Category" value={sugForm.category} onChange={(e) => setSugForm({ ...sugForm, category: e.target.value })} required />
          <FormInput label="Description" value={sugForm.description} onChange={(e) => setSugForm({ ...sugForm, description: e.target.value })} required />
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={sugForm.isAnonymous} onChange={(e) => setSugForm({ ...sugForm, isAnonymous: e.target.checked })} />
            Submit Anonymously
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setSugModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Submit</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
