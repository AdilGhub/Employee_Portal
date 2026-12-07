import { prisma } from './prisma.js';

export async function writeAuditLog({
  actorId = null,
  action,
  module,
  targetType = null,
  targetId = null,
  metadata = null,
  ipAddress = null,
}) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId,
        action,
        module,
        targetType,
        targetId,
        metadata,
        ipAddress,
      },
    });
  } catch (err) {
    console.error('Failed to write audit log:', err?.message || err);
  }
}
