import { redirect } from 'next/navigation';
import PortalShell from '../../components/portal/PortalShell';
import { getServerSessionUser } from '../../lib/session';

export const dynamic = 'force-dynamic';

export default async function EmployeePortalLayout({ children }) {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/');
  }
  if (user.role === 'DEMO_VIEWER') {
    redirect('/demo');
  }

  return (
    <PortalShell portalType="employee" user={user}>
      {children}
    </PortalShell>
  );
}
