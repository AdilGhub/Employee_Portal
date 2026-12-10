import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import AdminEngagementClient from '../../../components/portal/AdminEngagementClient';

export const dynamic = 'force-dynamic';

export default async function AdminEngagementPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return <AdminEngagementClient />;
}
