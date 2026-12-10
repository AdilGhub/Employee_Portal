import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { readJsonBody } from '../../../../lib/leaveTypeService.js';
import { listRecognitionFeed, submitRecognition } from '../../../../lib/engagementRecognitionService.js';
import { guardEngagementPortal, handleEngagementError } from '../../../../lib/engagementRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardEngagementPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const res = await listRecognitionFeed(
      {
        viewer: guard.user,
        category: searchParams.get('category') || '',
        page: Number(searchParams.get('page') || 1),
        pageSize: Number(searchParams.get('pageSize') || 20),
      },
      prisma
    );
    return NextResponse.json(res);
  } catch (err) {
    return handleEngagementError(err);
  }
}

export async function POST(request) {
  const guard = await guardEngagementPortal(request, { mutate: true });
  if (guard.errorResponse) return guard.errorResponse;

  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await submitRecognition({ actor: guard.user, body, ipAddress: guard.ipAddress }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ recognition: res.recognition }, { status: 201 });
  } catch (err) {
    return handleEngagementError(err);
  }
}
