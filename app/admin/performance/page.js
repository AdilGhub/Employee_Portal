import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import AdminPerformanceClient from '../../../components/portal/AdminPerformanceClient';

export const dynamic = 'force-dynamic';

export default async function AdminPerformancePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    redirect('/employee/dashboard');
  }

  return <AdminPerformanceClient />;
}
