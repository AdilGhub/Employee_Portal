'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  CheckCircle2,
  Clock,
  FileCheck2,
  History,
  MapPin,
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
  LoadingSkeleton,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
  Tabs,
} from '../ui';

function formatMinutesOfDay(mins) {
  if (mins === null || mins === undefined) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatDuration(mins) {
  if (!mins || mins <= 0) return '0h 0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function formatTimestamp(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function statusVariant(status) {
  switch (status) {
    case 'PRESENT':
    case 'VERIFIED':
    case 'APPROVED':
      return 'success';
    case 'LATE':
    case 'EARLY_DEPARTURE':
    case 'HALF_DAY':
    case 'OUTSIDE_GEOFENCE':
    case 'PENDING_MANAGER':
    case 'PENDING_HR':
      return 'warning';
    case 'ABSENT':
    case 'REJECTED':
    case 'POOR_ACCURACY':
    case 'MISSING_LOCATION':
      return 'danger';
    case 'WFH':
    case 'ON_LEAVE':
      return 'teal';
    default:
      return 'info';
  }
}

export default function EmployeeAttendanceClient({ user }) {
  const [dashboard, setDashboard] = useState(null);
  const [teamData, setTeamData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState('today');

  // Camera modal state (only activated on explicit user action)
  const [cameraModal, setCameraModal] = useState(null); // 'check-in' | 'check-out' | null
  const [selfieDataUrl, setSelfieDataUrl] = useState('');
  const [cameraError, setCameraError] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const isManager = user.role === 'MANAGER' || user.role === 'HR_ADMIN' || user.role === 'SUPER_ADMIN';

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/attendance/dashboard', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load attendance dashboard.');
      setDashboard(data.dashboard);

      if (isManager) {
        const teamRes = await fetch('/api/attendance/team', { cache: 'no-store' });
        if (teamRes.ok) {
          setTeamData(await teamRes.json());
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [isManager]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  async function requestLocation() {
    if (!navigator?.geolocation) {
      throw new Error('Browser geolocation is not supported on this device.');
    }
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy,
          });
        },
        (err) => {
          if (err.code === 1) {
            reject(new Error('Location permission was denied. Enable location access to continue.'));
          } else {
            reject(new Error('Unable to determine your current location. Please try again.'));
          }
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
      );
    });
  }

  async function openCameraForAction(action) {
    setCameraError('');
    setSelfieDataUrl('');
    setCameraModal(action);
    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        setCameraError('Browser camera API is not supported on this device.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCameraError('Camera permission was denied or no camera is available.');
    }
  }

  function captureSelfieFrame() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setCameraError('Camera preview is not ready yet.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(640, video.videoWidth);
    canvas.height = Math.round((canvas.width / video.videoWidth) * video.videoHeight);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setSelfieDataUrl(dataUrl);
    stopCamera();
  }

  async function executeAttendanceAction(action, capturedSelfie = null) {
    setSubmitting(true);
    try {
      let location = null;
      if (dashboard?.policy?.requireLocation) {
        location = await requestLocation();
      }
      const endpoint =
        action === 'check-in' ? '/api/attendance/check-in' : '/api/attendance/check-out';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: 'WEB',
          location,
          selfieDataUrl: capturedSelfie || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Attendance action failed.');
      }
      toast.success(action === 'check-in' ? 'Checked in successfully.' : 'Checked out successfully.');
      setCameraModal(null);
      setSelfieDataUrl('');
      stopCamera();
      await loadDashboard();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleActionClick(action) {
    if (dashboard?.policy?.requireSelfie) {
      openCameraForAction(action);
    } else {
      executeAttendanceAction(action, null);
    }
  }

  if (loading) {
    return (
      <div>
        <PageHeader
          title="Attendance Management"
          subtitle="Check in/out for your shift, review daily logs, and submit regularization requests."
          breadcrumbs={[{ label: 'Employee Portal', href: '/employee/dashboard' }, { label: 'Attendance' }]}
        />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader
          title="Attendance Management"
          breadcrumbs={[{ label: 'Employee Portal', href: '/employee/dashboard' }, { label: 'Attendance' }]}
        />
        <ErrorState message={error} onRetry={loadDashboard} />
      </div>
    );
  }

  const { policy, assignedShift, activeRecord, dayContext, recentRecords = [], pendingRegularizations = [] } =
    dashboard || {};
  const canCheckIn = !activeRecord?.checkInAt;
  const canCheckOut = Boolean(activeRecord?.checkInAt && !activeRecord?.checkOutAt);

  const tabs = [
    { id: 'today', label: 'Today & Recent Logs' },
    ...(isManager ? [{ id: 'team', label: `Team Attendance (${teamData?.summary?.totalTeam || 0})` }] : []),
  ];

  return (
    <div>
      <PageHeader
        title="Attendance Management"
        subtitle={`Company Date: ${dashboard?.todayKey || '—'} • Timezone-aware server attendance`}
        breadcrumbs={[
          { label: 'Employee Portal', href: '/employee/dashboard' },
          { label: 'Attendance Management' },
        ]}
        actions={
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Link href="/employee/attendance/history">
              <Button variant="secondary" size="sm">
                <History size={15} />
                Full History
              </Button>
            </Link>
            <Link href="/employee/attendance/regularization">
              <Button variant="secondary" size="sm">
                <FileCheck2 size={15} />
                Regularization
              </Button>
            </Link>
          </div>
        }
      />

      <div className="ds-stat-grid">
        <StatCard
          label="Today's Status"
          value={
            activeRecord?.status ||
            (dayContext?.approvedLeave
              ? 'ON_LEAVE'
              : dayContext?.approvedWfh
              ? 'WFH'
              : dayContext?.mandatoryHoliday
              ? 'HOLIDAY'
              : dayContext?.isWeeklyOff
              ? 'WEEKLY_OFF'
              : 'NOT CHECKED IN')
          }
          meta={
            activeRecord?.checkInAt
              ? `In: ${formatTimestamp(activeRecord.checkInAt)} • Out: ${formatTimestamp(activeRecord.checkOutAt)}`
              : 'Awaiting check-in'
          }
          icon={CheckCircle2}
          accent="teal"
        />
        <StatCard
          label="Assigned Shift"
          value={assignedShift ? assignedShift.name : 'Default (09:00–18:00)'}
          meta={
            assignedShift
              ? `${formatMinutesOfDay(assignedShift.startTimeMinutes)} – ${formatMinutesOfDay(assignedShift.endTimeMinutes)}`
              : 'No shift assignment on record'
          }
          icon={Clock}
        />
        <StatCard
          label="Worked Duration"
          value={formatDuration(activeRecord?.workedMinutes)}
          meta={
            activeRecord?.isLate
              ? `Late by ${activeRecord.lateMinutes}m`
              : activeRecord?.isEarlyDeparture
              ? `Early out by ${activeRecord.earlyDepartureMinutes}m`
              : 'On schedule'
          }
          icon={Clock}
          accent="teal"
        />
        <StatCard
          label="Geo & Selfie Policy"
          value={policy ? (policy.requireLocation ? 'Geo Required' : 'Geo Optional') : 'No Active Policy'}
          meta={
            policy
              ? `${policy.requireSelfie ? 'Selfie required' : 'Selfie optional'} • Max GPS ${policy.maxGpsAccuracyMeters}m`
              : 'Contact HR to activate policy'
          }
          icon={MapPin}
        />
      </div>

      <Card
        title="Clock In / Clock Out"
        subtitle="Official timestamps are recorded by the server. Browser location and camera are accessed only when you click an action."
        actions={
          activeRecord?.checkInGeoStatus && (
            <StatusBadge variant={statusVariant(activeRecord.checkInGeoStatus)}>
              Geo: {activeRecord.checkInGeoStatus}
            </StatusBadge>
          )
        }
      >
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <Button
            variant="primary"
            disabled={!canCheckIn || !policy || submitting}
            loading={submitting && canCheckIn}
            onClick={() => handleActionClick('check-in')}
          >
            <CheckCircle2 size={16} />
            Check In
          </Button>
          <Button
            variant="secondary"
            disabled={!canCheckOut || !policy || submitting}
            loading={submitting && canCheckOut}
            onClick={() => handleActionClick('check-out')}
          >
            <Clock size={16} />
            Check Out
          </Button>
          {activeRecord?.checkInSelfieFileId && (
            <a
              href={`/api/attendance/evidence/${activeRecord.checkInSelfieFileId}`}
              target="_blank"
              rel="noreferrer"
            >
              <Button variant="ghost" size="sm">
                <Camera size={14} />
                View Check-In Selfie
              </Button>
            </a>
          )}
        </div>

        {(dayContext?.approvedLeave || dayContext?.approvedWfh || dayContext?.mandatoryHoliday) && (
          <div style={{ marginTop: '0.85rem', fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            {dayContext.approvedLeave && (
              <span>
                Approved Leave today: <strong>{dayContext.approvedLeave.leaveType?.name}</strong> (
                {dayContext.approvedLeave.dayMode})
              </span>
            )}
            {dayContext.approvedWfh && (
              <span>Approved WFH today ({dayContext.approvedWfh.dayMode}) — office check-in not required.</span>
            )}
            {dayContext.mandatoryHoliday && (
              <span>Holiday today: {dayContext.mandatoryHoliday.name}</span>
            )}
          </div>
        )}
      </Card>

      <div style={{ marginTop: '1.25rem' }}>
        <Tabs tabs={tabs} activeTab={activeTab} onChange={setActiveTab} />
      </div>

      {activeTab === 'today' && (
        <div style={{ display: 'grid', gap: '1.25rem', marginTop: '1rem' }}>
          <Card title="Recent Attendance Records" subtitle="Last 14 days">
            <DataTable
              rows={recentRecords}
              rowKey="id"
              pageSize={7}
              columns={[
                { key: 'attendanceDateKey', label: 'Date' },
                {
                  key: 'shift',
                  label: 'Shift',
                  render: (r) => r.shift?.name || 'Default',
                },
                {
                  key: 'checkInAt',
                  label: 'Check In',
                  render: (r) => formatTimestamp(r.checkInAt),
                },
                {
                  key: 'checkOutAt',
                  label: 'Check Out',
                  render: (r) => formatTimestamp(r.checkOutAt),
                },
                {
                  key: 'workedMinutes',
                  label: 'Worked',
                  render: (r) => formatDuration(r.workedMinutes),
                },
                {
                  key: 'status',
                  label: 'Status',
                  render: (r) => (
                    <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge>
                  ),
                },
                {
                  key: 'checkInGeoStatus',
                  label: 'Geo',
                  render: (r) => (
                    <StatusBadge variant={statusVariant(r.checkInGeoStatus)}>
                      {r.checkInGeoStatus}
                    </StatusBadge>
                  ),
                },
              ]}
            />
          </Card>

          <Card
            title="Pending Regularization Requests"
            actions={
              <Link href="/employee/attendance/regularization">
                <Button variant="secondary" size="sm">
                  New Request
                </Button>
              </Link>
            }
          >
            {pendingRegularizations.length === 0 ? (
              <EmptyState
                icon={ShieldAlert}
                title="No pending regularizations"
                description="You have no open attendance regularization requests."
              />
            ) : (
              <DataTable
                rows={pendingRegularizations}
                rowKey="id"
                pageSize={5}
                columns={[
                  { key: 'attendanceDateKey', label: 'Date' },
                  { key: 'type', label: 'Type' },
                  { key: 'reason', label: 'Reason' },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (r) => (
                      <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge>
                    ),
                  },
                  {
                    key: 'actions',
                    label: 'Details',
                    render: (r) => (
                      <Link href={`/employee/attendance/regularization/${r.id}`}>
                        <Button variant="ghost" size="sm">
                          View
                        </Button>
                      </Link>
                    ),
                  },
                ]}
              />
            )}
          </Card>
        </div>
      )}

      {activeTab === 'team' && isManager && (
        <div style={{ display: 'grid', gap: '1.25rem', marginTop: '1rem' }}>
          <Card
            title="Team Attendance Overview"
            subtitle={`Direct reports: ${teamData?.summary?.totalTeam || 0} • Present: ${teamData?.summary?.present || 0} • Late: ${teamData?.summary?.late || 0} • Incomplete: ${teamData?.summary?.incomplete || 0}`}
            actions={
              <Link href="/employee/attendance/regularization">
                <Button variant="secondary" size="sm">
                  <Users size={15} />
                  Team Regularizations ({teamData?.regularizations?.filter((r) => r.status === 'PENDING_MANAGER').length || 0})
                </Button>
              </Link>
            }
          >
            <DataTable
              rows={teamData?.records || []}
              rowKey="id"
              searchable
              searchKeys={['attendanceDateKey']}
              columns={[
                { key: 'attendanceDateKey', label: 'Date' },
                {
                  key: 'employee',
                  label: 'Employee',
                  render: (r) => `${r.employee?.name || '—'} (${r.employee?.employeeId || ''})`,
                },
                {
                  key: 'checkInAt',
                  label: 'In',
                  render: (r) => formatTimestamp(r.checkInAt),
                },
                {
                  key: 'checkOutAt',
                  label: 'Out',
                  render: (r) => formatTimestamp(r.checkOutAt),
                },
                {
                  key: 'workedMinutes',
                  label: 'Worked',
                  render: (r) => formatDuration(r.workedMinutes),
                },
                {
                  key: 'status',
                  label: 'Status',
                  render: (r) => (
                    <StatusBadge variant={statusVariant(r.status)}>{r.status}</StatusBadge>
                  ),
                },
              ]}
            />
          </Card>
        </div>
      )}

      <Modal
        open={Boolean(cameraModal)}
        onClose={() => {
          stopCamera();
          setCameraModal(null);
        }}
        title="Selfie Attendance Evidence"
      >
        <div style={{ display: 'grid', gap: '0.85rem' }}>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            Your organization&apos;s active attendance policy requires a live photo for{' '}
            <strong>{cameraModal === 'check-in' ? 'check-in' : 'check-out'}</strong>. Photos are stored
            privately for verification and automatically purged after{' '}
            {policy?.selfieRetentionDays || 30} days. No facial recognition is performed.
          </p>
          {cameraError && <ErrorState message={cameraError} />}
          {!selfieDataUrl ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{ width: '100%', borderRadius: '0.5rem', background: '#111', maxHeight: 280 }}
            />
          ) : (
            <img
              src={selfieDataUrl}
              alt="Captured attendance selfie"
              style={{ width: '100%', borderRadius: '0.5rem', maxHeight: 280, objectFit: 'cover' }}
            />
          )}
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
            {!selfieDataUrl ? (
              <Button variant="primary" onClick={captureSelfieFrame} disabled={Boolean(cameraError)}>
                <Camera size={15} />
                Capture Photo
              </Button>
            ) : (
              <>
                <Button variant="secondary" onClick={() => openCameraForAction(cameraModal)}>
                  Retake
                </Button>
                <Button
                  variant="primary"
                  loading={submitting}
                  onClick={() => executeAttendanceAction(cameraModal, selfieDataUrl)}
                >
                  Confirm &amp; Submit
                </Button>
              </>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
