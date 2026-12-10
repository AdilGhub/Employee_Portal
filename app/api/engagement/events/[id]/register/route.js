import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma.js';
import { cancelEventRegistration, registerForEvent } from '../../../../../../lib/engagementCommunityService.js';
import { guardEngagementPortal, handleEngagementError } from '../../../../../../lib/engagementRouteHelpers.js';

export async function POST(request, { params }) {
  const guard = await guardEngagementPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  try {
    const res = await registerForEvent({ eventId: id, employee: guard.user, ipAddress: guard.ipAddress }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json(res, { status: 201 });
  } catch (err) {
    return handleEngagementError(err);
  }
}

export async function DELETE(request, { params }) {
  const guard = await guardEngagementPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  try {
    const res = await cancelEventRegistration(
      { eventId: id, employee: guard.user, ipAddress: guard.ipAddress },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json(res);
  } catch (err) {
    return handleEngagementError(err);
  }
}
