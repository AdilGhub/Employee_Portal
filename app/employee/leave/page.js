import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeeLeaveClient from '../../../components/portal/EmployeeLeaveClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeLeavePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');

  return <EmployeeLeaveClient user={user} />;
}
