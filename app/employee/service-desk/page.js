import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export default function EmployeeServiceDeskPage() {
  return (
    <ModuleScaffold
      title="Service Desk"
      subtitle="Raise IT, HR, or facilities support tickets and track resolution progress."
      breadcrumbs={[
        { label: 'Employee Portal', href: '/employee/dashboard' },
        { label: 'Service Desk' },
      ]}
      plannedCapabilities={[
        'Categorized ticket creation for IT, HR, and Facilities',
        'Priority and SLA tracking with real-time status updates',
        'Comment thread and attachment support per ticket',
        'Knowledge base quick-help articles',
      ]}
    />
  );
}
