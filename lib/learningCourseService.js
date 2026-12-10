import { prisma } from './prisma.js';
import { isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';
import { LearningConflictError } from './learningRouteHelpers.js';

export const COURSE_STATUSES = ['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED'];
export const COURSE_DIFFICULTIES = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'];
export const COURSE_VISIBILITIES = [
  'ALL_EMPLOYEES',
  'DEPARTMENT_RESTRICTED',
  'DESIGNATION_RESTRICTED',
  'PRIVATE_ASSIGNED',
];

export function isHrLearningAdmin(role) {
  return role === 'HR_ADMIN' || role === 'SUPER_ADMIN';
}

export function sanitizeCourseForLearner(course, { includeAnswers = false } = {}) {
  if (!course) return null;
  const clone = { ...course };
  if (!includeAnswers && Array.isArray(clone.assessmentsJson)) {
    clone.assessmentsJson = clone.assessmentsJson.map((assessment) => ({
      ...assessment,
      questions: Array.isArray(assessment.questions)
        ? assessment.questions.map((q) => {
            const safeQ = { ...q };
            delete safeQ.correctAnswers;
            delete safeQ.answerKey;
            return safeQ;
          })
        : [],
    }));
  }
  return clone;
}

function makeSlug(courseCode, title) {
  const base = `${courseCode}-${title}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || `course-${Date.now()}`;
}

export function validateCoursePayload(body, { isPatch = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const out = {};

  if (!isPatch || body.courseCode !== undefined) {
    const courseCode = String(body.courseCode || '').trim().toUpperCase();
    if (courseCode.length < 2 || courseCode.length > 32) {
      return { error: 'courseCode must be 2-32 characters.' };
    }
    out.courseCode = courseCode;
  }

  if (!isPatch || body.title !== undefined) {
    const title = String(body.title || '').trim();
    if (title.length < 3 || title.length > 140) {
      return { error: 'Course title must be 3-140 characters.' };
    }
    out.title = title;
  }

  if (!isPatch || body.shortDescription !== undefined) {
    const shortDescription = String(body.shortDescription || '').trim();
    if (shortDescription.length < 5 || shortDescription.length > 300) {
      return { error: 'Short description must be 5-300 characters.' };
    }
    out.shortDescription = shortDescription;
  }

  if (!isPatch || body.description !== undefined) {
    const description = String(body.description || '').trim();
    if (description.length < 10 || description.length > 5000) {
      return { error: 'Detailed description must be 10-5000 characters.' };
    }
    out.description = description;
  }

  if (!isPatch || body.category !== undefined) {
    const category = String(body.category || '').trim();
    if (category.length < 2 || category.length > 60) {
      return { error: 'Category must be 2-60 characters.' };
    }
    out.category = category;
  }

  if (!isPatch || body.courseType !== undefined) {
    const courseType = String(body.courseType || 'Technical').trim();
    if (courseType.length < 2 || courseType.length > 60) {
      return { error: 'Course type must be 2-60 characters.' };
    }
    out.courseType = courseType;
  }

  if (!isPatch || body.difficulty !== undefined) {
    const difficulty = String(body.difficulty || 'BEGINNER').trim().toUpperCase();
    if (!COURSE_DIFFICULTIES.includes(difficulty)) {
      return { error: `difficulty must be one of: ${COURSE_DIFFICULTIES.join(', ')}.` };
    }
    out.difficulty = difficulty;
  }

  if (!isPatch || body.visibility !== undefined) {
    const visibility = String(body.visibility || 'ALL_EMPLOYEES').trim().toUpperCase();
    if (!COURSE_VISIBILITIES.includes(visibility)) {
      return { error: `visibility must be one of: ${COURSE_VISIBILITIES.join(', ')}.` };
    }
    out.visibility = visibility;
  }

  if (body.language !== undefined || !isPatch) {
    out.language = String(body.language || 'English').trim().slice(0, 40) || 'English';
  }

  if (body.durationMinutes !== undefined || !isPatch) {
    const mins = Number(body.durationMinutes ?? 60);
    if (!Number.isInteger(mins) || mins < 5 || mins > 10000) {
      return { error: 'durationMinutes must be an integer between 5 and 10000.' };
    }
    out.durationMinutes = mins;
  }

  if (body.isMandatory !== undefined) out.isMandatory = Boolean(body.isMandatory);

  for (const [k, v] of [
    ['availableFromKey', body.availableFromKey],
    ['availableUntilKey', body.availableUntilKey],
    ['enrollmentDeadlineKey', body.enrollmentDeadlineKey],
    ['completionDeadlineKey', body.completionDeadlineKey],
  ]) {
    if (v !== undefined) {
      if (v === null || v === '') {
        out[k] = null;
      } else {
        const s = String(v).trim();
        if (!isValidDateKey(s)) return { error: `${k} must be YYYY-MM-DD.` };
        out[k] = s;
      }
    }
  }

  if (body.instructorJson !== undefined) out.instructorJson = body.instructorJson;
  if (body.learningObjectives !== undefined) {
    out.learningObjectives = Array.isArray(body.learningObjectives)
      ? body.learningObjectives.map((s) => String(s || '').trim()).filter(Boolean)
      : [];
  } else if (!isPatch) {
    out.learningObjectives = [];
  }
  if (body.skills !== undefined) {
    out.skills = Array.isArray(body.skills) ? body.skills.map((s) => String(s || '').trim()).filter(Boolean) : [];
  } else if (!isPatch) {
    out.skills = [];
  }
  if (body.tags !== undefined) {
    out.tags = Array.isArray(body.tags) ? body.tags.map((s) => String(s || '').trim()).filter(Boolean) : [];
  } else if (!isPatch) {
    out.tags = [];
  }
  if (body.prerequisites !== undefined) {
    out.prerequisites = Array.isArray(body.prerequisites)
      ? body.prerequisites.map((s) => String(s || '').trim()).filter(Boolean)
      : [];
  } else if (!isPatch) {
    out.prerequisites = [];
  }

  for (const jsonKey of [
    'targetAudienceJson',
    'modulesJson',
    'assessmentsJson',
    'assignmentsJson',
    'learningPathConfigJson',
    'certificateConfigJson',
    'enrollmentConfigJson',
    'completionConfigJson',
    'renewalConfigJson',
    'feedbackConfigJson',
  ]) {
    if (body[jsonKey] !== undefined) out[jsonKey] = body[jsonKey];
  }

  if (body.thumbnailAssetId !== undefined) {
    out.thumbnailAssetId = body.thumbnailAssetId && isValidObjectId(body.thumbnailAssetId) ? body.thumbnailAssetId : null;
  }

  return { data: out };
}

export async function createCourse({ actor, body, ipAddress = null }, db = prisma) {
  if (!isHrLearningAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  const validated = validateCoursePayload(body, { isPatch: false });
  if (validated.error) return { error: validated.error, status: 400 };
  const data = validated.data;
  const slug = makeSlug(data.courseCode, data.title);

  try {
    const course = await db.course.create({
      data: {
        ...data,
        slug,
        status: 'DRAFT',
        createdById: actor.id,
        updatedById: actor.id,
      },
    });
    await db.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'LEARNING_COURSE_CREATED',
        module: 'learning',
        targetType: 'Course',
        targetId: course.id,
        metadata: { courseCode: course.courseCode, title: course.title },
        ipAddress,
      },
    });
    return { status: 201, course };
  } catch (err) {
    if (err?.code === 'P2002') {
      return { error: 'A course with this courseCode or slug already exists.', status: 409 };
    }
    throw err;
  }
}

export async function updateCourse({ courseId, actor, body, ipAddress = null }, db = prisma) {
  if (!isHrLearningAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  if (!isValidObjectId(courseId)) return { error: 'Invalid courseId.', status: 400 };

  const existing = await db.course.findUnique({ where: { id: courseId } });
  if (!existing) return { error: 'Course not found.', status: 404 };
  if (existing.status === 'ARCHIVED') {
    return { error: 'Archived courses cannot be edited.', status: 409 };
  }

  const validated = validateCoursePayload(body, { isPatch: true });
  if (validated.error) return { error: validated.error, status: 400 };

  const updatedCount = await db.course.updateMany({
    where: { id: courseId, version: existing.version },
    data: {
      ...validated.data,
      updatedById: actor.id,
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new LearningConflictError();

  const updated = await db.course.findUnique({ where: { id: courseId } });
  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'LEARNING_COURSE_UPDATED',
      module: 'learning',
      targetType: 'Course',
      targetId: courseId,
      metadata: { courseCode: updated.courseCode, version: updated.version },
      ipAddress,
    },
  });

  return { status: 200, course: updated };
}

export async function transitionCourseStatus({ courseId, actor, action, ipAddress = null }, db = prisma) {
  if (!isHrLearningAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  if (!isValidObjectId(courseId)) return { error: 'Invalid courseId.', status: 400 };

  const course = await db.course.findUnique({ where: { id: courseId } });
  if (!course) return { error: 'Course not found.', status: 404 };

  const act = String(action || '').toUpperCase();
  if (act === 'PUBLISH') {
    if (!course.title || !course.description || !course.category) {
      return { error: 'Course title, description, and category are required to publish.', status: 400 };
    }
    const modules = Array.isArray(course.modulesJson) ? course.modulesJson : [];
    const hasLessons = modules.some((m) => Array.isArray(m.lessons) && m.lessons.length > 0);
    if (!hasLessons) {
      return { error: 'Course must contain at least one module with one lesson before publishing.', status: 400 };
    }
    if (!Array.isArray(course.learningObjectives) || course.learningObjectives.length === 0) {
      return { error: 'At least one learning objective is required before publishing.', status: 400 };
    }

    const updatedCount = await db.course.updateMany({
      where: { id: courseId, version: course.version },
      data: {
        status: 'PUBLISHED',
        publishedAt: course.publishedAt || new Date(),
        updatedById: actor.id,
        version: { increment: 1 },
      },
    });
    if (updatedCount.count !== 1) throw new LearningConflictError();

    await db.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'LEARNING_COURSE_PUBLISHED',
        module: 'learning',
        targetType: 'Course',
        targetId: courseId,
        metadata: { courseCode: course.courseCode },
        ipAddress,
      },
    });
    return { status: 200, course: await db.course.findUnique({ where: { id: courseId } }) };
  }

  if (act === 'UNPUBLISH') {
    if (course.status !== 'PUBLISHED') {
      return { error: 'Only published courses can be unpublished.', status: 409 };
    }
    const updatedCount = await db.course.updateMany({
      where: { id: courseId, version: course.version },
      data: {
        status: 'UNPUBLISHED',
        updatedById: actor.id,
        version: { increment: 1 },
      },
    });
    if (updatedCount.count !== 1) throw new LearningConflictError();

    await db.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'LEARNING_COURSE_UNPUBLISHED',
        module: 'learning',
        targetType: 'Course',
        targetId: courseId,
        metadata: { courseCode: course.courseCode },
        ipAddress,
      },
    });
    return { status: 200, course: await db.course.findUnique({ where: { id: courseId } }) };
  }

  if (act === 'ARCHIVE') {
    if (course.status === 'ARCHIVED') {
      return { error: 'Course is already archived.', status: 409 };
    }
    const updatedCount = await db.course.updateMany({
      where: { id: courseId, version: course.version },
      data: {
        status: 'ARCHIVED',
        archivedAt: new Date(),
        updatedById: actor.id,
        version: { increment: 1 },
      },
    });
    if (updatedCount.count !== 1) throw new LearningConflictError();

    await db.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'LEARNING_COURSE_ARCHIVED',
        module: 'learning',
        targetType: 'Course',
        targetId: courseId,
        metadata: { courseCode: course.courseCode },
        ipAddress,
      },
    });
    return { status: 200, course: await db.course.findUnique({ where: { id: courseId } }) };
  }

  return { error: 'Unsupported course transition action.', status: 400 };
}

export async function deleteDraftCourse({ courseId, actor, ipAddress = null }, db = prisma) {
  if (!isHrLearningAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  if (!isValidObjectId(courseId)) return { error: 'Invalid courseId.', status: 400 };

  const course = await db.course.findUnique({
    where: { id: courseId },
    include: { _count: { select: { enrollments: true } } },
  });
  if (!course) return { error: 'Course not found.', status: 404 };
  if (course.status !== 'DRAFT') {
    return { error: 'Only DRAFT courses can be deleted. Archive published/historical courses instead.', status: 409 };
  }
  if ((course._count?.enrollments || 0) > 0) {
    return { error: 'Cannot delete a course that has enrollment records.', status: 409 };
  }

  await db.course.delete({ where: { id: courseId } });
  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'LEARNING_COURSE_DELETED',
      module: 'learning',
      targetType: 'Course',
      targetId: courseId,
      metadata: { courseCode: course.courseCode },
      ipAddress,
    },
  });
  return { status: 200, deleted: true };
}

export async function listAdminCourses(
  { search = '', status = '', category = '', page = 1, pageSize = 20 } = {},
  db = prisma
) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(100, Math.max(1, Number(pageSize) || 20));
  const where = {};
  if (status && COURSE_STATUSES.includes(status)) where.status = status;
  if (category) where.category = category;
  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { courseCode: { contains: search, mode: 'insensitive' } },
      { shortDescription: { contains: search, mode: 'insensitive' } },
      { category: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [total, courses] = await Promise.all([
    db.course.count({ where }),
    db.course.findMany({
      where,
      include: { _count: { select: { enrollments: true } } },
      orderBy: { updatedAt: 'desc' },
      skip: (safePage - 1) * safePageSize,
      take: safePageSize,
    }),
  ]);

  return {
    courses,
    pagination: {
      page: safePage,
      pageSize: safePageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / safePageSize)),
    },
  };
}

export function isEmployeeEligibleForCourse(course, employee) {
  if (!course || course.status !== 'PUBLISHED') return false;
  if (course.visibility === 'PRIVATE_ASSIGNED') return false;
  if (course.visibility === 'DEPARTMENT_RESTRICTED') {
    const allowedDepts = course.targetAudienceJson?.departments || [];
    if (allowedDepts.length > 0 && !allowedDepts.includes(employee.department)) return false;
  }
  if (course.visibility === 'DESIGNATION_RESTRICTED') {
    const allowedDesigs = course.targetAudienceJson?.designations || [];
    if (allowedDesigs.length > 0 && !allowedDesigs.includes(employee.designation)) return false;
  }
  return true;
}

export async function listCatalogCourses(
  {
    employee,
    search = '',
    category = '',
    difficulty = '',
    courseType = '',
    language = '',
    mandatory = '',
    sortBy = 'newest',
    page = 1,
    pageSize = 20,
  },
  db = prisma
) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePageSize = Math.min(100, Math.max(1, Number(pageSize) || 20));

  const where = { status: 'PUBLISHED' };
  if (category) where.category = category;
  if (difficulty && COURSE_DIFFICULTIES.includes(difficulty)) where.difficulty = difficulty;
  if (courseType) where.courseType = courseType;
  if (language) where.language = language;
  if (mandatory === 'true') where.isMandatory = true;
  if (mandatory === 'false') where.isMandatory = false;
  if (search) {
    where.OR = [
      { title: { contains: search, mode: 'insensitive' } },
      { courseCode: { contains: search, mode: 'insensitive' } },
      { shortDescription: { contains: search, mode: 'insensitive' } },
      { category: { contains: search, mode: 'insensitive' } },
    ];
  }

  const orderMap = {
    newest: { publishedAt: 'desc' },
    duration_asc: { durationMinutes: 'asc' },
    duration_desc: { durationMinutes: 'desc' },
    title: { title: 'asc' },
  };
  const orderBy = orderMap[sortBy] || orderMap.newest;

  const allMatches = await db.course.findMany({
    where,
    include: {
      enrollments: {
        where: { employeeId: employee.id },
        select: { id: true, status: true, progressPercentage: true, isMandatorySnapshot: true },
      },
      _count: { select: { enrollments: true } },
    },
    orderBy,
  });

  const eligible = allMatches.filter(
    (c) => isEmployeeEligibleForCourse(c, employee) || (c.enrollments && c.enrollments.length > 0)
  );

  const total = eligible.length;
  const paged = eligible.slice((safePage - 1) * safePageSize, safePage * safePageSize);

  return {
    courses: paged.map((c) => sanitizeCourseForLearner(c)),
    pagination: {
      page: safePage,
      pageSize: safePageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / safePageSize)),
    },
  };
}
