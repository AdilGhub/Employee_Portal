import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export const dynamic = 'force-dynamic';

export default async function AdminOrganizationPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return (
    <ModuleScaffold
      title="Organization & Departments"
      subtitle="Manage departments, reporting lines, and organizational structure."
      breadcrumbs={[
        { label: 'Admin Portal', href: '/admin/dashboard' },
        { label: 'Organization' },
      ]}
      plannedCapabilities={[
        'Department creation, leadership assignment, and cost-center mapping',
        'Reporting manager assignment and org chart governance',
        'Work location and shift policy assignment by department',
        'Organization-wide headcount breakdown',
      ]}
    />
  );
}
