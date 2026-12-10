import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { isValidObjectId } from './security.js';
import { EngagementConflictError, isHrEngagementAdmin } from './engagementRouteHelpers.js';

const DEFAULT_RECOGNITION_CATEGORIES = [
  'Teamwork',
  'Leadership',
  'Innovation',
  'Problem-solving',
  'Customer service',
  'Mentorship',
  'Ownership',
  'Going the extra mile',
];

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Engagement notification failed:', err?.message || err);
  }
}

export async function getEngagementConfig(db = prisma) {
  const existing = await db.engagementConfig.findUnique({ where: { singletonKey: 'DEFAULT' } });
  if (existing) return existing;
  return {
    singletonKey: 'DEFAULT',
    pointsEnabled: true,
    leaderboardsEnabled: true,
    rewardsEnabled: true,
    selfRecognitionAllowed: false,
    dailyRecognitionLimit: 5,
    monthlyRecognitionLimit: 30,
    minAnonymousGroupSize: 5,
    recognitionCategoriesJson: DEFAULT_RECOGNITION_CATEGORIES,
  };
}

export async function updateEngagementConfig({ actor, body, ipAddress = null }, db = prisma) {
  if (!isHrEngagementAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  const data = {
    ...(body.pointsEnabled !== undefined ? { pointsEnabled: Boolean(body.pointsEnabled) } : {}),
    ...(body.leaderboardsEnabled !== undefined ? { leaderboardsEnabled: Boolean(body.leaderboardsEnabled) } : {}),
    ...(body.rewardsEnabled !== undefined ? { rewardsEnabled: Boolean(body.rewardsEnabled) } : {}),
    ...(body.selfRecognitionAllowed !== undefined ? { selfRecognitionAllowed: Boolean(body.selfRecognitionAllowed) } : {}),
    ...(body.dailyRecognitionLimit !== undefined ? { dailyRecognitionLimit: Math.max(1, Number(body.dailyRecognitionLimit) || 5) } : {}),
    ...(body.monthlyRecognitionLimit !== undefined ? { monthlyRecognitionLimit: Math.max(1, Number(body.monthlyRecognitionLimit) || 30) } : {}),
    ...(body.minAnonymousGroupSize !== undefined ? { minAnonymousGroupSize: Math.max(3, Number(body.minAnonymousGroupSize) || 5) } : {}),
    ...(Array.isArray(body.recognitionCategories) ? { recognitionCategoriesJson: body.recognitionCategories } : {}),
    updatedById: actor.id,
  };

  const config = await db.engagementConfig.upsert({
    where: { singletonKey: 'DEFAULT' },
    create: { singletonKey: 'DEFAULT', ...data },
    update: data,
  });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'ENGAGEMENT_CONFIG_UPDATED',
      module: 'engagement',
      targetType: 'EngagementConfig',
      targetId: config.id || 'DEFAULT',
      metadata: data,
      ipAddress,
    },
  });

  return { status: 200, config };
}

