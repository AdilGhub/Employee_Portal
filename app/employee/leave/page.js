import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export default function EmployeeLeavePage() {
  return (
    <ModuleScaffold
      title="Leave Management"
      subtitle="View your leave balances, submit time-off requests, and track approval status."
      breadcrumbs={[
        { label: 'Employee Portal', href: '/employee/dashboard' },
        { label: 'Leave Management' },
      ]}
      plannedCapabilities={[
        'Annual, sick, and casual leave balance breakdown',
        'Leave request submission with date-range validation',
        'Manager approval queue and team holiday calendar',
        'Leave history and cancellation workflow',
      ]}
    />
  );
}
