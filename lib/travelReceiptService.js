import path from 'node:path';
import { prisma } from './prisma.js';
import {
  deletePrivateObject,
  getPrivateObject,
  putPrivateObject,
} from './attendanceStorage.js';
import { detectLeaveAttachmentSignature, sanitizeAttachmentFilename } from './leaveAttachmentService.js';

export const MAX_TRAVEL_RECEIPT_BYTES = 5 * 1024 * 1024;

export async function uploadTravelReceipt(
  { actorId, fileName, declaredMimeType = '', buffer, ipAddress = null },
  db = prisma,
  storage = { putPrivateObject, deletePrivateObject }
) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { error: 'Receipt file is empty.', status: 400 };
  }
  if (buffer.length > MAX_TRAVEL_RECEIPT_BYTES) {
    return { error: 'Receipt exceeds the 5 MB size limit.', status: 400 };
  }

  const detected = detectLeaveAttachmentSignature(buffer);
  if (!detected) {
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
    select: { id: true, status: true },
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
      folder: 'travel-receipts',
    });
  } catch (err) {
    return {
      error: err?.message || 'Persistent private receipt storage is not configured.',
      status: 503,
    };
  }

  const safeOriginalName = sanitizeAttachmentFilename(path.basename(String(fileName || 'receipt')), detected.ext);

  try {
    const asset = await db.$transaction(async (tx) => {
      const created = await tx.fileAsset.create({
        data: {
          ownerEmployeeId: employee.id,
          module: 'travel_expense',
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
          action: 'TRAVEL_RECEIPT_UPLOADED',
          module: 'travel_expenses',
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

export async function getAuthorizedTravelReceipt(
  { assetId, actor, ipAddress = null },
  db = prisma,
  storage = { getPrivateObject }
) {
  const asset = await db.fileAsset.findUnique({ where: { id: assetId } });
  if (!asset || asset.module !== 'travel_expense') {
    return { error: 'Receipt or document not found.', status: 404 };
  }

  const isFinanceOrSuper = actor.role === 'FINANCE_ADMIN' || actor.role === 'SUPER_ADMIN';
  const isOwner = asset.ownerEmployeeId === actor.id;
  let isAuthorizedManager = false;

  if (!isFinanceOrSuper && !isOwner && actor.role === 'MANAGER') {
    const [travelLink, expenseLink] = await Promise.all([
      db.travelRequisition.findFirst({
        where: {
          supportingAssetId: asset.id,
          employee: { managerId: actor.id },
        },
        select: { id: true },
      }),
      db.expenseItem.findFirst({
        where: {
          receiptAssetId: asset.id,
          claim: { employee: { managerId: actor.id } },
        },
        select: { id: true },
      }),
    ]);
    isAuthorizedManager = Boolean(travelLink || expenseLink);
  }

  if (!isFinanceOrSuper && !isOwner && !isAuthorizedManager) {
    return { error: 'You are not authorized to access this document.', status: 403 };
  }

  const buffer = await storage.getPrivateObject({
    storageProvider: asset.storageProvider,
    storageKey: asset.storageKey,
  });
  if (!buffer) {
    return { error: 'Document binary is missing from storage.', status: 404 };
  }

  if (db.auditLog?.create) {
    await db.auditLog
      .create({
        data: {
          actorId: actor.id,
          action: 'TRAVEL_RECEIPT_ACCESSED',
          module: 'travel_expenses',
          targetType: 'FileAsset',
          targetId: asset.id,
          metadata: { role: actor.role, ownerEmployeeId: asset.ownerEmployeeId },
          ipAddress,
        },
      })
      .catch(() => {});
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
