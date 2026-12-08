import { NextResponse } from 'next/server';
import { readPrivateSelfie } from '../../../../../lib/attendanceUtils';
import { prisma } from '../../../../../lib/prisma';
import { getClientIp, isValidObjectId } from '../../../../../lib/security';
import { requireAuth } from '../../../../../lib/session';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const auth = await requireAuth(request);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    if (!isValidObjectId(id)) {
      return NextResponse.json({ error: 'Invalid evidence id.' }, { status: 400 });
    }

    const asset = await prisma.fileAsset.findUnique({
      where: { id },
      include: { owner: { select: { id: true, managerId: true } } },
    });
    if (!asset || asset.module !== 'attendance-selfie') {
      return NextResponse.json({ error: 'Attendance evidence not found.' }, { status: 404 });
    }

    const isHrOrSuper = auth.user.role === 'HR_ADMIN' || auth.user.role === 'SUPER_ADMIN';
    const isOwner = asset.ownerEmployeeId === auth.user.id;
    const isManager =
      auth.user.role === 'MANAGER' && asset.owner?.managerId === auth.user.id;

    if (!isHrOrSuper && !isOwner && !isManager) {
      return NextResponse.json({ error: 'Unauthorized to access attendance evidence.' }, { status: 403 });
    }

    const buffer = await readPrivateSelfie({
      storageProvider: asset.storageProvider || 'local-private',
      storageKey: asset.storageKey,
    });
    if (!buffer) {
      return NextResponse.json({ error: 'Evidence file no longer exists.' }, { status: 404 });
    }

    if (isHrOrSuper && !isOwner) {
      await prisma.auditLog.create({
        data: {
          actorId: auth.user.id,
          action: 'ADMIN_ATTENDANCE_EVIDENCE_VIEWED',
          module: 'attendance',
          targetType: 'FileAsset',
          targetId: asset.id,
          metadata: { ownerEmployeeId: asset.ownerEmployeeId },
          ipAddress: getClientIp(request),
        },
      });
    }

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': asset.mimeType || 'image/jpeg',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('Failed to serve attendance evidence:', err);
    return NextResponse.json({ error: 'Failed to load evidence.' }, { status: 500 });
  }
}
