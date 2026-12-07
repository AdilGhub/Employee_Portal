import { redirect } from 'next/navigation';
import { getServerSessionUser } from '../../../lib/session';
import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export const dynamic = 'force-dynamic';

export default async function AdminLearningPage() {
  const user = await getServerSessionUser();
  if (!user) redirect('/');
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) redirect('/unauthorized');

  return (
    <ModuleScaffold
      title="Learning & Compliance"
      subtitle="Publish training programs, assign mandatory compliance courses, and track completion."
      breadcrumbs={[
        { label: 'Admin Portal', href: '/admin/dashboard' },
        { label: 'Learning & Compliance' },
      ]}
      plannedCapabilities={[
        'Course catalog authoring and external LMS content links',
        'Mandatory compliance assignment by role or department',
        'Overdue training reminders and certification audits',
        'Completion rate reporting',
      ]}
    />
  );
}
