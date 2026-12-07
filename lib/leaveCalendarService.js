import { prisma } from './prisma.js';
import { getCompanyCurrentYear, isValidDateKey } from './leaveDates.js';
import { parseBalanceYear } from './leaveBalanceService.js';

export const PUBLIC_HOLIDAY_SELECT = {
  id: true,
  name: true,
  dateKey: true,
  year: true,
  location: true,
  isOptional: true,
  description: true,
};

function parseStrictBoolean(value, fieldName, fallback) {
  if (value === undefined) return { ok: true, value: fallback };
  if (typeof value !== 'boolean') return { ok: false, error: `${fieldName} must be a boolean.` };
  return { ok: true, value };
}

function normalizeLocation(value, fallback = 'ALL') {
  if (value === undefined || value === null || value === '') return fallback;
  const loc = String(value).trim().toUpperCase();
  if (!/^[A-Z0-9_-]{2,32}$/.test(loc)) {
    return null;
  }
  return loc;
}

export function validateHolidayPayload(body, { isUpdate = false, existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  const name = body.name !== undefined ? String(body.name || '').trim() : existing?.name || '';
  if (name.length < 2 || name.length > 80) {
    return { error: 'Holiday name must be between 2 and 80 characters.' };
  }

  const dateKey =
    body.dateKey !== undefined ? String(body.dateKey || '').trim() : existing?.dateKey || '';
  if (!isValidDateKey(dateKey)) {
    return { error: 'dateKey must be a valid YYYY-MM-DD date.' };
  }

  const location =
    body.location !== undefined
      ? normalizeLocation(body.location, 'ALL')
      : existing?.location || 'ALL';
  if (!location) {
    return { error: 'location must be 2-32 characters (A-Z, 0-9, _, -).' };
  }

  const isOptionalRes = parseStrictBoolean(
    body.isOptional,
    'isOptional',
    existing?.isOptional ?? false
  );
  if (!isOptionalRes.ok) return { error: isOptionalRes.error };

  const rawDesc = body.description !== undefined ? body.description : existing?.description;
  if (rawDesc !== undefined && rawDesc !== null && typeof rawDesc !== 'string') {
    return { error: 'description must be a string or null.' };
  }
  const description = rawDesc ? rawDesc.trim() : null;
  if (description && description.length > 300) {
    return { error: 'description must be 300 characters or fewer.' };
  }

  return {
    data: {
      name,
      dateKey,
      year: Number(dateKey.slice(0, 4)),
      location,
      isOptional: isOptionalRes.value,
      description,
    },
  };
}

export function validateSchedulePayload(body, { isUpdate = false, existing = null } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Invalid request payload.' };
  }

  let location = existing?.location;
  if (!isUpdate) {
    location = normalizeLocation(body.location, 'ALL');
    if (!location) {
      return { error: 'location must be 2-32 characters (A-Z, 0-9, _, -).' };
    }
  } else if (body.location !== undefined && normalizeLocation(body.location, '') !== existing.location) {
    return { error: 'Work schedule location cannot be changed after creation.' };
  }

  const rawWeekendDays = body.weekendDays !== undefined ? body.weekendDays : existing?.weekendDays;
  if (!Array.isArray(rawWeekendDays)) {
    return { error: 'weekendDays must be an array of integers (0=Sun through 6=Sat).' };
  }

  const uniqueDays = new Set();
  for (const d of rawWeekendDays) {
    if (!Number.isInteger(d) || d < 0 || d > 6) {
      return { error: 'Each weekendDays entry must be an integer between 0 (Sun) and 6 (Sat).' };
    }
    uniqueDays.add(d);
  }
  if (uniqueDays.size >= 7) {
    return { error: 'At least one working day per week is required.' };
  }

  const isActiveRes = parseStrictBoolean(body.isActive, 'isActive', existing?.isActive ?? true);
  if (!isActiveRes.ok) return { error: isActiveRes.error };

  return {
    data: {
      location,
      weekendDays: Array.from(uniqueDays).sort((a, b) => a - b),
      isActive: isActiveRes.value,
    },
  };
}

export async function listEmployeeHolidays(employee, { year: rawYear } = {}, db = prisma) {
  const yearRes = parseBalanceYear(rawYear, getCompanyCurrentYear());
  if (!yearRes.ok) {
    return { error: yearRes.error, status: 400 };
  }

  const emp = await db.employee.findUnique({
    where: { id: employee.id },
    select: { workLocation: true },
  });

  const locations = emp?.workLocation ? ['ALL', emp.workLocation] : ['ALL'];
  const holidays = await db.holiday.findMany({
    where: {
      year: yearRes.year,
      location: { in: locations },
    },
    orderBy: [{ dateKey: 'asc' }, { name: 'asc' }],
    select: PUBLIC_HOLIDAY_SELECT,
  });

  return { status: 200, year: yearRes.year, holidays };
}

