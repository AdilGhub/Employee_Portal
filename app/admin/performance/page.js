import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export const dynamic = 'force-dynamic';

export default async function AdminPerformancePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return (
    <ModuleScaffold
      title="Performance Cycles"
      subtitle="Launch appraisal cycles, track completion rates, and calibrate review outcomes."
      breadcrumbs={[
        { label: 'Admin Portal', href: '/admin/dashboard' },
        { label: 'Performance Cycles' },
      ]}
      plannedCapabilities={[
        'Quarterly and annual appraisal cycle configuration',
        'Completion tracking across departments and managers',
        'Rating calibration and moderation workflows',
        'Goal alignment templates',
      ]}
    />
  );
}
