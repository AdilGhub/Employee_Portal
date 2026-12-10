import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { requireOrgAdmin, assertObjectId, handleOrgError } from '../../../../../lib/orgRouteHelpers.js';

export async function GET(request) {
  const { errorResponse } = await requireOrgAdmin(request);
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const employeeId = searchParams.get('employeeId') || '';
    const eventType = searchParams.get('eventType') || '';
    const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(50, Math.max(1, Number.parseInt(searchParams.get('pageSize') || '25', 10) || 25));

    if (employeeId) assertObjectId(employeeId, 'employeeId');

    const where = {
      ...(employeeId ? { employeeId } : {}),
      ...(eventType ? { eventType: eventType.toUpperCase() } : {}),
      employee: { isDemo: false },
    };

    const [total, items] = await Promise.all([
      prisma.orgLifecycleEvent.count({ where }),
      prisma.orgLifecycleEvent.findMany({
        where,
        orderBy: [{ effectiveDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          employee: { select: { id: true, employeeId: true, name: true, department: true } },
        },
      }),
    ]);

    return NextResponse.json({
      items,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (error) {
    return handleOrgError(error, 'Organization history lookup');
  }
}
