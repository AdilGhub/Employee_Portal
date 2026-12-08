import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import AdminAttendanceClient from '../../../components/portal/AdminAttendanceClient';

export const dynamic = 'force-dynamic';

export default async function AdminAttendancePage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return <AdminAttendanceClient />;
}
