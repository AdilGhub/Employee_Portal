import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { getPrivateObject } from '../../../../../lib/attendanceStorage.js';
import { getClientIp, isValidObjectId } from '../../../../../lib/security.js';
import { requireAuth } from '../../../../../lib/session.js';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;
  if (user.role === 'DEMO_VIEWER') {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  const params = await context.params;
  if (!isValidObjectId(params.id)) {
    return NextResponse.json({ error: 'Invalid document ID.' }, { status: 400 });
  }

  const asset = await prisma.fileAsset.findUnique({ where: { id: params.id } });
  if (!asset || !['PROFILE_DOCUMENT', 'PROFILE_PHOTO'].includes(asset.module)) {
    return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
  }

  const isOwner = asset.ownerEmployeeId === user.id;
  const isAuthorizedAdmin = ['HR_ADMIN', 'FINANCE_ADMIN', 'SUPER_ADMIN'].includes(user.role);
  if (!isOwner && !isAuthorizedAdmin) {
    return NextResponse.json({ error: 'Forbidden: You cannot access this private document.' }, { status: 403 });
  }

  try {
    const buffer = await getPrivateObject({ storageKey: asset.storageKey, provider: asset.storageProvider });

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'PROFILE_DOCUMENT_ACCESSED',
        module: 'profile',
        targetType: 'FileAsset',
        targetId: asset.id,
        metadata: { summary: `Accessed private profile document (${asset.module})` },
        ipAddress: getClientIp(request),
      },
    });

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': asset.mimeType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${asset.originalName.replace(/"/g, '')}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to retrieve private document.' }, { status: 500 });
  }
}
