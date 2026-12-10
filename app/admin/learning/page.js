import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import AdminLearningClient from '../../../components/portal/AdminLearningClient';

export const dynamic = 'force-dynamic';

export default async function AdminLearningPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return <AdminLearningClient />;
}
