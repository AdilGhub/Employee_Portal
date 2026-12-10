import { NextResponse } from 'next/server';
import { prisma } from '../../../lib/prisma.js';
import { requireAuth } from '../../../lib/session.js';
import { getAuthorizedDepartmentsForRole } from '../../../lib/serviceDeskHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  const { searchParams } = new URL(request.url);
  const q = String(searchParams.get('q') || '').trim();
  if (q.length < 2 || q.length > 80) {
    return NextResponse.json({ employees: [], tickets: [] });
  }

  try {
    const authDepts = getAuthorizedDepartmentsForRole(user.role);
    const ticketWhere = {
      isDemo: false,
      OR: [
        { ticketNumber: { contains: q, mode: 'insensitive' } },
        { subject: { contains: q, mode: 'insensitive' } },
      ],
      ...(user.role === 'SUPER_ADMIN'
        ? {}
        : authDepts.length > 0
          ? {
              AND: [
                {
                  OR: [
                    { requesterId: user.id },
                    { department: { in: authDepts }, isConfidential: false, isSecurityIncident: false },
                  ],
                },
              ],
            }
          : { requesterId: user.id }),
    };

    const [employees, tickets] = await Promise.all([
      prisma.employee.findMany({
        where: {
          isDemo: false,
          status: 'Active',
          employmentStatus: { notIn: ['EXITED', 'ARCHIVED'] },
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { employeeId: { contains: q, mode: 'insensitive' } },
            { department: { contains: q, mode: 'insensitive' } },
            { designation: { contains: q, mode: 'insensitive' } },
          ],
        },
        take: 6,
        select: {
          id: true,
          employeeId: true,
          name: true,
          department: true,
          designation: true,
        },
      }),
      prisma.serviceTicket.findMany({
        where: ticketWhere,
        take: 6,
        orderBy: [{ updatedAt: 'desc' }],
        select: {
          id: true,
          ticketNumber: true,
          subject: true,
          department: true,
          status: true,
        },
      }),
    ]);

    return NextResponse.json({ employees, tickets });
  } catch (err) {
    console.error('Global search error:', err?.message || err);
    return NextResponse.json({ error: 'Search failed.' }, { status: 500 });
  }
}
