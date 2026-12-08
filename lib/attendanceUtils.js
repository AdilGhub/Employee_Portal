import {
  deletePrivateObject,
  getPrivateObject,
  putPrivateObject,
} from './attendanceStorage.js';
import {
  addDaysToDateKey,
  getCompanyTimezone,
  isValidDateKey,
  parseDateKeyToUtcDate,
  toCompanyDateKey,
} from './leaveDates.js';

export const MAX_SELFIE_BYTES = 2 * 1024 * 1024; // 2 MB

export function calculateDistanceMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function validateCoordinates(input) {
  if (!input || typeof input !== 'object') {
    return { ok: false, error: 'Location coordinates are required.' };
  }
  const lat = Number(input.latitude);
  const lon = Number(input.longitude);
  const acc =
    input.accuracyMeters !== undefined && input.accuracyMeters !== null && input.accuracyMeters !== ''
      ? Number(input.accuracyMeters)
      : null;

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { ok: false, error: 'latitude must be a valid number between -90 and 90.' };
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    return { ok: false, error: 'longitude must be a valid number between -180 and 180.' };
  }
  if (acc !== null && (!Number.isFinite(acc) || acc < 0 || acc > 50000)) {
    return { ok: false, error: 'accuracyMeters must be a non-negative number.' };
  }

  return { ok: true, latitude: lat, longitude: lon, accuracyMeters: acc };
}

export function evaluateGeofence({
  locationInput,
  workLocations = [],
  policy,
  employee = null,
}) {
  const requireLocation = Boolean(policy?.requireLocation);
  const hasCoords =
    locationInput &&
    locationInput.latitude !== undefined &&
    locationInput.latitude !== null &&
    locationInput.longitude !== undefined &&
    locationInput.longitude !== null;

  if (!hasCoords) {
    if (requireLocation) {
      return {
        ok: false,
        geoStatus: 'MISSING_LOCATION',
        error: 'Location permission is required by the active attendance policy.',
        status: 400,
      };
    }
    return {
      ok: true,
      geoStatus: 'NOT_REQUIRED',
      workLocation: null,
      distanceMeters: null,
      latitude: null,
      longitude: null,
      accuracyMeters: null,
    };
  }

  const coordRes = validateCoordinates(locationInput);
  if (!coordRes.ok) {
    return { ok: false, geoStatus: 'MISSING_LOCATION', error: coordRes.error, status: 400 };
  }

  const maxAcc = Number(policy?.maxGpsAccuracyMeters ?? 150);
  if (
    requireLocation &&
    coordRes.accuracyMeters !== null &&
    maxAcc > 0 &&
    coordRes.accuracyMeters > maxAcc
  ) {
    return {
      ok: false,
      geoStatus: 'POOR_ACCURACY',
      error: `Reported GPS accuracy (${Math.round(coordRes.accuracyMeters)}m) exceeds the allowed ${maxAcc}m threshold.`,
      status: 400,
    };
  }

  const activeLocations = workLocations.filter((loc) => {
    if (!loc.isActive) return false;
    if (loc.departmentId && employee?.departmentId && loc.departmentId !== employee.departmentId) {
      return false;
    }
    if (loc.locationTag && employee?.workLocation) {
      if (loc.locationTag.toUpperCase() !== String(employee.workLocation).trim().toUpperCase()) {
        return false;
      }
    }
    return true;
  });

  if (activeLocations.length === 0) {
    if (requireLocation) {
      return {
        ok: false,
        geoStatus: 'OUTSIDE_GEOFENCE',
        error: 'No active approved work location is configured for your scope.',
        status: 400,
      };
    }
    return {
      ok: true,
      geoStatus: 'NOT_REQUIRED',
      workLocation: null,
      distanceMeters: null,
      latitude: coordRes.latitude,
      longitude: coordRes.longitude,
      accuracyMeters: coordRes.accuracyMeters,
    };
  }

  let nearest = null;
  let nearestDistance = Infinity;
  for (const loc of activeLocations) {
    const dist = calculateDistanceMeters(
      coordRes.latitude,
      coordRes.longitude,
      loc.latitude,
      loc.longitude
    );
    if (dist < nearestDistance) {
      nearestDistance = dist;
      nearest = loc;
    }
  }

  const withinFence = nearest && nearestDistance <= Number(nearest.radiusMeters || 0);
  if (!withinFence) {
    if (requireLocation && !policy?.allowOutsideGeofence) {
      return {
        ok: false,
        geoStatus: 'OUTSIDE_GEOFENCE',
        workLocation: nearest,
        distanceMeters: nearestDistance,
        error: `You are outside the allowed geo-fence (${Math.round(nearestDistance)}m from ${nearest.name}, limit ${nearest.radiusMeters}m).`,
        status: 400,
      };
    }
    return {
      ok: true,
      geoStatus: 'OUTSIDE_GEOFENCE',
      workLocation: nearest,
      distanceMeters: nearestDistance,
      latitude: coordRes.latitude,
      longitude: coordRes.longitude,
      accuracyMeters: coordRes.accuracyMeters,
    };
  }

  return {
    ok: true,
    geoStatus: 'VERIFIED',
    workLocation: nearest,
    distanceMeters: nearestDistance,
    latitude: coordRes.latitude,
    longitude: coordRes.longitude,
    accuracyMeters: coordRes.accuracyMeters,
  };
}

