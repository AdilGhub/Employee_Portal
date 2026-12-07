import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export const dynamic = 'force-dynamic';

export default async function AdminRolesPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return (
    <ModuleScaffold
      title="Roles & Access Control"
      subtitle="Inspect role assignments, portal capabilities, and administrative boundaries."
      breadcrumbs={[
        { label: 'Admin Portal', href: '/admin/dashboard' },
        { label: 'Roles & Access' },
      ]}
      plannedCapabilities={[
        'Role matrix across EMPLOYEE, MANAGER, HR_ADMIN, FINANCE_ADMIN, IT_ADMIN, SUPER_ADMIN',
        'Protected admin role assignment guardrails (HR_ADMIN cannot alter ADMIN_PORTAL_ROLES)',
        'Active session inspection and global tokenVersion revocation',
        'Invitation & onboarding role-provisioning rules',
      ]}
    />
  );
}
