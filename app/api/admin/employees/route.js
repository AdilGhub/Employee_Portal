import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { provisionEmployeeByAdmin } from '../../../../lib/employeeService';
import { getClientIp, verifyCsrf } from '../../../../lib/security';
import { requireRole } from '../../../../lib/session';
import { validateAdminEmployeeCreate } from '../../../../lib/validation';

export const dynamic = 'force-dynamic';

const HR_ADMIN_EMPLOYEE_SELECT = {
  id: true,
  employeeId: true,
  name: true,
  gender: true,
  email: true,
  emailVerified: true,
  phone: true,
  department: true,
  departmentId: true,
  designation: true,
  managerId: true,
  role: true,
  status: true,
  joiningDate: true,
  employmentType: true,
  address: true,
  createdAt: true,
};

export async function GET(request) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { searchParams } = new URL(request.url);
  const query = String(searchParams.get('q') || '').trim();
  const role = String(searchParams.get('role') || '').trim();
  const status = String(searchParams.get('status') || '').trim();

  const where = {
    ...(role ? { role } : {}),
    ...(status ? { status } : {}),
    ...(query
      ? {
          OR: [
            { name: { contains: query, mode: 'insensitive' } },
            { employeeId: { contains: query, mode: 'insensitive' } },
            { email: { contains: query, mode: 'insensitive' } },
            { department: { contains: query, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  try {
    const employees = await prisma.employee.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: HR_ADMIN_EMPLOYEE_SELECT,
    });
    return NextResponse.json({ employees });
  } catch (err) {
    console.error('Admin employee list failed:', err);
    return NextResponse.json(
      { error: 'Failed to load employees.' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json();
    const validated = validateAdminEmployeeCreate(body);
    if (validated.error) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const result = await provisionEmployeeByAdmin({
      actor: auth.user,
      data: validated.data,
      ipAddress: getClientIp(request),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      {
        message: result.emailSent
          ? 'Employee created and invitation email sent.'
          : 'Employee created (invitation email not sent; check SMTP settings).',
        employee: result.employee,
        emailSent: result.emailSent,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err.code === 'P2002') {
      return NextResponse.json(
        { error: 'An employee with that Employee ID or Email already exists.' },
        { status: 409 }
      );
    }
    console.error('Admin employee creation failed:', err);
    return NextResponse.json(
      { error: 'Failed to create employee.' },
      { status: 500 }
    );
  }
}
