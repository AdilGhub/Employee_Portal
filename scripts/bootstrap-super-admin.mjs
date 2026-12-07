import 'dotenv/config';
import crypto from 'crypto';
import readline from 'readline';
import { promisify } from 'util';
import { PrismaClient } from '@prisma/client';

const scryptAsync = promisify(crypto.scrypt);
const prisma = new PrismaClient();

function ask(rl, promptText) {
  return new Promise((resolve) => rl.question(promptText, resolve));
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, 64);
  return `${salt}:${Buffer.from(derived).toString('hex')}`;
}

async function main() {
  const existingAdmin = await prisma.employee.findFirst({
    where: { role: 'SUPER_ADMIN' },
    select: { id: true, employeeId: true, email: true },
  });

  if (existingAdmin) {
    console.log(
      `SUPER_ADMIN already exists (${existingAdmin.employeeId} / ${existingAdmin.email}). Bootstrap aborted.`
    );
    return;
  }

  let employeeId = process.env.SUPER_ADMIN_EMP_ID || '';
  let name = process.env.SUPER_ADMIN_NAME || '';
  let email = process.env.SUPER_ADMIN_EMAIL || '';
  let password = process.env.SUPER_ADMIN_PASSWORD || '';

  if (!employeeId || !name || !email || !password) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    try {
      if (!employeeId) employeeId = (await ask(rl, 'Super Admin Employee ID (e.g. ADMIN-001): ')).trim();
      if (!name) name = (await ask(rl, 'Super Admin Full Name: ')).trim();
      if (!email) email = (await ask(rl, 'Super Admin Email: ')).trim().toLowerCase();
      if (!password) password = await ask(rl, 'Super Admin Password (min 8 chars): ');
    } finally {
      rl.close();
    }
  }

  email = email.trim().toLowerCase();
  if (!employeeId || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    console.error('Invalid Super Admin inputs. Provide valid employeeId, name, email, and password (>= 8 chars).');
    process.exitCode = 1;
    return;
  }

  const passwordHash = await hashPassword(password);

  const created = await prisma.$transaction(async (tx) => {
    const dept = await tx.department.upsert({
      where: { code: 'EXEC' },
      update: {},
      create: { name: 'Executive Administration', code: 'EXEC' },
    });

    const admin = await tx.employee.create({
      data: {
        employeeId,
        name,
        gender: 'Prefer not to say',
        email,
        emailVerified: true,
        phone: '0000000000',
        department: dept.name,
        departmentId: dept.id,
        designation: 'System Super Administrator',
        role: 'SUPER_ADMIN',
        status: 'Active',
        passwordHash,
        address: 'Headquarters',
      },
      select: {
        id: true,
        employeeId: true,
        name: true,
        email: true,
        role: true,
        status: true,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: 'SUPER_ADMIN_BOOTSTRAPPED',
        module: 'auth',
        targetType: 'Employee',
        targetId: admin.id,
        metadata: { employeeId: admin.employeeId },
      },
    });

    return admin;
  });

  console.log('Initial SUPER_ADMIN created successfully:', created);
}

main()
  .catch((err) => {
    console.error('Bootstrap failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
