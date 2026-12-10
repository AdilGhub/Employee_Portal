import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import {
  getEmployeePointsBalance,
  getEngagementConfig,
  getLeaderboard,
  listRecognitionFeed,
} from '../../../../lib/engagementRecognitionService.js';
import { listEligibleSurveysForEmployee } from '../../../../lib/engagementSurveyService.js';
import {
  getUpcomingCelebrations,
  listAnnouncementsForEmployee,
  listSuggestions,
} from '../../../../lib/engagementCommunityService.js';
import { guardEngagementPortal, handleEngagementError } from '../../../../lib/engagementRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardEngagementPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const emp = guard.user;
    const [
      config,
      pointsBalance,
      badges,
      rewards,
      feed,
      surveys,
      announcements,
      celebrations,
      suggestions,
      events,
      leaderboard,
      colleagues,
      activeBadges,
    ] = await Promise.all([
      getEngagementConfig(prisma),
      getEmployeePointsBalance(emp.id, prisma),
      prisma.employeeBadge.findMany({
        where: { employeeId: emp.id, isRevoked: false },
        include: { badge: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.engagementReward.findMany({ where: { isActive: true }, orderBy: { pointsRequired: 'asc' } }),
      listRecognitionFeed({ viewer: emp, pageSize: 20 }, prisma),
      listEligibleSurveysForEmployee({ employee: emp }, prisma),
      listAnnouncementsForEmployee({ employee: emp }, prisma),
      getUpcomingCelebrations(prisma),
      listSuggestions({ viewer: emp }, prisma),
      prisma.engagementEvent.findMany({
        where: { status: 'PUBLISHED' },
        include: {
          registrations: { where: { employeeId: emp.id }, take: 1 },
          _count: { select: { registrations: true } },
        },
        orderBy: { eventDateKey: 'asc' },
        take: 20,
      }),
      getLeaderboard({ viewer: emp }, prisma),
      prisma.employee.findMany({
        where: { status: 'Active', isDemo: false, id: { not: emp.id } },
        select: { id: true, name: true, department: true, designation: true },
        orderBy: { name: 'asc' },
        take: 100,
      }),
      prisma.engagementBadge.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
    ]);

    return NextResponse.json({
      config,
      pointsBalance,
      badges,
      rewards,
      recognitions: feed.items,
      surveys,
      announcements,
      celebrations,
      suggestions,
      events,
      leaderboard,
      colleagues,
      activeBadges,
    });
  } catch (err) {
    return handleEngagementError(err);
  }
}
