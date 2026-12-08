import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../lib/session';
import { isAdminRole } from '../../lib/rbac';

export const dynamic = 'force-dynamic';

export default async function WelcomePage() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/');
  }

  if (user.role === 'DEMO_VIEWER') {
    redirect('/demo');
  }

  if (isAdminRole(user.role)) {
    redirect('/admin/dashboard');
  }

  redirect('/employee/dashboard');
}
