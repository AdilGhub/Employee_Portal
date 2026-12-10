import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../lib/leaveTypeService.js';
import { redeemReward } from '../../../../../lib/engagementRecognitionService.js';
import { guardEngagementPortal, handleEngagementError } from '../../../../../lib/engagementRouteHelpers.js';

export async function POST(request) {
  const guard = await guardEngagementPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await redeemReward(
      { actor: guard.user, rewardId: body?.rewardId, ipAddress: guard.ipAddress },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ redemption: res.redemption }, { status: 201 });
  } catch (err) {
    return handleEngagementError(err);
  }
}
