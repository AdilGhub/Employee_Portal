import crypto from 'node:crypto';
import { prisma } from './prisma.js';
import { createNotification } from './notifications.js';
import { getCompanyTodayKey, isValidDateKey } from './leaveDates.js';
import { isValidObjectId } from './security.js';
import { LearningConflictError } from './learningRouteHelpers.js';
import { isEmployeeEligibleForCourse, isHrLearningAdmin, sanitizeCourseForLearner } from './learningCourseService.js';

export const ENROLLMENT_STATUSES = [
  'ASSIGNED',
  'ENROLLED',
  'IN_PROGRESS',
  'SUBMITTED',
  'COMPLETED',
  'FAILED',
  'OVERDUE',
  'CANCELLED',
  'WITHDRAWN',
  'EXPIRED',
];

const MAX_ATTEMPTS_STORED = 25;

async function notifySafe(notifyFn, payload) {
  try {
    await notifyFn(payload);
  } catch (err) {
    console.error('Learning notification failed:', err?.message || err);
  }
}

function getAllCourseLessons(course) {
  const modules = Array.isArray(course?.modulesJson) ? course.modulesJson : [];
  const list = [];
  for (const mod of modules) {
    const lessons = Array.isArray(mod.lessons) ? mod.lessons : [];
    for (const les of lessons) {
      list.push({ ...les, moduleId: mod.moduleId || mod.id, moduleMandatory: mod.isMandatory !== false });
    }
  }
  return list;
}

export function evaluateCompletionRequirements(course, enrollmentState) {
  const allLessons = getAllCourseLessons(course);
  const lessonProg = enrollmentState.lessonProgressJson || {};
  const mandatoryLessons = allLessons.filter((l) => l.isMandatory !== false && l.moduleMandatory !== false);
  const targetLessons = mandatoryLessons.length > 0 ? mandatoryLessons : allLessons;

  const completedCount = targetLessons.filter((l) => lessonProg[l.lessonId || l.id]?.completed).length;
  const lessonPct = targetLessons.length > 0 ? Math.round((completedCount / targetLessons.length) * 100) : 100;

  const completionCfg = course.completionConfigJson || {};
  const requireLessons = completionCfg.requireAllMandatoryLessons !== false;
  const lessonsSatisfied = !requireLessons || completedCount >= targetLessons.length;

  const assessments = Array.isArray(course.assessmentsJson) ? course.assessmentsJson : [];
  const attempts = Array.isArray(enrollmentState.assessmentAttemptsJson) ? enrollmentState.assessmentAttemptsJson : [];
  const requireAssessmentPass =
    completionCfg.requireAssessmentPass !== undefined ? Boolean(completionCfg.requireAssessmentPass) : assessments.length > 0;

  let assessmentSatisfied = true;
  let bestScore = null;
  if (assessments.length > 0) {
    const passedAll = assessments.every((a) => {
      const aId = a.assessmentId || a.id;
      const aAttempts = attempts.filter((at) => at.assessmentId === aId && at.evaluationStatus !== 'PENDING_MANUAL_EVALUATION');
      for (const at of aAttempts) {
        if (typeof at.percent === 'number' && (bestScore === null || at.percent > bestScore)) {
          bestScore = at.percent;
        }
      }
      return aAttempts.some((at) => at.passed === true);
    });
    if (requireAssessmentPass) assessmentSatisfied = passedAll;
  }

  const assignments = Array.isArray(course.assignmentsJson) ? course.assignmentsJson : [];
  const submissions = Array.isArray(enrollmentState.assignmentSubmissionsJson)
    ? enrollmentState.assignmentSubmissionsJson
    : [];
  const requireAssignmentAccept =
    completionCfg.requireAssignmentAccept !== undefined ? Boolean(completionCfg.requireAssignmentAccept) : assignments.length > 0;

  let assignmentSatisfied = true;
  if (assignments.length > 0 && requireAssignmentAccept) {
    assignmentSatisfied = assignments.every((asg) => {
      const aId = asg.assignmentId || asg.id;
      return submissions.some((s) => s.assignmentId === aId && s.status === 'ACCEPTED');
    });
  }

  const isCompleted = lessonsSatisfied && assessmentSatisfied && assignmentSatisfied;
  // Cap progress at 95% if all lessons done but assessment/assignment still pending
  const progressPercentage = isCompleted ? 100 : Math.min(lessonPct, lessonsSatisfied && (!assessmentSatisfied || !assignmentSatisfied) ? 95 : lessonPct);

  return {
    isCompleted,
    progressPercentage,
    lessonsSatisfied,
    assessmentSatisfied,
    assignmentSatisfied,
    finalScore: bestScore,
  };
}

