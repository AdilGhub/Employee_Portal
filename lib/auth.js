import crypto from 'crypto';
import { promisify } from 'util';
import jwt from 'jsonwebtoken';

const scryptAsync = promisify(crypto.scrypt);

export const SESSION_COOKIE_NAME = 'portal_session';
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24;
export const JWT_ISSUER = 'employee-portal';
export const JWT_AUDIENCE = 'employee-portal-web';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      'JWT_SECRET environment variable must be configured with at least 32 characters (e.g. 32 random bytes hex-encoded).'
    );
  }
  return secret;
}

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, 64);
  return `${salt}:${Buffer.from(derived).toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) {
    return false;
  }
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = Buffer.from(await scryptAsync(password, salt, 64));
  if (keyBuffer.length !== derivedBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(keyBuffer, derivedBuffer);
}

export function signAuthToken(employee, jti) {
  if (!jti) {
    throw new Error('JWT jti is required for session tracking.');
  }
  return jwt.sign(
    {
      sub: employee.id,
      employeeId: employee.employeeId,
      role: employee.role,
      tokenVersion: employee.tokenVersion ?? 0,
      jti,
    },
    getJwtSecret(),
    {
      algorithm: 'HS256',
      expiresIn: SESSION_MAX_AGE_SECONDS,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    }
  );
}

export function verifyAuthToken(token) {
  if (!token) return null;
  try {
    return jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(maxAge = SESSION_MAX_AGE_SECONDS) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}
