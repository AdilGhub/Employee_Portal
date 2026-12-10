import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { listSuggestions } from '../../../../lib/engagementCommunityService.js';
import {
  ENGAGEMENT_MANAGER_ROLES,
  guardEngagementPortal,
  handleEngagementError,
} from '../../../../lib/engagementRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardEngagementPortal(request, { roles: ENGAGEMENT_MANAGER_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const directReports = await prisma.employee.findMany({
      where: { managerId: guard.user.id, status: 'Active' },
      select: { id: true, employeeId: true, name: true, department: true, designation: true },
      orderBy: { name: 'asc' },
    });
    const reportIds = directReports.map((r) => r.id);

    const [teamRecognitions, assignedSuggestions, actionPlans] = await Promise.all([
      reportIds.length > 0
        ? prisma.recognition.findMany({
            where: {
              recipientId: { in: reportIds },
              moderationStatus: 'APPROVED',
              visibility: { in: ['PUBLIC', 'MANAGER_VISIBLE'] },
            },
            include: {
              recognizer: { select: { id: true, name: true } },
              recipient: { select: { id: true, name: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 30,
          })
        : [],
      listSuggestions({ viewer: guard.user }, prisma),
      prisma.engagementActionPlan.findMany({
        where: { ownerId: guard.user.id },
        orderBy: { dueDateKey: 'asc' },
      }),
    ]);

    return NextResponse.json({
      directReports,
      teamRecognitions,
      assignedSuggestions,
      actionPlans,
    });
  } catch (err) {
    return handleEngagementError(err);
  }
}
