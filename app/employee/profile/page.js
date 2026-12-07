import { Card, PageHeader, StatusBadge } from '../../../components/ui';
import { getServerSessionUser } from '../../../lib/session';

export const dynamic = 'force-dynamic';

export default async function EmployeeProfilePage() {
  const user = await getServerSessionUser();

  return (
    <div>
      <PageHeader
        title="My Profile"
        subtitle="Your authenticated employee record stored in MongoDB."
        breadcrumbs={[
          { label: 'Employee Portal', href: '/employee/dashboard' },
          { label: 'My Profile' },
        ]}
        actions={
          <StatusBadge variant="success" dot>
            {user.status}
          </StatusBadge>
        }
      />

      <Card title="Employee Details" subtitle="Read-only view in Stage 2.">
        <div className="detail-list">
          <div className="detail-row">
            <span>Employee ID</span>
            <span>{user.employeeId}</span>
          </div>
          <div className="detail-row">
            <span>Full Name</span>
            <span>{user.name}</span>
          </div>
          <div className="detail-row">
            <span>Role</span>
            <span>{user.role}</span>
          </div>
          <div className="detail-row">
            <span>Department</span>
            <span>{user.department}</span>
          </div>
          <div className="detail-row">
            <span>Designation</span>
            <span>{user.designation || '—'}</span>
          </div>
          <div className="detail-row">
            <span>Gender</span>
            <span>{user.gender}</span>
          </div>
          <div className="detail-row">
            <span>Mobile No.</span>
            <span>{user.phone}</span>
          </div>
          <div className="detail-row">
            <span>Email ID</span>
            <span>{user.email}</span>
          </div>
          <div className="detail-row">
            <span>Address</span>
            <span>{user.address}</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
