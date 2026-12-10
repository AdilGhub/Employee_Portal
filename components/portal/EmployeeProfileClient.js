'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  CreditCard,
  FileCheck,
  Heart,
  History,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User,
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

const CATEGORY_OPTIONS = [
  { value: 'PERSONAL', label: 'Personal Details (Display Name, DOB, Gender)' },
  { value: 'CONTACT', label: 'Contact Details (Mobile, Personal Email)' },
  { value: 'ADDRESS', label: 'Residential & Permanent Address' },
  { value: 'EMERGENCY', label: 'Emergency Contact' },
];

export default function EmployeeProfileClient({ user }) {
  const [activeTab, setActiveTab] = useState('personal');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState(null);
  const [reviewQueue, setReviewQueue] = useState([]);

  // Change request modal
  const [crModalOpen, setCrModalOpen] = useState(false);
  const [crForm, setCrForm] = useState({
    requestCategory: 'CONTACT',
    reason: '',
    displayName: '',
    dateOfBirthKey: '',
    phone: '',
    personalEmail: '',
    address: '',
    permanentAddress: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    emergencyContactRelation: '',
  });

  // Dependant form
  const [depForm, setDepForm] = useState({
    name: '',
    relationship: 'SPOUSE',
    dateOfBirthKey: '',
    phone: '',
    isEligibleForBenefits: true,
  });

  // Bank form
  const [bankForm, setBankForm] = useState({
    accountHolderName: '',
    bankName: '',
    accountType: 'SAVINGS',
    accountNumber: '',
    ifscCode: '',
    isPrimary: true,
  });

  const [submitting, setSubmitting] = useState(false);
  const canReviewChanges = ['HR_ADMIN', 'SUPER_ADMIN', 'MANAGER'].includes(user?.role);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/profile');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load profile.');
      setProfile(data.profile);

      if (canReviewChanges) {
        const revRes = await fetch('/api/profile/change-requests?status=PENDING_APPROVAL');
        if (revRes.ok) {
          const revData = await revRes.json();
          setReviewQueue(revData.requests || []);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [canReviewChanges]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSubmitChangeRequest = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const requestedChanges = {};
      if (crForm.requestCategory === 'PERSONAL') {
        if (crForm.displayName) requestedChanges.displayName = crForm.displayName;
        if (crForm.dateOfBirthKey) requestedChanges.dateOfBirthKey = crForm.dateOfBirthKey;
      } else if (crForm.requestCategory === 'CONTACT') {
        if (crForm.phone) requestedChanges.phone = crForm.phone;
        if (crForm.personalEmail) requestedChanges.personalEmail = crForm.personalEmail;
      } else if (crForm.requestCategory === 'ADDRESS') {
        if (crForm.address) requestedChanges.address = crForm.address;
        if (crForm.permanentAddress) requestedChanges.permanentAddress = crForm.permanentAddress;
      } else if (crForm.requestCategory === 'EMERGENCY') {
        if (crForm.emergencyContactName) requestedChanges.emergencyContactName = crForm.emergencyContactName;
        if (crForm.emergencyContactPhone) requestedChanges.emergencyContactPhone = crForm.emergencyContactPhone;
        if (crForm.emergencyContactRelation) requestedChanges.emergencyContactRelation = crForm.emergencyContactRelation;
      }

      const res = await fetch('/api/profile/change-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestCategory: crForm.requestCategory,
          requestedChanges,
          reason: crForm.reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit change request.');
      toast.success('Profile change request submitted for approval.');
      setCrModalOpen(false);
      loadProfile();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddDependant = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/profile/dependants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(depForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add dependant.');
      toast.success('Dependant added.');
      setDepForm({ name: '', relationship: 'SPOUSE', dateOfBirthKey: '', phone: '', isEligibleForBenefits: true });
      loadProfile();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteDependant = async (id) => {
    try {
      const res = await fetch(`/api/profile/dependants?id=${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to remove dependant.');
      toast.success('Dependant removed.');
      loadProfile();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleSubmitBank = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/profile/bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bankForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit bank account.');
      toast.success('Encrypted bank details submitted for Finance verification.');
      setBankForm({ accountHolderName: '', bankName: '', accountType: 'SAVINGS', accountNumber: '', ifscCode: '', isPrimary: true });
      loadProfile();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecideChangeRequest = async (id, decision) => {
    let comment = '';
    if (decision !== 'APPROVED') {
      comment = window.prompt(`Enter reason for ${decision.toLowerCase()} (min 3 chars):`) || '';
      if (comment.trim().length < 3) return toast.error('Comment is required.');
    }
    try {
      const res = await fetch(`/api/profile/change-requests/${id}/decision`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, comment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Decision failed.');
      toast.success(`Request ${decision.toLowerCase()}.`);
      loadProfile();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const tabs = [
    { id: 'personal', label: 'Personal & Contact', icon: User },
    { id: 'employment', label: 'Employment & History', icon: Briefcase },
    { id: 'dependants', label: 'Dependants', icon: Heart },
    { id: 'bank', label: 'Bank Details (Masked)', icon: CreditCard },
    { id: 'requests', label: 'Change Requests', icon: FileCheck },
  ];

  if (loading && !profile) return <LoadingSkeleton rows={6} />;
  if (error) return <ErrorState message={error} onRetry={loadProfile} />;
  if (!profile) return null;

  const id = profile.identity;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${id.name} (${id.employeeId})`}
        subtitle={`${id.designation || 'Employee'} · ${id.department}${id.workLocation ? ` · ${id.workLocation}` : ''}`}
        actions={
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setCrModalOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> Request Profile Change
            </Button>
            <Button size="sm" variant="secondary" onClick={loadProfile}>
              <RefreshCw className="mr-1.5 h-4 w-4" /> Refresh
            </Button>
          </div>
        }
      />

      <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />

      {activeTab === 'personal' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold">Personal Identity</h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="text-xs text-slate-500">Legal Name</p><p className="font-medium">{id.name}</p></div>
              <div><p className="text-xs text-slate-500">Display Name</p><p className="font-medium">{id.displayName || id.name}</p></div>
              <div><p className="text-xs text-slate-500">Gender</p><p className="font-medium">{id.gender}</p></div>
              <div><p className="text-xs text-slate-500">Date of Birth</p><p className="font-medium">{id.dateOfBirthKey || 'Not specified'}</p></div>
              <div><p className="text-xs text-slate-500">Official Email</p><p className="font-medium break-all">{id.email}</p></div>
              <div><p className="text-xs text-slate-500">Personal Email</p><p className="font-medium break-all">{id.personalEmail || 'Not specified'}</p></div>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold">Contact & Emergency Information</h3>
            <div className="grid grid-cols-1 gap-3 text-sm">
              <div><p className="text-xs text-slate-500">Mobile Phone</p><p className="font-medium">{id.phone}</p></div>
              <div><p className="text-xs text-slate-500">Current Residential Address</p><p className="font-medium">{id.address}</p></div>
              <div><p className="text-xs text-slate-500">Permanent Address</p><p className="font-medium">{id.permanentAddress || 'Same as current'}</p></div>
              <div>
                <p className="text-xs text-slate-500">Emergency Contact</p>
                <p className="font-medium">
                  {id.emergencyContactName ? `${id.emergencyContactName} (${id.emergencyContactRelation || 'Contact'}) · ${id.emergencyContactPhone || ''}` : 'Not configured'}
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'employment' && (
        <div className="space-y-6">
          <Card className="p-5">
            <h3 className="mb-3 text-base font-semibold">Employment Master Record</h3>
            <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
              <div><p className="text-xs text-slate-500">Employee ID</p><p className="font-mono font-semibold">{id.employeeId}</p></div>
              <div><p className="text-xs text-slate-500">Department</p><p className="font-medium">{id.department}</p></div>
              <div><p className="text-xs text-slate-500">Designation</p><p className="font-medium">{id.designation || '—'}</p></div>
              <div><p className="text-xs text-slate-500">Job Grade</p><p className="font-medium">{id.jobGrade || '—'}</p></div>
              <div><p className="text-xs text-slate-500">Reporting Manager</p><p className="font-medium">{id.manager?.name || 'None assigned'}</p></div>
              <div><p className="text-xs text-slate-500">Employment Type</p><p className="font-medium">{id.employmentType || 'Full-Time'}</p></div>
              <div><p className="text-xs text-slate-500">Joining Date</p><p className="font-medium">{id.joiningDate ? new Date(id.joiningDate).toLocaleDateString() : '—'}</p></div>
              <div><p className="text-xs text-slate-500">Employment Status</p><StatusBadge status={id.employmentStatus || 'ACTIVE'} /></div>
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="flex items-center gap-2 text-base font-semibold"><History className="h-4 w-4" /> Employment & Lifecycle History</h3>
            {!profile.lifecycleEvents?.length ? (
              <EmptyState icon={History} title="No lifecycle events recorded" description="Transfers, promotions, and confirmations will appear here." />
            ) : (
              <div className="space-y-2">
                {profile.lifecycleEvents.map((ev) => (
                  <div key={ev.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                    <div className="flex justify-between font-semibold">
                      <span>{ev.eventType}</span>
                      <span>Effective {ev.effectiveDate}</span>
                    </div>
                    <p className="mt-1 text-slate-500">{ev.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'dependants' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <h3 className="text-base font-semibold">Add Dependant</h3>
            <form onSubmit={handleAddDependant} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormInput label="Full Name" required value={depForm.name} onChange={(e) => setDepForm((f) => ({ ...f, name: e.target.value }))} />
              <FormSelect
                label="Relationship"
                value={depForm.relationship}
                onChange={(e) => setDepForm((f) => ({ ...f, relationship: e.target.value }))}
                options={['SPOUSE', 'CHILD', 'PARENT', 'SIBLING', 'OTHER'].map((r) => ({ value: r, label: r }))}
              />
              <FormInput label="Date of Birth" type="date" value={depForm.dateOfBirthKey} onChange={(e) => setDepForm((f) => ({ ...f, dateOfBirthKey: e.target.value }))} />
              <FormInput label="Contact Number (Optional)" value={depForm.phone} onChange={(e) => setDepForm((f) => ({ ...f, phone: e.target.value }))} />
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" loading={submitting}><Plus className="mr-1 h-4 w-4" /> Add Dependant</Button>
              </div>
            </form>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold">Registered Dependants ({profile.dependants?.length || 0})</h3>
            {!profile.dependants?.length ? (
              <EmptyState icon={Heart} title="No dependants added" description="Add family members or dependants using the form." />
            ) : (
              <div className="space-y-2">
                {profile.dependants.map((d) => (
                  <div key={d.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                    <div>
                      <p className="font-semibold">{d.name} <span className="text-xs font-normal text-slate-500">({d.relationship})</span></p>
                      <p className="text-xs text-slate-500">{d.dateOfBirthKey || 'DOB not set'} {d.phone ? `· ${d.phone}` : ''}</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => handleDeleteDependant(d.id)}>
                      <Trash2 className="h-4 w-4 text-rose-500" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'bank' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-5 space-y-4">
            <div className="flex items-center gap-2 text-base font-semibold">
              <ShieldCheck className="h-4 w-4 text-emerald-600" /> Submit Encrypted Bank Account
            </div>
            <p className="text-xs text-slate-500">
              Account numbers and IFSC codes are encrypted at rest (AES-256-GCM) and always masked in portal views. Finance verification is required.
            </p>
            <form onSubmit={handleSubmitBank} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormInput label="Account Holder Name" required value={bankForm.accountHolderName} onChange={(e) => setBankForm((f) => ({ ...f, accountHolderName: e.target.value }))} />
              <FormInput label="Bank Name" required value={bankForm.bankName} onChange={(e) => setBankForm((f) => ({ ...f, bankName: e.target.value }))} />
              <FormInput label="Account Number (9–18 digits)" type="password" required value={bankForm.accountNumber} onChange={(e) => setBankForm((f) => ({ ...f, accountNumber: e.target.value }))} />
              <FormInput label="IFSC Code" required placeholder="HDFC0001234" value={bankForm.ifscCode} onChange={(e) => setBankForm((f) => ({ ...f, ifscCode: e.target.value.toUpperCase() }))} />
              <FormSelect label="Account Type" value={bankForm.accountType} onChange={(e) => setBankForm((f) => ({ ...f, accountType: e.target.value }))} options={['SAVINGS', 'CURRENT', 'SALARY'].map((t) => ({ value: t, label: t }))} />
              <div className="sm:col-span-2">
                <Button type="submit" size="sm" loading={submitting}>Submit for Finance Verification</Button>
              </div>
            </form>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold">My Bank Accounts (Masked)</h3>
            {!profile.bankAccounts?.length ? (
              <EmptyState icon={CreditCard} title="No bank accounts on file" description="Submit your salary bank account on the left." />
            ) : (
              <div className="space-y-2">
                {profile.bankAccounts.map((b) => (
                  <div key={b.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{b.bankName} ({b.accountType})</span>
                      <StatusBadge status={b.verificationStatus} />
                    </div>
                    <p className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-300">
                      A/C: {b.accountNumberMasked} · IFSC: {b.ifscMasked}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {activeTab === 'requests' && (
        <div className="space-y-6">
          <Card className="p-5 space-y-3">
            <h3 className="text-base font-semibold">My Profile Change Requests</h3>
            {!profile.changeRequests?.length ? (
              <EmptyState icon={FileCheck} title="No change requests" description="Use Request Profile Change to submit controlled updates." />
            ) : (
              <div className="space-y-2">
                {profile.changeRequests.map((cr) => (
                  <div key={cr.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">{cr.requestCategory}</span>
                      <StatusBadge status={cr.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">Reason: {cr.reason}</p>
                    {cr.approverComment && <p className="mt-1 text-xs text-amber-700">Reviewer comment: {cr.approverComment}</p>}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {canReviewChanges && reviewQueue.length > 0 && (
            <Card className="p-5 space-y-3">
              <h3 className="text-base font-semibold">Pending Team / HR Profile Change Approvals ({reviewQueue.length})</h3>
              <div className="space-y-2">
                {reviewQueue.map((req) => (
                  <div key={req.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                    <div>
                      <p className="font-semibold">{req.employee?.name} ({req.employee?.employeeId}) — {req.requestCategory}</p>
                      <p className="text-xs text-slate-500">{req.reason}</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => handleDecideChangeRequest(req.id, 'APPROVED')}>
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => handleDecideChangeRequest(req.id, 'RETURNED')}>
                        Return
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleDecideChangeRequest(req.id, 'REJECTED')}>
                        Reject
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      <Modal open={crModalOpen} onClose={() => setCrModalOpen(false)} title="Submit Profile Change Request">
        <form onSubmit={handleSubmitChangeRequest} className="space-y-3">
          <FormSelect
            label="Category"
            value={crForm.requestCategory}
            onChange={(e) => setCrForm((f) => ({ ...f, requestCategory: e.target.value }))}
            options={CATEGORY_OPTIONS}
          />
          {crForm.requestCategory === 'PERSONAL' && (
            <>
              <FormInput label="Display Name" value={crForm.displayName} onChange={(e) => setCrForm((f) => ({ ...f, displayName: e.target.value }))} />
              <FormInput label="Date of Birth" type="date" value={crForm.dateOfBirthKey} onChange={(e) => setCrForm((f) => ({ ...f, dateOfBirthKey: e.target.value }))} />
            </>
          )}
          {crForm.requestCategory === 'CONTACT' && (
            <>
              <FormInput label="Mobile Phone" value={crForm.phone} onChange={(e) => setCrForm((f) => ({ ...f, phone: e.target.value }))} />
              <FormInput label="Personal Email" type="email" value={crForm.personalEmail} onChange={(e) => setCrForm((f) => ({ ...f, personalEmail: e.target.value }))} />
            </>
          )}
          {crForm.requestCategory === 'ADDRESS' && (
            <>
              <FormInput label="Current Residential Address" value={crForm.address} onChange={(e) => setCrForm((f) => ({ ...f, address: e.target.value }))} />
              <FormInput label="Permanent Address" value={crForm.permanentAddress} onChange={(e) => setCrForm((f) => ({ ...f, permanentAddress: e.target.value }))} />
            </>
          )}
          {crForm.requestCategory === 'EMERGENCY' && (
            <>
              <FormInput label="Emergency Contact Name" value={crForm.emergencyContactName} onChange={(e) => setCrForm((f) => ({ ...f, emergencyContactName: e.target.value }))} />
              <FormInput label="Emergency Contact Phone" value={crForm.emergencyContactPhone} onChange={(e) => setCrForm((f) => ({ ...f, emergencyContactPhone: e.target.value }))} />
              <FormInput label="Relationship" value={crForm.emergencyContactRelation} onChange={(e) => setCrForm((f) => ({ ...f, emergencyContactRelation: e.target.value }))} />
            </>
          )}
          <FormInput label="Reason for Change" required placeholder="e.g. Relocated to new address" value={crForm.reason} onChange={(e) => setCrForm((f) => ({ ...f, reason: e.target.value }))} />
          <Button type="submit" loading={submitting}>Submit for Approval</Button>
        </form>
      </Modal>
    </div>
  );
}
