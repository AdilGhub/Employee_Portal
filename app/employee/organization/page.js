import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export default function EmployeeOrganizationPage() {
  return (
    <ModuleScaffold
      title="Organization Directory & Org Chart"
      subtitle="Browse the company directory, department structure, and reporting hierarchy."
      breadcrumbs={[
        { label: 'Employee Portal', href: '/employee/dashboard' },
        { label: 'Organization' },
      ]}
      plannedCapabilities={[
        'Searchable employee directory with public work profiles',
        'Department-wise team listings and reporting managers',
        'Interactive organization hierarchy chart',
        'Office location and work contact directory',
      ]}
    />
  );
}
