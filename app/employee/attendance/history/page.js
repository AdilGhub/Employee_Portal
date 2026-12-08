'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import {
  Button,
  Card,
  DataTable,
  ErrorState,
  FormInput,
  PageHeader,
  Pagination,
  StatusBadge,
} from '../../../../components/ui';

function formatTimestamp(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDuration(mins) {
  if (!mins || mins <= 0) return '0h 0m';
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export default function AttendanceHistoryPage() {
  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [startDateKey, setStartDateKey] = useState('');
  const [endDateKey, setEndDateKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHistory = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: '15' });
        if (startDateKey) params.set('startDateKey', startDateKey);
        if (endDateKey) params.set('endDateKey', endDateKey);

        const res = await fetch(`/api/attendance/history?${params.toString()}`, {
          cache: 'no-store',
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load history.');
        setRecords(data.records || []);
        setPagination(data.pagination || { page: 1, totalPages: 1, totalItems: 0 });
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [startDateKey, endDateKey]
  );

  useEffect(() => {
    loadHistory(1);
  }, [loadHistory]);

  return (
    <div>
      <PageHeader
        title="Attendance History"
        subtitle="Review your complete attendance log, working hours, and geo-verification records."
        breadcrumbs={[
          { label: 'Employee Portal', href: '/employee/dashboard' },
          { label: 'Attendance', href: '/employee/attendance' },
          { label: 'History' },
        ]}
        actions={
          <Link href="/employee/attendance">
            <Button variant="secondary" size="sm">
              <ArrowLeft size={15} />
              Back to Dashboard
            </Button>
          </Link>
        }
      />

      <Card title="Filter by Date Range">
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <FormInput
            label="From Date"
            type="date"
            value={startDateKey}
            onChange={(e) => setStartDateKey(e.target.value)}
          />
          <FormInput
            label="To Date"
            type="date"
            value={endDateKey}
            onChange={(e) => setEndDateKey(e.target.value)}
          />
          <Button variant="primary" onClick={() => loadHistory(1)}>
            Apply
          </Button>
        </div>
      </Card>

      <div style={{ marginTop: '1.25rem' }}>
        {error ? (
          <ErrorState message={error} onRetry={() => loadHistory(1)} />
        ) : (
          <Card title="Attendance Log">
            <DataTable
              rows={records}
              rowKey="id"
              loading={loading}
              pageSize={15}
              columns={[
                { key: 'attendanceDateKey', label: 'Date' },
                { key: 'shift', label: 'Shift', render: (r) => r.shift?.name || 'Default' },
                { key: 'checkInAt', label: 'Check In', render: (r) => formatTimestamp(r.checkInAt) },
                { key: 'checkOutAt', label: 'Check Out', render: (r) => formatTimestamp(r.checkOutAt) },
                { key: 'workedMinutes', label: 'Worked', render: (r) => formatDuration(r.workedMinutes) },
                {
                  key: 'status',
                  label: 'Status',
                  render: (r) => (
                    <StatusBadge
                      variant={
                        r.status === 'PRESENT'
                          ? 'success'
                          : r.status === 'ABSENT'
                          ? 'danger'
                          : 'warning'
                      }
                    >
                      {r.status}
                    </StatusBadge>
                  ),
                },
                {
                  key: 'isRegularized',
                  label: 'Regularized',
                  render: (r) => (r.isRegularized ? 'Yes' : 'No'),
                },
              ]}
            />
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.totalItems}
              onPageChange={(p) => loadHistory(p)}
            />
          </Card>
        )}
      </div>
    </div>
  );
}
