import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../lib/leaveTypeService.js';
import { updateDevelopmentAction } from '../../../../../lib/performanceReviewService.js';
import { guardPerfPortal, handlePerfError } from '../../../../../lib/performanceRouteHelpers.js';

export async function PATCH(request, { params }) {
  const guard = await guardPerfPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await updateDevelopmentAction(
      {
        actionId: id,
        actor: guard.user,
        body,
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ action: res.action });
  } catch (err) {
    return handlePerfError(err);
  }
}
