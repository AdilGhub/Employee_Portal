import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export const dynamic = 'force-dynamic';

export default async function AdminAttendancePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return (
    <ModuleScaffold
      title="Attendance & Shift Operations"
      subtitle="Configure geofence policies, shift schedules, and review attendance exceptions."
      breadcrumbs={[
        { label: 'Admin Portal', href: '/admin/dashboard' },
        { label: 'Attendance Operations' },
      ]}
      plannedCapabilities={[
        'Office geofence coordinates and radius configuration',
        'Shift definitions and multi-session attendance rules',
        'Regularization queue and late/missed punch exception review',
        'Selfie verification asset audit via FileAsset',
      ]}
    />
  );
}
