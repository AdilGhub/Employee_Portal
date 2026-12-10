import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeePerformanceClient from '../../../components/portal/EmployeePerformanceClient';

export const dynamic = 'force-dynamic';

export default async function EmployeePerformancePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');

  return <EmployeePerformanceClient userRole={user.role} />;
}
