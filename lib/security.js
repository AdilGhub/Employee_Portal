import { prisma } from './prisma.js';

const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export function isValidObjectId(value) {
  return typeof value === 'string' && OBJECT_ID_REGEX.test(value);
}

export function getAppBaseUrl() {
  if (process.env.NODE_ENV === 'production') {
    const raw = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
    if (!raw) {
      throw new Error('APP_URL environment variable must be configured in production.');
    }

    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error('APP_URL must be a valid HTTPS URL in production.');
    }

    if (parsed.protocol !== 'https:') {
      throw new Error('APP_URL must use HTTPS in production.');
    }

    return parsed.origin;
  }

  const raw = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3100';

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('APP_URL / NEXT_PUBLIC_APP_URL must be a valid http(s) URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('APP_URL / NEXT_PUBLIC_APP_URL must use http or https protocol.');
  }

  return parsed.origin;
}

export function getClientIp(request) {
  const vercelForwarded = request.headers.get('x-vercel-forwarded-for');
  if (vercelForwarded) {
    return vercelForwarded.split(',')[0].trim();
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    return realIp.trim();
  }
  return 'untrusted';
}

export function verifyCsrf(request) {
  const method = (request.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return { ok: true };
  }

  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site') {
    return { ok: false, error: 'Cross-site request blocked by CSRF protection.' };
  }

  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');

  if (!origin && !referer) {
    return { ok: false, error: 'Missing Origin or Referer header.' };
  }

  let sourceHost = '';
  try {
    sourceHost = new URL(origin || referer).host.toLowerCase();
  } catch {
    return { ok: false, error: 'Invalid request origin.' };
  }

  const allowedHosts = new Set();
  try {
    allowedHosts.add(new URL(getAppBaseUrl()).host.toLowerCase());
  } catch (err) {
    if (process.env.NODE_ENV === 'production') {
      return { ok: false, error: err.message || 'Server URL configuration error.' };
    }
  }

  if (process.env.VERCEL_URL) {
    allowedHosts.add(process.env.VERCEL_URL.toLowerCase());
  }

  if (process.env.NODE_ENV !== 'production') {
    const hostHeader = request.headers.get('host');
    if (hostHeader) {
      allowedHosts.add(hostHeader.toLowerCase());
    }
  }

  if (!allowedHosts.has(sourceHost)) {
    return { ok: false, error: 'Cross-site request blocked by CSRF protection.' };
  }

  return { ok: true };
}

export async function consumeRateLimit({ key, maxAttempts, windowMs }) {
  const now = new Date();
  const nextResetAt = new Date(now.getTime() + windowMs);

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await prisma.authRateLimit.deleteMany({
        where: {
          key,
          resetAt: { lte: now },
        },
      });

      const record = await prisma.authRateLimit.upsert({
        where: { key },
        create: {
          key,
          count: 1,
          resetAt: nextResetAt,
        },
        update: {
          count: { increment: 1 },
        },
      });

      if (record.count > maxAttempts) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((record.resetAt.getTime() - now.getTime()) / 1000)
        );
        return { allowed: false, remaining: 0, retryAfterSeconds };
      }

      return {
        allowed: true,
        remaining: Math.max(0, maxAttempts - record.count),
        retryAfterSeconds: 0,
      };
    } catch (err) {
      if ((err.code === 'P2002' || err.code === 'P2034') && attempt < 2) {
        continue;
      }
      throw err;
    }
  }
}

export async function resetRateLimit(key) {
  try {
    await prisma.authRateLimit.deleteMany({ where: { key } });
  } catch {
    // Non-blocking cleanup
  }
}
