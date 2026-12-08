'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Send } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Card,
  DataTable,
  ErrorState,
  FormInput,
  FormSelect,
  FormTextarea,
  PageHeader,
  StatusBadge,
  Tabs,
} from '../ui';

export default function RegularizationClient({ user }) {
  const isReviewer = ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'].includes(user.role);
  const [tab, setTab] = useState('mine');
  const [myList, setMyList] = useState([]);
  const [teamList, setTeamList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    attendanceDateKey: '',
    type: 'MISSED_CHECK_OUT',
    requestedCheckInTime: '',
    requestedCheckOutTime: '',
    reason: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/attendance/regularizations?scope=self', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load regularizations.');
      setMyList(data.regularizations || []);

      if (isReviewer) {
        const teamRes = await fetch('/api/attendance/regularizations?scope=team', {
          cache: 'no-store',
        });
        if (teamRes.ok) {
          const teamJson = await teamRes.json();
          setTeamList(teamJson.regularizations || []);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isReviewer]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const requestedCheckInAt =
        form.attendanceDateKey && form.requestedCheckInTime
          ? new Date(`${form.attendanceDateKey}T${form.requestedCheckInTime}:00`).toISOString()
          : null;
      const requestedCheckOutAt =
        form.attendanceDateKey && form.requestedCheckOutTime
          ? new Date(`${form.attendanceDateKey}T${form.requestedCheckOutTime}:00`).toISOString()
          : null;

      const res = await fetch('/api/attendance/regularizations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          attendanceDateKey: form.attendanceDateKey,
          type: form.type,
          requestedCheckInAt,
          requestedCheckOutAt,
          reason: form.reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit regularization.');
      toast.success('Regularization request submitted.');
      setForm({
        attendanceDateKey: '',
        type: 'MISSED_CHECK_OUT',
        requestedCheckInTime: '',
        requestedCheckOutTime: '',
        reason: '',
      });
      await loadData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleWithdraw(id) {
    try {
      const res = await fetch(`/api/attendance/regularizations/${id}/withdraw`, {
        method: 'PATCH',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Withdraw failed.');
      toast.success('Regularization request withdrawn.');
      await loadData();
    } catch (err) {
      toast.error(err.message);
    }
  }

  const tabs = [
    { id: 'mine', label: `My Requests (${myList.length})` },
    ...(isReviewer ? [{ id: 'team', label: `Team Approvals (${teamList.length})` }] : []),
  ];

  return (
    <div>
      <PageHeader
        title="Attendance Regularization"
        subtitle="Request corrections for missed punches, incorrect timestamps, or location exceptions."
        breadcrumbs={[
          { label: 'Employee Portal', href: '/employee/dashboard' },
          { label: 'Attendance', href: '/employee/attendance' },
          { label: 'Regularization' },
        ]}
        actions={
          <Link href="/employee/attendance">
            <Button variant="secondary" size="sm">
              <ArrowLeft size={15} />
              Back to Attendance
            </Button>
          </Link>
        }
      />

      <Card title="Submit Regularization Request">
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '0.85rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
            <FormInput
              label="Attendance Date"
              type="date"
              required
              value={form.attendanceDateKey}
              onChange={(e) => setForm({ ...form, attendanceDateKey: e.target.value })}
            />
            <FormSelect
              label="Correction Type"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
              options={[
                { value: 'MISSED_CHECK_IN', label: 'Missed Check-In' },
                { value: 'MISSED_CHECK_OUT', label: 'Missed Check-Out' },
                { value: 'INCORRECT_TIMESTAMP', label: 'Incorrect Timestamp' },
                { value: 'LOCATION_EXCEPTION', label: 'Location Exception' },
                { value: 'OTHER', label: 'Other' },
              ]}
            />
            <FormInput
              label="Requested Check-In Time"
              type="time"
              value={form.requestedCheckInTime}
              onChange={(e) => setForm({ ...form, requestedCheckInTime: e.target.value })}
            />
            <FormInput
              label="Requested Check-Out Time"
              type="time"
              value={form.requestedCheckOutTime}
              onChange={(e) => setForm({ ...form, requestedCheckOutTime: e.target.value })}
            />
          </div>
          <FormTextarea
            label="Reason"
            required
            placeholder="Explain why the attendance correction is needed (min 5 characters)..."
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
          />
          <div>
            <Button type="submit" variant="primary" loading={submitting}>
              <Send size={15} />
              Submit Request
            </Button>
          </div>
        </form>
      </Card>

      <div style={{ marginTop: '1.25rem' }}>
        <Tabs tabs={tabs} activeTab={tab} onChange={setTab} />
      </div>

      {error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : (
        <div style={{ marginTop: '1rem' }}>
          <Card title={tab === 'mine' ? 'My Regularization Requests' : 'Team Regularization Queue'}>
            <DataTable
              rows={tab === 'mine' ? myList : teamList}
              rowKey="id"
              loading={loading}
              columns={[
                { key: 'attendanceDateKey', label: 'Date' },
                ...(tab === 'team'
                  ? [
                      {
                        key: 'employee',
                        label: 'Employee',
                        render: (r) => `${r.employee?.name || '—'} (${r.employee?.employeeId || ''})`,
                      },
                    ]
                  : []),
                { key: 'type', label: 'Type' },
                { key: 'reason', label: 'Reason' },
                {
                  key: 'status',
                  label: 'Status',
                  render: (r) => (
                    <StatusBadge
                      variant={
                        r.status === 'APPROVED'
                          ? 'success'
                          : r.status === 'REJECTED'
                          ? 'danger'
                          : 'warning'
                      }
                    >
                      {r.status}
                    </StatusBadge>
                  ),
                },
                {
                  key: 'actions',
                  label: 'Actions',
                  render: (r) => (
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <Link href={`/employee/attendance/regularization/${r.id}`}>
                        <Button variant="secondary" size="sm">
                          View
                        </Button>
                      </Link>
                      {tab === 'mine' && ['PENDING_MANAGER', 'PENDING_HR'].includes(r.status) && (
                        <Button variant="ghost" size="sm" onClick={() => handleWithdraw(r.id)}>
                          Withdraw
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        </div>
      )}
    </div>
  );
}
