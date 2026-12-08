'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  Download,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Button,
  Card,
  DataTable,
  ErrorState,
  FormInput,
  FormSelect,
  FormTextarea,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Pagination,
  StatCard,
  StatusBadge,
  Tabs,
} from '../ui';

function fmtTime(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtMins(mins) {
  if (!mins || mins <= 0) return '0h 0m';
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function fmtShiftMins(m) {
  const h = Math.floor(Number(m || 0) / 60);
  const min = Number(m || 0) % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export default function AdminAttendanceClient() {
  const [tab, setTab] = useState('records');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Data collections
  const [records, setRecords] = useState([]);
  const [recPagination, setRecPagination] = useState({ page: 1, totalPages: 1, totalItems: 0 });
  const [policies, setPolicies] = useState([]);
  const [locations, setLocations] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [regularizations, setRegularizations] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [report, setReport] = useState(null);

  // Filters
  const [filters, setFilters] = useState({
    startDateKey: '',
    endDateKey: '',
    status: '',
    geoStatus: '',
    department: '',
  });

  // Correction modal
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [corrForm, setCorrForm] = useState({
    checkInTime: '',
    checkOutTime: '',
    status: '',
    reason: '',
  });

  // Forms
  const [policyForm, setPolicyForm] = useState({
    name: '',
    isActive: true,
    requireLocation: true,
    allowOutsideGeofence: false,
    maxGpsAccuracyMeters: 150,
    requireSelfie: false,
    selfieRetentionDays: 30,
    lateGraceMinutes: 15,
    earlyDepartureGraceMinutes: 15,
    minFullDayMinutes: 480,
    minHalfDayMinutes: 240,
    regularizationWindowDays: 15,
  });

  const [locForm, setLocForm] = useState({
    name: '',
    code: '',
    latitude: '',
    longitude: '',
    radiusMeters: 200,
    locationTag: '',
  });

  const [shiftForm, setShiftForm] = useState({
    code: '',
    name: '',
    startTimeMinutes: 540,
    endTimeMinutes: 1080,
    breakDurationMinutes: 60,
    graceMinutes: 15,
    workingDays: '1,2,3,4,5',
  });

  const [assignForm, setAssignForm] = useState({
    scope: 'EMPLOYEE',
    employeeId: '',
    departmentId: '',
    shiftId: '',
    effectiveFromDateKey: '',
  });

  const loadAll = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: '20' });
        if (filters.startDateKey) params.set('startDateKey', filters.startDateKey);
        if (filters.endDateKey) params.set('endDateKey', filters.endDateKey);
        if (filters.status) params.set('status', filters.status);
        if (filters.geoStatus) params.set('geoStatus', filters.geoStatus);
        if (filters.department) params.set('department', filters.department);

        const [recRes, polRes, locRes, shRes, asRes, regRes, empRes, deptRes, repRes] =
          await Promise.all([
            fetch(`/api/admin/attendance?${params.toString()}`, { cache: 'no-store' }),
            fetch('/api/admin/attendance/policies', { cache: 'no-store' }),
            fetch('/api/admin/attendance/locations', { cache: 'no-store' }),
            fetch('/api/admin/attendance/shifts', { cache: 'no-store' }),
            fetch('/api/admin/attendance/shift-assignments', { cache: 'no-store' }),
            fetch('/api/admin/attendance/regularizations', { cache: 'no-store' }),
            fetch('/api/employees', { cache: 'no-store' }),
            fetch('/api/admin/departments', { cache: 'no-store' }),
            fetch(`/api/admin/attendance/reports?${params.toString()}`, { cache: 'no-store' }),
          ]);

        const recJson = await recRes.json();
        if (!recRes.ok) throw new Error(recJson.error || 'Failed to load attendance data.');
        setRecords(recJson.records || []);
        setRecPagination(recJson.pagination || { page: 1, totalPages: 1, totalItems: 0 });

        if (polRes.ok) setPolicies((await polRes.json()).policies || []);
        if (locRes.ok) setLocations((await locRes.json()).locations || []);
        if (shRes.ok) setShifts((await shRes.json()).shifts || []);
        if (asRes.ok) setAssignments((await asRes.json()).assignments || []);
        if (regRes.ok) setRegularizations((await regRes.json()).regularizations || []);
        if (empRes.ok) setEmployees((await empRes.json()).employees || []);
        if (deptRes.ok) setDepartments((await deptRes.json()).departments || []);
        if (repRes.ok) setReport(await repRes.json());
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    },
    [filters]
  );

  useEffect(() => {
    loadAll(1);
  }, [loadAll]);

  async function postJson(url, method, body, okMsg) {
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed.');
      toast.success(okMsg);
      await loadAll(recPagination.page);
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    }
  }

  function openCorrectionModal(rec) {
    setSelectedRecord(rec);
    setCorrForm({
      checkInTime: rec.checkInAt ? new Date(rec.checkInAt).toISOString().slice(11, 16) : '',
      checkOutTime: rec.checkOutAt ? new Date(rec.checkOutAt).toISOString().slice(11, 16) : '',
      status: rec.status || 'PRESENT',
      reason: '',
    });
  }

  async function submitCorrection(e) {
    e.preventDefault();
    if (!selectedRecord) return;
    const d = selectedRecord.attendanceDateKey;
    const ok = await postJson(
      `/api/admin/attendance/${selectedRecord.id}/correct`,
      'PATCH',
      {
        checkInAt: corrForm.checkInTime ? new Date(`${d}T${corrForm.checkInTime}:00`).toISOString() : null,
        checkOutAt: corrForm.checkOutTime
          ? new Date(`${d}T${corrForm.checkOutTime}:00`).toISOString()
          : null,
        status: corrForm.status,
        reason: corrForm.reason,
      },
      'Attendance record corrected and audited.'
    );
    if (ok) setSelectedRecord(null);
  }

  async function handlePurgeSelfies() {
    await postJson(
      '/api/admin/attendance/selfies/purge',
      'POST',
      {},
      'Expired selfie evidence purged.'
    );
  }

  const tabs = [
    { id: 'records', label: 'Records & Corrections' },
    { id: 'shifts', label: 'Shifts & Assignments' },
    { id: 'locations', label: 'Work Locations' },
    { id: 'policies', label: 'Policies' },
    { id: 'regularizations', label: `Regularizations (${regularizations.filter((r) => r.status.startsWith('PENDING')).length})` },
    { id: 'reports', label: 'Reports & Export' },
  ];

  const activePolicy = policies.find((p) => p.isActive);

  return (
    <div>
      <PageHeader
        title="Attendance & Geo-Fence Administration"
        subtitle="Manage attendance policies, shifts, geo-fences, regularization approvals, and audited corrections."
        breadcrumbs={[
          { label: 'Admin Portal', href: '/admin/dashboard' },
          { label: 'Attendance Administration' },
        ]}
        actions={
          <Button variant="secondary" size="sm" onClick={() => loadAll(recPagination.page)}>
            <RefreshCw size={15} />
            Refresh
          </Button>
        }
      />

      <div className="ds-stat-grid">
        <StatCard
          label="Active Policy"
          value={activePolicy ? activePolicy.name : 'None'}
          meta={activePolicy ? `Geo: ${activePolicy.requireLocation ? 'Req' : 'Opt'} • Selfie: ${activePolicy.requireSelfie ? 'Req' : 'Opt'}` : 'Activate a policy'}
          icon={ShieldCheck}
          accent="teal"
        />
        <StatCard label="Work Locations" value={locations.filter((l) => l.isActive).length} meta={`${locations.length} configured`} icon={MapPin} />
        <StatCard label="Active Shifts" value={shifts.filter((s) => s.isActive).length} meta={`${assignments.length} assignments`} icon={RefreshCw} />
        <StatCard label="Records Loaded" value={recPagination.totalItems} meta={`Present: ${report?.summary?.present || 0} • Late: ${report?.summary?.late || 0}`} icon={ShieldCheck} accent="teal" />
      </div>

      <Tabs tabs={tabs} activeTab={tab} onChange={setTab} />

      {error ? (
        <ErrorState message={error} onRetry={() => loadAll(1)} />
      ) : loading ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div style={{ marginTop: '1rem', display: 'grid', gap: '1.25rem' }}>
          {tab === 'records' && (
            <>
              <Card title="Search & Filter Attendance">
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}>
                  <FormInput label="From Date" type="date" value={filters.startDateKey} onChange={(e) => setFilters({ ...filters, startDateKey: e.target.value })} />
                  <FormInput label="To Date" type="date" value={filters.endDateKey} onChange={(e) => setFilters({ ...filters, endDateKey: e.target.value })} />
                  <FormSelect
                    label="Status"
                    value={filters.status}
                    onChange={(e) => setFilters({ ...filters, status: e.target.value })}
                    options={[
                      { value: '', label: 'All' },
                      { value: 'PRESENT', label: 'PRESENT' },
                      { value: 'LATE', label: 'LATE' },
                      { value: 'EARLY_DEPARTURE', label: 'EARLY_DEPARTURE' },
                      { value: 'HALF_DAY', label: 'HALF_DAY' },
                      { value: 'INCOMPLETE', label: 'INCOMPLETE' },
                      { value: 'ABSENT', label: 'ABSENT' },
                    ]}
                  />
                  <FormSelect
                    label="Geo Validation"
                    value={filters.geoStatus}
                    onChange={(e) => setFilters({ ...filters, geoStatus: e.target.value })}
                    options={[
                      { value: '', label: 'All' },
                      { value: 'VERIFIED', label: 'VERIFIED' },
                      { value: 'OUTSIDE_GEOFENCE', label: 'OUTSIDE_GEOFENCE' },
                      { value: 'NOT_REQUIRED', label: 'NOT_REQUIRED' },
                    ]}
                  />
                  <Button variant="primary" onClick={() => loadAll(1)}>Apply Filters</Button>
                </div>
              </Card>

              <Card title="Attendance Records">
                <DataTable
                  rows={records}
                  rowKey="id"
                  pageSize={20}
                  columns={[
                    { key: 'attendanceDateKey', label: 'Date' },
                    {
                      key: 'employee',
                      label: 'Employee',
                      render: (r) => `${r.employee?.name || '—'} (${r.employee?.employeeId || ''})`,
                    },
                    { key: 'shift', label: 'Shift', render: (r) => r.shift?.name || 'Default' },
                    { key: 'checkInAt', label: 'In', render: (r) => fmtTime(r.checkInAt) },
                    { key: 'checkOutAt', label: 'Out', render: (r) => fmtTime(r.checkOutAt) },
                    { key: 'workedMinutes', label: 'Worked', render: (r) => fmtMins(r.workedMinutes) },
                    {
                      key: 'status',
                      label: 'Status',
                      render: (r) => (
                        <StatusBadge variant={r.status === 'PRESENT' ? 'success' : r.status === 'ABSENT' ? 'danger' : 'warning'}>
                          {r.status}
                        </StatusBadge>
                      ),
                    },
                    { key: 'checkInGeoStatus', label: 'Geo' },
                    {
                      key: 'actions',
                      label: 'Actions',
                      render: (r) => (
                        <div style={{ display: 'flex', gap: '0.35rem' }}>
                          <Button variant="secondary" size="sm" onClick={() => openCorrectionModal(r)}>
                            Correct
                          </Button>
                          {r.checkInSelfieFileId && (
                            <a href={`/api/attendance/evidence/${r.checkInSelfieFileId}`} target="_blank" rel="noreferrer">
                              <Button variant="ghost" size="sm"><Camera size={14} /></Button>
                            </a>
                          )}
                        </div>
                      ),
                    },
                  ]}
                />
                <Pagination
                  page={recPagination.page}
                  totalPages={recPagination.totalPages}
                  totalItems={recPagination.totalItems}
                  onPageChange={(p) => loadAll(p)}
                />
              </Card>
            </>
          )}

          {tab === 'shifts' && (
            <>
              <Card title="Create Shift">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const days = shiftForm.workingDays.split(',').map((d) => Number(d.trim())).filter((n) => !Number.isNaN(n));
                    const ok = await postJson(
                      '/api/admin/attendance/shifts',
                      'POST',
                      {
                        ...shiftForm,
                        startTimeMinutes: Number(shiftForm.startTimeMinutes),
                        endTimeMinutes: Number(shiftForm.endTimeMinutes),
                        breakDurationMinutes: Number(shiftForm.breakDurationMinutes),
                        graceMinutes: Number(shiftForm.graceMinutes),
                        workingDays: days,
                      },
                      'Shift created.'
                    );
                    if (ok) setShiftForm({ ...shiftForm, code: '', name: '' });
                  }}
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
                >
                  <FormInput label="Code" required value={shiftForm.code} onChange={(e) => setShiftForm({ ...shiftForm, code: e.target.value })} placeholder="DAY_SHIFT" />
                  <FormInput label="Name" required value={shiftForm.name} onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })} placeholder="Day Shift (09:00-18:00)" />
                  <FormInput label="Start (min 0-1439)" type="number" required value={shiftForm.startTimeMinutes} onChange={(e) => setShiftForm({ ...shiftForm, startTimeMinutes: e.target.value })} />
                  <FormInput label="End (min 0-1439)" type="number" required value={shiftForm.endTimeMinutes} onChange={(e) => setShiftForm({ ...shiftForm, endTimeMinutes: e.target.value })} />
                  <FormInput label="Break (min)" type="number" value={shiftForm.breakDurationMinutes} onChange={(e) => setShiftForm({ ...shiftForm, breakDurationMinutes: e.target.value })} />
                  <FormInput label="Grace (min)" type="number" value={shiftForm.graceMinutes} onChange={(e) => setShiftForm({ ...shiftForm, graceMinutes: e.target.value })} />
                  <FormInput label="Working Days (0-6)" value={shiftForm.workingDays} onChange={(e) => setShiftForm({ ...shiftForm, workingDays: e.target.value })} />
                  <Button type="submit" variant="primary"><Plus size={15} /> Create Shift</Button>
                </form>
              </Card>

              <Card title="Configured Shifts">
                <DataTable
                  rows={shifts}
                  rowKey="id"
                  columns={[
                    { key: 'code', label: 'Code' },
                    { key: 'name', label: 'Name' },
                    {
                      key: 'window',
                      label: 'Hours',
                      render: (s) => `${fmtShiftMins(s.startTimeMinutes)} – ${fmtShiftMins(s.endTimeMinutes)}${s.endTimeMinutes <= s.startTimeMinutes ? ' (+1d)' : ''}`,
                    },
                    { key: 'breakDurationMinutes', label: 'Break (m)' },
                    { key: 'graceMinutes', label: 'Grace (m)' },
                    {
                      key: 'isActive',
                      label: 'Active',
                      render: (s) => (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            postJson(`/api/admin/attendance/shifts/${s.id}`, 'PATCH', { isActive: !s.isActive }, 'Shift updated.')
                          }
                        >
                          {s.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      ),
                    },
                  ]}
                />
              </Card>

              <Card title="Assign Shift">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    postJson('/api/admin/attendance/shift-assignments', 'POST', assignForm, 'Shift assigned.');
                  }}
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
                >
                  <FormSelect
                    label="Scope"
                    value={assignForm.scope}
                    onChange={(e) => setAssignForm({ ...assignForm, scope: e.target.value })}
                    options={[
                      { value: 'EMPLOYEE', label: 'Employee' },
                      { value: 'DEPARTMENT', label: 'Department' },
                    ]}
                  />
                  {assignForm.scope === 'EMPLOYEE' ? (
                    <FormSelect
                      label="Employee"
                      value={assignForm.employeeId}
                      onChange={(e) => setAssignForm({ ...assignForm, employeeId: e.target.value })}
                      options={[
                        { value: '', label: 'Select Employee' },
                        ...employees.map((emp) => ({ value: emp.id, label: `${emp.name} (${emp.employeeId})` })),
                      ]}
                    />
                  ) : (
                    <FormSelect
                      label="Department"
                      value={assignForm.departmentId}
                      onChange={(e) => setAssignForm({ ...assignForm, departmentId: e.target.value })}
                      options={[
                        { value: '', label: 'Select Department' },
                        ...departments.map((d) => ({ value: d.id, label: `${d.name} (${d.code})` })),
                      ]}
                    />
                  )}
                  <FormSelect
                    label="Shift"
                    value={assignForm.shiftId}
                    onChange={(e) => setAssignForm({ ...assignForm, shiftId: e.target.value })}
                    options={[
                      { value: '', label: 'Select Shift' },
                      ...shifts.filter((s) => s.isActive).map((s) => ({ value: s.id, label: s.name })),
                    ]}
                  />
                  <FormInput label="Effective From" type="date" required value={assignForm.effectiveFromDateKey} onChange={(e) => setAssignForm({ ...assignForm, effectiveFromDateKey: e.target.value })} />
                  <Button type="submit" variant="primary">Assign Shift</Button>
                </form>
              </Card>

              <Card title="Shift Assignment History">
                <DataTable
                  rows={assignments}
                  rowKey="id"
                  columns={[
                    { key: 'scope', label: 'Scope' },
                    {
                      key: 'target',
                      label: 'Target',
                      render: (a) => a.employee ? `${a.employee.name} (${a.employee.employeeId})` : a.department?.name || '—',
                    },
                    { key: 'shift', label: 'Shift', render: (a) => a.shift?.name || '—' },
                    { key: 'effectiveFromDateKey', label: 'Effective From' },
                    { key: 'effectiveToDateKey', label: 'Effective To', render: (a) => a.effectiveToDateKey || 'Open' },
                  ]}
                />
              </Card>
            </>
          )}

          {tab === 'locations' && (
            <>
              <Card title="Create Work Location (Geo-Fence)">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ok = await postJson(
                      '/api/admin/attendance/locations',
                      'POST',
                      {
                        ...locForm,
                        latitude: Number(locForm.latitude),
                        longitude: Number(locForm.longitude),
                        radiusMeters: Number(locForm.radiusMeters),
                      },
                      'Work location created.'
                    );
                    if (ok) setLocForm({ name: '', code: '', latitude: '', longitude: '', radiusMeters: 200, locationTag: '' });
                  }}
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
                >
                  <FormInput label="Name" required value={locForm.name} onChange={(e) => setLocForm({ ...locForm, name: e.target.value })} placeholder="BLR HQ" />
                  <FormInput label="Code" required value={locForm.code} onChange={(e) => setLocForm({ ...locForm, code: e.target.value })} placeholder="BLR_HQ" />
                  <FormInput label="Latitude" type="number" step="any" required value={locForm.latitude} onChange={(e) => setLocForm({ ...locForm, latitude: e.target.value })} />
                  <FormInput label="Longitude" type="number" step="any" required value={locForm.longitude} onChange={(e) => setLocForm({ ...locForm, longitude: e.target.value })} />
                  <FormInput label="Radius (m)" type="number" required value={locForm.radiusMeters} onChange={(e) => setLocForm({ ...locForm, radiusMeters: e.target.value })} />
                  <FormInput label="Location Tag (optional)" value={locForm.locationTag} onChange={(e) => setLocForm({ ...locForm, locationTag: e.target.value })} placeholder="BLR" />
                  <Button type="submit" variant="primary"><Plus size={15} /> Add Location</Button>
                </form>
              </Card>

              <Card title="Work Locations">
                <DataTable
                  rows={locations}
                  rowKey="id"
                  columns={[
                    { key: 'code', label: 'Code' },
                    { key: 'name', label: 'Name' },
                    { key: 'coords', label: 'Coordinates', render: (l) => `${l.latitude}, ${l.longitude}` },
                    { key: 'radiusMeters', label: 'Radius (m)' },
                    { key: 'locationTag', label: 'Scope Tag', render: (l) => l.locationTag || 'ALL' },
                    {
                      key: 'isActive',
                      label: 'Status',
                      render: (l) => (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            postJson(`/api/admin/attendance/locations/${l.id}`, 'PATCH', { isActive: !l.isActive }, 'Location updated.')
                          }
                        >
                          {l.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      ),
                    },
                  ]}
                />
              </Card>
            </>
          )}

          {tab === 'policies' && (
            <>
              <Card
                title="Create Attendance Policy"
                actions={
                  <Button variant="secondary" size="sm" onClick={handlePurgeSelfies}>
                    <Trash2 size={14} />
                    Purge Expired Selfies
                  </Button>
                }
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    postJson(
                      '/api/admin/attendance/policies',
                      'POST',
                      {
                        ...policyForm,
                        maxGpsAccuracyMeters: Number(policyForm.maxGpsAccuracyMeters),
                        selfieRetentionDays: Number(policyForm.selfieRetentionDays),
                        lateGraceMinutes: Number(policyForm.lateGraceMinutes),
                        earlyDepartureGraceMinutes: Number(policyForm.earlyDepartureGraceMinutes),
                        minFullDayMinutes: Number(policyForm.minFullDayMinutes),
                        minHalfDayMinutes: Number(policyForm.minHalfDayMinutes),
                        regularizationWindowDays: Number(policyForm.regularizationWindowDays),
                      },
                      'Attendance policy created.'
                    );
                  }}
                  style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', alignItems: 'flex-end' }}
                >
                  <FormInput label="Policy Name" required value={policyForm.name} onChange={(e) => setPolicyForm({ ...policyForm, name: e.target.value })} placeholder="Standard Office Policy" />
                  <FormSelect label="Require Location" value={String(policyForm.requireLocation)} onChange={(e) => setPolicyForm({ ...policyForm, requireLocation: e.target.value === 'true' })} options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]} />
                  <FormSelect label="Allow Outside Geofence" value={String(policyForm.allowOutsideGeofence)} onChange={(e) => setPolicyForm({ ...policyForm, allowOutsideGeofence: e.target.value === 'true' })} options={[{ value: 'false', label: 'Block' }, { value: 'true', label: 'Flag & Allow' }]} />
                  <FormSelect label="Require Selfie" value={String(policyForm.requireSelfie)} onChange={(e) => setPolicyForm({ ...policyForm, requireSelfie: e.target.value === 'true' })} options={[{ value: 'false', label: 'Optional' }, { value: 'true', label: 'Required' }]} />
                  <FormInput label="Selfie Retention (days)" type="number" value={policyForm.selfieRetentionDays} onChange={(e) => setPolicyForm({ ...policyForm, selfieRetentionDays: e.target.value })} />
                  <FormInput label="Max GPS Accuracy (m)" type="number" value={policyForm.maxGpsAccuracyMeters} onChange={(e) => setPolicyForm({ ...policyForm, maxGpsAccuracyMeters: e.target.value })} />
                  <FormInput label="Late Grace (min)" type="number" value={policyForm.lateGraceMinutes} onChange={(e) => setPolicyForm({ ...policyForm, lateGraceMinutes: e.target.value })} />
                  <FormInput label="Min Full Day (min)" type="number" value={policyForm.minFullDayMinutes} onChange={(e) => setPolicyForm({ ...policyForm, minFullDayMinutes: e.target.value })} />
                  <Button type="submit" variant="primary"><Plus size={15} /> Save Policy</Button>
                </form>
              </Card>

              <Card title="Attendance Policies">
                <DataTable
                  rows={policies}
                  rowKey="id"
                  columns={[
                    { key: 'name', label: 'Name' },
                    { key: 'requireLocation', label: 'Geo Req', render: (p) => (p.requireLocation ? 'Yes' : 'No') },
                    { key: 'requireSelfie', label: 'Selfie Req', render: (p) => (p.requireSelfie ? 'Yes' : 'No') },
                    { key: 'selfieRetentionDays', label: 'Selfie Retention (d)' },
                    { key: 'lateGraceMinutes', label: 'Grace (m)' },
                    {
                      key: 'isActive',
                      label: 'Active',
                      render: (p) => (
                        <Button
                          variant={p.isActive ? 'primary' : 'secondary'}
                          size="sm"
                          onClick={() =>
                            postJson(`/api/admin/attendance/policies/${p.id}`, 'PATCH', { isActive: !p.isActive }, 'Policy updated.')
                          }
                        >
                          {p.isActive ? 'Active (Deactivate)' : 'Activate'}
                        </Button>
                      ),
                    },
                  ]}
                />
              </Card>
            </>
          )}

          {tab === 'regularizations' && (
            <Card title="Organization Regularization Requests">
              <DataTable
                rows={regularizations}
                rowKey="id"
                columns={[
                  { key: 'attendanceDateKey', label: 'Date' },
                  {
                    key: 'employee',
                    label: 'Employee',
                    render: (r) => `${r.employee?.name || '—'} (${r.employee?.employeeId || ''})`,
                  },
                  { key: 'type', label: 'Type' },
                  { key: 'reason', label: 'Reason' },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (r) => <StatusBadge variant={r.status === 'APPROVED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'warning'}>{r.status}</StatusBadge>,
                  },
                  {
                    key: 'actions',
                    label: 'Review',
                    render: (r) => (
                      <Link href={`/employee/attendance/regularization/${r.id}`}>
                        <Button variant="secondary" size="sm">Open</Button>
                      </Link>
                    ),
                  },
                ]}
              />
            </Card>
          )}

          {tab === 'reports' && (
            <Card
              title="Attendance Summary & CSV Export"
              actions={
                <a
                  href={`/api/admin/attendance/reports?format=csv&startDateKey=${encodeURIComponent(filters.startDateKey)}&endDateKey=${encodeURIComponent(filters.endDateKey)}&department=${encodeURIComponent(filters.department)}`}
                >
                  <Button variant="primary" size="sm">
                    <Download size={15} />
                    Export CSV
                  </Button>
                </a>
              }
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem' }}>
                <div><strong>Total Records:</strong> {report?.summary?.totalRecords || 0}</div>
                <div><strong>Present:</strong> {report?.summary?.present || 0}</div>
                <div><strong>Late:</strong> {report?.summary?.late || 0}</div>
                <div><strong>Early Departure:</strong> {report?.summary?.earlyDeparture || 0}</div>
                <div><strong>Half Day:</strong> {report?.summary?.halfDay || 0}</div>
                <div><strong>Incomplete:</strong> {report?.summary?.incomplete || 0}</div>
                <div><strong>Absent:</strong> {report?.summary?.absent || 0}</div>
                <div><strong>Total Worked:</strong> {fmtMins(report?.summary?.totalWorkedMinutes)}</div>
              </div>
            </Card>
          )}
        </div>
      )}

      <Modal open={Boolean(selectedRecord)} onClose={() => setSelectedRecord(null)} title="Audited HR Attendance Correction">
        {selectedRecord && (
          <form onSubmit={submitCorrection} style={{ display: 'grid', gap: '0.75rem' }}>
            <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
              Employee: <strong>{selectedRecord.employee?.name}</strong> • Date: <strong>{selectedRecord.attendanceDateKey}</strong>
            </div>
            <FormInput label="Check-In Time" type="time" value={corrForm.checkInTime} onChange={(e) => setCorrForm({ ...corrForm, checkInTime: e.target.value })} />
            <FormInput label="Check-Out Time" type="time" value={corrForm.checkOutTime} onChange={(e) => setCorrForm({ ...corrForm, checkOutTime: e.target.value })} />
            <FormSelect
              label="Status"
              value={corrForm.status}
              onChange={(e) => setCorrForm({ ...corrForm, status: e.target.value })}
              options={[
                { value: 'PRESENT', label: 'PRESENT' },
                { value: 'LATE', label: 'LATE' },
                { value: 'EARLY_DEPARTURE', label: 'EARLY_DEPARTURE' },
                { value: 'HALF_DAY', label: 'HALF_DAY' },
                { value: 'INCOMPLETE', label: 'INCOMPLETE' },
                { value: 'ABSENT', label: 'ABSENT' },
              ]}
            />
            <FormTextarea label="Correction Reason (Audit Log)" required value={corrForm.reason} onChange={(e) => setCorrForm({ ...corrForm, reason: e.target.value })} />
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <Button variant="secondary" onClick={() => setSelectedRecord(null)}>Cancel</Button>
              <Button type="submit" variant="primary">Save Audited Correction</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