function buildCertificatePayload(course, employee, completedAt) {
  const cfg = course.certificateConfigJson || {};
  if (cfg.enabled === false) return null;

  const validityDays = Number(course.renewalConfigJson?.validityDays || cfg.validityDays || 0);
  const expiresAt =
    validityDays > 0 ? new Date(completedAt.getTime() + validityDays * 86400_000).toISOString() : null;

  return {
    certificateId: `CERT-${course.courseCode}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    verificationCode: crypto.randomUUID(),
    title: cfg.title || `${course.title} — Certificate of Completion`,
    issuingOrganization: cfg.issuingOrganization || 'Organization Learning & Development',
    courseCode: course.courseCode,
    courseTitle: course.title,
    employeeName: employee?.name || 'Employee',
    employeeCode: employee?.employeeId || '',
    signatory: cfg.signatory || 'Head of Human Resources',
    issuedAt: completedAt.toISOString(),
    expiresAt,
    status: 'ACTIVE',
  };
}

async function syncStage7DevelopmentAction(tx, enrollment, outcome) {
  if (!enrollment.developmentActionId || !isValidObjectId(enrollment.developmentActionId)) return;
  try {
    const dev = await tx.performanceDevelopmentAction.findUnique({
      where: { id: enrollment.developmentActionId },
    });
    if (!dev || dev.employeeId !== enrollment.employeeId) return;

    if (outcome === 'STARTED' && dev.status === 'NOT_STARTED') {
      await tx.performanceDevelopmentAction.updateMany({
        where: { id: dev.id, status: 'NOT_STARTED' },
        data: { status: 'IN_PROGRESS', version: { increment: 1 } },
      });
    } else if (outcome === 'COMPLETED') {
      const note = `Completed linked LMS course on ${new Date().toISOString().slice(0, 10)}.`;
      await tx.performanceDevelopmentAction.updateMany({
        where: { id: dev.id },
        data: {
          status: dev.status === 'NOT_STARTED' ? 'IN_PROGRESS' : dev.status,
          completionEvidence: dev.completionEvidence ? `${dev.completionEvidence}\n${note}` : note,
          version: { increment: 1 },
        },
      });
    }
  } catch {
    // Non-blocking sync
  }
}

export async function enrollSelfInCourse(
  { courseId, employee, developmentActionId = null, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(courseId)) return { error: 'Invalid courseId.', status: 400 };
  if (!employee || employee.status !== 'Active' || ['EXITED', 'ARCHIVED'].includes(employee.employmentStatus)) {
    return { error: 'Only active employees can enroll in courses.', status: 403 };
  }

  const course = await db.course.findUnique({ where: { id: courseId } });
  if (!course) return { error: 'Course not found.', status: 404 };
  if (course.status !== 'PUBLISHED') {
    return { error: 'Course is not published for enrollment.', status: 400 };
  }
  if (course.enrollmentConfigJson?.allowSelfEnroll === false) {
    return { error: 'Self-enrollment is disabled for this course.', status: 403 };
  }
  if (!isEmployeeEligibleForCourse(course, employee)) {
    return { error: 'You do not match the target audience eligibility for this course.', status: 403 };
  }

  const todayKey = getCompanyTodayKey();
  if (course.availableFromKey && todayKey < course.availableFromKey) {
    return { error: `Course opens for enrollment on ${course.availableFromKey}.`, status: 400 };
  }
  if (course.availableUntilKey && todayKey > course.availableUntilKey) {
    return { error: 'Course availability window has ended.', status: 400 };
  }
  if (course.enrollmentDeadlineKey && todayKey > course.enrollmentDeadlineKey) {
    return { error: 'Enrollment deadline has passed.', status: 400 };
  }

  if (Array.isArray(course.prerequisites) && course.prerequisites.length > 0) {
    const completedEnrollments = await db.courseEnrollment.findMany({
      where: { employeeId: employee.id, status: 'COMPLETED' },
      include: { course: { select: { id: true, courseCode: true } } },
    });
    const completedSet = new Set();
    for (const ce of completedEnrollments) {
      completedSet.add(ce.courseId);
      if (ce.course?.courseCode) completedSet.add(ce.course.courseCode);
    }
    const missing = course.prerequisites.filter((p) => !completedSet.has(p));
    if (missing.length > 0) {
      return { error: `Prerequisites must be completed first: ${missing.join(', ')}.`, status: 400 };
    }
  }

  const existing = await db.courseEnrollment.findUnique({
    where: { courseId_employeeId: { courseId, employeeId: employee.id } },
  });
  if (existing && !['WITHDRAWN', 'CANCELLED'].includes(existing.status)) {
    return { error: 'You are already enrolled in or assigned to this course.', status: 409 };
  }

  // Capacity check
  const maxCap = Number(course.enrollmentConfigJson?.maxCapacity || 0);
  if (maxCap > 0) {
    const activeCount = await db.courseEnrollment.count({
      where: { courseId, status: { notIn: ['WITHDRAWN', 'CANCELLED'] } },
    });
    if (activeCount >= maxCap) {
      if (course.enrollmentConfigJson?.allowWaitlist) {
        const waitlist = Array.isArray(course.enrollmentConfigJson?.waitlistEmployeeIds)
          ? [...course.enrollmentConfigJson.waitlistEmployeeIds]
          : [];
        if (!waitlist.includes(employee.id)) {
          waitlist.push(employee.id);
          await db.course.updateMany({
            where: { id: courseId, version: course.version },
            data: {
              enrollmentConfigJson: { ...course.enrollmentConfigJson, waitlistEmployeeIds: waitlist },
              version: { increment: 1 },
            },
          });
        }
        return { error: 'Course capacity is full. You have been added to the waitlist.', status: 409, waitlisted: true };
      }
      return { error: 'Course capacity is full.', status: 409 };
    }
  }

  try {
    const enrollment = await db.$transaction(async (tx) => {
      const enr = existing
        ? await tx.courseEnrollment.update({
            where: { id: existing.id },
            data: {
              status: 'ENROLLED',
              enrollmentSource: developmentActionId ? 'PERFORMANCE_DEV_ACTION' : 'SELF_ENROLLED',
              developmentActionId: developmentActionId && isValidObjectId(developmentActionId) ? developmentActionId : null,
              isMandatorySnapshot: Boolean(course.isMandatory),
              enrolledAt: new Date(),
              withdrawnAt: null,
              progressPercentage: 0,
              dueDateKey: course.completionDeadlineKey || null,
              version: { increment: 1 },
            },
          })
        : await tx.courseEnrollment.create({
            data: {
              courseId,
              employeeId: employee.id,
              enrollmentSource: developmentActionId ? 'PERFORMANCE_DEV_ACTION' : 'SELF_ENROLLED',
              developmentActionId: developmentActionId && isValidObjectId(developmentActionId) ? developmentActionId : null,
              status: 'ENROLLED',
              isMandatorySnapshot: Boolean(course.isMandatory),
              dueDateKey: course.completionDeadlineKey || null,
            },
          });

      await tx.auditLog.create({
        data: {
          actorId: employee.id,
          action: 'LEARNING_SELF_ENROLLED',
          module: 'learning',
          targetType: 'CourseEnrollment',
          targetId: enr.id,
          metadata: { courseId, courseCode: course.courseCode },
          ipAddress,
        },
      });
      return enr;
    });

    await notifySafe(notify, {
      employeeId: employee.id,
      title: 'Course Enrollment Confirmed',
      message: `You are enrolled in "${course.title}".`,
      type: 'info',
      link: '/employee/learning',
    });

    return { status: 201, enrollment };
  } catch (err) {
    if (err?.code === 'P2002') {
      return { error: 'Duplicate enrollment prevented.', status: 409 };
    }
    throw err;
  }
}

export async function assignOrRecommendCourse(
  {
    actor,
    courseId,
    employeeIds = [],
    department = null,
    designation = null,
    isMandatory = false,
    enrollmentSource = 'HR_ASSIGNED',
    dueDateKey = null,
    recommendationReason = null,
    developmentActionId = null,
    ipAddress = null,
  },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(courseId)) return { error: 'Invalid courseId.', status: 400 };
  if (dueDateKey && !isValidDateKey(dueDateKey)) {
    return { error: 'dueDateKey must be YYYY-MM-DD.', status: 400 };
  }

  const isHr = isHrLearningAdmin(actor.role);
  const isMgr = actor.role === 'MANAGER';
  if (!isHr && !isMgr) {
    return { error: 'Forbidden: Manager, HR Admin, or Super Admin access required.', status: 403 };
  }

  const course = await db.course.findUnique({ where: { id: courseId } });
  if (!course || course.status !== 'PUBLISHED') {
    return { error: 'Only published courses can be assigned or recommended.', status: 400 };
  }

  const empWhere = { status: 'Active', isDemo: false };
  if (isMgr && !isHr) {
    empWhere.managerId = actor.id;
  }
  if (Array.isArray(employeeIds) && employeeIds.length > 0) {
    const validIds = employeeIds.filter((id) => isValidObjectId(id));
    if (validIds.length === 0) return { error: 'No valid employeeIds provided.', status: 400 };
    empWhere.id = { in: validIds };
  } else if (isHr) {
    if (department) empWhere.department = department;
    if (designation) empWhere.designation = designation;
  } else {
    return { error: 'Managers must specify target direct-report employeeIds.', status: 400 };
  }

  const targetEmployees = await db.employee.findMany({
    where: empWhere,
    select: { id: true, name: true, managerId: true },
  });
  if (targetEmployees.length === 0) {
    return { error: 'No eligible active employees matched the assignment criteria.', status: 404 };
  }

  const effectiveSource =
    isMgr && !isHr
      ? enrollmentSource === 'MANAGER_ASSIGNED'
        ? 'MANAGER_ASSIGNED'
        : 'MANAGER_RECOMMENDED'
      : enrollmentSource;

  // Recommendations must NOT silently become mandatory
  const mandatoryFlag = effectiveSource === 'MANAGER_RECOMMENDED' ? false : Boolean(isMandatory || course.isMandatory);

  const created = [];
  const skipped = [];

  for (const emp of targetEmployees) {
    const existing = await db.courseEnrollment.findUnique({
      where: { courseId_employeeId: { courseId, employeeId: emp.id } },
    });
    if (existing && !['WITHDRAWN', 'CANCELLED'].includes(existing.status)) {
      skipped.push(emp.id);
      continue;
    }

    const enr = existing
      ? await db.courseEnrollment.update({
          where: { id: existing.id },
          data: {
            enrollmentSource: effectiveSource,
            assignedById: effectiveSource === 'MANAGER_RECOMMENDED' ? null : actor.id,
            recommendedById: effectiveSource === 'MANAGER_RECOMMENDED' ? actor.id : null,
            recommendationReason: recommendationReason ? String(recommendationReason).trim() : null,
            developmentActionId: developmentActionId && isValidObjectId(developmentActionId) ? developmentActionId : null,
            status: 'ASSIGNED',
            isMandatorySnapshot: mandatoryFlag,
            dueDateKey: dueDateKey || course.completionDeadlineKey || null,
            withdrawnAt: null,
            version: { increment: 1 },
          },
        })
      : await db.courseEnrollment.create({
          data: {
            courseId,
            employeeId: emp.id,
            enrollmentSource: effectiveSource,
            assignedById: effectiveSource === 'MANAGER_RECOMMENDED' ? null : actor.id,
            recommendedById: effectiveSource === 'MANAGER_RECOMMENDED' ? actor.id : null,
            recommendationReason: recommendationReason ? String(recommendationReason).trim() : null,
            developmentActionId: developmentActionId && isValidObjectId(developmentActionId) ? developmentActionId : null,
            status: 'ASSIGNED',
            isMandatorySnapshot: mandatoryFlag,
            dueDateKey: dueDateKey || course.completionDeadlineKey || null,
          },
        });
    created.push(enr);

    await notifySafe(notify, {
      employeeId: emp.id,
      title:
        effectiveSource === 'MANAGER_RECOMMENDED'
          ? 'Course Recommended by Manager'
          : mandatoryFlag
            ? 'Mandatory Training Assigned'
            : 'New Course Assigned',
      message: `Course "${course.title}" has been ${effectiveSource === 'MANAGER_RECOMMENDED' ? 'recommended' : 'assigned'} to you.`,
      type: mandatoryFlag ? 'warning' : 'info',
      link: '/employee/learning',
    });
  }

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: effectiveSource === 'MANAGER_RECOMMENDED' ? 'LEARNING_COURSE_RECOMMENDED' : 'LEARNING_COURSE_ASSIGNED',
      module: 'learning',
      targetType: 'Course',
      targetId: courseId,
      metadata: {
        assignedCount: created.length,
        skippedCount: skipped.length,
        enrollmentSource: effectiveSource,
        isMandatory: mandatoryFlag,
      },
      ipAddress,
    },
  });

  return { status: 201, assignedCount: created.length, skippedCount: skipped.length, enrollments: created };
}

export async function listMyLearning({ employeeId }, db = prisma) {
  const enrollments = await db.courseEnrollment.findMany({
    where: { employeeId },
    include: {
      course: true,
    },
    orderBy: { updatedAt: 'desc' },
  });
  return enrollments.map((e) => ({
    ...e,
    course: sanitizeCourseForLearner(e.course, { includeAnswers: false }),
  }));
}

export async function getEnrollmentDetails({ enrollmentId, viewer }, db = prisma) {
  if (!isValidObjectId(enrollmentId)) return { error: 'Invalid enrollmentId.', status: 400 };
  const enr = await db.courseEnrollment.findUnique({
    where: { id: enrollmentId },
    include: {
      course: true,
      employee: { select: { id: true, employeeId: true, name: true, department: true, designation: true, managerId: true } },
    },
  });
  if (!enr) return { error: 'Enrollment not found.', status: 404 };

  const isHr = isHrLearningAdmin(viewer.role);
  const isOwner = enr.employeeId === viewer.id;
  const isMgr = viewer.role === 'MANAGER' && enr.employee?.managerId === viewer.id;
  if (!isHr && !isOwner && !isMgr) {
    return { error: 'Forbidden: you do not have access to this enrollment.', status: 403 };
  }

  return {
    status: 200,
    enrollment: {
      ...enr,
      course: sanitizeCourseForLearner(enr.course, { includeAnswers: isHr }),
    },
  };
}

export async function startOrCompleteLesson(
  { enrollmentId, actor, moduleId = null, lessonId = null, complete = false, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(enrollmentId)) return { error: 'Invalid enrollmentId.', status: 400 };
  const enr = await db.courseEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { course: true, employee: { select: { id: true, employeeId: true, name: true } } },
  });
  if (!enr) return { error: 'Enrollment not found.', status: 404 };
  if (enr.employeeId !== actor.id) {
    return { error: 'Forbidden: only the enrolled employee can update lesson progress.', status: 403 };
  }
  if (['WITHDRAWN', 'CANCELLED', 'EXPIRED'].includes(enr.status)) {
    return { error: `Cannot update progress in status ${enr.status}.`, status: 409 };
  }

  const now = new Date();
  const lessonProgressJson = { ...(enr.lessonProgressJson || {}) };
  if (lessonId) {
    const prev = lessonProgressJson[lessonId] || {};
    lessonProgressJson[lessonId] = {
      ...prev,
      lastAccessedAt: now.toISOString(),
      completed: complete ? true : Boolean(prev.completed),
      completedAt: complete ? prev.completedAt || now.toISOString() : prev.completedAt || null,
    };
  }

  const evalRes = evaluateCompletionRequirements(enr.course, {
    ...enr,
    lessonProgressJson,
  });

  const nextStatus =
    enr.status === 'COMPLETED'
      ? 'COMPLETED'
      : evalRes.isCompleted
        ? 'COMPLETED'
        : 'IN_PROGRESS';

  const certificateDataJson =
    nextStatus === 'COMPLETED' && !enr.certificateDataJson
      ? buildCertificatePayload(enr.course, enr.employee, now)
      : enr.certificateDataJson;

  const updated = await db.$transaction(async (tx) => {
    const res = await tx.courseEnrollment.updateMany({
      where: { id: enrollmentId, version: enr.version },
      data: {
        status: nextStatus,
        startedAt: enr.startedAt || now,
        lastAccessedAt: now,
        lastAccessedModuleId: moduleId || enr.lastAccessedModuleId,
        lastAccessedLessonId: lessonId || enr.lastAccessedLessonId,
        lessonProgressJson,
        progressPercentage: evalRes.progressPercentage,
        completedAt: nextStatus === 'COMPLETED' ? enr.completedAt || now : null,
        finalScore: evalRes.finalScore ?? enr.finalScore,
        certificateDataJson,
        completionSnapshotJson:
          nextStatus === 'COMPLETED' && !enr.completionSnapshotJson
            ? { courseVersion: enr.course.version, completedAt: now.toISOString() }
            : enr.completionSnapshotJson,
        version: { increment: 1 },
      },
    });
    if (res.count !== 1) throw new LearningConflictError();

    await syncStage7DevelopmentAction(tx, enr, nextStatus === 'COMPLETED' ? 'COMPLETED' : 'STARTED');
    return tx.courseEnrollment.findUnique({ where: { id: enrollmentId }, include: { course: true } });
  });

  if (nextStatus === 'COMPLETED' && enr.status !== 'COMPLETED') {
    await db.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'LEARNING_COURSE_COMPLETED',
        module: 'learning',
        targetType: 'CourseEnrollment',
        targetId: enrollmentId,
        metadata: { courseId: enr.courseId, certificateId: certificateDataJson?.certificateId || null },
        ipAddress,
      },
    });
    await notifySafe(notify, {
      employeeId: enr.employeeId,
      title: 'Course Completed',
      message: `Congratulations! You completed "${enr.course.title}".`,
      type: 'success',
      link: '/employee/learning',
    });
  }

  return {
    status: 200,
    enrollment: { ...updated, course: sanitizeCourseForLearner(updated.course) },
  };
}

export async function submitAssessmentAttempt(
  { enrollmentId, actor, assessmentId, answers = {}, startedAt = null, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(enrollmentId)) return { error: 'Invalid enrollmentId.', status: 400 };
  const enr = await db.courseEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { course: true, employee: { select: { id: true, employeeId: true, name: true } } },
  });
  if (!enr) return { error: 'Enrollment not found.', status: 404 };
  if (enr.employeeId !== actor.id) {
    return { error: 'Forbidden: only the enrolled employee can submit this assessment.', status: 403 };
  }
  if (['WITHDRAWN', 'CANCELLED', 'EXPIRED'].includes(enr.status)) {
    return { error: `Cannot submit assessment in status ${enr.status}.`, status: 409 };
  }

  const assessments = Array.isArray(enr.course.assessmentsJson) ? enr.course.assessmentsJson : [];
  const assessment = assessments.find((a) => (a.assessmentId || a.id) === assessmentId);
  if (!assessment) return { error: 'Assessment not found on this course.', status: 404 };

  const existingAttempts = Array.isArray(enr.assessmentAttemptsJson) ? [...enr.assessmentAttemptsJson] : [];
  const priorForThis = existingAttempts.filter((at) => at.assessmentId === assessmentId);
  const maxAttempts = Number(assessment.maxAttempts || 0);
  if (maxAttempts > 0 && priorForThis.length >= maxAttempts) {
    return { error: `Maximum attempts (${maxAttempts}) reached for this assessment.`, status: 409 };
  }

  const now = new Date();
  if (assessment.timeLimitMinutes && startedAt) {
    const startMs = new Date(startedAt).getTime();
    if (Number.isFinite(startMs)) {
      const limitMs = Number(assessment.timeLimitMinutes) * 60 * 1000 + 60_000;
      if (now.getTime() - startMs > limitMs) {
        return { error: 'Assessment time limit exceeded.', status: 400 };
      }
    }
  }

  const questions = Array.isArray(assessment.questions) ? assessment.questions : [];
  let earnedMarks = 0;
  let totalMarks = 0;
  let requiresManual = assessment.evaluationMode === 'MANUAL';

  for (const q of questions) {
    const qId = q.questionId || q.id;
    const qMarks = Number(q.marks || 1);
    totalMarks += qMarks;

    if (['SHORT_ANSWER', 'DESCRIPTIVE', 'SCENARIO'].includes(q.type)) {
      requiresManual = true;
      continue;
    }

    const expected = Array.isArray(q.correctAnswers)
      ? q.correctAnswers.map(String).sort()
      : q.correctAnswers !== undefined
        ? [String(q.correctAnswers)]
        : [];
    const givenRaw = answers[qId];
    const given = Array.isArray(givenRaw)
      ? givenRaw.map(String).sort()
      : givenRaw !== undefined && givenRaw !== null
        ? [String(givenRaw)]
        : [];

    const isCorrect =
      expected.length > 0 &&
      expected.length === given.length &&
      expected.every((val, idx) => val === given[idx]);

    if (isCorrect) {
      earnedMarks += qMarks;
    } else if (given.length > 0 && assessment.negativeMarking) {
      earnedMarks = Math.max(0, earnedMarks - Number(assessment.negativeMarking || 0));
    }
  }

  const percent = totalMarks > 0 ? Number(((earnedMarks / totalMarks) * 100).toFixed(2)) : 100;
  const passingPercent = Number(assessment.passingPercent ?? 60);
  const passed = requiresManual ? null : percent >= passingPercent;

  const attempt = {
    attemptId: crypto.randomUUID(),
    assessmentId,
    attemptNumber: priorForThis.length + 1,
    startedAt: startedAt || now.toISOString(),
    submittedAt: now.toISOString(),
    answers,
    score: earnedMarks,
    maxScore: totalMarks,
    percent,
    passed,
    evaluationStatus: requiresManual ? 'PENDING_MANUAL_EVALUATION' : 'AUTO_GRADED',
  };

  const nextAttempts = [...existingAttempts, attempt].slice(-MAX_ATTEMPTS_STORED);
  const evalRes = evaluateCompletionRequirements(enr.course, {
    ...enr,
    assessmentAttemptsJson: nextAttempts,
  });

  const nextStatus =
    evalRes.isCompleted
      ? 'COMPLETED'
      : requiresManual
        ? 'SUBMITTED'
        : 'IN_PROGRESS';

  const certificateDataJson =
    nextStatus === 'COMPLETED' && !enr.certificateDataJson
      ? buildCertificatePayload(enr.course, enr.employee, now)
      : enr.certificateDataJson;

  const updatedCount = await db.courseEnrollment.updateMany({
    where: { id: enrollmentId, version: enr.version },
    data: {
      assessmentAttemptsJson: nextAttempts,
      status: nextStatus,
      startedAt: enr.startedAt || now,
      lastAccessedAt: now,
      progressPercentage: evalRes.progressPercentage,
      completedAt: nextStatus === 'COMPLETED' ? enr.completedAt || now : null,
      finalScore: evalRes.finalScore ?? percent,
      certificateDataJson,
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new LearningConflictError();

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'LEARNING_ASSESSMENT_SUBMITTED',
      module: 'learning',
      targetType: 'CourseEnrollment',
      targetId: enrollmentId,
      metadata: { assessmentId, attemptNumber: attempt.attemptNumber, passed, percent },
      ipAddress,
    },
  });

  if (nextStatus === 'COMPLETED') {
    await notifySafe(notify, {
      employeeId: enr.employeeId,
      title: 'Course Completed',
      message: `You passed "${assessment.title}" and completed "${enr.course.title}".`,
      type: 'success',
      link: '/employee/learning',
    });
  }

  return { status: 201, attempt, enrollmentStatus: nextStatus };
}

export async function evaluateAssessmentAttempt(
  { enrollmentId, attemptId, actor, score, passed, feedback = '', ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isHrLearningAdmin(actor.role)) {
    return { error: 'Forbidden: only HR Admin or Super Admin can manually grade assessments.', status: 403 };
  }
  if (!isValidObjectId(enrollmentId)) return { error: 'Invalid enrollmentId.', status: 400 };

  const enr = await db.courseEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { course: true, employee: { select: { id: true, employeeId: true, name: true } } },
  });
  if (!enr) return { error: 'Enrollment not found.', status: 404 };

  const attempts = Array.isArray(enr.assessmentAttemptsJson) ? [...enr.assessmentAttemptsJson] : [];
  const idx = attempts.findIndex((a) => a.attemptId === attemptId);
  if (idx === -1) return { error: 'Assessment attempt not found.', status: 404 };

  const target = attempts[idx];
  const numericScore = Number(score);
  const maxScore = Number(target.maxScore || 100);
  if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > maxScore) {
    return { error: `Score must be between 0 and ${maxScore}.`, status: 400 };
  }

  const percent = maxScore > 0 ? Number(((numericScore / maxScore) * 100).toFixed(2)) : 100;
  const now = new Date();
  attempts[idx] = {
    ...target,
    score: numericScore,
    percent,
    passed: Boolean(passed),
    feedback: String(feedback || '').trim(),
    evaluationStatus: 'MANUALLY_GRADED',
    evaluatorId: actor.id,
    evaluatedAt: now.toISOString(),
  };

  const evalRes = evaluateCompletionRequirements(enr.course, {
    ...enr,
    assessmentAttemptsJson: attempts,
  });

  const nextStatus = evalRes.isCompleted ? 'COMPLETED' : Boolean(passed) ? 'IN_PROGRESS' : 'FAILED';
  const certificateDataJson =
    nextStatus === 'COMPLETED' && !enr.certificateDataJson
      ? buildCertificatePayload(enr.course, enr.employee, now)
      : enr.certificateDataJson;

  const updatedCount = await db.courseEnrollment.updateMany({
    where: { id: enrollmentId, version: enr.version },
    data: {
      assessmentAttemptsJson: attempts,
      status: nextStatus,
      progressPercentage: evalRes.progressPercentage,
      finalScore: evalRes.finalScore ?? percent,
      completedAt: nextStatus === 'COMPLETED' ? enr.completedAt || now : null,
      certificateDataJson,
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new LearningConflictError();

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'LEARNING_ASSESSMENT_GRADED',
      module: 'learning',
      targetType: 'CourseEnrollment',
      targetId: enrollmentId,
      metadata: { attemptId, score: numericScore, passed: Boolean(passed) },
      ipAddress,
    },
  });

  await notifySafe(notify, {
    employeeId: enr.employeeId,
    title: 'Assessment Evaluated',
    message: `Your assessment for "${enr.course.title}" has been graded (${percent}%).`,
    type: passed ? 'success' : 'warning',
    link: '/employee/learning',
  });

  return { status: 200, attempt: attempts[idx], enrollmentStatus: nextStatus };
}

export async function submitAssignment(
  { enrollmentId, actor, assignmentId, textResponse = '', assetId = null, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isValidObjectId(enrollmentId)) return { error: 'Invalid enrollmentId.', status: 400 };
  const enr = await db.courseEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { course: true },
  });
  if (!enr) return { error: 'Enrollment not found.', status: 404 };
  if (enr.employeeId !== actor.id) {
    return { error: 'Forbidden: you cannot submit an assignment for another employee.', status: 403 };
  }

  const assignments = Array.isArray(enr.course.assignmentsJson) ? enr.course.assignmentsJson : [];
  const assignment = assignments.find((a) => (a.assignmentId || a.id) === assignmentId);
  if (!assignment) return { error: 'Assignment not found on this course.', status: 404 };

  const cleanText = String(textResponse || '').trim();
  if (!cleanText && !assetId) {
    return { error: 'Provide a text response or attach a file.', status: 400 };
  }
  if (assetId) {
    if (!isValidObjectId(assetId)) return { error: 'Invalid assetId.', status: 400 };
    const asset = await db.fileAsset.findUnique({ where: { id: assetId } });
    if (!asset || asset.ownerEmployeeId !== actor.id) {
      return { error: 'Forbidden: invalid or unowned assignment file.', status: 403 };
    }
  }

  const submissions = Array.isArray(enr.assignmentSubmissionsJson) ? [...enr.assignmentSubmissionsJson] : [];
  const submission = {
    submissionId: crypto.randomUUID(),
    assignmentId,
    status: 'SUBMITTED',
    textResponse: cleanText,
    assetId: assetId || null,
    submittedAt: new Date().toISOString(),
  };
  submissions.push(submission);

  const updatedCount = await db.courseEnrollment.updateMany({
    where: { id: enrollmentId, version: enr.version },
    data: {
      assignmentSubmissionsJson: submissions.slice(-20),
      status: enr.status === 'COMPLETED' ? 'COMPLETED' : 'SUBMITTED',
      lastAccessedAt: new Date(),
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new LearningConflictError();

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'LEARNING_ASSIGNMENT_SUBMITTED',
      module: 'learning',
      targetType: 'CourseEnrollment',
      targetId: enrollmentId,
      metadata: { assignmentId, submissionId: submission.submissionId },
      ipAddress,
    },
  });

  return { status: 201, submission };
}

export async function reviewAssignment(
  { enrollmentId, submissionId, actor, decision, marks = null, feedback = '', ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isHrLearningAdmin(actor.role)) {
    return { error: 'Forbidden: only HR Admin or Super Admin can review assignments.', status: 403 };
  }
  if (!['ACCEPTED', 'RETURNED', 'REJECTED'].includes(decision)) {
    return { error: 'Decision must be ACCEPTED, RETURNED, or REJECTED.', status: 400 };
  }

  const enr = await db.courseEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { course: true, employee: { select: { id: true, employeeId: true, name: true } } },
  });
  if (!enr) return { error: 'Enrollment not found.', status: 404 };

  const submissions = Array.isArray(enr.assignmentSubmissionsJson) ? [...enr.assignmentSubmissionsJson] : [];
  const idx = submissions.findIndex((s) => s.submissionId === submissionId);
  if (idx === -1) return { error: 'Assignment submission not found.', status: 404 };

  const now = new Date();
  submissions[idx] = {
    ...submissions[idx],
    status: decision,
    marks: marks !== null ? Number(marks) : submissions[idx].marks ?? null,
    feedback: String(feedback || '').trim(),
    evaluatorId: actor.id,
    evaluatedAt: now.toISOString(),
  };

  const evalRes = evaluateCompletionRequirements(enr.course, {
    ...enr,
    assignmentSubmissionsJson: submissions,
  });
  const nextStatus = evalRes.isCompleted ? 'COMPLETED' : 'IN_PROGRESS';
  const certificateDataJson =
    nextStatus === 'COMPLETED' && !enr.certificateDataJson
      ? buildCertificatePayload(enr.course, enr.employee, now)
      : enr.certificateDataJson;

  const updatedCount = await db.courseEnrollment.updateMany({
    where: { id: enrollmentId, version: enr.version },
    data: {
      assignmentSubmissionsJson: submissions,
      status: nextStatus,
      progressPercentage: evalRes.progressPercentage,
      completedAt: nextStatus === 'COMPLETED' ? enr.completedAt || now : null,
      certificateDataJson,
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new LearningConflictError();

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: `LEARNING_ASSIGNMENT_${decision}`,
      module: 'learning',
      targetType: 'CourseEnrollment',
      targetId: enrollmentId,
      metadata: { submissionId, decision },
      ipAddress,
    },
  });

  await notifySafe(notify, {
    employeeId: enr.employeeId,
    title: `Assignment ${decision}`,
    message: `Your assignment submission for "${enr.course.title}" was marked ${decision}.`,
    type: decision === 'ACCEPTED' ? 'success' : 'warning',
    link: '/employee/learning',
  });

  return { status: 200, submission: submissions[idx], enrollmentStatus: nextStatus };
}

export async function withdrawEnrollment({ enrollmentId, actor, reason = '', ipAddress = null }, db = prisma) {
  if (!isValidObjectId(enrollmentId)) return { error: 'Invalid enrollmentId.', status: 400 };
  const enr = await db.courseEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enr) return { error: 'Enrollment not found.', status: 404 };
  if (enr.employeeId !== actor.id && !isHrLearningAdmin(actor.role)) {
    return { error: 'Forbidden.', status: 403 };
  }
  if (enr.isMandatorySnapshot && !isHrLearningAdmin(actor.role)) {
    return { error: 'Mandatory training cannot be self-withdrawn.', status: 403 };
  }
  if (!['ASSIGNED', 'ENROLLED', 'IN_PROGRESS'].includes(enr.status)) {
    return { error: `Cannot withdraw enrollment in status ${enr.status}.`, status: 409 };
  }

  const updatedCount = await db.courseEnrollment.updateMany({
    where: { id: enrollmentId, version: enr.version },
    data: {
      status: isHrLearningAdmin(actor.role) && enr.employeeId !== actor.id ? 'CANCELLED' : 'WITHDRAWN',
      withdrawnAt: new Date(),
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new LearningConflictError();

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'LEARNING_ENROLLMENT_WITHDRAWN',
      module: 'learning',
      targetType: 'CourseEnrollment',
      targetId: enrollmentId,
      metadata: { reason: String(reason || '').trim() },
      ipAddress,
    },
  });

  return { status: 200, withdrawn: true };
}

export async function submitCourseFeedback({ enrollmentId, actor, body }, db = prisma) {
  if (!isValidObjectId(enrollmentId)) return { error: 'Invalid enrollmentId.', status: 400 };
  const enr = await db.courseEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enr) return { error: 'Enrollment not found.', status: 404 };
  if (enr.employeeId !== actor.id) {
    return { error: 'Only the enrolled employee can submit feedback.', status: 403 };
  }
  if (enr.status !== 'COMPLETED') {
    return { error: 'Course feedback can only be submitted after completion.', status: 400 };
  }
  if (enr.feedbackJson) {
    return { error: 'Feedback has already been submitted for this enrollment.', status: 409 };
  }

  const overallRating = Number(body?.overallRating);
  if (!Number.isFinite(overallRating) || overallRating < 1 || overallRating > 5) {
    return { error: 'overallRating must be between 1 and 5.', status: 400 };
  }

  const feedbackJson = {
    overallRating,
    contentRating: Number(body?.contentRating || overallRating),
    instructorRating: Number(body?.instructorRating || overallRating),
    materialRating: Number(body?.materialRating || overallRating),
    comments: String(body?.comments || '').trim().slice(0, 1500),
    improvementSuggestions: String(body?.improvementSuggestions || '').trim().slice(0, 1000),
    submittedAt: new Date().toISOString(),
  };

  const updatedCount = await db.courseEnrollment.updateMany({
    where: { id: enrollmentId, version: enr.version },
    data: { feedbackJson, version: { increment: 1 } },
  });
  if (updatedCount.count !== 1) throw new LearningConflictError();

  return { status: 201, feedback: feedbackJson };
}

export async function revokeCertificate(
  { enrollmentId, actor, reason, ipAddress = null },
  db = prisma,
  notify = createNotification
) {
  if (!isHrLearningAdmin(actor.role)) {
    return { error: 'Forbidden: HR Admin or Super Admin access required.', status: 403 };
  }
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 5) {
    return { error: 'A revocation reason (min 5 chars) is required.', status: 400 };
  }

  const enr = await db.courseEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enr || !enr.certificateDataJson) {
    return { error: 'Certificate not found.', status: 404 };
  }

  const nextCert = {
    ...enr.certificateDataJson,
    status: 'REVOKED',
    revokedReason: cleanReason,
    revokedById: actor.id,
    revokedAt: new Date().toISOString(),
  };

  const updatedCount = await db.courseEnrollment.updateMany({
    where: { id: enrollmentId, version: enr.version },
    data: { certificateDataJson: nextCert, version: { increment: 1 } },
  });
  if (updatedCount.count !== 1) throw new LearningConflictError();

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'LEARNING_CERTIFICATE_REVOKED',
      module: 'learning',
      targetType: 'CourseEnrollment',
      targetId: enrollmentId,
      metadata: { certificateId: nextCert.certificateId, reason: cleanReason },
      ipAddress,
    },
  });

  await notifySafe(notify, {
    employeeId: enr.employeeId,
    title: 'Certificate Revoked',
    message: `Your certificate ${nextCert.certificateId} was revoked: ${cleanReason}`,
    type: 'warning',
    link: '/employee/learning',
  });

  return { status: 200, certificate: nextCert };
}

export async function renewExpiredEnrollment({ enrollmentId, actor, ipAddress = null }, db = prisma) {
  if (!isHrLearningAdmin(actor.role) && actor.role !== 'EMPLOYEE') {
    return { error: 'Forbidden.', status: 403 };
  }
  const enr = await db.courseEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { course: true },
  });
  if (!enr) return { error: 'Enrollment not found.', status: 404 };
  if (actor.role === 'EMPLOYEE' && enr.employeeId !== actor.id) {
    return { error: 'Forbidden.', status: 403 };
  }

  const history = Array.isArray(enr.renewalDataJson) ? [...enr.renewalDataJson] : [];
  if (enr.completedAt || enr.certificateDataJson) {
    history.push({
      completedAt: enr.completedAt,
      finalScore: enr.finalScore,
      certificateData: enr.certificateDataJson,
      renewedAt: new Date().toISOString(),
    });
  }

  const updatedCount = await db.courseEnrollment.updateMany({
    where: { id: enrollmentId, version: enr.version },
    data: {
      status: 'ASSIGNED',
      progressPercentage: 0,
      lessonProgressJson: {},
      assessmentAttemptsJson: [],
      assignmentSubmissionsJson: [],
      completedAt: null,
      certificateDataJson: null,
      renewalDataJson: history.slice(-10),
      version: { increment: 1 },
    },
  });
  if (updatedCount.count !== 1) throw new LearningConflictError();

  await db.auditLog.create({
    data: {
      actorId: actor.id,
      action: 'LEARNING_TRAINING_RENEWED',
      module: 'learning',
      targetType: 'CourseEnrollment',
      targetId: enrollmentId,
      metadata: { priorCompletionsCount: history.length },
      ipAddress,
    },
  });

  return { status: 200, renewed: true, historyCount: history.length };
}

export async function listTeamLearning({ managerId }, db = prisma) {
  const reports = await db.employee.findMany({
    where: { managerId, status: 'Active' },
    select: { id: true, employeeId: true, name: true, department: true, designation: true },
    orderBy: { name: 'asc' },
  });
  const reportIds = reports.map((r) => r.id);
  const enrollments =
    reportIds.length > 0
      ? await db.courseEnrollment.findMany({
          where: { employeeId: { in: reportIds } },
          include: {
            course: { select: { id: true, courseCode: true, title: true, category: true, isMandatory: true } },
            employee: { select: { id: true, employeeId: true, name: true, department: true, designation: true } },
          },
          orderBy: { updatedAt: 'desc' },
        })
      : [];

  const devActions =
    reportIds.length > 0
      ? await db.performanceDevelopmentAction.findMany({
          where: { employeeId: { in: reportIds }, status: { notIn: ['COMPLETED', 'CANCELLED'] } },
          include: { employee: { select: { id: true, name: true } } },
          orderBy: { targetDateKey: 'asc' },
        })
      : [];

  return { directReports: reports, enrollments, developmentActions: devActions };
}
