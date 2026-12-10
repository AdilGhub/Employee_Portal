import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeeOrganizationClient from '../../../components/portal/EmployeeOrganizationClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeOrganizationPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (user.role === 'DEMO_VIEWER') redirect('/demo');

  return <EmployeeOrganizationClient user={user} initialTab="directory" />;
}
