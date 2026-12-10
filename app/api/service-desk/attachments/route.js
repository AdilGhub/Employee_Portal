import crypto from 'node:crypto';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { putPrivateObject, getConfiguredStorageProvider } from '../../../../lib/attendanceStorage.js';
import { detectLeaveAttachmentSignature } from '../../../../lib/leaveAttachmentService.js';
import {
  requireSdUser,
  checkSdCsrf,
  recordSdAudit,
} from '../../../../lib/serviceDeskHelpers.js';
import { getServiceDeskSettings } from '../../../../lib/serviceDeskTicketService.js';

export const dynamic = 'force-dynamic';

export async function POST(request) {
  const csrfError = checkSdCsrf(request);
  if (csrfError) return csrfError;

  const { user, errorResponse } = await requireSdUser(request);
  if (errorResponse) return errorResponse;

  if (getConfiguredStorageProvider() === 'unconfigured') {
    return NextResponse.json(
      { error: 'Persistent private file storage is not configured for production.' },
      { status: 503 }
    );
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Multipart form-data with a file is required.' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
    return NextResponse.json({ error: 'A valid attachment file is required.' }, { status: 400 });
  }

  const settings = await getServiceDeskSettings();
  const maxBytes = settings.maxAttachmentBytes || 5 * 1024 * 1024;
  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length === 0 || buffer.length > maxBytes) {
    return NextResponse.json(
      { error: `Attachment must be between 1 byte and ${Math.round(maxBytes / 1024 / 1024)} MB.` },
      { status: 400 }
    );
  }

  const detected = detectLeaveAttachmentSignature(buffer);
  if (!detected) {
    return NextResponse.json(
      { error: 'Unsupported or invalid file content. Allowed formats: PDF, JPG, PNG, WEBP.' },
      { status: 400 }
    );
  }

  const safeOriginal = path.basename(String(file.name || `attachment.${detected.ext}`)).slice(0, 140);
  const storageKey = `service-desk-attachments/${user.id}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;

  try {
    const stored = await putPrivateObject({
      storageKey,
      buffer,
      contentType: detected.mimeType,
    });

    const asset = await prisma.fileAsset.create({
      data: {
        ownerEmployeeId: user.id,
        module: 'SERVICE_DESK',
        storageProvider: stored.provider,
        storageKey: stored.storageKey,
        originalName: safeOriginal,
        mimeType: detected.mimeType,
        sizeBytes: buffer.length,
      },
      select: {
        id: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
      },
    });

    await recordSdAudit({
      actorId: user.id,
      action: 'SD_ATTACHMENT_UPLOADED',
      entityType: 'FileAsset',
      entityId: asset.id,
      summary: `Uploaded private Service Desk attachment ${safeOriginal}`,
      request,
    });

    return NextResponse.json({ asset }, { status: 201 });
  } catch (error) {
    console.error('Service Desk attachment upload error:', error?.message || error);
    return NextResponse.json({ error: 'Failed to store private attachment.' }, { status: 500 });
  }
}
