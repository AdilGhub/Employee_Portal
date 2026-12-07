import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export default function EmployeeTravelExpensesPage() {
  return (
    <ModuleScaffold
      title="Travel & Expenses"
      subtitle="Submit travel requests, upload expense receipts, and track reimbursement payouts."
      breadcrumbs={[
        { label: 'Employee Portal', href: '/employee/dashboard' },
        { label: 'Travel & Expenses' },
      ]}
      plannedCapabilities={[
        'Business travel request submission and itinerary tracking',
        'Expense claim creation with receipt file attachments',
        'Multi-level manager and finance approval status',
        'Reimbursement settlement history',
      ]}
    />
  );
}
