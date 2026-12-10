import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../../lib/prisma.js';
import { readJsonBody } from '../../../../../../../lib/leaveTypeService.js';
import { revokeCertificate } from '../../../../../../../lib/learningEnrollmentService.js';
import {
  guardLearningPortal,
  handleLearningError,
  LEARNING_ADMIN_ROLES,
} from '../../../../../../../lib/learningRouteHelpers.js';

export async function POST(request, { params }) {
  const guard = await guardLearningPortal(request, { mutate: true, roles: LEARNING_ADMIN_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  const { id } = await params;
  const { data: body, error: parseError } = await readJsonBody(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    const res = await revokeCertificate(
      {
        enrollmentId: id,
        actor: guard.user,
        reason: body?.reason,
        ipAddress: guard.ipAddress,
      },
      prisma
    );
    if (res.error) return NextResponse.json({ error: res.error }, { status: res.status || 400 });
    return NextResponse.json(res);
  } catch (err) {
    return handleLearningError(err);
  }
}
