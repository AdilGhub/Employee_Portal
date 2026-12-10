import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeeEngagementClient from '../../../components/portal/EmployeeEngagementClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeEngagementPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');

  return <EmployeeEngagementClient userRole={user.role} />;
}
