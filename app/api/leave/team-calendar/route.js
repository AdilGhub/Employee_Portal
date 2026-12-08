import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { getCompanyTodayKey, isValidDateKey } from '../../../../lib/leaveDates';
import { requireRole } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

function resolveMonthRange(monthParam, startParam, endParam) {
  if (startParam && endParam && isValidDateKey(startParam) && isValidDateKey(endParam) && startParam <= endParam) {
    return { startDateKey: startParam, endDateKey: endParam, monthKey: startParam.slice(0, 7) };
  }
  const todayKey = getCompanyTodayKey();
  const monthKey =
    monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : todayKey.slice(0, 7);
  const year = Number(monthKey.slice(0, 4));
  const month = Number(monthKey.slice(5, 7));
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDateKey: `${monthKey}-01`,
    endDateKey: `${monthKey}-${String(lastDay).padStart(2, '0')}`,
    monthKey,
  };
}

export async function GET(request) {
  const auth = await requireRole(request, ['MANAGER', 'HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { searchParams } = new URL(request.url);
  const { startDateKey, endDateKey, monthKey } = resolveMonthRange(
    searchParams.get('month'),
    searchParams.get('startDateKey'),
    searchParams.get('endDateKey')
  );

  const isHrOrSuper = auth.user.role === 'HR_ADMIN' || auth.user.role === 'SUPER_ADMIN';
  const employeeWhere = isHrOrSuper
    ? { status: 'Active' }
    : { status: 'Active', managerId: auth.user.id };

  try {
    const teamMembers = await prisma.employee.findMany({
      where: employeeWhere,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        employeeId: true,
        name: true,
        department: true,
        workLocation: true,
      },
    });

    const memberIds = teamMembers.map((m) => m.id);
    if (memberIds.length === 0) {
      return NextResponse.json({
        monthKey,
        startDateKey,
        endDateKey,
        teamMembers: [],
        entries: [],
        holidays: [],
      });
    }

    const activeStatuses = ['APPROVED', 'PENDING_MANAGER', 'PENDING_HR', 'CANCELLATION_PENDING'];

    const [leaveReqs, wfhReqs, holidays] = await Promise.all([
      prisma.leaveRequest.findMany({
        where: {
          employeeId: { in: memberIds },
          status: { in: activeStatuses },
          startDateKey: { lte: endDateKey },
          endDateKey: { gte: startDateKey },
        },
        orderBy: [{ startDateKey: 'asc' }],
        select: {
          id: true,
          employeeId: true,
          startDateKey: true,
          endDateKey: true,
          dayMode: true,
          durationDays: true,
          status: true,
          leaveType: { select: { id: true, code: true, name: true } },
        },
      }),
      prisma.wfhRequest.findMany({
        where: {
          employeeId: { in: memberIds },
          status: { in: activeStatuses },
          startDateKey: { lte: endDateKey },
          endDateKey: { gte: startDateKey },
        },
        orderBy: [{ startDateKey: 'asc' }],
        select: {
          id: true,
          employeeId: true,
          startDateKey: true,
          endDateKey: true,
          dayMode: true,
          durationDays: true,
          status: true,
        },
      }),
      prisma.holiday.findMany({
        where: {
          dateKey: { gte: startDateKey, lte: endDateKey },
        },
        orderBy: [{ dateKey: 'asc' }],
        select: {
          id: true,
          name: true,
          dateKey: true,
          location: true,
          isOptional: true,
        },
      }),
    ]);

    const entries = [
      ...leaveReqs.map((r) => ({
        id: r.id,
        kind: 'LEAVE',
        employeeId: r.employeeId,
        startDateKey: r.startDateKey,
        endDateKey: r.endDateKey,
        dayMode: r.dayMode,
        durationDays: r.durationDays,
        status: r.status,
        label: r.leaveType?.code || 'LEAVE',
        leaveTypeName: r.leaveType?.name || 'Leave',
      })),
      ...wfhReqs.map((w) => ({
        id: w.id,
        kind: 'WFH',
        employeeId: w.employeeId,
        startDateKey: w.startDateKey,
        endDateKey: w.endDateKey,
        dayMode: w.dayMode,
        durationDays: w.durationDays,
        status: w.status,
        label: 'WFH',
        leaveTypeName: 'Work From Home',
      })),
    ];

    return NextResponse.json({
      monthKey,
      startDateKey,
      endDateKey,
      teamMembers,
      entries,
      holidays,
    });
  } catch (err) {
    console.error('Failed to load team leave calendar:', err);
    return NextResponse.json({ error: 'Failed to load team calendar.' }, { status: 500 });
  }
}
