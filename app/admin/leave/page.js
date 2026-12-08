import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import AdminLeaveClient from '../../../components/portal/AdminLeaveClient';

export const dynamic = 'force-dynamic';

export default async function AdminLeavePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return <AdminLeaveClient />;
}
