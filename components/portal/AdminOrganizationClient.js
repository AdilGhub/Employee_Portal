'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  Award,
  Building2,
  CheckCircle2,
  Download,
  GitBranch,
  Layers,
  MapPin,
  Plus,
  RefreshCw,
  Settings,
  Users,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Card,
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

export default function AdminOrganizationClient() {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [overview, setOverview] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [teams, setTeams] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [grades, setGrades] = useState([]);
  const [locations, setLocations] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [certifications, setCertifications] = useState([]);
  const [settings, setSettings] = useState(null);

  // Forms
  const [deptForm, setDeptForm] = useState({ name: '', code: '', unitType: 'DEPARTMENT', parentDepartmentId: '', headEmployeeId: '' });
  const [teamForm, setTeamForm] = useState({ name: '', code: '', departmentId: '', leadId: '' });
  const [desigForm, setDesigForm] = useState({ title: '', code: '', levelOrder: '1' });
  const [gradeForm, setGradeForm] = useState({ name: '', code: '', bandLevel: '1' });
  const [locForm, setLocForm] = useState({ name: '', code: '', city: '', state: '', country: 'India' });

  // Manager / Lifecycle Modal
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [managerModalOpen, setManagerModalOpen] = useState(false);
  const [managerForm, setManagerForm] = useState({ managerId: '', effectiveDate: '', reason: '' });
  const [lifecycleModalOpen, setLifecycleModalOpen] = useState(false);
  const [lifecycleForm, setLifecycleForm] = useState({
    eventType: 'TRANSFER',
    effectiveDate: '',
    reason: '',
    departmentId: '',
    teamId: '',
    designationId: '',
    jobGradeId: '',
    officeLocationId: '',
    probationEndDateKey: '',
    exitDateKey: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [empSearch, setEmpSearch] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ovRes, dRes, tRes, desRes, gRes, lRes, eRes, cRes, sRes] = await Promise.all([
        fetch('/api/admin/organization/overview'),
        fetch('/api/admin/organization/departments?includeArchived=true'),
        fetch('/api/admin/organization/teams?includeArchived=true'),
        fetch('/api/admin/organization/designations?includeArchived=true'),
        fetch('/api/admin/organization/grades?includeArchived=true'),
        fetch('/api/admin/organization/locations?includeArchived=true'),
        fetch('/api/organization/directory?includeInactive=true&pageSize=50'),
        fetch('/api/admin/organization/certifications?status=ALL'),
        fetch('/api/admin/organization/settings'),
      ]);

      const [ov, d, t, des, g, l, e, c, s] = await Promise.all([
        ovRes.json(),
        dRes.json(),
        tRes.json(),
        desRes.json(),
        gRes.json(),
        lRes.json(),
        eRes.json(),
        cRes.json(),
        sRes.json(),
      ]);

      if (!ovRes.ok) throw new Error(ov.error || 'Failed to load organization overview.');
      setOverview(ov);
      setDepartments(d.departments || []);
      setTeams(t.teams || []);
      setDesignations(des.designations || []);
      setGrades(g.grades || []);
      setLocations(l.locations || []);
      setEmployees(e.items || []);
      setCertifications(c.certifications || []);
      setSettings(s.settings || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeEmps = employees.filter((e) => e.status === 'Active' && e.employmentStatus !== 'EXITED');

  const postJson = async (url, method, body, successMsg) => {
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
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const archiveItem = async (url, label) => {
    try {
      const res = await fetch(url, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to archive ${label}.`);
      toast.success(`${label} archived.`);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleVerifyCert = async (id, decision) => {
    let reason = '';
    if (decision === 'REJECTED') {
      reason = window.prompt('Enter rejection reason (min 3 chars):') || '';
      if (reason.trim().length < 3) {
        toast.error('Rejection reason is required.');
        return;
      }
    }
    await postJson(
      '/api/admin/organization/certifications',
      'PATCH',
      { id, decision, reason },
      `Certification ${decision.toLowerCase()}.`
    );
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!settings) return;
    await postJson('/api/admin/organization/settings', 'PATCH', settings, 'Organization settings saved.');
  };

  const tabs = [
    { id: 'overview', label: 'Overview', icon: Building2 },
    { id: 'structure', label: 'Departments & Teams', icon: Layers },
    { id: 'roles', label: 'Designations, Grades & Locations', icon: MapPin },
    { id: 'lifecycle', label: 'People & Lifecycle', icon: Users },
    { id: 'certifications', label: 'Certifications', icon: Award },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const filteredEmployees = employees.filter((e) => {
    if (!empSearch.trim()) return true;
    const q = empSearch.trim().toLowerCase();
    return (
      e.name.toLowerCase().includes(q) ||
      e.employeeId.toLowerCase().includes(q) ||
      (e.department || '').toLowerCase().includes(q)
    );
  });

  if (loading && !overview) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organization Administration"
        subtitle="Manage departments, teams, designations, grades, office locations, reporting lines, and employee lifecycle"
        actions={
          <div className="flex gap-2">
            <a
              href="/api/admin/organization/directory/export"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export Directory CSV
            </a>
            <Button size="sm" variant="secondary" onClick={loadAll}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh
            </Button>
          </div>
        }
      />

      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {activeTab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Active Employees" value={overview.metrics.activeEmployees} icon={Users} />
            <StatCard title="Active Departments" value={overview.metrics.activeDepartments} icon={Building2} />
            <StatCard title="On Probation / Notice" value={`${overview.metrics.probationEmployees} / ${overview.metrics.noticePeriodEmployees}`} icon={GitBranch} />
            <StatCard title="Missing Manager" value={overview.metrics.missingManagerCount} icon={Users} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Headcount by Department</h3>
              <div className="space-y-2">
                {overview.breakdowns.byDepartment.map((item) => (
                  <div key={item.label} className="flex items-center justify-between text-sm">
                    <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                      {item.count}
                    </span>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Recent Lifecycle Events</h3>
              {overview.recentEvents.length === 0 ? (
                <p className="text-xs text-slate-500">No lifecycle events recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {overview.recentEvents.map((ev) => (
                    <div key={ev.id} className="rounded-lg border border-slate-100 p-2.5 text-xs dark:border-slate-800">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {ev.employee?.name} ({ev.employee?.employeeId})
                        </span>
                        <StatusBadge status={ev.eventType} />
                      </div>
                      <p className="mt-1 text-slate-500">
                        Effective {ev.effectiveDate} · {ev.reason}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {activeTab === 'structure' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold">Departments & Sub-Departments</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postJson('/api/admin/organization/departments', 'POST', deptForm, 'Department created.');
                if (ok) setDeptForm({ name: '', code: '', unitType: 'DEPARTMENT', parentDepartmentId: '', headEmployeeId: '' });
              }}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <FormInput label="Name" required value={deptForm.name} onChange={(e) => setDeptForm((f) => ({ ...f, name: e.target.value }))} />
              <FormInput label="Code" required placeholder="ENG, FIN" value={deptForm.code} onChange={(e) => setDeptForm((f) => ({ ...f, code: e.target.value }))} />
              <FormSelect
                label="Parent Department"
                value={deptForm.parentDepartmentId}
                onChange={(e) => setDeptForm((f) => ({ ...f, parentDepartmentId: e.target.value }))}
                options={[{ value: '', label: 'None (Top-Level)' }, ...departments.filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name }))]}
              />
              <FormSelect
                label="Department Head"
                value={deptForm.headEmployeeId}
                onChange={(e) => setDeptForm((f) => ({ ...f, headEmployeeId: e.target.value }))}
                options={[{ value: '', label: 'Unassigned' }, ...activeEmps.map((e) => ({ value: e.id, label: `${e.name} (${e.employeeId})` }))]}
              />
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" loading={submitting}><Plus className="mr-1 h-4 w-4" /> Create Department</Button>
              </div>
            </form>

            <div className="space-y-2">
              {departments.map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{d.name}</span>
                      <span className="text-xs font-mono text-slate-500">{d.code}</span>
                      {!d.isActive && <StatusBadge status="ARCHIVED" />}
                    </div>
                    <p className="text-xs text-slate-500">
                      {d.parentDepartment ? `Parent: ${d.parentDepartment.name} · ` : ''}
                      {d.headEmployee ? `Head: ${d.headEmployee.name} · ` : ''}
                      {d.employeeCount} employees
                    </p>
                  </div>
                  {d.isActive && (
                    <Button size="sm" variant="ghost" onClick={() => archiveItem(`/api/admin/organization/departments?id=${d.id}`, 'Department')}>
                      <Archive className="h-4 w-4 text-slate-500" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold">Teams & Squads</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postJson('/api/admin/organization/teams', 'POST', teamForm, 'Team created.');
                if (ok) setTeamForm({ name: '', code: '', departmentId: '', leadId: '' });
              }}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <FormInput label="Team Name" required value={teamForm.name} onChange={(e) => setTeamForm((f) => ({ ...f, name: e.target.value }))} />
              <FormInput label="Team Code" required placeholder="PLATFORM_CORE" value={teamForm.code} onChange={(e) => setTeamForm((f) => ({ ...f, code: e.target.value }))} />
              <FormSelect
                label="Department"
                required
                value={teamForm.departmentId}
                onChange={(e) => setTeamForm((f) => ({ ...f, departmentId: e.target.value }))}
                options={[{ value: '', label: 'Select department...' }, ...departments.filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name }))]}
              />
              <FormSelect
                label="Team Lead"
                value={teamForm.leadId}
                onChange={(e) => setTeamForm((f) => ({ ...f, leadId: e.target.value }))}
                options={[{ value: '', label: 'Unassigned' }, ...activeEmps.map((e) => ({ value: e.id, label: `${e.name} (${e.employeeId})` }))]}
              />
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" loading={submitting}><Plus className="mr-1 h-4 w-4" /> Create Team</Button>
              </div>
            </form>

            <div className="space-y-2">
              {teams.map((t) => (
                <div key={t.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">
                  <div>
                    <span className="font-medium">{t.name}</span> <span className="text-xs text-slate-500">({t.code})</span>
                    <p className="text-xs text-slate-500">{t.department?.name} · {t.employeeCount} members</p>
                  </div>
                  {t.isActive && (
                    <Button size="sm" variant="ghost" onClick={() => archiveItem(`/api/admin/organization/teams?id=${t.id}`, 'Team')}>
                      <Archive className="h-4 w-4 text-slate-500" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'roles' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold">Designations</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postJson('/api/admin/organization/designations', 'POST', desigForm, 'Designation created.');
                if (ok) setDesigForm({ title: '', code: '', levelOrder: '1' });
              }}
              className="space-y-3"
            >
              <FormInput label="Title" required value={desigForm.title} onChange={(e) => setDesigForm((f) => ({ ...f, title: e.target.value }))} />
              <div className="grid grid-cols-2 gap-2">
                <FormInput label="Code" required value={desigForm.code} onChange={(e) => setDesigForm((f) => ({ ...f, code: e.target.value }))} />
                <FormInput label="Level" type="number" min="1" max="100" value={desigForm.levelOrder} onChange={(e) => setDesigForm((f) => ({ ...f, levelOrder: e.target.value }))} />
              </div>
              <Button type="submit" size="sm" loading={submitting}><Plus className="mr-1 h-4 w-4" /> Add Designation</Button>
            </form>
            <div className="space-y-2">
              {designations.map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
                  <div>
                    <p className="font-semibold text-sm">{d.title}</p>
                    <p className="text-slate-500">{d.code} · L{d.levelOrder} · {d.employeeCount} emp</p>
                  </div>
                  {d.isActive && (
                    <Button size="sm" variant="ghost" onClick={() => archiveItem(`/api/admin/organization/designations?id=${d.id}`, 'Designation')}>
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold">Job Grades</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postJson('/api/admin/organization/grades', 'POST', gradeForm, 'Job grade created.');
                if (ok) setGradeForm({ name: '', code: '', bandLevel: '1' });
              }}
              className="space-y-3"
            >
              <FormInput label="Grade Name" required value={gradeForm.name} onChange={(e) => setGradeForm((f) => ({ ...f, name: e.target.value }))} />
              <div className="grid grid-cols-2 gap-2">
                <FormInput label="Code" required value={gradeForm.code} onChange={(e) => setGradeForm((f) => ({ ...f, code: e.target.value }))} />
                <FormInput label="Band" type="number" min="1" max="50" value={gradeForm.bandLevel} onChange={(e) => setGradeForm((f) => ({ ...f, bandLevel: e.target.value }))} />
              </div>
              <Button type="submit" size="sm" loading={submitting}><Plus className="mr-1 h-4 w-4" /> Add Grade</Button>
            </form>
            <div className="space-y-2">
              {grades.map((g) => (
                <div key={g.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
                  <div>
                    <p className="font-semibold text-sm">{g.name}</p>
                    <p className="text-slate-500">{g.code} · Band {g.bandLevel} · {g.employeeCount} emp</p>
                  </div>
                  {g.isActive && (
                    <Button size="sm" variant="ghost" onClick={() => archiveItem(`/api/admin/organization/grades?id=${g.id}`, 'Job grade')}>
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold">Office Locations</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postJson('/api/admin/organization/locations', 'POST', locForm, 'Location created.');
                if (ok) setLocForm({ name: '', code: '', city: '', state: '', country: 'India' });
              }}
              className="space-y-3"
            >
              <FormInput label="Location Name" required value={locForm.name} onChange={(e) => setLocForm((f) => ({ ...f, name: e.target.value }))} />
              <div className="grid grid-cols-2 gap-2">
                <FormInput label="Code" required value={locForm.code} onChange={(e) => setLocForm((f) => ({ ...f, code: e.target.value }))} />
                <FormInput label="City" required value={locForm.city} onChange={(e) => setLocForm((f) => ({ ...f, city: e.target.value }))} />
              </div>
              <Button type="submit" size="sm" loading={submitting}><Plus className="mr-1 h-4 w-4" /> Add Location</Button>
            </form>
            <div className="space-y-2">
              {locations.map((l) => (
                <div key={l.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
                  <div>
                    <p className="font-semibold text-sm">{l.name}</p>
                    <p className="text-slate-500">{l.city}, {l.country} · {l.employeeCount} emp</p>
                  </div>
                  {l.isActive && (
                    <Button size="sm" variant="ghost" onClick={() => archiveItem(`/api/admin/organization/locations?id=${l.id}`, 'Location')}>
                      <Archive className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'lifecycle' && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold">Employees, Reporting Lines & Lifecycle Actions</h3>
            <div className="w-64">
              <FormInput placeholder="Filter by name, ID, dept..." value={empSearch} onChange={(e) => setEmpSearch(e.target.value)} />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                <tr>
                  <th className="px-3 py-2.5">Employee</th>
                  <th className="px-3 py-2.5">Dept / Designation</th>
                  <th className="px-3 py-2.5">Manager</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredEmployees.map((emp) => (
                  <tr key={emp.id}>
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{emp.name}</div>
                      <div className="text-xs text-slate-500">{emp.employeeId} · {emp.role}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div>{emp.department}</div>
                      <div className="text-slate-500">{emp.designation || '—'}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">{emp.manager?.name || 'Unassigned'}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={emp.employmentStatus || 'ACTIVE'} /></td>
                    <td className="px-3 py-2.5">
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setSelectedEmp(emp);
                            setManagerForm({ managerId: emp.managerId || '', effectiveDate: '', reason: '' });
                            setManagerModalOpen(true);
                          }}
                        >
                          Manager
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setSelectedEmp(emp);
                            setLifecycleForm({
                              eventType: 'TRANSFER',
                              effectiveDate: '',
                              reason: '',
                              departmentId: emp.departmentId || '',
                              teamId: emp.teamId || '',
                              designationId: emp.designationId || '',
                              jobGradeId: emp.jobGradeId || '',
                              officeLocationId: emp.officeLocationId || '',
                              probationEndDateKey: '',
                              exitDateKey: '',
                            });
                            setLifecycleModalOpen(true);
                          }}
                        >
                          Lifecycle
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {activeTab === 'certifications' && (
        <Card className="p-5 space-y-4">
          <h3 className="text-base font-semibold">Employee Certifications Verification</h3>
          {certifications.length === 0 ? (
            <EmptyState icon={Award} title="No certifications submitted" description="Employee certification submissions will appear here." />
          ) : (
            <div className="space-y-2.5">
              {certifications.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">{c.name}</span>
                      <StatusBadge status={c.verificationStatus} />
                    </div>
                    <p className="text-xs text-slate-500">
                      {c.employee?.name} ({c.employee?.employeeId}) · {c.issuingOrg} · Issued {c.issuedDateKey}
                    </p>
                  </div>
                  {c.verificationStatus === 'PENDING' && (
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => handleVerifyCert(c.id, 'VERIFIED')}>
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Verify
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleVerifyCert(c.id, 'REJECTED')}>
                        <XCircle className="mr-1 h-3.5 w-3.5" /> Reject
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {activeTab === 'settings' && settings && (
        <Card className="p-5">
          <form onSubmit={handleSaveSettings} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormInput
              label="Company Name"
              value={settings.companyName || ''}
              onChange={(e) => setSettings((s) => ({ ...s, companyName: e.target.value }))}
            />
            <FormInput
              label="Default Probation Days"
              type="number"
              min="0"
              max="365"
              value={settings.defaultProbationDays ?? 90}
              onChange={(e) => setSettings((s) => ({ ...s, defaultProbationDays: Number(e.target.value) }))}
            />
            <FormInput
              label="Default Notice Days"
              type="number"
              min="0"
              max="180"
              value={settings.defaultNoticeDays ?? 60}
              onChange={(e) => setSettings((s) => ({ ...s, defaultNoticeDays: Number(e.target.value) }))}
            />
            <FormInput
              label="Max Org Chart Depth"
              type="number"
              min="2"
              max="15"
              value={settings.maxOrgChartDepth ?? 6}
              onChange={(e) => setSettings((s) => ({ ...s, maxOrgChartDepth: Number(e.target.value) }))}
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(settings.showPhoneInDirectory)}
                onChange={(e) => setSettings((s) => ({ ...s, showPhoneInDirectory: e.target.checked }))}
              />
              Show work phone in Employee Directory
            </label>
            <div className="md:col-span-2">
              <Button type="submit" loading={submitting}>Save Organization Settings</Button>
            </div>
          </form>
        </Card>
      )}

      <Modal
        open={managerModalOpen}
        onClose={() => setManagerModalOpen(false)}
        title={`Assign Reporting Manager — ${selectedEmp?.name || ''}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedEmp) return;
            const ok = await postJson(
              `/api/admin/organization/employees/${selectedEmp.id}/manager`,
              'PATCH',
              managerForm,
              'Reporting manager updated.'
            );
            if (ok) setManagerModalOpen(false);
          }}
          className="space-y-3"
        >
          <FormSelect
            label="Reporting Manager"
            value={managerForm.managerId}
            onChange={(e) => setManagerForm((f) => ({ ...f, managerId: e.target.value }))}
            options={[
              { value: '', label: 'None (Top-level / Unassigned)' },
              ...activeEmps.filter((e) => e.id !== selectedEmp?.id).map((e) => ({ value: e.id, label: `${e.name} (${e.employeeId})` })),
            ]}
          />
          <FormInput
            label="Effective Date"
            type="date"
            value={managerForm.effectiveDate}
            onChange={(e) => setManagerForm((f) => ({ ...f, effectiveDate: e.target.value }))}
          />
          <FormInput
            label="Reason"
            required
            placeholder="e.g. Team restructuring"
            value={managerForm.reason}
            onChange={(e) => setManagerForm((f) => ({ ...f, reason: e.target.value }))}
          />
          <Button type="submit" loading={submitting}>Save Manager Assignment</Button>
        </form>
      </Modal>

      <Modal
        open={lifecycleModalOpen}
        onClose={() => setLifecycleModalOpen(false)}
        title={`Lifecycle Action — ${selectedEmp?.name || ''}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedEmp) return;
            const ok = await postJson(
              `/api/admin/organization/employees/${selectedEmp.id}/lifecycle`,
              'POST',
              lifecycleForm,
              'Lifecycle event recorded.'
            );
            if (ok) setLifecycleModalOpen(false);
          }}
          className="space-y-3"
        >
          <FormSelect
            label="Action Type"
            value={lifecycleForm.eventType}
            onChange={(e) => setLifecycleForm((f) => ({ ...f, eventType: e.target.value }))}
            options={[
              { value: 'TRANSFER', label: 'Department / Location / Team Transfer' },
              { value: 'PROMOTION', label: 'Promotion (Designation / Grade)' },
              { value: 'PROBATION_START', label: 'Place on Probation' },
              { value: 'CONFIRMATION', label: 'Confirm Employment' },
              { value: 'NOTICE_PERIOD', label: 'Initiate Notice Period' },
              { value: 'EXIT', label: 'Complete Exit / Deactivate' },
              { value: 'REACTIVATE', label: 'Reactivate Employee' },
            ]}
          />
          {lifecycleForm.eventType === 'TRANSFER' && (
            <>
              <FormSelect
                label="Department"
                value={lifecycleForm.departmentId}
                onChange={(e) => setLifecycleForm((f) => ({ ...f, departmentId: e.target.value }))}
                options={[{ value: '', label: 'Keep current' }, ...departments.filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.name }))]}
              />
              <FormSelect
                label="Office Location"
                value={lifecycleForm.officeLocationId}
                onChange={(e) => setLifecycleForm((f) => ({ ...f, officeLocationId: e.target.value }))}
                options={[{ value: '', label: 'Keep current' }, ...locations.filter((l) => l.isActive).map((l) => ({ value: l.id, label: l.name }))]}
              />
            </>
          )}
          {lifecycleForm.eventType === 'PROMOTION' && (
            <>
              <FormSelect
                label="New Designation"
                value={lifecycleForm.designationId}
                onChange={(e) => setLifecycleForm((f) => ({ ...f, designationId: e.target.value }))}
                options={[{ value: '', label: 'Keep current' }, ...designations.filter((d) => d.isActive).map((d) => ({ value: d.id, label: d.title }))]}
              />
              <FormSelect
                label="New Job Grade"
                value={lifecycleForm.jobGradeId}
                onChange={(e) => setLifecycleForm((f) => ({ ...f, jobGradeId: e.target.value }))}
                options={[{ value: '', label: 'Keep current' }, ...grades.filter((g) => g.isActive).map((g) => ({ value: g.id, label: g.name }))]}
              />
            </>
          )}
          <FormInput
            label="Effective Date"
            type="date"
            value={lifecycleForm.effectiveDate}
            onChange={(e) => setLifecycleForm((f) => ({ ...f, effectiveDate: e.target.value }))}
          />
          <FormInput
            label="Reason"
            required
            placeholder="Audit reason..."
            value={lifecycleForm.reason}
            onChange={(e) => setLifecycleForm((f) => ({ ...f, reason: e.target.value }))}
          />
          <Button type="submit" loading={submitting}>Submit Lifecycle Update</Button>
        </form>
      </Modal>
    </div>
  );
}
