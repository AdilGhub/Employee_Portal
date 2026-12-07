import { NextResponse } from 'next/server';
import { prisma } from '../../../../../../lib/prisma';
import { readJsonBody, updateLeaveType } from '../../../../../../lib/leaveTypeService';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../../../lib/security';
import { requireRole } from '../../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid leave type ID.' }, { status: 400 });
  }

  try {
    const leaveType = await prisma.leaveType.findUnique({ where: { id } });
    if (!leaveType) {
      return NextResponse.json({ error: 'Leave type not found.' }, { status: 404 });
    }
    return NextResponse.json({ leaveType });
  } catch (err) {
    console.error('Failed to fetch leave type:', err);
    return NextResponse.json({ error: 'Failed to load leave type.' }, { status: 500 });
  }
}

export async function PATCH(request, context) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid leave type ID.' }, { status: 400 });
  }

  try {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    const result = await updateLeaveType({
      id,
      actorId: auth.user.id,
      body: parsed.data,
      ipAddress: getClientIp(request),
    });

    if (result.error) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ leaveType: result.leaveType });
  } catch (err) {
    console.error('Failed to update leave type:', err);
    return NextResponse.json({ error: 'Failed to update leave type.' }, { status: 500 });
  }
}
