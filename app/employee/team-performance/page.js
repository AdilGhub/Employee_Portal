import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeePerformanceClient from '../../../components/portal/EmployeePerformanceClient';

export const dynamic = 'force-dynamic';

export default async function TeamPerformancePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    redirect('/employee/performance');
  }

  return <EmployeePerformanceClient userRole={user.role} initialTab="team" />;
}
