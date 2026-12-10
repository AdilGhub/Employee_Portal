'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Download,
  FileText,
  Plus,
  RefreshCw,
  ShieldAlert,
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

const REPORT_TYPES = [
  { value: 'COURSE_ENROLLMENT', label: 'Course Enrollment Report' },
  { value: 'COURSE_CATALOG', label: 'Course Catalog Report' },
  { value: 'EMPLOYEE_HISTORY', label: 'Employee Learning History' },
  { value: 'MANDATORY_TRAINING', label: 'Mandatory Training Report' },
  { value: 'COURSE_COMPLETION', label: 'Course Completion Report' },
  { value: 'OVERDUE_TRAINING', label: 'Overdue Training Report' },
  { value: 'DEPARTMENT_WISE', label: 'Department-Wise Learning Report' },
  { value: 'DESIGNATION_WISE', label: 'Designation-Wise Learning Report' },
  { value: 'ASSESSMENT_RESULTS', label: 'Assessment Results Report' },
  { value: 'ASSIGNMENT_COMPLETION', label: 'Assignment Completion Report' },
  { value: 'CERTIFICATE_ISSUANCE', label: 'Certificate Issuance Report' },
  { value: 'CERTIFICATE_EXPIRY', label: 'Certificate Expiry Report' },
  { value: 'COURSE_FEEDBACK', label: 'Course Feedback Report' },
  { value: 'LEARNING_PATH_COMPLETION', label: 'Learning Path Completion Report' },
  { value: 'MANAGER_TEAM_LEARNING', label: 'Manager/Team Learning Report' },
  { value: 'COURSE_POPULARITY', label: 'Course Popularity Report' },
  { value: 'LEARNING_PROGRESS', label: 'Learning Progress Report' },
  { value: 'RENEWAL_COMPLIANCE', label: 'Renewal & Compliance Report' },
];

