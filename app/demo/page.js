import { redirect } from 'next/navigation';
import DemoDashboardClient from '../../components/portal/DemoDashboardClient';
import { getServerSessionUser } from '../../lib/session';

export const dynamic = 'force-dynamic';

export default async function DemoDashboardPage() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/');
  }
  if (user.role !== 'DEMO_VIEWER') {
    redirect('/unauthorized');
  }

  return <DemoDashboardClient user={user} />;
}