export async function listAdminHolidays({ year: rawYear, location = null } = {}, db = prisma) {
  const yearRes = parseBalanceYear(rawYear, getCompanyCurrentYear());
  if (!yearRes.ok) {
    return { error: yearRes.error, status: 400 };
  }

  const where = {
    year: yearRes.year,
    ...(location ? { location: String(location).trim().toUpperCase() } : {}),
  };

  const holidays = await db.holiday.findMany({
    where,
    orderBy: [{ dateKey: 'asc' }, { location: 'asc' }],
  });

  return { status: 200, year: yearRes.year, holidays };
}

export async function createHoliday({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateHolidayPayload(body, { isUpdate: false });
  if (validated.error) {
    return { error: validated.error, status: 400 };
  }

  try {
    const holiday = await db.$transaction(async (tx) => {
      const created = await tx.holiday.create({ data: validated.data });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_HOLIDAY_CREATED',
          module: 'leave',
          targetType: 'Holiday',
          targetId: created.id,
          metadata: validated.data,
          ipAddress,
        },
      });
      return created;
    });

    return { status: 201, holiday };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'A holiday already exists for this date and location.', status: 409 };
    }
    throw err;
  }
}

export async function updateHoliday({ id, actorId, body, ipAddress = null }, db = prisma) {
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.holiday.findUnique({ where: { id } });
      if (!existing) {
        return { error: 'Holiday not found.', status: 404 };
      }

      const validated = validateHolidayPayload(body, { isUpdate: true, existing });
      if (validated.error) {
        return { error: validated.error, status: 400 };
      }

      const holiday = await tx.holiday.update({
        where: { id },
        data: validated.data,
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_HOLIDAY_UPDATED',
          module: 'leave',
          targetType: 'Holiday',
          targetId: holiday.id,
          metadata: validated.data,
          ipAddress,
        },
      });

      return { status: 200, holiday };
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'A holiday already exists for this date and location.', status: 409 };
    }
    throw err;
  }
}

export async function deleteHoliday({ id, actorId, ipAddress = null }, db = prisma) {
  return db.$transaction(async (tx) => {
    const existing = await tx.holiday.findUnique({ where: { id } });
    if (!existing) {
      return { error: 'Holiday not found.', status: 404 };
    }

    await tx.holiday.delete({ where: { id } });
    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_HOLIDAY_DELETED',
        module: 'leave',
        targetType: 'Holiday',
        targetId: id,
        metadata: { name: existing.name, dateKey: existing.dateKey, location: existing.location },
        ipAddress,
      },
    });

    return { status: 200, deleted: true };
  });
}

export async function listWorkSchedules(db = prisma) {
  return db.workSchedulePolicy.findMany({
    orderBy: [{ location: 'asc' }],
  });
}

export async function createWorkSchedule({ actorId, body, ipAddress = null }, db = prisma) {
  const validated = validateSchedulePayload(body, { isUpdate: false });
  if (validated.error) {
    return { error: validated.error, status: 400 };
  }

  try {
    const schedule = await db.$transaction(async (tx) => {
      const created = await tx.workSchedulePolicy.create({ data: validated.data });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ADMIN_WORK_SCHEDULE_CREATED',
          module: 'leave',
          targetType: 'WorkSchedulePolicy',
          targetId: created.id,
          metadata: validated.data,
          ipAddress,
        },
      });
      return created;
    });

    return { status: 201, schedule };
  } catch (err) {
    if (err.code === 'P2002') {
      return { error: 'A work schedule policy for this location already exists.', status: 409 };
    }
    throw err;
  }
}

export async function updateWorkSchedule({ id, actorId, body, ipAddress = null }, db = prisma) {
  return db.$transaction(async (tx) => {
    const existing = await tx.workSchedulePolicy.findUnique({ where: { id } });
    if (!existing) {
      return { error: 'Work schedule policy not found.', status: 404 };
    }

    const validated = validateSchedulePayload(body, { isUpdate: true, existing });
    if (validated.error) {
      return { error: validated.error, status: 400 };
    }

    const { location: _ignored, ...updateData } = validated.data;
    const schedule = await tx.workSchedulePolicy.update({
      where: { id },
      data: updateData,
    });

    await tx.auditLog.create({
      data: {
        actorId,
        action: 'ADMIN_WORK_SCHEDULE_UPDATED',
        module: 'leave',
        targetType: 'WorkSchedulePolicy',
        targetId: schedule.id,
        metadata: { location: schedule.location, ...updateData },
        ipAddress,
      },
    });

    return { status: 200, schedule };
  });
}
