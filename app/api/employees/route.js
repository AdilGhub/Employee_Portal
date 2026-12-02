import { NextResponse } from 'next/server';
import { prisma } from '../../../lib/prisma';
import { hashPassword } from '../../../lib/auth';
import { validateEmployeeInput } from '../../../lib/validation';

export async function GET() {
  try {
    const employees = await prisma.employee.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        employeeId: true,
        name: true,
        gender: true,
        email: true,
        emailVerified: true,
        phone: true,
        department: true,
        address: true,
        status: true,
        createdAt: true,
      },
    });
    return NextResponse.json({ employees });
  } catch (err) {
    console.error('Failed to fetch employees:', err);
    return NextResponse.json(
      { error: 'Failed to load employees from database.' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const validated = validateEmployeeInput(body);

    if (validated.error) {
      return NextResponse.json({ error: validated.error }, { status: 400 });
    }

    const { employeeId, name, gender, email, phone, department, address, status, password } =
      validated.data;

    const existingEmail = await prisma.employee.findFirst({ where: { email } });
    if (existingEmail) {
      return NextResponse.json(
        { error: 'An employee with that Email ID already exists.' },
        { status: 409 }
      );
    }

    const otpRecord = await prisma.emailOtp.findUnique({ where: { email } });
    if (!otpRecord || !otpRecord.verified || otpRecord.expiresAt < new Date()) {
      return NextResponse.json(
        { error: 'Please verify your email address with OTP before saving.' },
        { status: 400 }
      );
    }

    const employee = await prisma.employee.create({
      data: {
        employeeId,
        name,
        gender,
        email,
        emailVerified: true,
        phone,
        department,
        address,
        status,
        passwordHash: hashPassword(password),
      },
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
        createdAt: true,
      },
    });

    await prisma.emailOtp.delete({ where: { id: otpRecord.id } });

    return NextResponse.json(
      { message: 'Employee registered successfully.', employee },
      { status: 201 }
    );
  } catch (err) {
    if (err.code === 'P2002') {
      return NextResponse.json(
        { error: 'An employee with that Employee ID already exists.' },
        { status: 409 }
      );
    }
    console.error('Failed to save employee:', err);
    return NextResponse.json(
      { error: 'Failed to save employee.' },
      { status: 500 }
    );
  }
}
