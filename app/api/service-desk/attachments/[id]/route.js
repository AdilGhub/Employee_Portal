import { NextResponse } from 'next/server';
import { prisma } from '../../../../../lib/prisma.js';
import { getPrivateObject } from '../../../../../lib/attendanceStorage.js';
import {
  requireSdUser,
  assertObjectId,
  canManageDepartment,
  handleSdError,
  recordSdAudit,
} from '../../../../../lib/serviceDeskHelpers.js';

export const dynamic = 'force-dynamic';

export async function GET(request, context) {
  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  try {
    const params = await context.params;
    assertObjectId(params.id, 'attachmentId');

    const asset = await prisma.fileAsset.findUnique({
      where: { id: params.id },
      include: {
        ticketAttachments: {
          include: {
            ticket: {
              select: {
                id: true,
                requesterId: true,
                department: true,
                isConfidential: true,
                isSecurityIncident: true,
                assignedToId: true,
              },
            },
          },
        },
      },
    });

    if (!asset || asset.module !== 'SERVICE_DESK') {
      return NextResponse.json({ error: 'Attachment not found.' }, { status: 404 });
    }

    const isOwner = asset.ownerEmployeeId === user.id;
    const linked = asset.ticketAttachments?.[0];
    let isAuthorizedAgent = false;
    if (linked?.ticket) {
      const t = linked.ticket;
      if (user.role === 'SUPER_ADMIN') {
        isAuthorizedAgent = true;
      } else if (canManageDepartment(user.role, t.department)) {
        if (!t.isConfidential && !t.isSecurityIncident) {
          isAuthorizedAgent = true;
        } else if (t.assignedToId === user.id) {
          isAuthorizedAgent = true;
        } else {
          const agent = await prisma.serviceAgent.findUnique({
            where: { employeeId_department: { employeeId: user.id, department: t.department } },
            select: { isActive: true, canHandleConfidential: true, canHandleSecurity: true },
          });
          if (
            agent?.isActive &&
            (!t.isConfidential || agent.canHandleConfidential) &&
            (!t.isSecurityIncident || agent.canHandleSecurity)
          ) {
            isAuthorizedAgent = true;
          }
        }
      }
    }

    if (!isOwner && !isAuthorizedAgent) {
      return NextResponse.json({ error: 'Forbidden: You cannot access this attachment.' }, { status: 403 });
    }
    if (linked?.isInternal && !isAuthorizedAgent) {
      return NextResponse.json({ error: 'Forbidden: Internal attachment.' }, { status: 403 });
    }

    const buffer = await getPrivateObject({ storageKey: asset.storageKey, provider: asset.storageProvider });

    await recordSdAudit({
      actorId: user.id,
      action: 'SD_ATTACHMENT_ACCESSED',
      entityType: 'FileAsset',
      entityId: asset.id,
      summary: `Accessed Service Desk attachment ${asset.originalName}`,
      request,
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
  } catch (error) {
    return handleSdError(error, 'Download attachment');
  }
}
