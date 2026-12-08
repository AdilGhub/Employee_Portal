import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import EmployeePayrollClient from '../../../components/portal/EmployeePayrollClient';

export const dynamic = 'force-dynamic';

export default async function EmployeePayrollPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');

  return <EmployeePayrollClient />;
}
