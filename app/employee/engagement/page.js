import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export default function EmployeeEngagementPage() {
  return (
    <ModuleScaffold
      title="Employee Engagement"
      subtitle="Stay updated with company announcements, pulse surveys, and peer recognition."
      breadcrumbs={[
        { label: 'Employee Portal', href: '/employee/dashboard' },
        { label: 'Employee Engagement' },
      ]}
      plannedCapabilities={[
        'Company-wide announcements and policy updates',
        'Anonymous pulse surveys and feedback polls',
        'Peer recognition and kudos feed',
        'Upcoming company events and milestones',
      ]}
    />
  );
}
