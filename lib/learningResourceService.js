import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import {
  getConfiguredStorageProvider,
  getPrivateObject,
  putPrivateObject,
} from './attendanceStorage.js';
import { isValidObjectId } from './security.js';
import { isHrLearningAdmin } from './learningCourseService.js';

export const LEARNING_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/msword',
  'application/vnd.ms-powerpoint',
  'text/plain',
]);

function detectFileSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;
  if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) return 'application/pdf';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return 'image/png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) {
    return 'zip-office';
  }
  if (buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0) {
    return 'ole-office';
  }
  return 'text-or-unknown';
}

export async function uploadLearningFile(
  { actor, kind = 'resource', fileName, mimeType, buffer, ipAddress = null },
  db = prisma
) {
  const provider = getConfiguredStorageProvider();
  if (provider === 'unconfigured') {
    return { error: 'Private object storage is not configured for production.', status: 503 };
  }

  const isResource = kind === 'resource';
  if (isResource && !isHrLearningAdmin(actor.role)) {
    return { error: 'Forbidden: only HR Admin or Super Admin can upload course materials.', status: 403 };
  }

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { error: 'Empty file upload is not allowed.', status: 400 };
  }
  if (buffer.length > LEARNING_MAX_FILE_BYTES) {
    return { error: 'File exceeds maximum allowed size of 10 MB.', status: 400 };
  }

  const cleanMime = String(mimeType || '').trim().toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(cleanMime)) {
    return { error: 'Unsupported file type. Allowed: PDF, PNG, JPEG, WEBP, DOC/DOCX, PPT/PPTX, TXT.', status: 400 };
  }

  const sig = detectFileSignature(buffer);
  if (cleanMime === 'application/pdf' && sig !== 'application/pdf') {
    return { error: 'File signature does not match PDF.', status: 400 };
  }
  if (cleanMime.startsWith('image/') && sig !== cleanMime) {
    return { error: 'File signature does not match declared image MIME type.', status: 400 };
  }

  const folder = isResource ? 'learning-resources' : 'learning-assignments';
  const ext = String(fileName || 'file').split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'bin';
  const storageKey = `${folder}/${crypto.randomUUID()}.${ext}`;

  await putPrivateObject({ storageKey, buffer, contentType: cleanMime });

  const asset = await db.fileAsset.create({
    data: {
      ownerEmployeeId: actor.id,
      module: isResource ? 'LEARNING_RESOURCE' : 'LEARNING_ASSIGNMENT',
      storageProvider: provider,
      storageKey,
      originalName: String(fileName || 'learning-file').slice(0, 120),
      mimeType: cleanMime,
      sizeBytes: buffer.length,
    },
  });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: isResource ? 'LEARNING_RESOURCE_UPLOADED' : 'LEARNING_ASSIGNMENT_FILE_UPLOADED',
      module: 'learning',
      targetType: 'FileAsset',
      targetId: asset.id,
      metadata: { module: asset.module, sizeBytes: asset.sizeBytes },
      ipAddress,
    },
  });

  return { status: 201, asset };
}

export async function getAuthorizedLearningFile({ assetId, viewer, courseId = null }, db = prisma) {
  if (!isValidObjectId(assetId)) return { error: 'Invalid file ID.', status: 400 };
  const asset = await db.fileAsset.findUnique({ where: { id: assetId } });
  if (!asset || !['LEARNING_RESOURCE', 'LEARNING_ASSIGNMENT'].includes(asset.module)) {
    return { error: 'Learning file not found.', status: 404 };
  }

  const isHr = isHrLearningAdmin(viewer.role);
  if (!isHr) {
    if (asset.module === 'LEARNING_ASSIGNMENT') {
      if (asset.ownerEmployeeId !== viewer.id) {
        return { error: 'Forbidden: you cannot access another employee’s assignment file.', status: 403 };
      }
    } else {
      // LEARNING_RESOURCE: verify viewer has an active/completed enrollment in a course referencing this assetId
      const enrollments = await db.courseEnrollment.findMany({
        where: {
          employeeId: viewer.id,
          status: { notIn: ['CANCELLED', 'WITHDRAWN'] },
          ...(courseId && isValidObjectId(courseId) ? { courseId } : {}),
        },
        include: { course: { select: { id: true, status: true, modulesJson: true, thumbnailAssetId: true } } },
      });
      const authorized = enrollments.some((enr) => {
        if (!enr.course || enr.course.status === 'ARCHIVED') return false;
        if (enr.course.thumbnailAssetId === assetId) return true;
        const modules = Array.isArray(enr.course.modulesJson) ? enr.course.modulesJson : [];
        return modules.some(
          (m) =>
            Array.isArray(m.lessons) &&
            m.lessons.some((l) => l.assetId === assetId || l.videoAssetId === assetId || l.documentAssetId === assetId)
        );
      });
      if (!authorized) {
        return { error: 'Forbidden: you are not enrolled in a course containing this resource.', status: 403 };
      }
    }
  }

  const buffer = await getPrivateObject({
    storageKey: asset.storageKey,
    storageProvider: asset.storageProvider,
  });
  if (!buffer) return { error: 'Storage object unavailable.', status: 404 };

  return { status: 200, asset, buffer };
}
