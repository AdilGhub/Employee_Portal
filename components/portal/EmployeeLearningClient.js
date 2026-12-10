'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  Play,
  RefreshCw,
  Search,
  Star,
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

export default function EmployeeLearningClient({ userRole = 'EMPLOYEE', initialTab = 'dashboard' }) {
  const isManager = MANAGER_ROLES.includes(userRole);
  const [tab, setTab] = useState(initialTab === 'team' && isManager ? 'team' : 'dashboard');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [catalog, setCatalog] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [devActions, setDevActions] = useState([]);
  const [teamData, setTeamData] = useState({ directReports: [], enrollments: [], developmentActions: [] });

  // Catalog filters
  const [search, setSearch] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState('');
  const [mandatoryFilter, setMandatoryFilter] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  // Modals / Active Player
  const [detailCourse, setDetailCourse] = useState(null);
  const [playerEnrollment, setPlayerEnrollment] = useState(null);
  const [activeLesson, setActiveLesson] = useState(null);
  const [assessmentModal, setAssessmentModal] = useState(null);
  const [assessmentAnswers, setAssessmentAnswers] = useState({});
  const [assessmentStartedAt, setAssessmentStartedAt] = useState(null);
  const [assignmentModal, setAssignmentModal] = useState(null);
  const [assignmentText, setAssignmentText] = useState('');
  const [assignmentFile, setAssignmentFile] = useState(null);
  const [certModal, setCertModal] = useState(null);
  const [feedbackEnrollment, setFeedbackEnrollment] = useState(null);
  const [feedbackForm, setFeedbackForm] = useState({ overallRating: '5', comments: '', improvementSuggestions: '' });
  const [recommendModalOpen, setRecommendModalOpen] = useState(false);
  const [recommendForm, setRecommendForm] = useState({
    courseId: '',
    employeeId: '',
    enrollmentSource: 'MANAGER_RECOMMENDED',
    recommendationReason: '',
    developmentActionId: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ sortBy });
      if (search) params.set('search', search);
      if (difficultyFilter) params.set('difficulty', difficultyFilter);
      if (mandatoryFilter) params.set('mandatory', mandatoryFilter);

      const reqs = [
        fetch(`/api/learning/courses?${params.toString()}`, { cache: 'no-store' }),
        fetch('/api/learning/my-learning', { cache: 'no-store' }),
      ];
      if (isManager) {
        reqs.push(fetch('/api/learning/team', { cache: 'no-store' }));
      }
      const resList = await Promise.all(reqs);
      const [catJson, myJson] = await Promise.all([resList[0].json(), resList[1].json()]);
      if (!resList[0].ok) throw new Error(catJson.error || 'Failed to load learning catalog.');

      setCatalog(catJson.courses || []);
      setEnrollments(myJson.enrollments || []);
      setDevActions(myJson.developmentActions || []);

      if (isManager && resList[2]) {
        const teamJson = await resList[2].json();
        if (resList[2].ok) setTeamData(teamJson);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isManager, search, difficultyFilter, mandatoryFilter, sortBy]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const stats = useMemo(() => {
    const active = enrollments.filter((e) => !['WITHDRAWN', 'CANCELLED'].includes(e.status));
    const inProgress = active.filter((e) => ['ASSIGNED', 'ENROLLED', 'IN_PROGRESS', 'SUBMITTED'].includes(e.status)).length;
    const completed = active.filter((e) => e.status === 'COMPLETED').length;
    const mandatory = active.filter((e) => e.isMandatorySnapshot).length;
    const certs = active.filter((e) => e.certificateDataJson?.status === 'ACTIVE').length;
    return { total: active.length, inProgress, completed, mandatory, certs };
  }, [enrollments]);

  async function handleEnroll(courseId, developmentActionId = null) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/learning/courses/${courseId}/enroll`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ developmentActionId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Enrollment failed.');
      toast.success('Successfully enrolled in course.');
      setDetailCourse(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function openPlayer(enrollment) {
    try {
      const res = await fetch(`/api/learning/enrollments/${enrollment.id}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load course player.');
      const enr = data.enrollment;
      setPlayerEnrollment(enr);
      const modules = Array.isArray(enr.course?.modulesJson) ? enr.course.modulesJson : [];
      const allLessons = modules.flatMap((m) =>
        (m.lessons || []).map((l) => ({ ...l, moduleId: m.moduleId || m.id, moduleTitle: m.title }))
      );
      const resumeLesson =
        allLessons.find((l) => (l.lessonId || l.id) === enr.lastAccessedLessonId) || allLessons[0] || null;
      setActiveLesson(resumeLesson);
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleCompleteLesson(lesson) {
    if (!playerEnrollment || !lesson) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/learning/enrollments/${playerEnrollment.id}/lessons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          moduleId: lesson.moduleId,
          lessonId: lesson.lessonId || lesson.id,
          complete: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to mark lesson complete.');
      toast.success('Lesson marked completed.');
      setPlayerEnrollment(data.enrollment);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitAssessment(e) {
    e.preventDefault();
    if (!playerEnrollment || !assessmentModal) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/learning/enrollments/${playerEnrollment.id}/assessments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assessmentId: assessmentModal.assessmentId || assessmentModal.id,
          answers: assessmentAnswers,
          startedAt: assessmentStartedAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Assessment submission failed.');
      toast.success(
        data.attempt?.passed === true
          ? `Assessment passed (${data.attempt.percent}%)!`
          : data.attempt?.passed === false
            ? `Score: ${data.attempt.percent}%. Passing criteria not met.`
            : 'Assessment submitted for manual evaluation.'
      );
      setAssessmentModal(null);
      await openPlayer(playerEnrollment);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitAssignment(e) {
    e.preventDefault();
    if (!playerEnrollment || !assignmentModal) return;
    setSubmitting(true);
    try {
      let assetId = null;
      if (assignmentFile) {
        const fd = new FormData();
        fd.append('file', assignmentFile);
        fd.append('kind', 'assignment');
        const upRes = await fetch('/api/learning/resources', { method: 'POST', body: fd });
        const upData = await upRes.json();
        if (!upRes.ok) throw new Error(upData.error || 'File upload failed.');
        assetId = upData.asset?.id || null;
      }

      const res = await fetch(`/api/learning/enrollments/${playerEnrollment.id}/assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignmentId: assignmentModal.assignmentId || assignmentModal.id,
          textResponse: assignmentText,
          assetId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Assignment submission failed.');
      toast.success('Assignment submitted.');
      setAssignmentModal(null);
      setAssignmentText('');
      setAssignmentFile(null);
      await openPlayer(playerEnrollment);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdraw(enrollmentId) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/learning/enrollments/${enrollmentId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Employee self-withdrawal' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Withdrawal failed.');
      toast.success('Withdrawn from course.');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitFeedback(e) {
    e.preventDefault();
    if (!feedbackEnrollment) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/learning/enrollments/${feedbackEnrollment.id}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          overallRating: Number(feedbackForm.overallRating),
          comments: feedbackForm.comments,
          improvementSuggestions: feedbackForm.improvementSuggestions,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit feedback.');
      toast.success('Thank you for your course feedback!');
      setFeedbackEnrollment(null);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRecommend(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/learning/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: recommendForm.courseId,
          employeeIds: [recommendForm.employeeId],
          enrollmentSource: recommendForm.enrollmentSource,
          recommendationReason: recommendForm.recommendationReason,
          developmentActionId: recommendForm.developmentActionId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Recommendation failed.');
      toast.success('Course assigned/recommended to team member.');
      setRecommendModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const tabs = [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'catalog', label: `Course Catalog (${catalog.length})` },
    { key: 'my-learning', label: `My Learning (${enrollments.length})` },
    ...(isManager ? [{ key: 'team', label: `Team Learning (${teamData.directReports?.length || 0})` }] : []),
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Learning Management" subtitle="Courses, assessments, certifications, and team skill development." />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Unable to load learning portal" message={error} onRetry={loadAll} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning Management"
        subtitle="Explore courses, complete mandatory compliance training, earn certificates, and grow your skills."
        actions={
          <Button variant="secondary" size="sm" onClick={loadAll}>
            <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Enrolled Courses" value={stats.total} icon={BookOpen} />
        <StatCard label="In Progress" value={stats.inProgress} icon={Clock} />
        <StatCard label="Completed" value={stats.completed} icon={CheckCircle2} />
        <StatCard label="Mandatory" value={stats.mandatory} icon={GraduationCap} />
        <StatCard label="Certificates" value={stats.certs} icon={Award} />
      </div>

      <Tabs items={tabs} activeKey={tab} onChange={setTab} />

      {tab === 'dashboard' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">Active & Assigned Training</h3>
            {enrollments.length === 0 ? (
              <EmptyState
                title="No active courses yet"
                description="Browse the Course Catalog to enroll in self-paced or skill-building courses."
                action={
                  <Button size="sm" onClick={() => setTab('catalog')}>
                    Browse Catalog
                  </Button>
                }
              />
            ) : (
              enrollments.slice(0, 5).map((enr) => (
                <div key={enr.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-900">{enr.course?.title}</span>
                      <StatusBadge status={enr.status} />
                      {enr.isMandatorySnapshot && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          MANDATORY
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      Progress: {enr.progressPercentage}% {enr.dueDateKey ? `· Due: ${enr.dueDateKey}` : ''}
                    </div>
                  </div>
                  <Button size="xs" onClick={() => openPlayer(enr)}>
                    <Play className="mr-1 h-3.5 w-3.5" /> {enr.status === 'COMPLETED' ? 'Review' : 'Continue'}
                  </Button>
                </div>
              ))
            )}
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">Stage 7 Development Plan Links</h3>
            {devActions.length === 0 ? (
              <EmptyState
                title="No open development actions"
                description="Development actions from your Performance Reviews appear here so you can link learning courses."
              />
            ) : (
              devActions.map((da) => (
                <div key={da.id} className="rounded-lg border p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-slate-900">{da.objective}</span>
                    <StatusBadge status={da.status} />
                  </div>
                  <div className="text-xs text-slate-500">Target Date: {da.targetDateKey}</div>
                </div>
              ))
            )}
          </Card>
        </div>
      )}

      {tab === 'catalog' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <FormInput
                label="Search Courses"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Title, code, category..."
              />
              <FormSelect
                label="Difficulty"
                value={difficultyFilter}
                onChange={(e) => setDifficultyFilter(e.target.value)}
                options={[
                  { value: '', label: 'All Levels' },
                  { value: 'BEGINNER', label: 'Beginner' },
                  { value: 'INTERMEDIATE', label: 'Intermediate' },
                  { value: 'ADVANCED', label: 'Advanced' },
                  { value: 'EXPERT', label: 'Expert' },
                ]}
              />
              <FormSelect
                label="Requirement"
                value={mandatoryFilter}
                onChange={(e) => setMandatoryFilter(e.target.value)}
                options={[
                  { value: '', label: 'All Courses' },
                  { value: 'true', label: 'Mandatory Only' },
                  { value: 'false', label: 'Optional Only' },
                ]}
              />
              <FormSelect
                label="Sort By"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                options={[
                  { value: 'newest', label: 'Newest' },
                  { value: 'duration_asc', label: 'Duration (Short → Long)' },
                  { value: 'duration_desc', label: 'Duration (Long → Short)' },
                  { value: 'title', label: 'Title (A → Z)' },
                ]}
              />
            </div>
          </Card>

          {catalog.length === 0 ? (
            <EmptyState
              title="No published courses match your filters"
              description="Try clearing filters or ask HR Admin to publish courses."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {catalog.map((course) => {
                const existingEnr = course.enrollments?.[0] || null;
                return (
                  <Card key={course.id} className="p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>{course.category} · {course.difficulty}</span>
                        {course.isMandatory && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            MANDATORY
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-semibold text-slate-900">{course.title}</h3>
                      <p className="text-xs text-slate-600 line-clamp-3">{course.shortDescription}</p>
                      <div className="text-xs text-slate-500">
                        {course.durationMinutes} mins · {course.language}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t">
                      <Button size="xs" variant="secondary" onClick={() => setDetailCourse(course)}>
                        Details
                      </Button>
                      {existingEnr ? (
                        <Button
                          size="xs"
                          onClick={() => openPlayer({ id: existingEnr.id })}
                        >
                          {existingEnr.status === 'COMPLETED' ? 'Completed' : 'Continue'}
                        </Button>
                      ) : (
                        <Button size="xs" disabled={submitting} onClick={() => handleEnroll(course.id)}>
                          Enrol Now
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'my-learning' && (
        <Card className="p-5">
          {enrollments.length === 0 ? (
            <EmptyState title="No enrollments yet" description="Enroll in a course from the Course Catalog." />
          ) : (
            <DataTable
              columns={[
                { key: 'title', label: 'Course', render: (e) => e.course?.title || '-' },
                { key: 'source', label: 'Source', render: (e) => e.enrollmentSource },
                { key: 'status', label: 'Status', render: (e) => <StatusBadge status={e.status} /> },
                { key: 'progress', label: 'Progress', render: (e) => `${e.progressPercentage}%` },
                { key: 'score', label: 'Score', render: (e) => (e.finalScore !== null && e.finalScore !== undefined ? `${e.finalScore}%` : '-') },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (e) => (
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="xs" onClick={() => openPlayer(e)}>
                        Open Player
                      </Button>
                      {e.certificateDataJson && (
                        <Button size="xs" variant="secondary" onClick={() => setCertModal(e.certificateDataJson)}>
                          Certificate
                        </Button>
                      )}
                      {e.status === 'COMPLETED' && !e.feedbackJson && (
                        <Button size="xs" variant="secondary" onClick={() => setFeedbackEnrollment(e)}>
                          <Star className="mr-1 h-3 w-3" /> Feedback
                        </Button>
                      )}
                      {['ENROLLED', 'IN_PROGRESS'].includes(e.status) && !e.isMandatorySnapshot && (
                        <Button size="xs" variant="secondary" onClick={() => handleWithdraw(e.id)}>
                          Withdraw
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
              rows={enrollments}
            />
          )}
        </Card>
      )}

      {tab === 'team' && isManager && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() => {
                setRecommendForm({
                  courseId: catalog[0]?.id || '',
                  employeeId: teamData.directReports?.[0]?.id || '',
                  enrollmentSource: 'MANAGER_RECOMMENDED',
                  recommendationReason: '',
                  developmentActionId: '',
                });
                setRecommendModalOpen(true);
              }}
            >
              <Users className="mr-1.5 h-4 w-4" /> Recommend / Assign Course
            </Button>
          </div>
          <Card className="p-5">
            {teamData.enrollments?.length === 0 ? (
              <EmptyState title="No team enrollments yet" description="Recommend or assign courses to your direct reports." />
            ) : (
              <DataTable
                columns={[
                  { key: 'employee', label: 'Employee', render: (e) => e.employee?.name || '-' },
                  { key: 'course', label: 'Course', render: (e) => e.course?.title || '-' },
                  { key: 'status', label: 'Status', render: (e) => <StatusBadge status={e.status} /> },
                  { key: 'progress', label: 'Progress', render: (e) => `${e.progressPercentage}%` },
                  { key: 'due', label: 'Due Date', render: (e) => e.dueDateKey || '-' },
                ]}
                rows={teamData.enrollments || []}
              />
            )}
          </Card>
        </div>
      )}

      {/* Course Detail Modal */}
      <Modal open={Boolean(detailCourse)} onClose={() => setDetailCourse(null)} title={detailCourse?.title || 'Course Details'}>
        {detailCourse && (
          <div className="space-y-3 text-sm">
            <p className="text-slate-600">{detailCourse.description}</p>
            <div>
              <strong>Category:</strong> {detailCourse.category} · <strong>Difficulty:</strong> {detailCourse.difficulty}
            </div>
            <div>
              <strong>Duration:</strong> {detailCourse.durationMinutes} minutes
            </div>
            {Array.isArray(detailCourse.learningObjectives) && detailCourse.learningObjectives.length > 0 && (
              <div>
                <strong>Learning Objectives:</strong>
                <ul className="list-disc pl-5 text-xs text-slate-600 mt-1">
                  {detailCourse.learningObjectives.map((o, idx) => (
                    <li key={idx}>{o}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setDetailCourse(null)}>Close</Button>
              {!detailCourse.enrollments?.length && (
                <Button disabled={submitting} onClick={() => handleEnroll(detailCourse.id)}>Enrol Now</Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Learning Player Modal */}
      <Modal open={Boolean(playerEnrollment)} onClose={() => setPlayerEnrollment(null)} title={playerEnrollment?.course?.title || 'Course Player'}>
        {playerEnrollment && (
          <div className="space-y-4 max-h-[75vh] overflow-y-auto text-sm">
            <div className="flex items-center justify-between rounded-lg bg-slate-50 p-3">
              <div>
                <div className="font-medium">Progress: {playerEnrollment.progressPercentage}%</div>
                <div className="text-xs text-slate-500">Status: {playerEnrollment.status}</div>
              </div>
              <StatusBadge status={playerEnrollment.status} />
            </div>

            {(playerEnrollment.course?.modulesJson || []).map((mod) => (
              <div key={mod.moduleId || mod.id} className="rounded-lg border p-3 space-y-2">
                <div className="font-semibold text-slate-900">{mod.title}</div>
                {(mod.lessons || []).map((les) => {
                  const lId = les.lessonId || les.id;
                  const done = Boolean(playerEnrollment.lessonProgressJson?.[lId]?.completed);
                  return (
                    <div key={lId} className="flex items-center justify-between rounded bg-slate-50 px-3 py-2">
                      <div>
                        <div className="font-medium">{les.title}</div>
                        <div className="text-xs text-slate-500">{les.contentType} · {les.durationMinutes || 10} min</div>
                      </div>
                      <div className="flex gap-2">
                        <Button size="xs" variant="secondary" onClick={() => setActiveLesson({ ...les, moduleId: mod.moduleId || mod.id })}>
                          Open
                        </Button>
                        {!done ? (
                          <Button size="xs" disabled={submitting} onClick={() => handleCompleteLesson({ ...les, moduleId: mod.moduleId || mod.id })}>
                            Mark Complete
                          </Button>
                        ) : (
                          <span className="text-xs font-semibold text-emerald-700">Done</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

            {activeLesson && (
              <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 space-y-2">
                <div className="font-semibold text-indigo-950">Lesson: {activeLesson.title}</div>
                <p className="text-xs text-slate-700">{activeLesson.description || 'Review this lesson material carefully before marking complete.'}</p>
                {activeLesson.externalUrl && (
                  <a href={activeLesson.externalUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-indigo-700 underline">
                    Open External Resource
                  </a>
                )}
                {activeLesson.assetId && (
                  <a
                    href={`/api/learning/resources/${activeLesson.assetId}?courseId=${playerEnrollment.courseId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-indigo-700 underline block"
                  >
                    View Course Material
                  </a>
                )}
              </div>
            )}

            {Array.isArray(playerEnrollment.course?.assessmentsJson) && playerEnrollment.course.assessmentsJson.length > 0 && (
              <div className="space-y-2">
                <div className="font-semibold">Assessments</div>
                {playerEnrollment.course.assessmentsJson.map((a) => (
                  <div key={a.assessmentId || a.id} className="flex items-center justify-between rounded border p-2.5">
                    <div>
                      <div className="font-medium">{a.title}</div>
                      <div className="text-xs text-slate-500">Passing: {a.passingPercent || 60}%</div>
                    </div>
                    <Button
                      size="xs"
                      onClick={() => {
                        setAssessmentModal(a);
                        setAssessmentAnswers({});
                        setAssessmentStartedAt(new Date().toISOString());
                      }}
                    >
                      Take Assessment
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(playerEnrollment.course?.assignmentsJson) && playerEnrollment.course.assignmentsJson.length > 0 && (
              <div className="space-y-2">
                <div className="font-semibold">Assignments</div>
                {playerEnrollment.course.assignmentsJson.map((asg) => (
                  <div key={asg.assignmentId || asg.id} className="flex items-center justify-between rounded border p-2.5">
                    <div>
                      <div className="font-medium">{asg.title}</div>
                      <div className="text-xs text-slate-500">{asg.instructions}</div>
                    </div>
                    <Button size="xs" onClick={() => setAssignmentModal(asg)}>Submit</Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Assessment Modal */}
      <Modal open={Boolean(assessmentModal)} onClose={() => setAssessmentModal(null)} title={assessmentModal?.title || 'Assessment'}>
        {assessmentModal && (
          <form onSubmit={handleSubmitAssessment} className="space-y-4 max-h-[70vh] overflow-y-auto">
            {(assessmentModal.questions || []).map((q, idx) => {
              const qId = q.questionId || q.id;
              return (
                <div key={qId} className="rounded border p-3 space-y-2 text-sm">
                  <div className="font-medium">
                    Q{idx + 1}. {q.prompt || q.question}
                  </div>
                  {Array.isArray(q.options) && q.options.length > 0 ? (
                    <FormSelect
                      label="Select Answer"
                      value={assessmentAnswers[qId] || ''}
                      onChange={(e) => setAssessmentAnswers({ ...assessmentAnswers, [qId]: e.target.value })}
                      options={[{ value: '', label: '-- Choose --' }, ...q.options.map((opt) => ({ value: String(opt), label: String(opt) }))]}
                      required
                    />
                  ) : (
                    <FormInput
                      label="Your Response"
                      value={assessmentAnswers[qId] || ''}
                      onChange={(e) => setAssessmentAnswers({ ...assessmentAnswers, [qId]: e.target.value })}
                      required
                    />
                  )}
                </div>
              );
            })}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setAssessmentModal(null)}>Cancel</Button>
              <Button type="submit" disabled={submitting}>Submit Assessment</Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Assignment Modal */}
      <Modal open={Boolean(assignmentModal)} onClose={() => setAssignmentModal(null)} title={assignmentModal?.title || 'Submit Assignment'}>
        <form onSubmit={handleSubmitAssignment} className="space-y-4">
          <FormInput
            label="Response / Notes"
            value={assignmentText}
            onChange={(e) => setAssignmentText(e.target.value)}
            required
          />
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Attachment (Optional, PDF/DOCX/Image, max 10MB)</label>
            <input type="file" onChange={(e) => setAssignmentFile(e.target.files?.[0] || null)} className="text-xs" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAssignmentModal(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Submit Assignment</Button>
          </div>
        </form>
      </Modal>

      {/* Certificate Modal */}
      <Modal open={Boolean(certModal)} onClose={() => setCertModal(null)} title="Course Completion Certificate">
        {certModal && (
          <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50/40 p-6 text-center space-y-2">
            <Award className="mx-auto h-10 w-10 text-indigo-600" />
            <h3 className="text-lg font-bold text-slate-900">{certModal.title}</h3>
            <p className="text-sm text-slate-700">Awarded to <strong>{certModal.employeeName}</strong></p>
            <p className="text-xs text-slate-500">Certificate ID: {certModal.certificateId}</p>
            <p className="text-xs text-slate-500">Issued: {certModal.issuedAt?.slice(0, 10)} · Status: {certModal.status}</p>
          </div>
        )}
      </Modal>

      {/* Feedback Modal */}
      <Modal open={Boolean(feedbackEnrollment)} onClose={() => setFeedbackEnrollment(null)} title="Course Feedback">
        <form onSubmit={handleSubmitFeedback} className="space-y-4">
          <FormSelect
            label="Overall Rating"
            value={feedbackForm.overallRating}
            onChange={(e) => setFeedbackForm({ ...feedbackForm, overallRating: e.target.value })}
            options={[
              { value: '5', label: '5 - Excellent' },
              { value: '4', label: '4 - Very Good' },
              { value: '3', label: '3 - Good' },
              { value: '2', label: '2 - Fair' },
              { value: '1', label: '1 - Needs Improvement' },
            ]}
          />
          <FormInput label="Comments" value={feedbackForm.comments} onChange={(e) => setFeedbackForm({ ...feedbackForm, comments: e.target.value })} />
          <FormInput label="Suggestions" value={feedbackForm.improvementSuggestions} onChange={(e) => setFeedbackForm({ ...feedbackForm, improvementSuggestions: e.target.value })} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setFeedbackEnrollment(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Submit Feedback</Button>
          </div>
        </form>
      </Modal>

      {/* Manager Recommend Modal */}
      <Modal open={recommendModalOpen} onClose={() => setRecommendModalOpen(false)} title="Recommend / Assign Course to Direct Report">
        <form onSubmit={handleRecommend} className="space-y-4">
          <FormSelect
            label="Team Member"
            value={recommendForm.employeeId}
            onChange={(e) => setRecommendForm({ ...recommendForm, employeeId: e.target.value })}
            options={(teamData.directReports || []).map((r) => ({ value: r.id, label: `${r.name} (${r.employeeId})` }))}
            required
          />
          <FormSelect
            label="Course"
            value={recommendForm.courseId}
            onChange={(e) => setRecommendForm({ ...recommendForm, courseId: e.target.value })}
            options={catalog.map((c) => ({ value: c.id, label: `${c.courseCode} — ${c.title}` }))}
            required
          />
          <FormSelect
            label="Action Type"
            value={recommendForm.enrollmentSource}
            onChange={(e) => setRecommendForm({ ...recommendForm, enrollmentSource: e.target.value })}
            options={[
              { value: 'MANAGER_RECOMMENDED', label: 'Recommend Course (Optional)' },
              { value: 'MANAGER_ASSIGNED', label: 'Assign Course' },
            ]}
          />
          <FormInput
            label="Recommendation Reason"
            value={recommendForm.recommendationReason}
            onChange={(e) => setRecommendForm({ ...recommendForm, recommendationReason: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRecommendModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Send to Team Member</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
