import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import { isAdminRole } from '../../../lib/rbac';
import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export const dynamic = 'force-dynamic';

export default async function AdminTicketsPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!isAdminRole(user.role)) redirect('/unauthorized');

  return (
    <ModuleScaffold
      title="Service Desk Operations"
      subtitle="Triage, assign, and resolve employee IT, HR, and facilities support tickets."
      breadcrumbs={[
        { label: 'Admin Portal', href: '/admin/dashboard' },
        { label: 'Service Desk' },
      ]}
      plannedCapabilities={[
        'Queue triage by category (IT, HR, Facilities) and SLA priority',
        'Agent assignment, internal notes, and resolution tracking',
        'Hardware/access provisioning request workflows',
        'SLA breach alerts and resolution metrics',
      ]}
    />
  );
}
