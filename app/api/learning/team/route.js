import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { listTeamLearning } from '../../../../lib/learningEnrollmentService.js';
import {
  guardLearningPortal,
  handleLearningError,
  LEARNING_MANAGER_ROLES,
} from '../../../../lib/learningRouteHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const guard = await guardLearningPortal(request, { roles: LEARNING_MANAGER_ROLES });
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const data = await listTeamLearning({ managerId: guard.user.id }, prisma);
    return NextResponse.json(data);
  } catch (err) {
    return handleLearningError(err);
  }
}
