import { redirect } from 'next/navigation';
import { prisma } from '../../../lib/prisma';
import { getServerSessionUser } from '../../../lib/session';
import AdminEmployeesClient from '../../../components/portal/AdminEmployeesClient';

export const dynamic = 'force-dynamic';

export default async function AdminEmployeesPage() {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/');
  }
  if (!['HR_ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    redirect('/unauthorized');
  }

  const [employees, departments] = await Promise.all([
    prisma.employee.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        employeeId: true,
        name: true,
        email: true,
        role: true,
        status: true,
        department: true,
        departmentRef: {
          select: { name: true },
        },
      },
    }),
    prisma.department.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, code: true },
    }),
  ]);

  const rows = employees.map((emp) => ({
    id: emp.id,
    employeeId: emp.employeeId,
    name: emp.name,
    email: emp.email,
    role: emp.role,
    status: emp.status,
    departmentName: emp.departmentRef?.name || emp.department || 'Unassigned',
  }));

  return <AdminEmployeesClient employees={rows} departments={departments} actorRole={user.role} />;
}
