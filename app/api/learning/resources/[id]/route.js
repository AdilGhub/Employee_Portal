import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { getAuthorizedLearningFile } from '../../../../../lib/learningResourceService.js';
import { guardLearningPortal, handleLearningError } from '../../../../../lib/learningRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const guard = await guardLearningPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { searchParams } = new URL(request.url);
  const courseId = searchParams.get('courseId') || null;

  try {
    const res = await getAuthorizedLearningFile({ assetId: id, viewer: guard.user, courseId }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });

    return new NextResponse(res.buffer, {
      status: 200,
      headers: {
        'Content-Type': res.asset.mimeType,
        'Content-Disposition': `inline; filename="${res.asset.originalName}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err) {
    return handleLearningError(err);
  }
}