export function getCompanyTimeParts(dateInput, timeZone = getCompanyTimezone()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const dateKey = `${map.year}-${map.month}-${map.day}`;
  return {
    dateKey,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    dayOfWeek: parseDateKeyToUtcDate(dateKey).getUTCDay(),
  };
}

export function getTimezoneOffsetMs(dateInput, timeZone = getCompanyTimezone()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }
  const utcEquivalent = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    map.hour % 24,
    map.minute,
    map.second
  );
  return utcEquivalent - date.getTime();
}

export function companyDateTimeToUtc(dateKey, minutesOfDay, timeZone = getCompanyTimezone()) {
  if (!isValidDateKey(dateKey)) {
    throw new Error(`Invalid dateKey: ${dateKey}`);
  }
  const baseUtc = parseDateKeyToUtcDate(dateKey);
  const targetLocalAsUtc = baseUtc.getTime() + minutesOfDay * 60000;
  const approxOffset = getTimezoneOffsetMs(new Date(targetLocalAsUtc), timeZone);
  return new Date(targetLocalAsUtc - approxOffset);
}

export function buildShiftWindowUtc(attendanceDateKey, shiftSnapshot, timeZone = getCompanyTimezone()) {
  const startMinutes = Number(shiftSnapshot?.startTimeMinutes ?? 540);
  const endMinutes = Number(shiftSnapshot?.endTimeMinutes ?? 1080);
  const isOvernight = endMinutes <= startMinutes;

  const shiftStartUtc = companyDateTimeToUtc(attendanceDateKey, startMinutes, timeZone);
  const endDateKey = isOvernight ? addDaysToDateKey(attendanceDateKey, 1) : attendanceDateKey;
  const shiftEndUtc = companyDateTimeToUtc(endDateKey, endMinutes, timeZone);

  return { shiftStartUtc, shiftEndUtc, isOvernight };
}

export function computeAttendanceMetrics({
  checkInAt,
  checkOutAt,
  attendanceDateKey,
  shiftSnapshot,
  policy,
  timeZone = getCompanyTimezone(),
}) {
  if (!checkInAt) {
    return {
      status: 'INCOMPLETE',
      isLate: false,
      lateMinutes: 0,
      isEarlyDeparture: false,
      earlyDepartureMinutes: 0,
      workedMinutes: 0,
      breakMinutes: 0,
    };
  }

  const startAt = checkInAt instanceof Date ? checkInAt : new Date(checkInAt);
  const endAt = checkOutAt ? (checkOutAt instanceof Date ? checkOutAt : new Date(checkOutAt)) : null;

  const graceMinutes = Number(
    shiftSnapshot?.graceMinutes ?? policy?.lateGraceMinutes ?? 15
  );
  const earlyGraceMinutes = Number(policy?.earlyDepartureGraceMinutes ?? 15);
  const breakConfigMinutes = Math.max(0, Number(shiftSnapshot?.breakDurationMinutes ?? 0));
  const minFullDayMinutes = Math.max(1, Number(policy?.minFullDayMinutes ?? 480));
  const minHalfDayMinutes = Math.max(1, Number(policy?.minHalfDayMinutes ?? 240));

  const { shiftStartUtc, shiftEndUtc } = buildShiftWindowUtc(
    attendanceDateKey,
    shiftSnapshot,
    timeZone
  );

  const lateThresholdMs = shiftStartUtc.getTime() + graceMinutes * 60000;
  const lateMinutes =
    startAt.getTime() > lateThresholdMs
      ? Math.max(1, Math.round((startAt.getTime() - shiftStartUtc.getTime()) / 60000))
      : 0;
  const isLate = lateMinutes > 0;

  if (!endAt) {
    return {
      status: 'INCOMPLETE',
      isLate,
      lateMinutes,
      isEarlyDeparture: false,
      earlyDepartureMinutes: 0,
      workedMinutes: 0,
      breakMinutes: 0,
    };
  }

  const rawMinutes = Math.max(0, Math.round((endAt.getTime() - startAt.getTime()) / 60000));
  const breakMinutes = rawMinutes > breakConfigMinutes ? breakConfigMinutes : 0;
  const workedMinutes = Math.max(0, rawMinutes - breakMinutes);

  const earlyThresholdMs = shiftEndUtc.getTime() - earlyGraceMinutes * 60000;
  const earlyDepartureMinutes =
    endAt.getTime() < earlyThresholdMs
      ? Math.max(1, Math.round((shiftEndUtc.getTime() - endAt.getTime()) / 60000))
      : 0;
  const isEarlyDeparture = earlyDepartureMinutes > 0;

  let status = 'PRESENT';
  if (workedMinutes < minHalfDayMinutes) {
    status = 'ABSENT';
  } else if (workedMinutes < minFullDayMinutes) {
    status = 'HALF_DAY';
  } else if (isLate) {
    status = 'LATE';
  } else if (isEarlyDeparture) {
    status = 'EARLY_DEPARTURE';
  }

  return {
    status,
    isLate,
    lateMinutes,
    isEarlyDeparture,
    earlyDepartureMinutes,
    workedMinutes,
    breakMinutes,
  };
}