export async function submitRecognition(
  { actor, body, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  const recipientId = String(body?.recipientId || '').trim();
  const category = String(body?.category || '').trim();
  const message = String(body?.message || '').trim();
  const visibility = ['PUBLIC', 'PRIVATE', 'RECIPIENT_ONLY', 'MANAGER_VISIBLE'].includes(body?.visibility)
    ? body.visibility
    : 'PUBLIC';
  const recognitionType = String(body?.recognitionType || (actor.role === 'MANAGER' ? 'MANAGER' : 'PEER')).toUpperCase();
  const badgeId = body?.badgeId && isValidObjectId(body.badgeId) ? body.badgeId : null;

  if (!isValidObjectId(recipientId)) return { error: 'Valid recipientId is required.', status: 400 };
  if (category.length < 2 || category.length > 60) return { error: 'Valid recognition category is required.', status: 400 };
  if (message.length < 10 || message.length > 1000) return { error: 'Appreciation message must be 10-1000 characters.', status: 400 };

  const cfg = await getEngagementConfig(db);
  if (!cfg.selfRecognitionAllowed && recipientId === actor.id) {
    return { error: 'Self-recognition is not permitted by company policy.', status: 400 };
  }

  const recipient = await db.employee.findUnique({
    where: { id: recipientId },
    select: { id: true, name: true, status: true, employmentStatus: true, managerId: true, isDemo: true },
  });
  if (!recipient || recipient.status !== 'Active' || ['EXITED', 'ARCHIVED'].includes(recipient.employmentStatus) || recipient.isDemo) {
    return { error: 'Recipient employee is not active or eligible.', status: 404 };
  }

  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);
  const dailyCount = await db.recognition.count({
    where: { recognizerId: actor.id, createdAt: { gte: startOfDay } },
  });
  if (dailyCount >= (cfg.dailyRecognitionLimit || 5)) {
    return { error: `Daily recognition limit (${cfg.dailyRecognitionLimit || 5}) reached.`, status: 429 };
  }

  let badge = null;
  let pointsAwarded = 0;
  if (badgeId) {
    badge = await db.engagementBadge.findUnique({ where: { id: badgeId } });
    if (!badge || !badge.isActive) return { error: 'Selected badge is unavailable.', status: 400 };
    if (cfg.pointsEnabled && badge.pointsValue > 0) {
      pointsAwarded = badge.pointsValue;
    }
  } else if (cfg.pointsEnabled) {
    pointsAwarded = 10; // default server-controlled recognition points
  }

  const recognition = await db.$transaction(async (tx) => {
    const rec = await tx.recognition.create({
      data: {
        recognizerId: actor.id,
        recipientId,
        recognitionType,
        category,
        message,
        visibility,
        badgeId,
        pointsAwarded,
        moderationStatus: 'APPROVED',
        reactionsJson: {},
        commentsJson: [],
      },
      include: {
        recognizer: { select: { id: true, name: true, department: true } },
        recipient: { select: { id: true, name: true, department: true } },
      },
    });

    if (badge) {
      await tx.employeeBadge.create({
        data: {
          employeeId: recipientId,
          badgeId: badge.id,
          awardSource: 'RECOGNITION',
          awardedById: actor.id,
          reason: message.slice(0, 200),
          referenceType: 'Recognition',
          referenceId: rec.id,
        },
      });
    }

    if (pointsAwarded > 0) {
      await tx.pointTransaction.create({
        data: {
          employeeId: recipientId,
          transactionType: 'AWARD',
          points: pointsAwarded,
          sourceType: 'RECOGNITION',
          sourceId: rec.id,
          reason: `Recognition received (${category})`,
          createdById: actor.id,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'ENGAGEMENT_RECOGNITION_CREATED',
        module: 'engagement',
        targetType: 'Recognition',
        targetId: rec.id,
        metadata: { recipientId, category, visibility, pointsAwarded },
        ipAddress,
      },
    });

    return rec;
  });

  await notifySafe(notify, {
    employeeId: recipientId,
    title: 'You Received Recognition!',
    message: `${actor.name || 'A colleague'} recognized you for ${category}.`,
    type: 'success',
    link: '/employee/engagement',
  });

  return { status: 201, recognition };
}

export async function listRecognitionFeed({ viewer, category = '', page = 1, pageSize = 20 }, db = prisma) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(50, Math.max(1, Number(pageSize) || 20));
  const isHr = isHrEngagementAdmin(viewer.role);

  const where = {
    ...(category ? { category } : {}),
    ...(!isHr ? { moderationStatus: 'APPROVED' } : {}),
  };

  if (!isHr) {
    const reports =
      viewer.role === 'MANAGER'
        ? await db.employee.findMany({ where: { managerId: viewer.id }, select: { id: true } })
        : [];
    const reportIds = reports.map((r) => r.id);

    where.OR = [
      { visibility: 'PUBLIC' },
      { recognizerId: viewer.id },
      { recipientId: viewer.id },
      ...(reportIds.length > 0 ? [{ visibility: 'MANAGER_VISIBLE', recipientId: { in: reportIds } }] : []),
    ];
  }

  const [total, items] = await Promise.all([
    db.recognition.count({ where }),
    db.recognition.findMany({
      where,
      include: {
        recognizer: { select: { id: true, name: true, department: true, designation: true } },
        recipient: { select: { id: true, name: true, department: true, designation: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: (safePage - 1) * safePageSize,
      take: safePageSize,
    }),
  ]);

  return {
    items,
    pagination: { page: safePage, pageSize: safePageSize, total, totalPages: Math.max(1, Math.ceil(total / safePageSize)) },
  };
}

export async function moderateRecognition({ recognitionId, actor, status, reason, ipAddress = null }, db = prisma) {
  if (!isHrEngagementAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  if (!isValidObjectId(recognitionId)) return { error: 'Invalid recognitionId.', status: 400 };
  if (!['APPROVED', 'HIDDEN', 'FLAGGED'].includes(status)) {
    return { error: 'moderationStatus must be APPROVED, HIDDEN, or FLAGGED.', status: 400 };
  }

  const rec = await db.recognition.update({
    where: { id: recognitionId },
    data: {
      moderationStatus: status,
      moderationReason: reason ? String(reason).trim() : null,
      moderatedById: actor.id,
    },
  });

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'ENGAGEMENT_RECOGNITION_MODERATED',
      module: 'engagement',
      targetType: 'Recognition',
      targetId: recognitionId,
      metadata: { status, reason: reason || null },
      ipAddress,
    },
  });

  return { status: 200, recognition: rec };
}

export async function createBadge({ actor, body, ipAddress = null }, db = prisma) {
  if (!isHrEngagementAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  const code = String(body?.code || '').trim().toUpperCase();
  const name = String(body?.name || '').trim();
  const description = String(body?.description || '').trim();
  const category = String(body?.category || 'Culture').trim();
  const pointsValue = Math.max(0, Number(body?.pointsValue || 0));

  if (code.length < 2 || name.length < 2 || description.length < 5) {
    return { error: 'Badge code, name, and description are required.', status: 400 };
  }

  try {
    const badge = await db.engagementBadge.create({
      data: {
        code,
        name,
        description,
        icon: String(body?.icon || 'Award'),
        category,
        awardMode: body?.awardMode === 'AUTOMATIC' ? 'AUTOMATIC' : 'MANUAL',
        pointsValue,
        isActive: true,
        createdById: actor.id,
      },
    });
    await db.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'ENGAGEMENT_BADGE_CREATED',
        module: 'engagement',
        targetType: 'EngagementBadge',
        targetId: badge.id,
        metadata: { code, name, pointsValue },
        ipAddress,
      },
    });
    return { status: 201, badge };
  } catch (err) {
    if (err?.code === 'P2002') return { error: 'Badge code already exists.', status: 409 };
    throw err;
  }
}

