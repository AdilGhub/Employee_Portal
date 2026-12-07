import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export default function EmployeeLearningPage() {
  return (
    <ModuleScaffold
      title="Learning Management"
      subtitle="Explore assigned compliance courses, skill tracks, and earned certifications."
      breadcrumbs={[
        { label: 'Employee Portal', href: '/employee/dashboard' },
        { label: 'Learning Management' },
      ]}
      plannedCapabilities={[
        'Mandatory compliance training tracker with due dates',
        'Self-paced course catalog and skill pathways',
        'Course completion certificates and progress metrics',
        'Manager-recommended learning assignments',
      ]}
    />
  );
}