export default function AdminLearningClient() {
  const [tab, setTab] = useState('courses');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [courses, setCourses] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [reportData, setReportData] = useState(null);

  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [revokeEnr, setRevokeEnr] = useState(null);
  const [revokeReason, setRevokeReason] = useState('');

  const [courseForm, setCourseForm] = useState({
    courseCode: '',
    title: '',
    shortDescription: '',
    description: '',
    category: 'Compliance',
    courseType: 'Compliance',
    difficulty: 'BEGINNER',
    durationMinutes: '45',
    isMandatory: false,
    learningObjective: 'Understand core compliance and workplace standards.',
    moduleTitle: 'Module 1: Core Concepts',
    lessonTitle: 'Lesson 1: Introduction & Guidelines',
    lessonExternalUrl: '',
  });

  const [assignForm, setAssignForm] = useState({
    courseId: '',
    department: '',
    designation: '',
    employeeIdsCsv: '',
    isMandatory: true,
    dueDateKey: '',
  });

  const [reportFilter, setReportFilter] = useState({
    reportType: 'COURSE_ENROLLMENT',
    courseId: '',
    department: '',
    page: 1,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, eRes] = await Promise.all([
        fetch('/api/admin/learning/courses?pageSize=50', { cache: 'no-store' }),
        fetch('/api/admin/learning/enrollments?pageSize=50', { cache: 'no-store' }),
      ]);
      const [cJson, eJson] = await Promise.all([cRes.json(), eRes.json()]);
      if (!cRes.ok) throw new Error(cJson.error || 'Failed to load learning administration.');
      setCourses(cJson.courses || []);
      setEnrollments(eJson.enrollments || []);
      if (cJson.courses?.length > 0) {
        setAssignForm((prev) => ({ ...prev, courseId: prev.courseId || cJson.courses[0].id }));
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
      if (reportFilter.courseId) params.set('courseId', reportFilter.courseId);
      if (reportFilter.department) params.set('department', reportFilter.department);
      const res = await fetch(`/api/admin/learning/reports?${params.toString()}`, { cache: 'no-store' });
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

  const stats = useMemo(() => {
    const published = courses.filter((c) => c.status === 'PUBLISHED').length;
    const completed = enrollments.filter((e) => e.status === 'COMPLETED').length;
    const certs = enrollments.filter((e) => e.certificateDataJson?.status === 'ACTIVE').length;
    return { totalCourses: courses.length, published, totalEnrollments: enrollments.length, completed, certs };
  }, [courses, enrollments]);

  async function handleCreateCourse(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/learning/courses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseCode: courseForm.courseCode,
          title: courseForm.title,
          shortDescription: courseForm.shortDescription,
          description: courseForm.description,
          category: courseForm.category,
          courseType: courseForm.courseType,
          difficulty: courseForm.difficulty,
          durationMinutes: Number(courseForm.durationMinutes || 45),
          isMandatory: Boolean(courseForm.isMandatory),
          learningObjectives: [courseForm.learningObjective].filter(Boolean),
          modulesJson: [
            {
              moduleId: 'mod-1',
              title: courseForm.moduleTitle,
              order: 1,
              isMandatory: true,
              lessons: [
                {
                  lessonId: 'les-1',
                  title: courseForm.lessonTitle,
                  contentType: courseForm.lessonExternalUrl ? 'EXTERNAL_LINK' : 'TEXT',
                  externalUrl: courseForm.lessonExternalUrl || null,
                  durationMinutes: Number(courseForm.durationMinutes || 45),
                  isMandatory: true,
                },
              ],
            },
          ],
          certificateConfigJson: { enabled: true },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create course.');
      toast.success('Course created in DRAFT status.');
      setCourseModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCourseAction(courseId, action) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/learning/courses/${courseId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Course status update failed.');
      toast.success(`Course ${action.toLowerCase()}ed.`);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAssignCourse(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const employeeIds = assignForm.employeeIdsCsv
        ? assignForm.employeeIdsCsv.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
      const res = await fetch('/api/admin/learning/enrollments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: assignForm.courseId,
          employeeIds,
          department: assignForm.department || null,
          designation: assignForm.designation || null,
          isMandatory: Boolean(assignForm.isMandatory),
          dueDateKey: assignForm.dueDateKey || null,
          enrollmentSource: assignForm.isMandatory ? 'MANDATORY_ORG' : 'HR_ASSIGNED',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Assignment failed.');
      toast.success(`Assigned to ${data.assignedCount} employee(s).`);
      setAssignModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevokeCertificate(e) {
    e.preventDefault();
    if (!revokeEnr) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/learning/certificates/${revokeEnr.id}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: revokeReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Revocation failed.');
      toast.success('Certificate revoked with audit trail.');
      setRevokeEnr(null);
      setRevokeReason('');
      await loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleDownloadCsv() {
    const params = new URLSearchParams({ reportType: reportFilter.reportType, format: 'csv' });
    if (reportFilter.courseId) params.set('courseId', reportFilter.courseId);
    if (reportFilter.department) params.set('department', reportFilter.department);
    window.open(`/api/admin/learning/reports?${params.toString()}`, '_blank', 'noopener,noreferrer');
  }

  const tabs = [
    { key: 'courses', label: `Courses (${courses.length})` },
    { key: 'enrollments', label: `Enrollments (${enrollments.length})` },
    { key: 'certificates', label: `Certificates (${stats.certs})` },
    { key: 'reports', label: 'Reports & Export' },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <PageHeader title="Learning Administration" subtitle="Manage courses, mandatory assignments, certificates, and compliance reports." />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Unable to load learning administration" message={error} onRetry={loadAll} />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning Administration"
        subtitle="Create and publish courses, assign mandatory training, review submissions, and export compliance reports."
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={loadAll}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setAssignModalOpen(true)}>
              <Users className="mr-1.5 h-4 w-4" /> Assign Training
            </Button>
            <Button size="sm" onClick={() => setCourseModalOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> New Course
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Courses" value={stats.totalCourses} icon={BookOpen} />
        <StatCard label="Published Courses" value={stats.published} icon={CheckCircle2} />
        <StatCard label="Completed Enrollments" value={stats.completed} icon={FileText} />
        <StatCard label="Active Certificates" value={stats.certs} icon={Award} />
      </div>

      <Tabs items={tabs} activeKey={tab} onChange={setTab} />

      {tab === 'courses' && (
        <Card className="p-5">
          {courses.length === 0 ? (
            <EmptyState title="No courses created" description="Create your first course and publish it for employees." />
          ) : (
            <DataTable
              columns={[
                { key: 'courseCode', label: 'Code' },
                { key: 'title', label: 'Title' },
                { key: 'category', label: 'Category' },
                { key: 'status', label: 'Status', render: (c) => <StatusBadge status={c.status} /> },
                { key: 'enrollments', label: 'Enrollments', render: (c) => c._count?.enrollments ?? 0 },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (c) => (
                    <div className="flex flex-wrap gap-1.5">
                      {['DRAFT', 'UNPUBLISHED'].includes(c.status) && (
                        <Button size="xs" onClick={() => handleCourseAction(c.id, 'PUBLISH')} disabled={submitting}>
                          Publish
                        </Button>
                      )}
                      {c.status === 'PUBLISHED' && (
                        <Button size="xs" variant="secondary" onClick={() => handleCourseAction(c.id, 'UNPUBLISH')} disabled={submitting}>
                          Unpublish
                        </Button>
                      )}
                      {c.status !== 'ARCHIVED' && (
                        <Button size="xs" variant="secondary" onClick={() => handleCourseAction(c.id, 'ARCHIVE')} disabled={submitting}>
                          Archive
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
              rows={courses}
            />
          )}
        </Card>
      )}

      {tab === 'enrollments' && (
        <Card className="p-5">
          {enrollments.length === 0 ? (
            <EmptyState title="No enrollments found" description="Assign a course or wait for employee self-enrollment." />
          ) : (
            <DataTable
              columns={[
                { key: 'employee', label: 'Employee', render: (e) => e.employee?.name || '-' },
                { key: 'department', label: 'Department', render: (e) => e.employee?.department || '-' },
                { key: 'course', label: 'Course', render: (e) => e.course?.title || '-' },
                { key: 'source', label: 'Source', render: (e) => e.enrollmentSource },
                { key: 'status', label: 'Status', render: (e) => <StatusBadge status={e.status} /> },
                { key: 'progress', label: 'Progress', render: (e) => `${e.progressPercentage}%` },
              ]}
              rows={enrollments}
            />
          )}
        </Card>
      )}

      {tab === 'certificates' && (
        <Card className="p-5">
          <DataTable
            columns={[
              { key: 'employee', label: 'Employee', render: (e) => e.employee?.name || '-' },
              { key: 'course', label: 'Course', render: (e) => e.course?.title || '-' },
              { key: 'certId', label: 'Certificate ID', render: (e) => e.certificateDataJson?.certificateId || '-' },
              { key: 'status', label: 'Status', render: (e) => <StatusBadge status={e.certificateDataJson?.status || 'NONE'} /> },
              {
                key: 'actions',
                label: 'Actions',
                render: (e) =>
                  e.certificateDataJson?.status === 'ACTIVE' ? (
                    <Button size="xs" variant="secondary" onClick={() => setRevokeEnr(e)}>
                      <ShieldAlert className="mr-1 h-3.5 w-3.5" /> Revoke
                    </Button>
                  ) : null,
              },
            ]}
            rows={enrollments.filter((e) => e.certificateDataJson)}
          />
        </Card>
      )}

      {tab === 'reports' && (
        <Card className="p-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <FormSelect
              label="Report Type"
              value={reportFilter.reportType}
              onChange={(e) => setReportFilter({ ...reportFilter, reportType: e.target.value, page: 1 })}
              options={REPORT_TYPES}
            />
            <FormSelect
              label="Course"
              value={reportFilter.courseId}
              onChange={(e) => setReportFilter({ ...reportFilter, courseId: e.target.value, page: 1 })}
              options={[{ value: '', label: 'All Courses' }, ...courses.map((c) => ({ value: c.id, label: c.title }))]}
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
              <DataTable columns={reportData.columns.map((c) => ({ key: c.key, label: c.label }))} rows={reportData.rows} />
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
            <EmptyState title="No report rows" description="Adjust filters or create enrollments to generate report data." />
          )}
        </Card>
      )}

      {/* Create Course Modal */}
      <Modal open={courseModalOpen} onClose={() => setCourseModalOpen(false)} title="Create Course">
        <form onSubmit={handleCreateCourse} className="space-y-3 max-h-[75vh] overflow-y-auto">
          <div className="grid grid-cols-2 gap-3">
            <FormInput label="Course Code" value={courseForm.courseCode} onChange={(e) => setCourseForm({ ...courseForm, courseCode: e.target.value })} required />
            <FormInput label="Category" value={courseForm.category} onChange={(e) => setCourseForm({ ...courseForm, category: e.target.value })} required />
          </div>
          <FormInput label="Course Title" value={courseForm.title} onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })} required />
          <FormInput label="Short Description" value={courseForm.shortDescription} onChange={(e) => setCourseForm({ ...courseForm, shortDescription: e.target.value })} required />
          <FormInput label="Detailed Description" value={courseForm.description} onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <FormSelect
              label="Difficulty"
              value={courseForm.difficulty}
              onChange={(e) => setCourseForm({ ...courseForm, difficulty: e.target.value })}
              options={[
                { value: 'BEGINNER', label: 'Beginner' },
                { value: 'INTERMEDIATE', label: 'Intermediate' },
                { value: 'ADVANCED', label: 'Advanced' },
                { value: 'EXPERT', label: 'Expert' },
              ]}
            />
            <FormInput label="Duration (Minutes)" type="number" min="5" value={courseForm.durationMinutes} onChange={(e) => setCourseForm({ ...courseForm, durationMinutes: e.target.value })} required />
          </div>
          <FormInput label="Learning Objective" value={courseForm.learningObjective} onChange={(e) => setCourseForm({ ...courseForm, learningObjective: e.target.value })} required />
          <FormInput label="Initial Module Title" value={courseForm.moduleTitle} onChange={(e) => setCourseForm({ ...courseForm, moduleTitle: e.target.value })} required />
          <FormInput label="Initial Lesson Title" value={courseForm.lessonTitle} onChange={(e) => setCourseForm({ ...courseForm, lessonTitle: e.target.value })} required />
          <FormInput label="Lesson Resource URL (Optional)" value={courseForm.lessonExternalUrl} onChange={(e) => setCourseForm({ ...courseForm, lessonExternalUrl: e.target.value })} />
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={courseForm.isMandatory} onChange={(e) => setCourseForm({ ...courseForm, isMandatory: e.target.checked })} />
            Mark as Mandatory Training
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCourseModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Create Course</Button>
          </div>
        </form>
      </Modal>

      {/* Assign Training Modal */}
      <Modal open={assignModalOpen} onClose={() => setAssignModalOpen(false)} title="Assign Course Training">
        <form onSubmit={handleAssignCourse} className="space-y-3">
          <FormSelect
            label="Published Course"
            value={assignForm.courseId}
            onChange={(e) => setAssignForm({ ...assignForm, courseId: e.target.value })}
            options={courses.filter((c) => c.status === 'PUBLISHED').map((c) => ({ value: c.id, label: `${c.courseCode} — ${c.title}` }))}
            required
          />
          <FormInput label="Department (Optional)" value={assignForm.department} onChange={(e) => setAssignForm({ ...assignForm, department: e.target.value })} placeholder="e.g. Engineering" />
          <FormInput label="Designation (Optional)" value={assignForm.designation} onChange={(e) => setAssignForm({ ...assignForm, designation: e.target.value })} placeholder="e.g. Software Engineer" />
          <FormInput label="Specific Employee ObjectIds (comma-separated)" value={assignForm.employeeIdsCsv} onChange={(e) => setAssignForm({ ...assignForm, employeeIdsCsv: e.target.value })} />
          <FormInput label="Due Date (Optional)" type="date" value={assignForm.dueDateKey} onChange={(e) => setAssignForm({ ...assignForm, dueDateKey: e.target.value })} />
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={assignForm.isMandatory} onChange={(e) => setAssignForm({ ...assignForm, isMandatory: e.target.checked })} />
            Mandatory Training
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAssignModalOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Assign Training</Button>
          </div>
        </form>
      </Modal>

      {/* Revoke Certificate Modal */}
      <Modal open={Boolean(revokeEnr)} onClose={() => setRevokeEnr(null)} title="Revoke Certificate">
        <form onSubmit={handleRevokeCertificate} className="space-y-4">
          <FormInput label="Revocation Reason (min 5 chars)" value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRevokeEnr(null)}>Cancel</Button>
            <Button type="submit" disabled={submitting}>Confirm Revoke</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
