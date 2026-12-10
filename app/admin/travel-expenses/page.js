import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import AdminTravelExpensesClient from '../../../components/portal/AdminTravelExpensesClient';

export const dynamic = 'force-dynamic';

export default async function AdminTravelExpensesPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['FINANCE_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return <AdminTravelExpensesClient />;
}
