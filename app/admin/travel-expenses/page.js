import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export const dynamic = 'force-dynamic';

export default async function AdminTravelExpensesPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return (
    <ModuleScaffold
      title="Travel & Expense Settlement"
      subtitle="Review manager-approved expense claims, verify receipts, and authorize payouts."
      breadcrumbs={[
        { label: 'Admin Portal', href: '/admin/dashboard' },
        { label: 'Travel & Expenses' },
      ]}
      plannedCapabilities={[
        'Finance approval queue for travel advances and expense claims',
        'Receipt attachment inspection and policy limit checks',
        'Batch reimbursement payout export',
        'Department spend and travel budget analytics',
      ]}
    />
  );
}
