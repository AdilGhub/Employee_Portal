import { redirect } from 'next/navigation';
import PortalShell from '../../components/portal/PortalShell';
import { isAdminRole } from '../../lib/rbac';
import { getServerSessionUser } from '../../lib/session';

export const dynamic = 'force-dynamic';

export default async function AdminPortalLayout({ children }) {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/');
  }
  if (user.role === 'DEMO_VIEWER') {
    redirect('/demo');
  }

  if (!isAdminRole(user.role)) {
    redirect('/unauthorized');
  }

  return (
    <PortalShell portalType="admin" user={user}>
      {children}
    </PortalShell>
  );
}