export function detectImageTypeFromMagicBytes(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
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
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  return null;
}

export function validateSelfieDataUrlOrBuffer(input) {
  let buffer = null;
  if (Buffer.isBuffer(input)) {
    buffer = input;
  } else if (typeof input === 'string' && input.startsWith('data:')) {
    const commaIdx = input.indexOf(',');
    if (commaIdx === -1) {
      return { ok: false, error: 'Invalid selfie data URL.' };
    }
    const header = input.slice(0, commaIdx);
    if (!/;base64$/i.test(header)) {
      return { ok: false, error: 'Selfie upload must be base64 encoded.' };
    }
    const base64 = input.slice(commaIdx + 1);
    buffer = Buffer.from(base64, 'base64');
  } else {
    return { ok: false, error: 'Invalid selfie image payload.' };
  }

  if (!buffer || buffer.length === 0) {
    return { ok: false, error: 'Selfie image cannot be empty.' };
  }
  if (buffer.length > MAX_SELFIE_BYTES) {
    return { ok: false, error: 'Selfie image exceeds 2 MB size limit.' };
  }

  const detected = detectImageTypeFromMagicBytes(buffer);
  if (!detected) {
    return { ok: false, error: 'Selfie must be a valid JPEG, PNG, or WebP image.' };
  }

  return { ok: true, buffer, mimeType: detected.mimeType, ext: detected.ext, sizeBytes: buffer.length };
}

export async function savePrivateSelfie({ employeeId, buffer, ext, mimeType }) {
  return putPrivateObject({ employeeId, buffer, ext, mimeType });
}

export async function readPrivateSelfie({ storageProvider = 'local-private', storageKey }) {
  return getPrivateObject({ storageProvider, storageKey });
}

export async function deletePrivateSelfie({ storageProvider = 'local-private', storageKey }) {
  return deletePrivateObject({ storageProvider, storageKey });
}

export function stripSensitiveGeoFields(record, { includeRawCoordinates = false } = {}) {
  if (!record || includeRawCoordinates) return record;
  const {
    checkInLatitude: _inLat,
    checkInLongitude: _inLon,
    checkOutLatitude: _outLat,
    checkOutLongitude: _outLon,
    ...rest
  } = record;
  return rest;
}

export function escapeCsvCell(value) {
  const str = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function resolveActiveShiftForEmployee({
  employee,
  dateKey,
  assignments = [],
  shifts = [],
}) {
  const shiftMap = new Map(shifts.map((s) => [s.id, s]));

  const empAssignments = assignments
    .filter(
      (a) =>
        a.scope === 'EMPLOYEE' &&
        a.employeeId === employee.id &&
        a.effectiveFromDateKey <= dateKey &&
        (!a.effectiveToDateKey || a.effectiveToDateKey >= dateKey)
    )
    .sort((a, b) => b.effectiveFromDateKey.localeCompare(a.effectiveFromDateKey));

  for (const a of empAssignments) {
    const s = shiftMap.get(a.shiftId);
    if (s && s.isActive) return s;
  }

  if (employee.departmentId) {
    const deptAssignments = assignments
      .filter(
        (a) =>
          a.scope === 'DEPARTMENT' &&
          a.departmentId === employee.departmentId &&
          a.effectiveFromDateKey <= dateKey &&
          (!a.effectiveToDateKey || a.effectiveToDateKey >= dateKey)
      )
      .sort((a, b) => b.effectiveFromDateKey.localeCompare(a.effectiveFromDateKey));

    for (const a of deptAssignments) {
      const s = shiftMap.get(a.shiftId);
      if (s && s.isActive) return s;
    }
  }

  return null;
}

export function getCompanyDateKeyForAttendance(now, timeZone = getCompanyTimezone()) {
  return toCompanyDateKey(now, timeZone);
}
