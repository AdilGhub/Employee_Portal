import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../../lib/session';
import RegularizationClient from '../../../../components/portal/RegularizationClient';

export const dynamic = 'force-dynamic';

export default async function EmployeeRegularizationPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');

  return <RegularizationClient user={user} />;
}
