import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import AdminOrganizationClient from '../../../components/portal/AdminOrganizationClient';

export const dynamic = 'force-dynamic';

export default async function AdminOrganizationPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (user.role === 'DEMO_VIEWER') redirect('/demo');

  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    redirect('/employee/organization');
  }

  return <AdminOrganizationClient />;
}
