import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import AdminPayrollClient from '../../../components/portal/AdminPayrollClient';

export const dynamic = 'force-dynamic';

export default async function AdminPayrollPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return <AdminPayrollClient />;
}
