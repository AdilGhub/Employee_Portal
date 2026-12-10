import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import AdminServiceDeskClient from '../../../components/portal/AdminServiceDeskClient';

export const dynamic = 'force-dynamic';

export default async function AdminTicketsPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (user.role === 'DEMO_VIEWER') redirect('/demo');
  if (!['HR_ADMIN', 'IT_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    redirect('/employee/service-desk');
  }

  return <AdminServiceDeskClient userRole={user.role} />;
}
