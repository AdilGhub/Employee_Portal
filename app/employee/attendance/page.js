import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeeAttendanceClient from '../../../components/portal/EmployeeAttendanceClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeAttendancePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');

  return <EmployeeAttendanceClient user={user} />;
}
