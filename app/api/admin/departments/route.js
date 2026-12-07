import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma';
import { writeAuditLog } from '../../../../lib/audit';
import { getClientIp, isValidObjectId, verifyCsrf } from '../../../../lib/security';
import { requireAuth, requireRole } from '../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const departments = await prisma.department.findMany({
      orderBy: { name: 'asc' },
    });
    return NextResponse.json({ departments });
  } catch (err) {
    console.error('Failed to load departments:', err);
    return NextResponse.json({ error: 'Failed to load departments.' }, { status: 500 });
  }
}

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json();
    const name = String(body.name || '').trim();
    const code = String(body.code || '').trim().toUpperCase();
    const headEmployeeId = body.headEmployeeId ? String(body.headEmployeeId).trim() : null;

    if (!name || name.length > 60 || !code || code.length > 16) {
      return NextResponse.json(
        { error: 'Department name (<=60 chars) and code (<=16 chars) are required.' },
        { status: 400 }
      );
    }

    if (headEmployeeId) {
      if (!isValidObjectId(headEmployeeId)) {
        return NextResponse.json({ error: 'Invalid headEmployeeId.' }, { status: 400 });
      }
      const exists = await prisma.employee.findUnique({
        where: { id: headEmployeeId },
        select: { id: true },
      });
      if (!exists) {
        return NextResponse.json({ error: 'Department head employee not found.' }, { status: 404 });
      }
    }

    const department = await prisma.department.create({
      data: { name, code, headEmployeeId },
    });

    await writeAuditLog({
      actorId: auth.user.id,
      action: 'ADMIN_DEPARTMENT_CREATED',
      module: 'departments',
      targetType: 'Department',
      targetId: department.id,
      metadata: { name, code },
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ department }, { status: 201 });
  } catch (err) {
    if (err.code === 'P2002') {
      return NextResponse.json(
        { error: 'Department name or code already exists.' },
        { status: 409 }
      );
    }
    console.error('Create department failed:', err);
    return NextResponse.json({ error: 'Failed to create department.' }, { status: 500 });
  }
}

export async function PATCH(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) {
    return NextResponse.json({ error: csrf.error }, { status: 403 });
  }

  const auth = await requireRole(request, ['HR_ADMIN', 'SUPER_ADMIN']);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    if (!isValidObjectId(id)) {
      return NextResponse.json({ error: 'Valid department id is required.' }, { status: 400 });
    }

    const updates = {};
    if (body.name !== undefined) {
      const name = String(body.name || '').trim();
      if (!name || name.length > 60) {
        return NextResponse.json({ error: 'Invalid department name.' }, { status: 400 });
      }
      updates.name = name;
    }
    if (body.isActive !== undefined) {
      updates.isActive = Boolean(body.isActive);
    }
    if (body.headEmployeeId !== undefined) {
      if (body.headEmployeeId === null || body.headEmployeeId === '') {
        updates.headEmployeeId = null;
      } else if (!isValidObjectId(String(body.headEmployeeId))) {
        return NextResponse.json({ error: 'Invalid headEmployeeId.' }, { status: 400 });
      } else {
        updates.headEmployeeId = String(body.headEmployeeId);
      }
    }

    const department = await prisma.department.update({
      where: { id },
      data: updates,
    });

    await writeAuditLog({
      actorId: auth.user.id,
      action: 'ADMIN_DEPARTMENT_UPDATED',
      module: 'departments',
      targetType: 'Department',
      targetId: department.id,
      metadata: updates,
      ipAddress: getClientIp(request),
    });

    return NextResponse.json({ department });
  } catch (err) {
    if (err.code === 'P2025') {
      return NextResponse.json({ error: 'Department not found.' }, { status: 404 });
    }
    console.error('Update department failed:', err);
    return NextResponse.json({ error: 'Failed to update department.' }, { status: 500 });
  }
}
