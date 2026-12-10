import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { getClientIp, verifyCsrf } from '../../../../lib/security.js';
import { requireAuth } from '../../../../lib/session.js';
import { validateOnboardingProfileInput } from '../../../../lib/validation.js';

export const dynamic = 'force-dynamic';

export async function PATCH(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json();
    const validated = validateOnboardingProfileInput(body);
    if (validated.error) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const d = validated.data;
    const deptRecord = await prisma.department.findFirst({
      where: { name: d.department },
      select: { id: true },
    });

    const updated = await prisma.employee.update({
      where: { id: auth.user.id },
      data: {
        phone: d.phone,
        gender: d.gender,
        address: d.address,
        department: d.department,
        departmentId: deptRecord?.id || null,
        designation: d.designation,
        employmentType: d.employmentType,
        workLocation: d.workLocation,
        ...(d.joiningDate ? { joiningDate: new Date(`${d.joiningDate}T00:00:00.000Z`) } : {}),
      },
      select: {
        id: true,
        employeeId: true,
        name: true,
        email: true,
        phone: true,
        gender: true,
        department: true,
        designation: true,
        employmentType: true,
        workLocation: true,
        address: true,
        role: true,
        status: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: auth.user.id,
        action: 'EMPLOYEE_ONBOARDING_COMPLETED',
        module: 'auth',
        targetType: 'Employee',
        targetId: auth.user.id,
        metadata: {
          department: updated.department,
          designation: updated.designation,
          employmentType: updated.employmentType,
          workLocation: updated.workLocation,
          dateOfBirth: d.dateOfBirth || null,
          maritalStatus: d.maritalStatus || null,
          emergencyContact: d.emergencyContact || null,
        },
        ipAddress: getClientIp(request),
      },
    });

    return NextResponse.json({
      message: 'Employee profile saved successfully.',
      employee: updated,
    });
  } catch (err) {
    console.error('Onboarding profile update failed:', err);
    return NextResponse.json({ error: 'Failed to save employee details.' }, { status: 500 });
  }
}
