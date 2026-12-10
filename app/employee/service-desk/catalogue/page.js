import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../../lib/session';
import EmployeeServiceDeskClient from '../../../../components/portal/EmployeeServiceDeskClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeServiceCataloguePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (user.role === 'DEMO_VIEWER') redirect('/demo');

  return <EmployeeServiceDeskClient user={user} initialTab="catalogue" />;
}
