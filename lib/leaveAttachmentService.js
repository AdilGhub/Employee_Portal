import path from 'node:path';
import { prisma } from './prisma.js';
import {
  deletePrivateObject,
  getPrivateObject,
  putPrivateObject,
} from './attendanceStorage.js';

export const MAX_LEAVE_ATTACHMENT_BYTES = 5 * 1024 * 1024;
export const ALLOWED_LEAVE_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function detectLeaveAttachmentSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // %PDF-
  if (
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { mimeType: 'application/pdf', ext: 'pdf' };
  }

  // JPEG FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }

  return null;
}

export function sanitizeAttachmentFilename(name, fallbackExt = 'bin') {
  const base = path.basename(String(name || 'document')).replace(/[^a-zA-Z0-9._-]/g, '_');
  const trimmed = base.slice(0, 100) || `document.${fallbackExt}`;
  return trimmed;
}

export async function uploadLeaveAttachment(
  { actorId, fileName, declaredMimeType = '', buffer, ipAddress = null },
  db = prisma,
  storage = { putPrivateObject, deletePrivateObject }
) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { error: 'Attachment file is empty.', status: 400 };
  }
  if (buffer.length > MAX_LEAVE_ATTACHMENT_BYTES) {
    return { error: 'Attachment exceeds the 5 MB size limit.', status: 400 };
  }

  const detected = detectLeaveAttachmentSignature(buffer);
  if (!detected || !ALLOWED_LEAVE_ATTACHMENT_MIMES.has(detected.mimeType)) {
    return {
      error: 'Unsupported file signature. Only valid PDF, JPEG, PNG, or WEBP files are allowed.',
      status: 400,
    };
  }

  const normalizedDeclared = String(declaredMimeType || '').trim().toLowerCase();
  if (
    normalizedDeclared &&
    normalizedDeclared !== 'application/octet-stream' &&
    normalizedDeclared !== detected.mimeType &&
    !(normalizedDeclared === 'image/jpg' && detected.mimeType === 'image/jpeg')
  ) {
    return {
      error: 'File content signature does not match the declared MIME type.',
      status: 400,
    };
  }

  const employee = await db.employee.findUnique({
    where: { id: actorId },
    select: { id: true, employeeId: true, status: true },
  });
  if (!employee || employee.status !== 'Active') {
    return { error: 'Active employee account is required.', status: 403 };
  }

  let stored;
  try {
    stored = await storage.putPrivateObject({
      employeeId: employee.id,
      buffer,
      ext: detected.ext,
      mimeType: detected.mimeType,
      folder: 'leave-attachments',
    });
  } catch (err) {
    return {
      error: err?.message || 'Private attachment storage is not configured.',
      status: 503,
    };
  }

  const safeOriginalName = sanitizeAttachmentFilename(fileName, detected.ext);

  try {
    const asset = await db.$transaction(async (tx) => {
      const created = await tx.fileAsset.create({
        data: {
          ownerEmployeeId: employee.id,
          module: 'leave',
          storageProvider: stored.storageProvider,
          storageKey: stored.storageKey,
          fileUrl: null,
          originalName: safeOriginalName,
          mimeType: detected.mimeType,
          sizeBytes: buffer.length,
        },
        select: {
          id: true,
          ownerEmployeeId: true,
          module: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: employee.id,
          action: 'LEAVE_ATTACHMENT_UPLOADED',
          module: 'leave',
          targetType: 'FileAsset',
          targetId: created.id,
          metadata: {
            originalName: safeOriginalName,
            mimeType: detected.mimeType,
            sizeBytes: buffer.length,
            storageProvider: stored.storageProvider,
          },
          ipAddress,
        },
      });

      return created;
    });

    return { status: 201, asset };
  } catch (err) {
    await storage.deletePrivateObject(stored).catch(() => {});
    throw err;
  }
}

export async function getAuthorizedLeaveAttachment(
  { assetId, actor },
  db = prisma,
  storage = { getPrivateObject }
) {
  const asset = await db.fileAsset.findUnique({
    where: { id: assetId },
  });

  if (!asset || asset.module !== 'leave') {
    return { error: 'Supporting document not found.', status: 404 };
  }

  const isHrOrSuper = actor.role === 'HR_ADMIN' || actor.role === 'SUPER_ADMIN';
  const isOwner = asset.ownerEmployeeId === actor.id;
  let isAuthorizedManager = false;

  if (!isHrOrSuper && !isOwner && actor.role === 'MANAGER') {
    const [leaveLink, compOffLink] = await Promise.all([
      db.leaveRequest.findFirst({
        where: { attachmentAssetId: asset.id, assignedManagerId: actor.id },
        select: { id: true },
      }),
      db.compOffRequest.findFirst({
        where: { attachmentAssetId: asset.id, assignedManagerId: actor.id },
        select: { id: true },
      }),
    ]);
    isAuthorizedManager = Boolean(leaveLink || compOffLink);
  }

  if (!isHrOrSuper && !isOwner && !isAuthorizedManager) {
    return { error: 'You are not authorized to access this supporting document.', status: 403 };
  }

  const buffer = await storage.getPrivateObject({
    storageProvider: asset.storageProvider,
    storageKey: asset.storageKey,
  });

  if (!buffer) {
    return { error: 'Attachment binary is missing from storage.', status: 404 };
  }

  return {
    status: 200,
    asset: {
      id: asset.id,
      originalName: asset.originalName,
      mimeType: asset.mimeType,
      sizeBytes: asset.sizeBytes,
    },
    buffer,
  };
}
