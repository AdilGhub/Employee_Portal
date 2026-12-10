import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeeEngagementClient from '../../../components/portal/EmployeeEngagementClient';

export const dynamic = 'force-dynamic';

export default async function TeamEngagementPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    redirect('/employee/engagement');
  }

  return <EmployeeEngagementClient userRole={user.role} initialTab="team" />;
}
