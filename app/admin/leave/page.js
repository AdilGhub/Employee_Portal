import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export const dynamic = 'force-dynamic';

export default async function AdminLeavePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return (
    <ModuleScaffold
      title="Leave Governance"
      subtitle="Configure leave types, accrual policies, holiday calendars, and organization-wide balances."
      breadcrumbs={[
        { label: 'Admin Portal', href: '/admin/dashboard' },
        { label: 'Leave Governance' },
      ]}
      plannedCapabilities={[
        'Leave policy & annual accrual rule configuration',
        'Company holiday calendar management by region',
        'Escalated leave approval overrides and carry-forward runs',
        'Department-level absence analytics',
      ]}
    />
  );
}
