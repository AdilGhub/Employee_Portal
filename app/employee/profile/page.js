import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeeProfileClient from '../../../components/portal/EmployeeProfileClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeProfilePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (user.role === 'DEMO_VIEWER') redirect('/demo');

  return <EmployeeProfileClient user={user} />;
}
