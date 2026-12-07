import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export const dynamic = 'force-dynamic';

export default async function AdminPayrollPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return (
    <ModuleScaffold
      title="Payroll Management"
      subtitle="Manage salary structures, monthly pay runs, tax deductions, and payslip disbursement."
      breadcrumbs={[
        { label: 'Admin Portal', href: '/admin/dashboard' },
        { label: 'Payroll' },
      ]}
      plannedCapabilities={[
        'Restricted access: FINANCE_ADMIN & SUPER_ADMIN only (HR_ADMIN blocked)',
        'Monthly payroll run calculation and approval workflow',
        'Salary structure, statutory deductions, and bank payout batches',
        'Payslip generation and audit trail',
      ]}
    />
  );
}
