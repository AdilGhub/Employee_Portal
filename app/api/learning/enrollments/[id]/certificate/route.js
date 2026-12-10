import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma.js';
import { getEnrollmentDetails } from '../../../../../../lib/learningEnrollmentService.js';
import { guardLearningPortal, handleLearningError } from '../../../../../../lib/learningRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const guard = await guardLearningPortal(request);
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  try {
    const res = await getEnrollmentDetails({ enrollmentId: id, viewer: guard.user }, prisma);
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    if (!res.enrollment.certificateDataJson) {
      return NextResponse.json({ error: 'Certificate has not been issued for this enrollment.' }, { status: 404 });
    }
    return NextResponse.json({ certificate: res.enrollment.certificateDataJson });
  } catch (err) {
    return handleLearningError(err);
  }
}
