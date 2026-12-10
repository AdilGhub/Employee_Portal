import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../../../lib/session';
import AdminServiceDeskClient from '../../../../../components/portal/AdminServiceDeskClient';

export const dynamic = 'force-dynamic';

export default async function AdminItAssetsPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['IT_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return <AdminServiceDeskClient userRole={user.role} initialDepartment="IT" />;
}
