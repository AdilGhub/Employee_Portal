import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeeTravelExpensesClient from '../../../components/portal/EmployeeTravelExpensesClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeTravelExpensesPage() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/');
  }
  if (user.isDemo || user.role === 'DEMO_VIEWER') {
    redirect('/demo');
  }

  return <EmployeeTravelExpensesClient user={user} />;
}
