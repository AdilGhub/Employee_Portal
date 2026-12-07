export function getCompanyTimezone() {
  return process.env.COMPANY_TIMEZONE || 'Asia/Kolkata';
}

const DATE_KEY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDateKey(dateKey) {
  if (typeof dateKey !== 'string') return false;
  const match = DATE_KEY_REGEX.exec(dateKey);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export function parseDateKeyToUtcDate(dateKey) {
  if (!isValidDateKey(dateKey)) {
    throw new Error(`Invalid date key: ${String(dateKey)}`);
  }
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatUtcDateToDateKey(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function toCompanyDateKey(dateInput, timeZone = getCompanyTimezone()) {
  if (!dateInput) return null;

  if (typeof dateInput === 'string' && isValidDateKey(dateInput)) {
    return dateInput;
  }

  const parsed = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed);
}

export function getCompanyTodayKey(now = new Date(), timeZone = getCompanyTimezone()) {
  return toCompanyDateKey(now, timeZone);
}

export function getCompanyCurrentYear(now = new Date(), timeZone = getCompanyTimezone()) {
  const key = getCompanyTodayKey(now, timeZone);
  return Number(key.slice(0, 4));
}

export function addDaysToDateKey(dateKey, deltaDays) {
  if (!Number.isInteger(deltaDays)) {
    throw new Error('deltaDays must be an integer.');
  }
  const utc = parseDateKeyToUtcDate(dateKey);
  utc.setUTCDate(utc.getUTCDate() + deltaDays);
  return formatUtcDateToDateKey(utc);
}

export function daysBetweenDateKeys(startDateKey, endDateKey) {
  const startUtc = parseDateKeyToUtcDate(startDateKey);
  const endUtc = parseDateKeyToUtcDate(endDateKey);
  return Math.round((endUtc.getTime() - startUtc.getTime()) / 86400000);
}
