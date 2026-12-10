'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Building2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Grid,
  List,
  Mail,
  MapPin,
  Network,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  User,
  Users,
  ZoomIn,
  ZoomOut,
  RotateCcw,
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
  StatusBadge,
  Tabs,
} from '../ui';

const PROFICIENCY_OPTIONS = [
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
  { value: 'EXPERT', label: 'Expert' },
];

const CHART_MODES = [
  { value: 'REPORTING', label: 'Reporting Hierarchy' },
  { value: 'DEPARTMENT', label: 'Department Structure' },
  { value: 'DEPARTMENT_FOCUSED', label: 'Department Focused' },
  { value: 'MANAGER_FOCUSED', label: 'Manager Focused' },
];

function OrgTreeNode({ node, depth = 0, expandedIds, onToggle, onSelectEmployee, mode }) {
  const isDept = node.type === 'DEPARTMENT';
  const hasChildren = (node.children && node.children.length > 0) || (isDept && node.employees?.length > 0);
  const isExpanded = expandedIds.has(node.id);

  return (
    <div className="flex flex-col items-start">
      <div
        className={`group relative flex items-center gap-3 rounded-xl border px-4 py-3 shadow-sm transition-all ${
          node.matchedSearch
            ? 'border-blue-500 bg-blue-50/80 ring-2 ring-blue-200 dark:bg-blue-950/40'
            : isDept
              ? 'border-indigo-200 bg-indigo-50/60 dark:border-indigo-800 dark:bg-indigo-950/30'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900'
        }`}
        style={{ minWidth: '250px', maxWidth: '320px' }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => onToggle(node.id)}
            aria-label={isExpanded ? 'Collapse node' : 'Expand node'}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        ) : (
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-400 dark:bg-slate-800">
            {isDept ? <Building2 className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
          </span>
        )}

        <div className="min-w-0 flex-1">
          {isDept ? (
            <>
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold text-indigo-950 dark:text-indigo-100">{node.name}</p>
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-900 dark:text-indigo-200">
                  {node.code}
                </span>
              </div>
              <p className="truncate text-xs text-slate-600 dark:text-slate-400">
                {node.head ? `Head: ${node.head.name}` : 'No head assigned'} · {node.employees?.length || 0} members
              </p>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onSelectEmployee(node.id)}
              className="w-full text-left"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-blue-600 dark:text-slate-100">
                  {node.name}
                </p>
                <span className="shrink-0 text-[10px] font-mono text-slate-500">{node.employeeId}</span>
              </div>
              <p className="truncate text-xs font-medium text-slate-600 dark:text-slate-300">{node.designation}</p>
              <p className="truncate text-[11px] text-slate-500">
                {node.department}
                {node.directReportCount > 0 ? ` · ${node.directReportCount} direct` : ''}
              </p>
            </button>
          )}
        </div>
      </div>

      {isExpanded && hasChildren && (
        <div className="ml-6 mt-2 border-l-2 border-slate-200 pl-5 space-y-2.5 dark:border-slate-700">
          {isDept &&
            node.employees?.map((emp) => (
              <div
                key={`dept-emp-${emp.id}`}
                onClick={() => onSelectEmployee(emp.id)}
                className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-xs hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900"
              >
                <span className="font-semibold text-slate-900 dark:text-slate-100">{emp.name}</span>{' '}
                <span className="text-slate-500">({emp.employeeId})</span>
                <div className="text-slate-500">{emp.designation}</div>
              </div>
            ))}
          {node.children?.map((child) => (
            <OrgTreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              expandedIds={expandedIds}
              onToggle={onToggle}
              onSelectEmployee={onSelectEmployee}
              mode={mode}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function flattenOrgNodes(roots, list = [], depth = 0) {
  for (const r of roots || []) {
    if (r.type !== 'DEPARTMENT') {
      list.push({ ...r, depth });
    }
    if (r.employees) {
      for (const e of r.employees) list.push({ ...e, depth: depth + 1, departmentName: r.name });
    }
    if (r.children) {
      flattenOrgNodes(r.children, list, depth + 1);
    }
  }
  return list;
}

export default function EmployeeOrganizationClient({ user, initialTab = 'directory' }) {
  const [activeTab, setActiveTab] = useState(initialTab);

  // Directory State
  const [dirLoading, setDirLoading] = useState(true);
  const [dirError, setDirError] = useState('');
  const [directory, setDirectory] = useState({ items: [], pagination: { page: 1, totalPages: 1, total: 0 } });
  const [filtersMeta, setFiltersMeta] = useState({
    departments: [],
    teams: [],
    designations: [],
    grades: [],
    locations: [],
  });
  const [viewMode, setViewMode] = useState('cards');
  const [searchQ, setSearchQ] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [designationId, setDesignationId] = useState('');
  const [officeLocationId, setOfficeLocationId] = useState('');
  const [employmentType, setEmploymentType] = useState('');
  const [sortBy, setSortBy] = useState('name');
  const [page, setPage] = useState(1);

  // Profile Modal State
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState(null);

  // Org Chart State
  const [chartLoading, setChartLoading] = useState(false);
  const [chartData, setChartData] = useState(null);
  const [chartMode, setChartMode] = useState('REPORTING');
  const [chartDeptId, setChartDeptId] = useState('');
  const [chartManagerId, setChartManagerId] = useState('');
  const [chartSearch, setChartSearch] = useState('');
  const [chartZoom, setChartZoom] = useState(1);
  const [chartViewType, setChartViewType] = useState('tree');
  const [expandedIds, setExpandedIds] = useState(new Set());

  // Skills & Certifications State
  const [skillsLoading, setSkillsLoading] = useState(false);
  const [skills, setSkills] = useState([]);
  const [certifications, setCertifications] = useState([]);
  const [skillForm, setSkillForm] = useState({
    name: '',
    category: 'Technical',
    proficiency: 'INTERMEDIATE',
    yearsExperience: '',
  });
  const [certForm, setCertForm] = useState({
    name: '',
    issuingOrg: '',
    credentialId: '',
    issuedDateKey: '',
    expiryDateKey: '',
  });
  const [savingSkill, setSavingSkill] = useState(false);
  const [savingCert, setSavingCert] = useState(false);

  const loadDirectory = useCallback(async () => {
    setDirLoading(true);
    setDirError('');
    try {
      const params = new URLSearchParams({
        includeFilters: 'true',
        page: String(page),
        pageSize: '18',
        sortBy,
        ...(searchQ.trim() ? { q: searchQ.trim() } : {}),
        ...(departmentId ? { departmentId } : {}),
        ...(designationId ? { designationId } : {}),
        ...(officeLocationId ? { officeLocationId } : {}),
        ...(employmentType ? { employmentType } : {}),
      });
      const res = await fetch(`/api/organization/directory?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load directory.');
      setDirectory({ items: data.items || [], pagination: data.pagination || { page: 1, totalPages: 1, total: 0 } });
      if (data.filters) setFiltersMeta(data.filters);
    } catch (err) {
      setDirError(err.message);
    } finally {
      setDirLoading(false);
    }
  }, [page, sortBy, searchQ, departmentId, designationId, officeLocationId, employmentType]);

  const loadOrgChart = useCallback(async () => {
    setChartLoading(true);
    try {
      const params = new URLSearchParams({
        mode: chartMode,
        ...(chartDeptId ? { focusDepartmentId: chartDeptId } : {}),
        ...(chartManagerId ? { focusManagerId: chartManagerId } : {}),
        ...(chartSearch.trim() ? { search: chartSearch.trim() } : {}),
      });
      const res = await fetch(`/api/organization/org-chart?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load org chart.');
      setChartData(data);
      const initialExpanded = new Set();
      for (const r of data.roots || []) {
        initialExpanded.add(r.id);
        for (const c of r.children || []) {
          initialExpanded.add(c.id);
        }
      }
      setExpandedIds(initialExpanded);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setChartLoading(false);
    }
  }, [chartMode, chartDeptId, chartManagerId, chartSearch]);

  const loadSkills = useCallback(async () => {
    setSkillsLoading(true);
    try {
      const res = await fetch('/api/organization/skills');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load skills.');
      setSkills(data.skills || []);
      setCertifications(data.certifications || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSkillsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (activeTab === 'org-chart') loadOrgChart();
    if (activeTab === 'skills') loadSkills();
  }, [activeTab, loadOrgChart, loadSkills]);

  const openProfile = async (employeeId) => {
    setProfileOpen(true);
    setProfileLoading(true);
    setSelectedProfile(null);
    try {
      const res = await fetch(`/api/organization/profile/${employeeId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load profile.');
      setSelectedProfile(data.profile);
    } catch (err) {
      toast.error(err.message);
      setProfileOpen(false);
    } finally {
      setProfileLoading(false);
    }
  };

  const toggleNode = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => {
    if (!chartData?.roots) return;
    const all = new Set();
    const walk = (nodes) => {
      for (const n of nodes) {
        all.add(n.id);
        if (n.children) walk(n.children);
      }
    };
    walk(chartData.roots);
    setExpandedIds(all);
  };

  const handleSaveSkill = async (e) => {
    e.preventDefault();
    setSavingSkill(true);
    try {
      const res = await fetch('/api/organization/skills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(skillForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save skill.');
      toast.success('Skill saved.');
      setSkillForm({ name: '', category: 'Technical', proficiency: 'INTERMEDIATE', yearsExperience: '' });
      loadSkills();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingSkill(false);
    }
  };

  const handleDeleteSkill = async (id) => {
    try {
      const res = await fetch(`/api/organization/skills?id=${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete skill.');
      toast.success('Skill removed.');
      loadSkills();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleAddCert = async (e) => {
    e.preventDefault();
    setSavingCert(true);
    try {
      const res = await fetch('/api/organization/certifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(certForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add certification.');
      toast.success('Certification submitted for HR verification.');
      setCertForm({ name: '', issuingOrg: '', credentialId: '', issuedDateKey: '', expiryDateKey: '' });
      loadSkills();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingCert(false);
    }
  };

  const handleDeleteCert = async (id) => {
    try {
      const res = await fetch(`/api/organization/certifications?id=${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete certification.');
      toast.success('Certification removed.');
      loadSkills();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const tabs = [
    { id: 'directory', label: 'Employee Directory', icon: Users },
    { id: 'org-chart', label: 'Org Chart', icon: Network },
    { id: 'skills', label: 'My Skills & Certifications', icon: Award },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Organization & Directory"
        subtitle={`Browse colleagues, explore reporting structures, and manage your skills (${user?.department || 'Organization'})`}
        actions={
          <Button variant="secondary" size="sm" onClick={() => (activeTab === 'org-chart' ? loadOrgChart() : loadDirectory())}>
            <RefreshCw className="mr-1.5 h-4 w-4" />
            Refresh
          </Button>
        }
      />

      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {activeTab === 'directory' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
              <div className="md:col-span-2">
                <FormInput
                  label="Search"
                  placeholder="Name, ID, email, role..."
                  value={searchQ}
                  onChange={(e) => {
                    setSearchQ(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <FormSelect
                label="Department"
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All Departments' },
                  ...filtersMeta.departments.map((d) => ({ value: d.id, label: d.name })),
                ]}
              />
              <FormSelect
                label="Designation"
                value={designationId}
                onChange={(e) => {
                  setDesignationId(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All Designations' },
                  ...filtersMeta.designations.map((d) => ({ value: d.id, label: d.title })),
                ]}
              />
              <FormSelect
                label="Location"
                value={officeLocationId}
                onChange={(e) => {
                  setOfficeLocationId(e.target.value);
                  setPage(1);
                }}
                options={[
                  { value: '', label: 'All Locations' },
                  ...filtersMeta.locations.map((l) => ({ value: l.id, label: l.name })),
                ]}
              />
              <FormSelect
                label="Sort By"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                options={[
                  { value: 'name', label: 'Name (A-Z)' },
                  { value: 'employeeId', label: 'Employee ID' },
                  { value: 'department', label: 'Department' },
                  { value: 'joiningDate', label: 'Joining Date' },
                ]}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{directory.pagination?.total || 0} colleagues found</span>
                {employmentType && (
                  <button
                    type="button"
                    onClick={() => setEmploymentType('')}
                    className="rounded bg-slate-100 px-2 py-0.5 text-slate-700"
                  >
                    Type: {employmentType} ×
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={viewMode === 'cards' ? 'primary' : 'secondary'}
                  onClick={() => setViewMode('cards')}
                >
                  <Grid className="mr-1 h-3.5 w-3.5" /> Cards
                </Button>
                <Button
                  size="sm"
                  variant={viewMode === 'table' ? 'primary' : 'secondary'}
                  onClick={() => setViewMode('table')}
                >
                  <List className="mr-1 h-3.5 w-3.5" /> Table
                </Button>
              </div>
            </div>
          </Card>

          {dirLoading ? (
            <LoadingSkeleton rows={6} />
          ) : dirError ? (
            <ErrorState message={dirError} onRetry={loadDirectory} />
          ) : directory.items.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No matching employees"
              description="Try adjusting your search or filter criteria."
            />
          ) : viewMode === 'cards' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {directory.items.map((emp) => (
                <Card
                  key={emp.id}
                  className="cursor-pointer p-4 transition-all hover:border-blue-400 hover:shadow-md"
                  onClick={() => openProfile(emp.id)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">
                        {emp.name}
                      </h3>
                      <p className="truncate text-xs font-medium text-blue-600 dark:text-blue-400">
                        {emp.designation || 'Team Member'}
                      </p>
                    </div>
                    <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {emp.employeeId}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex items-center gap-1.5 truncate">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">
                        {emp.department}
                        {emp.teamName ? ` · ${emp.teamName}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 truncate">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{emp.email}</span>
                    </div>
                    {emp.workLocation && (
                      <div className="flex items-center gap-1.5 truncate">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{emp.workLocation}</span>
                      </div>
                    )}
                    {emp.manager && (
                      <div className="flex items-center gap-1.5 truncate">
                        <GitBranch className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">Reports to: {emp.manager.name}</span>
                      </div>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Designation</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3">Manager</th>
                    <th className="px-4 py-3">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {directory.items.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/50">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{emp.name}</div>
                        <div className="text-xs text-slate-500">{emp.employeeId} · {emp.email}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{emp.department}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{emp.designation || '—'}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{emp.workLocation || '—'}</td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{emp.manager?.name || '—'}</td>
                      <td className="px-4 py-3">
                        <Button size="sm" variant="secondary" onClick={() => openProfile(emp.id)}>
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}

          {directory.pagination?.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500">
                Page {directory.pagination.page} of {directory.pagination.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={page >= directory.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'org-chart' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <FormSelect
                label="Chart Mode"
                value={chartMode}
                onChange={(e) => setChartMode(e.target.value)}
                options={CHART_MODES}
              />
              {chartMode === 'DEPARTMENT_FOCUSED' && (
                <FormSelect
                  label="Focus Department"
                  value={chartDeptId}
                  onChange={(e) => setChartDeptId(e.target.value)}
                  options={[
                    { value: '', label: 'Select department...' },
                    ...filtersMeta.departments.map((d) => ({ value: d.id, label: d.name })),
                  ]}
                />
              )}
              {chartMode === 'MANAGER_FOCUSED' && (
                <FormSelect
                  label="Focus Manager"
                  value={chartManagerId}
                  onChange={(e) => setChartManagerId(e.target.value)}
                  options={[
                    { value: '', label: 'Select manager...' },
                    ...directory.items.map((e) => ({ value: e.id, label: `${e.name} (${e.employeeId})` })),
                  ]}
                />
              )}
              <FormInput
                label="Highlight Person / Role"
                placeholder="Search in chart..."
                value={chartSearch}
                onChange={(e) => setChartSearch(e.target.value)}
              />
              <div className="flex items-end gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => setChartZoom((z) => Math.min(1.4, z + 0.1))}>
                  <ZoomIn className="h-4 w-4" />
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setChartZoom((z) => Math.max(0.6, z - 0.1))}>
                  <ZoomOut className="h-4 w-4" />
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setChartZoom(1)}>
                  <RotateCcw className="h-4 w-4" />
                </Button>
                <Button size="sm" variant="secondary" onClick={expandAll}>
                  Expand All
                </Button>
                <Button
                  size="sm"
                  variant={chartViewType === 'table' ? 'primary' : 'secondary'}
                  onClick={() => setChartViewType((v) => (v === 'tree' ? 'table' : 'tree'))}
                >
                  {chartViewType === 'tree' ? 'Table View' : 'Tree View'}
                </Button>
              </div>
            </div>
          </Card>

          {chartLoading ? (
            <LoadingSkeleton rows={6} />
          ) : !chartData || chartData.roots?.length === 0 ? (
            <EmptyState
              icon={Network}
              title="No hierarchy data available"
              description="Assign reporting managers or departments to visualize the organization tree."
            />
          ) : chartViewType === 'table' ? (
            <Card className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Level</th>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Designation</th>
                    <th className="px-4 py-3">Department</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {flattenOrgNodes(chartData.roots).map((n) => (
                    <tr key={`flat-${n.id}-${n.depth}`} className="hover:bg-slate-50">
                      <td className="px-4 py-2 text-xs text-slate-500">L{n.depth + 1}</td>
                      <td className="px-4 py-2">
                        <button
                          type="button"
                          onClick={() => openProfile(n.id)}
                          className="font-medium text-blue-600 hover:underline"
                          style={{ paddingLeft: `${n.depth * 16}px` }}
                        >
                          {n.name} ({n.employeeId})
                        </button>
                      </td>
                      <td className="px-4 py-2 text-slate-600">{n.designation}</td>
                      <td className="px-4 py-2 text-slate-600">{n.departmentName || n.department}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ) : (
            <Card className="overflow-auto p-6">
              {chartData.cycleDetected && (
                <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Notice: A cycle was detected and safely broken while rendering this hierarchy.
                </div>
              )}
              <div
                className="space-y-4 transition-transform origin-top-left"
                style={{ transform: `scale(${chartZoom})` }}
              >
                {chartData.roots.map((root) => (
                  <OrgTreeNode
                    key={root.id}
                    node={root}
                    expandedIds={expandedIds}
                    onToggle={toggleNode}
                    onSelectEmployee={openProfile}
                    mode={chartMode}
                  />
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {activeTab === 'skills' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">My Skills</h3>
            <form onSubmit={handleSaveSkill} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormInput
                label="Skill Name"
                required
                placeholder="e.g. React, Financial Modeling"
                value={skillForm.name}
                onChange={(e) => setSkillForm((s) => ({ ...s, name: e.target.value }))}
              />
              <FormInput
                label="Category"
                placeholder="Technical, Leadership, Domain"
                value={skillForm.category}
                onChange={(e) => setSkillForm((s) => ({ ...s, category: e.target.value }))}
              />
              <FormSelect
                label="Proficiency"
                value={skillForm.proficiency}
                onChange={(e) => setSkillForm((s) => ({ ...s, proficiency: e.target.value }))}
                options={PROFICIENCY_OPTIONS}
              />
              <FormInput
                label="Years of Experience"
                type="number"
                step="0.5"
                min="0"
                max="50"
                value={skillForm.yearsExperience}
                onChange={(e) => setSkillForm((s) => ({ ...s, yearsExperience: e.target.value }))}
              />
              <div className="sm:col-span-2">
                <Button type="submit" loading={savingSkill} size="sm">
                  <Plus className="mr-1.5 h-4 w-4" /> Save Skill
                </Button>
              </div>
            </form>

            {skillsLoading ? (
              <LoadingSkeleton rows={3} />
            ) : skills.length === 0 ? (
              <EmptyState icon={Award} title="No skills added yet" description="Add your key skills above." />
            ) : (
              <div className="space-y-2">
                {skills.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{s.name}</p>
                      <p className="text-xs text-slate-500">
                        {s.category} · {s.proficiency}
                        {s.yearsExperience !== null ? ` · ${s.yearsExperience} yrs` : ''}
                      </p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => handleDeleteSkill(s.id)}>
                      <Trash2 className="h-4 w-4 text-rose-500" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">My Certifications</h3>
            <form onSubmit={handleAddCert} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormInput
                label="Certification Name"
                required
                placeholder="e.g. AWS Solutions Architect"
                value={certForm.name}
                onChange={(e) => setCertForm((c) => ({ ...c, name: e.target.value }))}
              />
              <FormInput
                label="Issuing Organization"
                required
                placeholder="e.g. Amazon Web Services"
                value={certForm.issuingOrg}
                onChange={(e) => setCertForm((c) => ({ ...c, issuingOrg: e.target.value }))}
              />
              <FormInput
                label="Credential ID (Optional)"
                value={certForm.credentialId}
                onChange={(e) => setCertForm((c) => ({ ...c, credentialId: e.target.value }))}
              />
              <FormInput
                label="Issued Date"
                type="date"
                required
                value={certForm.issuedDateKey}
                onChange={(e) => setCertForm((c) => ({ ...c, issuedDateKey: e.target.value }))}
              />
              <FormInput
                label="Expiry Date (Optional)"
                type="date"
                value={certForm.expiryDateKey}
                onChange={(e) => setCertForm((c) => ({ ...c, expiryDateKey: e.target.value }))}
              />
              <div className="flex items-end">
                <Button type="submit" loading={savingCert} size="sm">
                  <Plus className="mr-1.5 h-4 w-4" /> Submit Certification
                </Button>
              </div>
            </form>

            {skillsLoading ? (
              <LoadingSkeleton rows={3} />
            ) : certifications.length === 0 ? (
              <EmptyState icon={Award} title="No certifications added" description="Submit a certification for HR verification." />
            ) : (
              <div className="space-y-2">
                {certifications.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{c.name}</p>
                        <StatusBadge status={c.verificationStatus} />
                      </div>
                      <p className="text-xs text-slate-500">
                        {c.issuingOrg} · Issued {c.issuedDateKey}
                        {c.expiryDateKey ? ` · Expires ${c.expiryDateKey}` : ''}
                      </p>
                      {c.rejectionReason && (
                        <p className="text-xs text-rose-600">Reason: {c.rejectionReason}</p>
                      )}
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => handleDeleteCert(c.id)}>
                      <Trash2 className="h-4 w-4 text-rose-500" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title={selectedProfile ? `${selectedProfile.name} (${selectedProfile.employeeId})` : 'Employee Profile'}
      >
        {profileLoading ? (
          <LoadingSkeleton rows={4} />
        ) : selectedProfile ? (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
              <div>
                <p className="text-xs text-slate-500">Designation</p>
                <p className="font-medium">{selectedProfile.designation || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Department</p>
                <p className="font-medium">{selectedProfile.department}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Work Email</p>
                <p className="font-medium break-all">{selectedProfile.email}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Office Location</p>
                <p className="font-medium">{selectedProfile.workLocation || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Reporting Manager</p>
                <p className="font-medium">{selectedProfile.manager?.name || 'None assigned'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Employment Type</p>
                <p className="font-medium">{selectedProfile.employmentType}</p>
              </div>
            </div>

            {selectedProfile.skills?.length > 0 && (
              <div>
                <h4 className="mb-1.5 text-xs font-semibold uppercase text-slate-500">Skills</h4>
                <div className="flex flex-wrap gap-1.5">
                  {selectedProfile.skills.map((s) => (
                    <span
                      key={s.id}
                      className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-200"
                    >
                      {s.name} · {s.proficiency}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {selectedProfile.directReports?.length > 0 && (
              <div>
                <h4 className="mb-1.5 text-xs font-semibold uppercase text-slate-500">
                  Direct Reports ({selectedProfile.directReports.length})
                </h4>
                <div className="space-y-1">
                  {selectedProfile.directReports.map((dr) => (
                    <div key={dr.id} className="text-xs text-slate-700 dark:text-slate-300">
                      • {dr.name} ({dr.employeeId}) — {dr.designation || dr.department}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