export async function getEmployeePointsBalance(employeeId, db = prisma) {
  const txns = await db.pointTransaction.findMany({
    where: { employeeId },
    select: { points: true, expiresAt: true },
  });
  const now = new Date();
  return txns.reduce((sum, t) => {
    if (t.expiresAt && new Date(t.expiresAt) < now) return sum;
    return sum + Number(t.points || 0);
  }, 0);
}

export async function redeemReward({ actor, rewardId, ipAddress = null }, db = prisma) {
  if (!isValidObjectId(rewardId)) return { error: 'Invalid rewardId.', status: 400 };
  const cfg = await getEngagementConfig(db);
  if (!cfg.pointsEnabled || !cfg.rewardsEnabled) {
    return { error: 'Points or rewards redemption is disabled.', status: 400 };
  }

  const reward = await db.engagementReward.findUnique({ where: { id: rewardId } });
  if (!reward || !reward.isActive) return { error: 'Reward is unavailable.', status: 404 };

  const balance = await getEmployeePointsBalance(actor.id, db);
  if (balance < reward.pointsRequired) {
    return { error: `Insufficient points balance (${balance} available, ${reward.pointsRequired} required).`, status: 400 };
  }

  if (reward.maxPerEmployee > 0) {
    const count = await db.rewardRedemption.count({
      where: { employeeId: actor.id, rewardId, status: { notIn: ['REJECTED', 'CANCELLED'] } },
    });
    if (count >= reward.maxPerEmployee) {
      return { error: `Redemption limit (${reward.maxPerEmployee}) reached for this reward.`, status: 409 };
    }
  }

  const redemption = await db.$transaction(async (tx) => {
    const red = await tx.rewardRedemption.create({
      data: {
        rewardId,
        employeeId: actor.id,
        pointsSpent: reward.pointsRequired,
        status: reward.requiresApproval ? 'PENDING' : 'APPROVED',
      },
    });
    await tx.pointTransaction.create({
      data: {
        employeeId: actor.id,
        transactionType: 'REDEMPTION',
        points: -reward.pointsRequired,
        sourceType: 'REWARD',
        sourceId: red.id,
        reason: `Redeemed reward: ${reward.name}`,
        createdById: actor.id,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'ENGAGEMENT_REWARD_REDEEMED',
        module: 'engagement',
        targetType: 'RewardRedemption',
        targetId: red.id,
        metadata: { rewardId, pointsSpent: reward.pointsRequired },
        ipAddress,
      },
    });
    return red;
  });

  return { status: 201, redemption };
}

export async function getLeaderboard({ viewer }, db = prisma) {
  const cfg = await getEngagementConfig(db);
  if (!cfg.leaderboardsEnabled) {
    return { enabled: false, entries: [] };
  }
  const txns = await db.pointTransaction.findMany({
    include: { employee: { select: { id: true, name: true, department: true } } },
  });
  const map = new Map();
  for (const t of txns) {
    if (!t.employee) continue;
    const cur = map.get(t.employeeId) || {
      employeeId: t.employeeId,
      name: t.employee.name,
      department: t.employee.department,
      points: 0,
    };
    cur.points += Number(t.points || 0);
    map.set(t.employeeId, cur);
  }
  const entries = Array.from(map.values())
    .sort((a, b) => b.points - a.points)
    .slice(0, 15);
  return { enabled: true, viewerId: viewer.id, entries };
}
