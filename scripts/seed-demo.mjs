import 'dotenv/config';
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../lib/auth.js';

const DEMO_VIEWER_EMAIL = (process.env.DEMO_VIEWER_EMAIL || 'demo.viewer@yourcompany.local')
  .trim()
  .toLowerCase();
const DEMO_VIEWER_PASSWORD = process.env.DEMO_VIEWER_PASSWORD || 'DemoViewer@2026!';

async function main() {
  console.log('Seeding centralized demo environment (isDemo: true)...');

  // 1. Demo Departments
  const engDept = await prisma.department.upsert({
    where: { code: 'DEMO_ENG' },
    create: { name: 'Demo Engineering', code: 'DEMO_ENG', isActive: true, isDemo: true },
    update: { name: 'Demo Engineering', isActive: true, isDemo: true },
  });
  const opsDept = await prisma.department.upsert({
    where: { code: 'DEMO_OPS' },
    create: { name: 'Demo Operations', code: 'DEMO_OPS', isActive: true, isDemo: true },
    update: { name: 'Demo Operations', isActive: true, isDemo: true },
  });

  // 2. Dedicated Demo Viewer Account (read-only DEMO_VIEWER role)
  const demoPasswordHash = await hashPassword(DEMO_VIEWER_PASSWORD);
  const demoViewer = await prisma.employee.upsert({
    where: { email: DEMO_VIEWER_EMAIL },
    create: {
      employeeId: 'DEMO-0001',
      name: 'Demo Viewer',
      gender: 'Other',
      email: DEMO_VIEWER_EMAIL,
      emailVerified: true,
      phone: '0000000000',
      department: engDept.name,
      departmentId: engDept.id,
      designation: 'Read-Only Demo Viewer',
      role: 'DEMO_VIEWER',
      status: 'Active',
      passwordHash: demoPasswordHash,
      employmentType: 'Full-Time',
      workLocation: 'BLR',
      address: 'Demo Sandbox',
      isDemo: true,
    },
    update: {
      name: 'Demo Viewer',
      role: 'DEMO_VIEWER',
      status: 'Active',
      passwordHash: demoPasswordHash,
      isDemo: true,
    },
  });

  // 3. Seeded Demo Employees (for Leave, Attendance, Org modules)
  const demoMgr = await prisma.employee.upsert({
    where: { employeeId: 'DEMO-MGR-01' },
    create: {
      employeeId: 'DEMO-MGR-01',
      name: 'Aarav Mehta (Demo)',
      gender: 'Male',
      email: 'aarav.demo@yourcompany.local',
      emailVerified: true,
      phone: '0000000001',
      department: engDept.name,
      departmentId: engDept.id,
      designation: 'Engineering Manager',
      role: 'MANAGER',
      status: 'Active',
      workLocation: 'BLR',
      address: 'Demo Campus',
      isDemo: true,
    },
    update: { isDemo: true, status: 'Active' },
  });

  const demoEmp = await prisma.employee.upsert({
    where: { employeeId: 'DEMO-EMP-01' },
    create: {
      employeeId: 'DEMO-EMP-01',
      name: 'Priya Nair (Demo)',
      gender: 'Female',
      email: 'priya.demo@yourcompany.local',
      emailVerified: true,
      phone: '0000000002',
      department: opsDept.name,
      departmentId: opsDept.id,
      designation: 'Operations Specialist',
      managerId: demoMgr.id,
      role: 'EMPLOYEE',
      status: 'Active',
      workLocation: 'BLR',
      address: 'Demo Campus',
      isDemo: true,
    },
    update: { isDemo: true, status: 'Active', managerId: demoMgr.id },
  });

  // 4. Seeded Leave Management Data
  const annualType = await prisma.leaveType.upsert({
    where: { code: 'DEMO_ANNUAL' },
    create: {
      code: 'DEMO_ANNUAL',
      name: 'Demo Annual Leave',
      isPaid: true,
      isActive: true,
      tracksBalance: true,
      annualAllocation: 24,
      carryForwardAllowed: true,
      maxCarryForwardDays: 10,
      isDemo: true,
    },
    update: { isDemo: true, isActive: true },
  });

  const year = new Date().getUTCFullYear();
  await prisma.leaveBalance.upsert({
    where: {
      employeeId_leaveTypeId_year: {
        employeeId: demoEmp.id,
        leaveTypeId: annualType.id,
        year,
      },
    },
    create: {
      employeeId: demoEmp.id,
      leaveTypeId: annualType.id,
      year,
      allocatedDays: 24,
      usedDays: 4,
      pendingDays: 2,
      availableDays: 18,
      isDemo: true,
    },
    update: { isDemo: true },
  });

  const existingLeaveReq = await prisma.leaveRequest.findFirst({
    where: { employeeId: demoEmp.id, isDemo: true },
  });
  if (!existingLeaveReq) {
    await prisma.leaveRequest.create({
      data: {
        employeeId: demoEmp.id,
        leaveTypeId: annualType.id,
        startDateKey: `${year}-05-12`,
        endDateKey: `${year}-05-13`,
        dayMode: 'FULL_DAY',
        durationDays: 2,
        reason: 'Demo seeded family travel',
        status: 'APPROVED',
        assignedManagerId: demoMgr.id,
        decidedById: demoMgr.id,
        decidedAt: new Date(),
        isDemo: true,
      },
    });
  }

  // 5. Seeded Attendance Management Data
  await prisma.workLocation.upsert({
    where: { code: 'DEMO_BLR_HQ' },
    create: {
      name: 'Demo Bengaluru HQ',
      code: 'DEMO_BLR_HQ',
      latitude: 12.9716,
      longitude: 77.5946,
      radiusMeters: 250,
      isActive: true,
      locationTag: 'BLR',
      isDemo: true,
    },
    update: { isDemo: true },
  });

  const demoShift = await prisma.shift.upsert({
    where: { code: 'DEMO_DAY' },
    create: {
      code: 'DEMO_DAY',
      name: 'Demo Day Shift (09:00-18:00)',
      startTimeMinutes: 540,
      endTimeMinutes: 1080,
      breakDurationMinutes: 60,
      graceMinutes: 15,
      workingDays: [1, 2, 3, 4, 5],
      isActive: true,
      isDemo: true,
    },
    update: { isDemo: true },
  });

  const attDateKey = `${year}-05-10`;
  await prisma.attendanceRecord.upsert({
    where: {
      employeeId_attendanceDateKey: {
        employeeId: demoEmp.id,
        attendanceDateKey: attDateKey,
      },
    },
    create: {
      employeeId: demoEmp.id,
      attendanceDateKey: attDateKey,
      shiftId: demoShift.id,
      shiftStartMinutesSnapshot: 540,
      shiftEndMinutesSnapshot: 1080,
      shiftBreakMinutesSnapshot: 60,
      shiftGraceMinutesSnapshot: 15,
      checkInAt: new Date(`${attDateKey}T03:32:00.000Z`),
      checkOutAt: new Date(`${attDateKey}T12:35:00.000Z`),
      checkInSource: 'WEB',
      checkOutSource: 'WEB',
      checkInGeoStatus: 'VERIFIED',
      checkOutGeoStatus: 'VERIFIED',
      status: 'PRESENT',
      workedMinutes: 483,
      breakMinutes: 60,
      isDemo: true,
    },
    update: { isDemo: true },
  });

  console.log(`Demo seed complete. Demo Viewer account ready: ${demoViewer.email} (role: ${demoViewer.role})`);
}

main()
  .catch((err) => {
    console.error('Demo seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
