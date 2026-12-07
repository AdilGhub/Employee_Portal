import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export const dynamic = 'force-dynamic';

export default async function AdminEngagementPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return (
    <ModuleScaffold
      title="Engagement & Announcements"
      subtitle="Publish company announcements, manage pulse surveys, and review aggregated sentiment."
      breadcrumbs={[
        { label: 'Admin Portal', href: '/admin/dashboard' },
        { label: 'Engagement' },
      ]}
      plannedCapabilities={[
        'Company-wide and department-targeted announcements',
        'Anonymous pulse survey builder with privacy thresholds',
        'Aggregated engagement analytics',
        'Recognition program moderation',
      ]}
    />
  );
}
