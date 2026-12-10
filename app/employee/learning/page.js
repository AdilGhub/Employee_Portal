import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeeLearningClient from '../../../components/portal/EmployeeLearningClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeLearningPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');

  return <EmployeeLearningClient userRole={user.role} />;
}
