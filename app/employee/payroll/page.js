import ModuleScaffold from '../../../components/portal/ModuleScaffold';

export default function EmployeePayrollPage() {
  return (
    <ModuleScaffold
      title="Payroll & Personal Payslips"
      subtitle="Access your monthly payslips, tax declarations, and compensation breakdown."
      breadcrumbs={[
        { label: 'Employee Portal', href: '/employee/dashboard' },
        { label: 'Payroll & Payslips' },
      ]}
      plannedCapabilities={[
        'Monthly downloadable payslips and earnings summary',
        'Tax declaration and deduction overview',
        'Bank account & PAN verification status',
        'Annual compensation & Form 16 statements',
      ]}
    />
  );
}
