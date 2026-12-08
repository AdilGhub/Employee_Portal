'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Card,
  DataTable,
  ErrorState,
  FormTextarea,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from '../../../../../components/ui';

export default function RegularizationDetailPage() {
  const params = useParams();
  const id = params?.id;

  const [detail, setDetail] = useState(null);
  const [history, setHistory] = useState([]);
  const [currentUser, setCurrentUser] = useState(null);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deciding, setDeciding] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const [meRes, regRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }),
        fetch(`/api/attendance/regularizations/${id}`, { cache: 'no-store' }),
      ]);
      if (meRes.ok) {
        const meData = await meRes.json();
        setCurrentUser(meData.user || null);
      }
      const regData = await regRes.json();
      if (!regRes.ok) throw new Error(regData.error || 'Failed to load regularization.');
      setDetail(regData.regularization);
      setHistory(regData.history || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function handleDecision(action) {
    setDeciding(true);
    try {
      const res = await fetch(`/api/attendance/regularizations/${id}/decision`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, comment }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Decision failed.');
      toast.success(`Regularization ${action === 'APPROVE' ? 'approved' : 'rejected'}.`);
      setComment('');
      await loadDetail();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeciding(false);
    }
  }

  if (loading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState message={error} onRetry={loadDetail} />;
  if (!detail) return null;

  const canDecide =
    currentUser &&
    detail.employeeId !== currentUser.id &&
    ['PENDING_MANAGER', 'PENDING_HR'].includes(detail.status) &&
    (['HR_ADMIN', 'SUPER_ADMIN'].includes(currentUser.role) ||
      (currentUser.role === 'MANAGER' &&
        detail.status === 'PENDING_MANAGER' &&
        detail.assignedManagerId === currentUser.id));

  return (
    <div>
      <PageHeader
        title="Regularization Request Details"
        subtitle={`${detail.employee?.name || '—'} (${detail.employee?.employeeId || ''}) • Date: ${detail.attendanceDateKey}`}
        breadcrumbs={[
          { label: 'Employee Portal', href: '/employee/dashboard' },
          { label: 'Regularization', href: '/employee/attendance/regularization' },
          { label: 'Detail' },
        ]}
        actions={
          <Link href="/employee/attendance/regularization">
            <Button variant="secondary" size="sm">
              <ArrowLeft size={15} />
              Back
            </Button>
          </Link>
        }
      />

      <div style={{ display: 'grid', gap: '1.25rem' }}>
        <Card
          title="Request Summary"
          actions={
            <StatusBadge
              variant={
                detail.status === 'APPROVED'
                  ? 'success'
                  : detail.status === 'REJECTED'
                  ? 'danger'
                  : 'warning'
              }
            >
              {detail.status}
            </StatusBadge>
          }
        >
          <div style={{ display: 'grid', gap: '0.5rem', fontSize: '0.9rem' }}>
            <div><strong>Type:</strong> {detail.type}</div>
            <div><strong>Reason:</strong> {detail.reason}</div>
            <div>
              <strong>Requested Check-In:</strong>{' '}
              {detail.requestedCheckInAt ? new Date(detail.requestedCheckInAt).toLocaleString() : '—'}
            </div>
            <div>
              <strong>Requested Check-Out:</strong>{' '}
              {detail.requestedCheckOutAt ? new Date(detail.requestedCheckOutAt).toLocaleString() : '—'}
            </div>
            {detail.decisionComment && (
              <div><strong>Decision Comment:</strong> {detail.decisionComment}</div>
            )}
          </div>
        </Card>

        {canDecide && (
          <Card title="Review & Decision">
            <div style={{ display: 'grid', gap: '0.75rem' }}>
              <FormTextarea
                label="Decision Comment (required for rejection)"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Button variant="primary" loading={deciding} onClick={() => handleDecision('APPROVE')}>
                  <CheckCircle2 size={15} />
                  Approve
                </Button>
                <Button variant="danger" loading={deciding} onClick={() => handleDecision('REJECT')}>
                  <XCircle size={15} />
                  Reject
                </Button>
              </div>
            </div>
          </Card>
        )}

        <Card title="Workflow History">
          <DataTable
            rows={history}
            rowKey="id"
            columns={[
              { key: 'action', label: 'Action' },
              { key: 'actorRole', label: 'Role' },
              { key: 'fromStatus', label: 'From', render: (h) => h.fromStatus || '—' },
              { key: 'toStatus', label: 'To', render: (h) => h.toStatus || '—' },
              { key: 'comment', label: 'Comment', render: (h) => h.comment || '—' },
              {
                key: 'createdAt',
                label: 'Timestamp',
                render: (h) => new Date(h.createdAt).toLocaleString(),
              },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}
