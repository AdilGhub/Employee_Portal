import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../lib/leaveTypeService.js';
import { getEngagementConfig, updateEngagementConfig } from '../../../../../lib/engagementRecognitionService.js';
import { sanitizeSuggestionForViewer } from '../../../../../lib/engagementCommunityService.js';
import {
  ENGAGEMENT_ADMIN_ROLES,
  guardEngagementPortal,
  handleEngagementError,
} from '../../../../../lib/engagementRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardEngagementPortal(request, { roles: ENGAGEMENT_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const [config, recognitions, badges, rewards, surveys, announcements, events, suggestions, actionPlans] =
      await Promise.all([
        getEngagementConfig(prisma),
        prisma.recognition.findMany({
          include: {
            recognizer: { select: { id: true, name: true } },
            recipient: { select: { id: true, name: true, department: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        prisma.engagementBadge.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.engagementReward.findMany({ orderBy: { createdAt: 'desc' } }),
        prisma.engagementSurvey.findMany({
          include: { _count: { select: { responses: true } } },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.engagementAnnouncement.findMany({
          include: { _count: { select: { acknowledgements: true } } },
          orderBy: { createdAt: 'desc' },
        }),
        prisma.engagementEvent.findMany({
          include: { _count: { select: { registrations: true } } },
          orderBy: { eventDateKey: 'desc' },
        }),
        prisma.engagementSuggestion.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }),
        prisma.engagementActionPlan.findMany({ orderBy: { dueDateKey: 'asc' } }),
      ]);

    return NextResponse.json({
      config,
      recognitions,
      badges,
      rewards,
      surveys,
      announcements,
      events,
      suggestions: suggestions.map((s) => sanitizeSuggestionForViewer(s, guard.user)),
      actionPlans,
    });
  } catch (err) {
    return handleEngagementError(err);
  }
}

export async function PATCH(request) {
  const guard = await guardEngagementPortal(request, { mutate: true, roles: ENGAGEMENT_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await updateEngagementConfig({ actor: guard.user, body, ipAddress: guard.ipAddress }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ config: res.config });
  } catch (err) {
    return handleEngagementError(err);
  }
}
