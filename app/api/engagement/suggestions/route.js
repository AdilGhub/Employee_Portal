import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { readJsonBody } from '../../../../lib/leaveTypeService.js';
import { listSuggestions, submitSuggestion } from '../../../../lib/engagementCommunityService.js';
import { guardEngagementPortal, handleEngagementError } from '../../../../lib/engagementRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardEngagementPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const suggestions = await listSuggestions({ viewer: guard.user }, prisma);
    return NextResponse.json({ suggestions });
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
    const res = await submitSuggestion({ actor: guard.user, body, ipAddress: guard.ipAddress }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json({ suggestion: res.suggestion }, { status: 201 });
  } catch (err) {
    return handleEngagementError(err);
  }
}
