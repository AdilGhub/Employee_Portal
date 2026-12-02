import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { signAuthToken, verifyPassword } from '../../../../lib/auth';
import { EMAIL_REGEX } from '../../../../lib/validation';

export async function POST(request) {
  try {
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!EMAIL_REGEX.test(email) || !password) {
      return NextResponse.json(
        { error: 'Please enter a valid email address and password.' },
        { status: 400 }
      );
    }

    const employee = await prisma.employee.findFirst({ where: { email } });
    if (!employee || !verifyPassword(password, employee.passwordHash)) {
      return NextResponse.json(
        { error: 'Invalid email or password.' },
        { status: 401 }
      );
    }

    const updatedEmployee = await prisma.employee.update({
      where: { id: employee.id },
      data: { status: 'Active' },
      select: {
        id: true,
        employeeId: true,
        name: true,
        gender: true,
        email: true,
        phone: true,
        department: true,
        address: true,
        status: true,
      },
    });

    const token = signAuthToken(updatedEmployee);

    return NextResponse.json({
      message: `Welcome, ${updatedEmployee.name}!`,
      token,
      employee: updatedEmployee,
    });
  } catch (err) {
    console.error('Login failed:', err);
    return NextResponse.json(
      { error: 'Unable to log in right now.' },
      { status: 500 }
    );
  }
}
