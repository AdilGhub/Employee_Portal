'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  FileUp,
  Headphones,
  Layers,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Star,
  ThumbsDown,
  ThumbsUp,
  Ticket,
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

const DEPT_OPTIONS = [
  { value: 'HR', label: 'HR Helpdesk' },
  { value: 'IT', label: 'IT Helpdesk' },
  { value: 'FINANCE', label: 'Finance Helpdesk' },
  { value: 'FACILITIES', label: 'Facilities & Admin' },
];

export default function EmployeeServiceDeskClient({ user, initialTab = 'dashboard' }) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [dashboard, setDashboard] = useState(null);
  const [ticketsData, setTicketsData] = useState({ items: [], pagination: { page: 1, totalPages: 1, total: 0 } });
  const [catalogue, setCatalogue] = useState({ categories: [], items: [] });
  const [kbArticles, setKbArticles] = useState([]);

  // Ticket list filters
  const [ticketQ, setTicketQ] = useState('');
  const [ticketDept, setTicketDept] = useState('');
  const [ticketStatus, setTicketStatus] = useState('');
  const [ticketPage, setTicketPage] = useState(1);

  // Create Ticket state
  const [createForm, setCreateForm] = useState({
    catalogItemId: '',
    department: 'IT',
    categoryId: '',
    subject: '',
    description: '',
    requestType: 'REQUEST',
    locationName: '',
    linkedModule: '',
    linkedRecordId: '',
    attachmentIds: [],
  });
  const [uploadedAssets, setUploadedAssets] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Ticket Detail Modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [feedbackForm, setFeedbackForm] = useState({ rating: 5, comment: '' });

  // KB filter
  const [kbQ, setKbQ] = useState('');
  const [kbDept, setKbDept] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashRes, catRes] = await Promise.all([
        fetch('/api/service-desk/dashboard'),
        fetch('/api/service-desk/catalogue'),
      ]);
      const [dash, cat] = await Promise.all([dashRes.json(), catRes.json()]);
      if (!dashRes.ok) throw new Error(dash.error || 'Failed to load Service Desk dashboard.');
      setDashboard(dash);
      setCatalogue({ categories: cat.categories || [], items: cat.items || [] });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMyTickets = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        page: String(ticketPage),
        pageSize: '12',
        ...(ticketQ.trim() ? { q: ticketQ.trim() } : {}),
        ...(ticketDept ? { department: ticketDept } : {}),
        ...(ticketStatus ? { status: ticketStatus } : {}),
      });
      const res = await fetch(`/api/service-desk/tickets?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load tickets.');
      setTicketsData({ items: data.items || [], pagination: data.pagination || { page: 1, totalPages: 1, total: 0 } });
    } catch (err) {
      toast.error(err.message);
    }
  }, [ticketPage, ticketQ, ticketDept, ticketStatus]);

  const loadKb = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        ...(kbQ.trim() ? { q: kbQ.trim() } : {}),
        ...(kbDept ? { department: kbDept } : {}),
      });
      const res = await fetch(`/api/service-desk/knowledge-base?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load knowledge base.');
      setKbArticles(data.articles || []);
    } catch (err) {
      toast.error(err.message);
    }
  }, [kbQ, kbDept]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (activeTab === 'tickets') loadMyTickets();
    if (activeTab === 'kb') loadKb();
  }, [activeTab, loadMyTickets, loadKb]);

  const openTicketDetail = async (id) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setSelectedTicket(null);
    try {
      const res = await fetch(`/api/service-desk/tickets/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load ticket details.');
      setSelectedTicket(data.ticket);
    } catch (err) {
      toast.error(err.message);
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/service-desk/attachments', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      setUploadedAssets((prev) => [...prev, data.asset]);
      setCreateForm((f) => ({ ...f, attachmentIds: [...f.attachmentIds, data.asset.id] }));
      toast.success(`Uploaded ${data.asset.originalName}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/service-desk/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...createForm,
          submissionKey: `${user?.id || 'u'}-${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit ticket.');
      toast.success(`Ticket ${data.ticket.ticketNumber} created.`);
      setCreateForm({
        catalogItemId: '',
        department: 'IT',
        categoryId: '',
        subject: '',
        description: '',
        requestType: 'REQUEST',
        locationName: '',
        linkedModule: '',
        linkedRecordId: '',
        attachmentIds: [],
      });
      setUploadedAssets([]);
      setActiveTab('tickets');
      loadDashboard();
      loadMyTickets();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/service-desk/tickets/${selectedTicket.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: replyText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send reply.');
      setReplyText('');
      toast.success('Reply posted.');
      openTicketDetail(selectedTicket.id);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmployeeStatusAction = async (toStatus) => {
    if (!selectedTicket) return;
    const reason = toStatus === 'REOPENED'
      ? window.prompt('Please provide a reason for reopening (min 3 chars):') || ''
      : 'Cancelled by requester';
    if (toStatus === 'REOPENED' && reason.trim().length < 3) {
      toast.error('Reopen reason is required.');
      return;
    }
    try {
      const res = await fetch(`/api/service-desk/tickets/${selectedTicket.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toStatus, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Status update failed.');
      toast.success(`Ticket moved to ${toStatus}.`);
      openTicketDetail(selectedTicket.id);
      loadDashboard();
      loadMyTickets();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    if (!selectedTicket) return;
    try {
      const res = await fetch(`/api/service-desk/tickets/${selectedTicket.id}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(feedbackForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit feedback.');
      toast.success('Thank you for your feedback!');
      openTicketDetail(selectedTicket.id);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleApprovalDecision = async (approvalId, decision) => {
    let comment = '';
    if (decision === 'REJECTED') {
      comment = window.prompt('Enter rejection reason:') || '';
      if (comment.trim().length < 2) return toast.error('Rejection reason required.');
    }
    try {
      const res = await fetch(`/api/service-desk/approvals/${approvalId}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, comment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Approval decision failed.');
      toast.success(`Request ${decision.toLowerCase()}.`);
      loadDashboard();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRateKb = async (articleId, helpful) => {
    try {
      const res = await fetch('/api/service-desk/knowledge-base', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ articleId, helpful }),
      });
      if (res.ok) {
        toast.success('Feedback recorded.');
        loadKb();
      }
    } catch {
      // ignore
    }
  };

  const tabs = [
    { id: 'dashboard', label: 'Overview', icon: Headphones },
    { id: 'create', label: 'Create Request', icon: Plus },
    { id: 'tickets', label: 'My Tickets', icon: Ticket },
    { id: 'catalogue', label: 'Service Catalogue', icon: Layers },
    { id: 'kb', label: 'Knowledge Base', icon: BookOpen },
  ];

  if (loading && !dashboard) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={loadDashboard} />;

  const deptCategories = catalogue.categories.filter((c) => c.department === createForm.department);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employee Service Desk"
        subtitle="Raise HR, IT, Finance, and Facilities requests, track SLAs, and browse self-service guides"
        actions={
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setActiveTab('create')}>
              <Plus className="mr-1.5 h-4 w-4" /> Create Request
            </Button>
            <Button size="sm" variant="secondary" onClick={loadDashboard}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
            </Button>
          </div>
        }
      />

      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {activeTab === 'dashboard' && dashboard && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard title="Total My Tickets" value={dashboard.stats.total} icon={Ticket} />
            <StatCard title="Open / In Progress" value={dashboard.stats.open + dashboard.stats.inProgress} icon={Clock} />
            <StatCard title="Waiting My Response" value={dashboard.stats.waitingForEmployee} icon={MessageSquare} />
            <StatCard title="Resolved / Closed" value={dashboard.stats.resolved} icon={CheckCircle2} />
          </div>

          {dashboard.pendingApprovals?.length > 0 && (
            <Card className="p-5 space-y-3 border-amber-200 bg-amber-50/40 dark:border-amber-900 dark:bg-amber-950/20">
              <h3 className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                Pending Ticket Approvals Assigned to You ({dashboard.pendingApprovals.length})
              </h3>
              <div className="space-y-2">
                {dashboard.pendingApprovals.map((ap) => (
                  <div key={ap.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-white p-3 text-sm dark:border-amber-800 dark:bg-slate-900">
                    <div>
                      <p className="font-semibold">
                        {ap.ticket?.ticketNumber} — {ap.ticket?.subject}
                      </p>
                      <p className="text-xs text-slate-500">
                        Requester: {ap.ticket?.requester?.name} ({ap.ticket?.requester?.employeeId}) · {ap.ticket?.department}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => handleApprovalDecision(ap.id, 'APPROVED')}>
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleApprovalDecision(ap.id, 'REJECTED')}>
                        <XCircle className="mr-1 h-3.5 w-3.5" /> Reject
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold">Recently Updated Tickets</h3>
            {dashboard.recentTickets.length === 0 ? (
              <EmptyState icon={Ticket} title="No tickets yet" description="Create your first service request to get started." />
            ) : (
              <div className="space-y-2">
                {dashboard.recentTickets.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => openTicketDetail(t.id)}
                    className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm hover:border-blue-400 dark:border-slate-700"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-600">{t.ticketNumber}</span>
                        <span className="font-medium">{t.subject}</span>
                      </div>
                      <p className="text-xs text-slate-500">{t.department} · Priority: {t.priority}</p>
                    </div>
                    <StatusBadge status={t.status} />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'create' && (
        <Card className="p-6">
          <h3 className="mb-4 text-base font-semibold">Submit a Service Request</h3>
          <form onSubmit={handleCreateTicket} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormSelect
              label="Service Catalogue Item (Optional)"
              value={createForm.catalogItemId}
              onChange={(e) => {
                const itemId = e.target.value;
                const found = catalogue.items.find((i) => i.id === itemId);
                setCreateForm((f) => ({
                  ...f,
                  catalogItemId: itemId,
                  ...(found ? { department: found.department, categoryId: found.categoryId || '' } : {}),
                }));
              }}
              options={[
                { value: '', label: 'General Request (Manual Category)' },
                ...catalogue.items.map((i) => ({ value: i.id, label: `[${i.department}] ${i.name}` })),
              ]}
            />
            <FormSelect
              label="Department"
              value={createForm.department}
              onChange={(e) => setCreateForm((f) => ({ ...f, department: e.target.value, categoryId: '' }))}
              options={DEPT_OPTIONS}
            />
            <FormSelect
              label="Category"
              value={createForm.categoryId}
              onChange={(e) => setCreateForm((f) => ({ ...f, categoryId: e.target.value }))}
              options={[
                { value: '', label: 'Select category...' },
                ...deptCategories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
            <FormSelect
              label="Request Type"
              value={createForm.requestType}
              onChange={(e) => setCreateForm((f) => ({ ...f, requestType: e.target.value }))}
              options={[
                { value: 'REQUEST', label: 'Service Request' },
                { value: 'INCIDENT', label: 'Issue / Incident' },
                { value: 'QUERY', label: 'Policy / Process Query' },
                { value: 'COMPLAINT', label: 'Complaint / Escalation' },
              ]}
            />
            <div className="md:col-span-2">
              <FormInput
                label="Subject"
                required
                placeholder="Brief summary of your request or issue"
                value={createForm.subject}
                onChange={(e) => setCreateForm((f) => ({ ...f, subject: e.target.value }))}
              />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Description</label>
              <textarea
                required
                rows={4}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
                placeholder="Provide full details (avoid sharing passwords or sensitive banking numbers)..."
                value={createForm.description}
                onChange={(e) => setCreateForm((f) => ({ ...f, description: e.target.value }))}
              />
            </div>
            <FormInput
              label="Office / Location (Optional)"
              placeholder="e.g. Hyderabad HQ Floor 3"
              value={createForm.locationName}
              onChange={(e) => setCreateForm((f) => ({ ...f, locationName: e.target.value }))}
            />
            <FormSelect
              label="Related Module (Optional)"
              value={createForm.linkedModule}
              onChange={(e) => setCreateForm((f) => ({ ...f, linkedModule: e.target.value }))}
              options={[
                { value: '', label: 'None' },
                { value: 'LEAVE', label: 'Leave Management' },
                { value: 'ATTENDANCE', label: 'Attendance' },
                { value: 'PAYROLL', label: 'Payroll' },
                { value: 'TRAVEL_EXPENSES', label: 'Travel & Expenses' },
                { value: 'PERFORMANCE', label: 'Performance' },
                { value: 'LEARNING', label: 'Learning' },
              ]}
            />
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Supporting Attachment (PDF, JPG, PNG, WEBP)
              </label>
              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                  <FileUp className="mr-1.5 h-4 w-4" />
                  {uploading ? 'Uploading...' : 'Upload File'}
                  <input type="file" className="hidden" onChange={handleFileUpload} disabled={uploading} />
                </label>
                {uploadedAssets.map((a) => (
                  <span key={a.id} className="rounded bg-blue-50 px-2 py-1 text-xs text-blue-700">
                    {a.originalName}
                  </span>
                ))}
              </div>
            </div>
            <div className="md:col-span-2">
              <Button type="submit" loading={submitting}>Submit Service Ticket</Button>
            </div>
          </form>
        </Card>
      )}

      {activeTab === 'tickets' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <FormInput
                label="Search"
                placeholder="Ticket # or subject..."
                value={ticketQ}
                onChange={(e) => {
                  setTicketQ(e.target.value);
                  setTicketPage(1);
                }}
              />
              <FormSelect
                label="Department"
                value={ticketDept}
                onChange={(e) => {
                  setTicketDept(e.target.value);
                  setTicketPage(1);
                }}
                options={[{ value: '', label: 'All Departments' }, ...DEPT_OPTIONS]}
              />
              <FormSelect
                label="Status"
                value={ticketStatus}
                onChange={(e) => {
                  setTicketStatus(e.target.value);
                  setTicketPage(1);
                }}
                options={[
                  { value: '', label: 'All Statuses' },
                  { value: 'SUBMITTED', label: 'Submitted' },
                  { value: 'IN_PROGRESS', label: 'In Progress' },
                  { value: 'WAITING_FOR_EMPLOYEE', label: 'Waiting for Employee' },
                  { value: 'WAITING_FOR_APPROVAL', label: 'Waiting for Approval' },
                  { value: 'RESOLVED', label: 'Resolved' },
                  { value: 'CLOSED', label: 'Closed' },
                ]}
              />
              <div className="flex items-end">
                <Button variant="secondary" size="sm" onClick={loadMyTickets}>Apply Filters</Button>
              </div>
            </div>
          </Card>

          {ticketsData.items.length === 0 ? (
            <EmptyState icon={Ticket} title="No tickets found" description="Try clearing filters or raise a new request." />
          ) : (
            <div className="space-y-2.5">
              {ticketsData.items.map((t) => (
                <Card
                  key={t.id}
                  onClick={() => openTicketDetail(t.id)}
                  className="cursor-pointer p-4 transition-all hover:border-blue-400"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-blue-600">{t.ticketNumber}</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{t.subject}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {t.department} · Priority: {t.priority} · Assigned: {t.assignedTo?.name || 'Unassigned'}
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

      {activeTab === 'catalogue' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {catalogue.items.length === 0 ? (
            <EmptyState icon={Layers} title="No catalogue items published yet" description="Use Create Request to submit a general ticket." />
          ) : (
            catalogue.items.map((item) => (
              <Card key={item.id} className="flex flex-col justify-between p-4">
                <div>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">{item.department}</span>
                  <h4 className="mt-2 font-semibold text-slate-900 dark:text-slate-100">{item.name}</h4>
                  <p className="mt-1 text-xs text-slate-500">{item.description || 'Standard department service.'}</p>
                </div>
                <Button
                  size="sm"
                  className="mt-4"
                  onClick={() => {
                    setCreateForm((f) => ({
                      ...f,
                      catalogItemId: item.id,
                      department: item.department,
                      categoryId: item.categoryId || '',
                      subject: item.name,
                    }));
                    setActiveTab('create');
                  }}
                >
                  Request Service
                </Button>
              </Card>
            ))
          )}
        </div>
      )}

      {activeTab === 'kb' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <FormInput label="Search Knowledge Base" placeholder="Search FAQs, VPN, Leave..." value={kbQ} onChange={(e) => setKbQ(e.target.value)} />
              <FormSelect
                label="Department"
                value={kbDept}
                onChange={(e) => setKbDept(e.target.value)}
                options={[{ value: '', label: 'All Departments' }, ...DEPT_OPTIONS]}
              />
              <div className="flex items-end">
                <Button size="sm" variant="secondary" onClick={loadKb}>Search Articles</Button>
              </div>
            </div>
          </Card>

          {kbArticles.length === 0 ? (
            <EmptyState icon={BookOpen} title="No published articles found" description="Try another search term or raise a support ticket." />
          ) : (
            <div className="space-y-3">
              {kbArticles.map((art) => (
                <Card key={art.id} className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-slate-900 dark:text-slate-100">{art.title}</h4>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{art.department} · {art.categoryName}</span>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line">{art.content}</p>
                  <div className="flex items-center gap-3 pt-2 text-xs text-slate-500">
                    <span>Was this helpful?</span>
                    <button type="button" onClick={() => handleRateKb(art.id, true)} className="inline-flex items-center gap-1 hover:text-emerald-600">
                      <ThumbsUp className="h-3.5 w-3.5" /> {art.helpfulCount}
                    </button>
                    <button type="button" onClick={() => handleRateKb(art.id, false)} className="inline-flex items-center gap-1 hover:text-rose-600">
                      <ThumbsDown className="h-3.5 w-3.5" /> {art.notHelpfulCount}
                    </button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={selectedTicket ? `${selectedTicket.ticketNumber} — ${selectedTicket.subject}` : 'Ticket Details'}
      >
        {detailLoading ? (
          <LoadingSkeleton rows={4} />
        ) : selectedTicket ? (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="space-y-0.5 text-xs">
                <p><strong>Department:</strong> {selectedTicket.department} · <strong>Priority:</strong> {selectedTicket.priority}</p>
                <p><strong>Assigned:</strong> {selectedTicket.assignedTo?.name || 'Unassigned'}</p>
              </div>
              <StatusBadge status={selectedTicket.status} />
            </div>

            <p className="whitespace-pre-line rounded-lg border border-slate-200 p-3 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300">
              {selectedTicket.description}
            </p>

            {selectedTicket.attachments?.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase text-slate-500">Attachments</p>
                {selectedTicket.attachments.map((att) => (
                  <a
                    key={att.id}
                    href={`/api/service-desk/attachments/${att.fileAsset.id}`}
                    className="block text-xs text-blue-600 hover:underline"
                  >
                    Download {att.fileAsset.originalName}
                  </a>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase text-slate-500">Conversation</p>
              <div className="max-h-48 space-y-2 overflow-y-auto">
                {selectedTicket.messages?.map((m) => (
                  <div key={m.id} className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-700">
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>{m.messageType}</span>
                      <span>{new Date(m.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-1">{m.body}</p>
                  </div>
                ))}
              </div>

              {!['CLOSED', 'REJECTED', 'CANCELLED'].includes(selectedTicket.status) && (
                <form onSubmit={handleSendReply} className="flex gap-2">
                  <input
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                    placeholder="Add a comment or reply..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                  />
                  <Button type="submit" size="sm" loading={submitting}><Send className="h-3.5 w-3.5" /></Button>
                </form>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {['SUBMITTED', 'TRIAGED', 'WAITING_FOR_APPROVAL'].includes(selectedTicket.status) && (
                <Button size="sm" variant="danger" onClick={() => handleEmployeeStatusAction('CANCELLED')}>
                  Cancel Ticket
                </Button>
              )}
              {selectedTicket.status === 'RESOLVED' && (
                <Button size="sm" variant="secondary" onClick={() => handleEmployeeStatusAction('REOPENED')}>
                  Reopen Ticket
                </Button>
              )}
            </div>

            {['RESOLVED', 'CLOSED'].includes(selectedTicket.status) && !selectedTicket.feedback && (
              <form onSubmit={handleSubmitFeedback} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <p className="flex items-center gap-1 text-xs font-semibold">
                  <Star className="h-3.5 w-3.5 text-amber-500" /> Rate Resolution Satisfaction
                </p>
                <div className="flex gap-2">
                  <select
                    value={feedbackForm.rating}
                    onChange={(e) => setFeedbackForm((f) => ({ ...f, rating: Number(e.target.value) }))}
                    className="rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} / 5</option>
                    ))}
                  </select>
                  <input
                    className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                    placeholder="Optional comment..."
                    value={feedbackForm.comment}
                    onChange={(e) => setFeedbackForm((f) => ({ ...f, comment: e.target.value }))}
                  />
                  <Button type="submit" size="sm">Submit</Button>
                </div>
              </form>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
