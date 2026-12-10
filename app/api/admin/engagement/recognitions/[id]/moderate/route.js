import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../../lib/leaveTypeService.js';
import { moderateRecognition } from '../../../../../../../lib/engagementRecognitionService.js';
import {
  ENGAGEMENT_ADMIN_ROLES,
  guardEngagementPortal,
  handleEngagementError,
} from '../../../../../../../lib/engagementRouteHelpers.js';

export async function POST(request, { params }) {
  const guard = await guardEngagementPortal(request, { mutate: true, roles: ENGAGEMENT_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await moderateRecognition(
      { recognitionId: id, actor: guard.user, status: body?.status, reason: body?.reason, ipAddress: guard.ipAddress },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ recognition: res.recognition });
  } catch (err) {
    return handleEngagementError(err);
  }
}
