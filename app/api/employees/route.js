import { NextResponse } from 'next/server';
import { prisma } from '../../../lib/prisma';
import { provisionEmployeeByAdmin } from '../../../lib/employeeService';
import { getClientIp, verifyCsrf } from '../../../lib/security';
import { PUBLIC_DIRECTORY_SELECT, requireAuth, requireRole } from '../../../lib/session';
import { validateAdminEmployeeCreate } from '../../../lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const employees = await prisma.employee.findMany({
      where: { status: 'Active' },
      orderBy: { name: 'asc' },
      take: 200,
      select: PUBLIC_DIRECTORY_SELECT,
    });
    return NextResponse.json({ employees });
  } catch (err) {
    console.error('Failed to fetch employee directory:', err);
    return NextResponse.json(
      { error: 'Failed to load employee directory.' },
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
          : 'Employee created (SMTP not configured or failed; resend invite when ready).',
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
    console.error('Failed to create employee:', err);
    return NextResponse.json(
      { error: 'Failed to create employee.' },
      { status: 500 }
    );
  }
}
