'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Download,
  Headphones,
  Laptop,
  Layers,
  Plus,
  RefreshCw,
  Send,
  Settings,
  ShieldAlert,
  Ticket,
  Users,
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

export default function AdminServiceDeskClient({ userRole, initialDepartment = '' }) {
  const [activeTab, setActiveTab] = useState(initialDepartment ? 'queues' : 'overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [overview, setOverview] = useState(null);
  const [selectedDept, setSelectedDept] = useState(initialDepartment || '');
  const [queueFilter, setQueueFilter] = useState('');
  const [queueSearch, setQueueSearch] = useState('');
  const [queueItems, setQueueItems] = useState([]);

  const [categories, setCategories] = useState([]);
  const [catalogueItems, setCatalogueItems] = useState([]);
  const [slaPolicies, setSlaPolicies] = useState([]);
  const [agents, setAgents] = useState([]);
  const [kbArticles, setKbArticles] = useState([]);
  const [itAssets, setItAssets] = useState([]);
  const [settings, setSettings] = useState(null);

  // Detail modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [agentReply, setAgentReply] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [assignToId, setAssignToId] = useState('');
  const [nextStatus, setNextStatus] = useState('IN_PROGRESS');
  const [statusReason, setStatusReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Config forms
  const [catForm, setCatForm] = useState({ department: 'IT', name: '', code: '', defaultPriority: 'MEDIUM', isConfidential: false, isSecurityIncident: false });
  const [svcForm, setSvcForm] = useState({ department: 'IT', name: '', code: '', categoryId: '', defaultPriority: 'MEDIUM', requiresApproval: false, attachmentRequired: false });
  const [slaForm, setSlaForm] = useState({ department: 'IT', name: '', code: '', priority: 'MEDIUM', firstResponseMinutes: '240', resolutionMinutes: '1440' });
  const [kbForm, setKbForm] = useState({ department: 'IT', title: '', categoryName: 'General', content: '', visibility: 'PUBLIC_EMPLOYEE', status: 'PUBLISHED' });
  const [assetForm, setAssetForm] = useState({ assetTag: '', assetType: 'Laptop', brand: '', model: '', serialNumber: '', locationName: '' });

  const canManageIT = ['IT_ADMIN', 'SUPER_ADMIN'].includes(userRole);
  const isSuperAdmin = userRole === 'SUPER_ADMIN';

  const loadOverviewAndConfig = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const ovRes = await fetch('/api/admin/service-desk/overview');
      const ov = await ovRes.json();
      if (!ovRes.ok) throw new Error(ov.error || 'Failed to load Service Desk overview.');
      setOverview(ov);

      const defaultDept = initialDepartment || selectedDept || ov.authorizedDepartments?.[0] || 'HR';
      if (!selectedDept) setSelectedDept(defaultDept);

      const [cRes, sRes, slaRes, agRes, kbRes, setRes] = await Promise.all([
        fetch('/api/admin/service-desk/categories'),
        fetch('/api/admin/service-desk/catalogue'),
        fetch('/api/admin/service-desk/sla'),
        fetch('/api/admin/service-desk/agents'),
        fetch('/api/admin/service-desk/knowledge-base'),
        fetch('/api/admin/service-desk/settings'),
      ]);

      const [c, s, sla, ag, kb, st] = await Promise.all([
        cRes.json(),
        sRes.json(),
        slaRes.json(),
        agRes.json(),
        kbRes.json(),
        setRes.json(),
      ]);

      setCategories(c.categories || []);
      setCatalogueItems(s.items || []);
      setSlaPolicies(sla.policies || []);
      setAgents(ag.agents || []);
      setKbArticles(kb.articles || []);
      setSettings(st.settings || null);

      if (canManageIT) {
        const assetRes = await fetch('/api/admin/service-desk/it-assets');
        if (assetRes.ok) {
          const assetData = await assetRes.json();
          setItAssets(assetData.assets || []);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [initialDepartment, selectedDept, canManageIT]);

  const loadQueue = useCallback(async () => {
    if (!selectedDept) return;
    try {
      const params = new URLSearchParams({
        department: selectedDept,
        ...(queueFilter ? { queue: queueFilter } : {}),
        ...(queueSearch.trim() ? { q: queueSearch.trim() } : {}),
      });
      const res = await fetch(`/api/admin/service-desk/queues?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load queue.');
      setQueueItems(data.items || []);
    } catch (err) {
      toast.error(err.message);
    }
  }, [selectedDept, queueFilter, queueSearch]);

  useEffect(() => {
    loadOverviewAndConfig();
  }, [loadOverviewAndConfig]);

  useEffect(() => {
    if (activeTab === 'queues' && selectedDept) {
      loadQueue();
    }
  }, [activeTab, selectedDept, loadQueue]);

  const openTicketModal = async (id) => {
    setDetailOpen(true);
    try {
      const res = await fetch(`/api/service-desk/tickets/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load ticket.');
      setSelectedTicket(data.ticket);
      setAssignToId(data.ticket.assignedToId || '');
      setNextStatus(data.ticket.status);
      setStatusReason('');
    } catch (err) {
      toast.error(err.message);
      setDetailOpen(false);
    }
  };

  const postAction = async (url, method, body, msg) => {
    setSubmitting(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Operation failed.');
      toast.success(msg);
      await loadOverviewAndConfig();
      if (selectedDept) await loadQueue();
      return data;
    } catch (err) {
      toast.error(err.message);
      return null;
    } finally {
      setSubmitting(false);
    }
  };

  const tabs = [
    { id: 'overview', label: 'Overview & Analytics', icon: Headphones },
    { id: 'queues', label: 'Department Queues', icon: Ticket },
    ...(canManageIT ? [{ id: 'assets', label: 'IT Asset Management', icon: Laptop }] : []),
    { id: 'catalogue', label: 'Catalogue & Categories', icon: Layers },
    { id: 'sla', label: 'SLA, Agents & KB', icon: BookOpen },
    ...(isSuperAdmin ? [{ id: 'settings', label: 'Settings', icon: Settings }] : []),
  ];

  if (loading && !overview) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={loadOverviewAndConfig} />;

  const authorizedDepts = overview?.authorizedDepartments || [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service Desk Operations"
        subtitle={`Manage department queues (${authorizedDepts.join(', ')}), SLAs, escalations, knowledge base, and IT assets`}
        actions={
          <div className="flex gap-2">
            <a
              href={`/api/admin/service-desk/reports/export${selectedDept ? `?department=${selectedDept}` : ''}`}
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </a>
            {isSuperAdmin && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => postAction('/api/admin/service-desk/scheduler', 'POST', {}, 'SLA & auto-close check completed.')}
              >
                <AlertTriangle className="mr-1.5 h-3.5 w-3.5" /> Run SLA Check
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={loadOverviewAndConfig}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh
            </Button>
          </div>
        }
      />

      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {activeTab === 'overview' && overview && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Total Tickets" value={overview.metrics.total} icon={Ticket} />
            <StatCard title="Unassigned Queue" value={overview.metrics.unassigned} icon={Users} />
            <StatCard title="Overdue / SLA Breached" value={overview.metrics.slaBreachCount} icon={ShieldAlert} />
            <StatCard
              title="Avg Satisfaction"
              value={overview.metrics.avgSatisfaction !== null ? `${overview.metrics.avgSatisfaction} / 5` : 'N/A'}
              icon={Headphones}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="mb-3 text-sm font-semibold">Tickets by Department</h3>
              <div className="space-y-2 text-sm">
                {Object.entries(overview.byDepartment).map(([dept, count]) => (
                  <div key={dept} className="flex items-center justify-between">
                    <span>{dept}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold dark:bg-slate-800">{count}</span>
                  </div>
                ))}
              </div>
            </Card>
            <Card className="p-5">
              <h3 className="mb-3 text-sm font-semibold">Tickets by Priority</h3>
              <div className="space-y-2 text-sm">
                {Object.entries(overview.byPriority).map(([prio, count]) => (
                  <div key={prio} className="flex items-center justify-between">
                    <span>{prio}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold dark:bg-slate-800">{count}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {activeTab === 'queues' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <FormSelect
                label="Department Queue"
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                options={authorizedDepts.map((d) => ({ value: d, label: `${d} Helpdesk` }))}
              />
              <FormSelect
                label="Queue Filter"
                value={queueFilter}
                onChange={(e) => setQueueFilter(e.target.value)}
                options={[
                  { value: '', label: 'All Tickets' },
                  { value: 'unassigned', label: 'Unassigned' },
                  { value: 'mine', label: 'Assigned to Me' },
                  { value: 'escalated', label: 'Escalated' },
                  { value: 'overdue', label: 'SLA Overdue' },
                ]}
              />
              <FormInput
                label="Search"
                placeholder="Ticket # or subject..."
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
              />
              <div className="flex items-end">
                <Button size="sm" variant="secondary" onClick={loadQueue}>Refresh Queue</Button>
              </div>
            </div>
          </Card>

          {queueItems.length === 0 ? (
            <EmptyState icon={Ticket} title="Queue is empty" description="No tickets match the selected queue filter." />
          ) : (
            <div className="space-y-2.5">
              {queueItems.map((t) => (
                <Card
                  key={t.id}
                  onClick={() => openTicketModal(t.id)}
                  className="cursor-pointer p-4 hover:border-blue-400"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-600">{t.ticketNumber}</span>
                        <span className="font-semibold">{t.subject}</span>
                        {t.isConfidential && <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">CONFIDENTIAL</span>}
                        {t.isSecurityIncident && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">SECURITY</span>}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Requester: {t.requester?.name} ({t.requester?.employeeId}) · Priority: {t.priority} · Agent: {t.assignedTo?.name || 'Unassigned'}
                      </p>
                    </div>
                    <StatusBadge status={t.status} />
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'assets' && canManageIT && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold">Register IT Asset</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postAction('/api/admin/service-desk/it-assets', 'POST', assetForm, 'IT asset registered.');
                if (ok) setAssetForm({ assetTag: '', assetType: 'Laptop', brand: '', model: '', serialNumber: '', locationName: '' });
              }}
              className="space-y-3"
            >
              <FormInput label="Asset Tag" required placeholder="IT-LAP-001" value={assetForm.assetTag} onChange={(e) => setAssetForm((f) => ({ ...f, assetTag: e.target.value }))} />
              <FormInput label="Asset Type" required value={assetForm.assetType} onChange={(e) => setAssetForm((f) => ({ ...f, assetType: e.target.value }))} />
              <FormInput label="Brand" required value={assetForm.brand} onChange={(e) => setAssetForm((f) => ({ ...f, brand: e.target.value }))} />
              <FormInput label="Model" required value={assetForm.model} onChange={(e) => setAssetForm((f) => ({ ...f, model: e.target.value }))} />
              <FormInput label="Location" value={assetForm.locationName} onChange={(e) => setAssetForm((f) => ({ ...f, locationName: e.target.value }))} />
              <Button type="submit" size="sm" loading={submitting}><Plus className="mr-1 h-4 w-4" /> Register Asset</Button>
            </form>
          </Card>

          <Card className="lg:col-span-2 p-5 space-y-3">
            <h3 className="text-base font-semibold">IT Asset Inventory ({itAssets.length})</h3>
            {itAssets.length === 0 ? (
              <EmptyState icon={Laptop} title="No IT assets registered" description="Register laptops, monitors, or peripherals on the left." />
            ) : (
              <div className="space-y-2">
                {itAssets.map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold">{a.assetTag}</span>
                        <span className="font-medium">{a.brand} {a.model}</span>
                        <StatusBadge status={a.status} />
                      </div>
                      <p className="text-xs text-slate-500">
                        {a.assetType} · Assigned: {a.assignedTo ? `${a.assignedTo.name} (${a.assignedTo.employeeId})` : 'Unassigned'}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {a.status === 'ASSIGNED' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => postAction('/api/admin/service-desk/it-assets', 'PATCH', { assetId: a.id, action: 'RETURN' }, 'Asset returned.')}
                        >
                          Return
                        </Button>
                      )}
                      {a.status === 'AVAILABLE' && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => postAction('/api/admin/service-desk/it-assets', 'PATCH', { assetId: a.id, action: 'STATUS', status: 'UNDER_REPAIR' }, 'Marked under repair.')}
                        >
                          Repair
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'catalogue' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold">Create Category</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postAction('/api/admin/service-desk/categories', 'POST', catForm, 'Category created.');
                if (ok) setCatForm({ department: authorizedDepts[0] || 'IT', name: '', code: '', defaultPriority: 'MEDIUM', isConfidential: false, isSecurityIncident: false });
              }}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <FormSelect
                label="Department"
                value={catForm.department}
                onChange={(e) => setCatForm((f) => ({ ...f, department: e.target.value }))}
                options={authorizedDepts.map((d) => ({ value: d, label: d }))}
              />
              <FormInput label="Name" required value={catForm.name} onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))} />
              <FormInput label="Code" required value={catForm.code} onChange={(e) => setCatForm((f) => ({ ...f, code: e.target.value }))} />
              <FormSelect
                label="Default Priority"
                value={catForm.defaultPriority}
                onChange={(e) => setCatForm((f) => ({ ...f, defaultPriority: e.target.value }))}
                options={['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => ({ value: p, label: p }))}
              />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={catForm.isConfidential} onChange={(e) => setCatForm((f) => ({ ...f, isConfidential: e.target.checked }))} />
                Confidential Case
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={catForm.isSecurityIncident} onChange={(e) => setCatForm((f) => ({ ...f, isSecurityIncident: e.target.checked }))} />
                Security Incident
              </label>
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" loading={submitting}>Add Category</Button>
              </div>
            </form>
            <div className="space-y-1.5 text-xs">
              {categories.map((c) => (
                <div key={c.id} className="flex justify-between rounded border border-slate-200 px-3 py-1.5 dark:border-slate-700">
                  <span><strong>[{c.department}]</strong> {c.name} ({c.code})</span>
                  <span>{c.defaultPriority}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold">Create Service Catalogue Item</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postAction('/api/admin/service-desk/catalogue', 'POST', svcForm, 'Catalogue item created.');
                if (ok) setSvcForm({ department: authorizedDepts[0] || 'IT', name: '', code: '', categoryId: '', defaultPriority: 'MEDIUM', requiresApproval: false, attachmentRequired: false });
              }}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <FormSelect
                label="Department"
                value={svcForm.department}
                onChange={(e) => setSvcForm((f) => ({ ...f, department: e.target.value }))}
                options={authorizedDepts.map((d) => ({ value: d, label: d }))}
              />
              <FormInput label="Service Name" required value={svcForm.name} onChange={(e) => setSvcForm((f) => ({ ...f, name: e.target.value }))} />
              <FormInput label="Code" required value={svcForm.code} onChange={(e) => setSvcForm((f) => ({ ...f, code: e.target.value }))} />
              <FormSelect
                label="Category"
                value={svcForm.categoryId}
                onChange={(e) => setSvcForm((f) => ({ ...f, categoryId: e.target.value }))}
                options={[{ value: '', label: 'None' }, ...categories.filter((c) => c.department === svcForm.department).map((c) => ({ value: c.id, label: c.name }))]}
              />
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={svcForm.requiresApproval} onChange={(e) => setSvcForm((f) => ({ ...f, requiresApproval: e.target.checked }))} />
                Requires Manager Approval
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={svcForm.attachmentRequired} onChange={(e) => setSvcForm((f) => ({ ...f, attachmentRequired: e.target.checked }))} />
                Attachment Required
              </label>
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" loading={submitting}>Add Catalogue Item</Button>
              </div>
            </form>
            <div className="space-y-1.5 text-xs">
              {catalogueItems.map((i) => (
                <div key={i.id} className="flex justify-between rounded border border-slate-200 px-3 py-1.5 dark:border-slate-700">
                  <span><strong>[{i.department}]</strong> {i.name}</span>
                  <span>{i.requiresApproval ? 'Approval Req' : 'Direct'}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'sla' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold">SLA Policies</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postAction('/api/admin/service-desk/sla', 'POST', slaForm, 'SLA policy created.');
                if (ok) setSlaForm({ department: authorizedDepts[0] || 'IT', name: '', code: '', priority: 'MEDIUM', firstResponseMinutes: '240', resolutionMinutes: '1440' });
              }}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <FormSelect label="Department" value={slaForm.department} onChange={(e) => setSlaForm((f) => ({ ...f, department: e.target.value }))} options={authorizedDepts.map((d) => ({ value: d, label: d }))} />
              <FormSelect label="Priority" value={slaForm.priority} onChange={(e) => setSlaForm((f) => ({ ...f, priority: e.target.value }))} options={['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => ({ value: p, label: p }))} />
              <FormInput label="Policy Name" required value={slaForm.name} onChange={(e) => setSlaForm((f) => ({ ...f, name: e.target.value }))} />
              <FormInput label="Code" required value={slaForm.code} onChange={(e) => setSlaForm((f) => ({ ...f, code: e.target.value }))} />
              <FormInput label="First Response (min)" type="number" value={slaForm.firstResponseMinutes} onChange={(e) => setSlaForm((f) => ({ ...f, firstResponseMinutes: e.target.value }))} />
              <FormInput label="Resolution (min)" type="number" value={slaForm.resolutionMinutes} onChange={(e) => setSlaForm((f) => ({ ...f, resolutionMinutes: e.target.value }))} />
              <div className="sm:col-span-2"><Button type="submit" size="sm" loading={submitting}>Save SLA Policy</Button></div>
            </form>
            <div className="space-y-1.5 text-xs">
              {slaPolicies.map((p) => (
                <div key={p.id} className="flex justify-between rounded border border-slate-200 px-3 py-1.5 dark:border-slate-700">
                  <span><strong>[{p.department}/{p.priority}]</strong> {p.name}</span>
                  <span>Resp {p.firstResponseMinutes}m · Res {p.resolutionMinutes}m</span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold">Knowledge Base Articles</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await postAction('/api/admin/service-desk/knowledge-base', 'POST', kbForm, 'KB article published.');
                if (ok) setKbForm({ department: authorizedDepts[0] || 'IT', title: '', categoryName: 'General', content: '', visibility: 'PUBLIC_EMPLOYEE', status: 'PUBLISHED' });
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-2">
                <FormSelect label="Department" value={kbForm.department} onChange={(e) => setKbForm((f) => ({ ...f, department: e.target.value }))} options={authorizedDepts.map((d) => ({ value: d, label: d }))} />
                <FormSelect
                  label="Visibility"
                  value={kbForm.visibility}
                  onChange={(e) => setKbForm((f) => ({ ...f, visibility: e.target.value }))}
                  options={[
                    { value: 'PUBLIC_EMPLOYEE', label: 'Employee Visible' },
                    { value: 'INTERNAL_AGENT', label: 'Internal Agents Only' },
                  ]}
                />
              </div>
              <FormInput label="Title" required value={kbForm.title} onChange={(e) => setKbForm((f) => ({ ...f, title: e.target.value }))} />
              <textarea
                required
                rows={3}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                placeholder="Article content..."
                value={kbForm.content}
                onChange={(e) => setKbForm((f) => ({ ...f, content: e.target.value }))}
              />
              <Button type="submit" size="sm" loading={submitting}>Publish Article</Button>
            </form>
            <div className="space-y-1.5 text-xs">
              {kbArticles.map((a) => (
                <div key={a.id} className="flex justify-between rounded border border-slate-200 px-3 py-1.5 dark:border-slate-700">
                  <span><strong>[{a.department}]</strong> {a.title}</span>
                  <span>{a.visibility} · {a.status}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'settings' && isSuperAdmin && settings && (
        <Card className="p-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await postAction('/api/admin/service-desk/settings', 'PATCH', settings, 'Service Desk settings saved.');
            }}
            className="grid grid-cols-1 gap-4 md:grid-cols-2"
          >
            <FormInput
              label="Reopen Window (Days)"
              type="number"
              value={settings.reopenWindowDays ?? 7}
              onChange={(e) => setSettings((s) => ({ ...s, reopenWindowDays: Number(e.target.value) }))}
            />
            <FormInput
              label="Auto-Close Resolved Tickets (Days)"
              type="number"
              value={settings.autoCloseResolvedDays ?? 7}
              onChange={(e) => setSettings((s) => ({ ...s, autoCloseResolvedDays: Number(e.target.value) }))}
            />
            <FormInput
              label="Backlog Alert Threshold"
              type="number"
              value={settings.backlogAlertThreshold ?? 50}
              onChange={(e) => setSettings((s) => ({ ...s, backlogAlertThreshold: Number(e.target.value) }))}
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(settings.allowEmployeePriority)}
                onChange={(e) => setSettings((s) => ({ ...s, allowEmployeePriority: e.target.checked }))}
              />
              Allow employees to suggest priority on submission
            </label>
            <div className="md:col-span-2">
              <Button type="submit" loading={submitting}>Save Global Settings</Button>
            </div>
          </form>
        </Card>
      )}

      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={selectedTicket ? `${selectedTicket.ticketNumber} — ${selectedTicket.subject}` : 'Manage Ticket'}
      >
        {selectedTicket && (
          <div className="space-y-4 text-sm">
            <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60">
              <p><strong>Requester:</strong> {selectedTicket.requester?.name} ({selectedTicket.requester?.employeeId})</p>
              <p><strong>Department:</strong> {selectedTicket.department} · <strong>Priority:</strong> {selectedTicket.priority} · <strong>Status:</strong> {selectedTicket.status}</p>
            </div>
            <p className="text-xs whitespace-pre-line">{selectedTicket.description}</p>

            <div className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-3 sm:grid-cols-2 dark:border-slate-700">
              <div className="space-y-2">
                <FormSelect
                  label="Assign Agent"
                  value={assignToId}
                  onChange={(e) => setAssignToId(e.target.value)}
                  options={[
                    { value: '', label: 'Unassigned' },
                    ...agents.filter((a) => a.department === selectedTicket.department).map((a) => ({ value: a.employeeId, label: a.employee?.name })),
                  ]}
                />
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    await postAction(`/api/admin/service-desk/tickets/${selectedTicket.id}/assign`, 'PATCH', { assignedToId: assignToId || null }, 'Assignment updated.');
                    openTicketModal(selectedTicket.id);
                  }}
                >
                  Save Assignment
                </Button>
              </div>

              <div className="space-y-2">
                <FormSelect
                  label="Update Status"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value)}
                  options={[
                    'TRIAGED',
                    'ASSIGNED',
                    'IN_PROGRESS',
                    'WAITING_FOR_EMPLOYEE',
                    'ON_HOLD',
                    'RESOLVED',
                    'CLOSED',
                    'REJECTED',
                  ].map((s) => ({ value: s, label: s }))}
                />
                <FormInput placeholder="Reason / resolution summary..." value={statusReason} onChange={(e) => setStatusReason(e.target.value)} />
                <Button
                  size="sm"
                  onClick={async () => {
                    await postAction(`/api/service-desk/tickets/${selectedTicket.id}`, 'PATCH', { toStatus: nextStatus, reason: statusReason }, 'Status updated.');
                    openTicketModal(selectedTicket.id);
                  }}
                >
                  Update Status
                </Button>
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700">
              <p className="text-xs font-semibold uppercase text-slate-500">Conversation & Internal Notes</p>
              <div className="max-h-40 space-y-1.5 overflow-y-auto">
                {selectedTicket.messages?.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded border p-2 text-xs ${
                      m.isInternal ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30' : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span className="font-semibold">{m.isInternal ? '[INTERNAL NOTE] ' : `[${m.messageType}] `}</span>
                    {m.body}
                  </div>
                ))}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!agentReply.trim()) return;
                  await postAction(`/api/service-desk/tickets/${selectedTicket.id}/messages`, 'POST', { body: agentReply.trim(), isInternal: isInternalNote }, 'Message posted.');
                  setAgentReply('');
                  openTicketModal(selectedTicket.id);
                }}
                className="space-y-2"
              >
                <div className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={isInternalNote} onChange={(e) => setIsInternalNote(e.target.checked)} />
                  <span>Internal Agent Note (hidden from employee)</span>
                </div>
                <div className="flex gap-2">
                  <input
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    placeholder={isInternalNote ? 'Write internal note...' : 'Write reply to employee...'}
                    value={agentReply}
                    onChange={(e) => setAgentReply(e.target.value)}
                  />
                  <Button type="submit" size="sm" loading={submitting}><Send className="h-3.5 w-3.5" /></Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
