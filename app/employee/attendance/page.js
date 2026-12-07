import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export default function EmployeeAttendancePage() {
  return (
    <ModuleScaffold
      title="Attendance Management"
      subtitle="Check in/out for your shift, review daily logs, and submit regularization requests."
      breadcrumbs={[
        { label: 'Employee Portal', href: '/employee/dashboard' },
        { label: 'Attendance Management' },
      ]}
      plannedCapabilities={[
        'Shift check-in and check-out with geofence & selfie verification',
        'Daily and monthly attendance log timeline',
        'Single open-session enforcement per employee',
        'Regularization and missed-punch request workflow',
      ]}
    />
  );
}
