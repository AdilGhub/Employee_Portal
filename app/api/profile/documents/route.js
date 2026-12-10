import crypto from 'node:crypto';
import path from 'node:path';
import { NextResponse } from 'next/server';
import { prisma } from '../../../../lib/prisma.js';
import { putPrivateObject, getConfiguredStorageProvider } from '../../../../lib/attendanceStorage.js';
import { detectLeaveAttachmentSignature } from '../../../../lib/leaveAttachmentService.js';
import { verifyCsrf, getClientIp } from '../../../../lib/security.js';
import { requireAuth } from '../../../../lib/session.js';

export const dynamic = 'force-dynamic';
const MAX_PROFILE_DOC_BYTES = 5 * 1024 * 1024;

export async function POST(request) {
  const csrf = verifyCsrf(request);
  if (!csrf.ok) return NextResponse.json({ error: csrf.error }, { status: 403 });

  const { user, errorResponse } = await requireAuth(request);
  if (errorResponse) return errorResponse;

  if (user.role === 'DEMO_VIEWER') {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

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
    return NextResponse.json({ error: 'A valid document file is required.' }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length === 0 || buffer.length > MAX_PROFILE_DOC_BYTES) {
    return NextResponse.json({ error: 'Document must be between 1 byte and 5 MB.' }, { status: 400 });
  }

  const detected = detectLeaveAttachmentSignature(buffer);
  if (!detected) {
    return NextResponse.json(
      { error: 'Unsupported or invalid file signature. Allowed: PDF, JPG, PNG, WEBP.' },
      { status: 400 }
    );
  }

  const docType = String(formData.get('docType') || 'PROFILE_DOC').toUpperCase();
  const safeOriginal = path.basename(String(file.name || `document.${detected.ext}`)).slice(0, 140);
  const storageKey = `profile-documents/${user.id}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;

  try {
    const stored = await putPrivateObject({
      storageKey,
      buffer,
      contentType: detected.mimeType,
    });

    const asset = await prisma.fileAsset.create({
      data: {
        ownerEmployeeId: user.id,
        module: docType === 'PROFILE_PHOTO' ? 'PROFILE_PHOTO' : 'PROFILE_DOCUMENT',
        storageProvider: stored.provider,
        storageKey: stored.storageKey,
        originalName: safeOriginal,
        mimeType: detected.mimeType,
        sizeBytes: buffer.length,
      },
      select: { id: true, originalName: true, mimeType: true, sizeBytes: true, module: true, createdAt: true },
    });

    if (docType === 'PROFILE_PHOTO' && detected.mimeType.startsWith('image/')) {
      await prisma.employee.update({
        where: { id: user.id },
        data: { profilePhotoAssetId: asset.id },
      });
    }

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'PROFILE_DOCUMENT_UPLOADED',
        module: 'profile',
        targetType: 'FileAsset',
        targetId: asset.id,
        metadata: { summary: `Uploaded private profile document (${asset.module})` },
        ipAddress: getClientIp(request),
      },
    });

    return NextResponse.json({ asset }, { status: 201 });
  } catch (err) {
    console.error('Profile document upload failed:', err?.message || err);
    return NextResponse.json({ error: 'Failed to store profile document.' }, { status: 500 });
  }
}
