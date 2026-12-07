import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export default function EmployeePerformancePage() {
  return (
    <ModuleScaffold
      title="Performance Management"
      subtitle="Manage your quarterly goals, self-appraisals, and manager feedback cycles."
      breadcrumbs={[
        { label: 'Employee Portal', href: '/employee/dashboard' },
        { label: 'Performance Management' },
      ]}
      plannedCapabilities={[
        'OKR and goal setting with progress check-ins',
        'Self-review and appraisal cycle submissions',
        'Continuous peer and manager feedback',
        'Historical performance ratings and review summaries',
      ]}
    />
  );
}
