import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeeLearningClient from '../../../components/portal/EmployeeLearningClient';

export const dynamic = 'force-dynamic';

export default async function TeamLearningPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    redirect('/employee/learning');
  }

  return <EmployeeLearningClient userRole={user.role} initialTab="team" />;
}
