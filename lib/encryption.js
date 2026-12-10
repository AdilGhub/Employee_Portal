import crypto from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_HEX_REGEX = /^[a-fA-F0-9]{64}$/;

export class EncryptionConfigError extends Error {
  constructor(message = 'Application data encryption key (DATA_ENCRYPTION_KEY) is not configured.') {
    super(message);
    this.name = 'EncryptionConfigError';
    this.status = 503;
    this.code = 'ENCRYPTION_NOT_CONFIGURED';
  }
}

function getEncryptionKeyBuffer() {
  const raw = String(process.env.DATA_ENCRYPTION_KEY || '').trim();
  if (!KEY_HEX_REGEX.test(raw)) {
    throw new EncryptionConfigError(
      'DATA_ENCRYPTION_KEY must be configured as a 64-character hex string (32 bytes).'
    );
  }
  return Buffer.from(raw, 'hex');
}

export function isEncryptionConfigured() {
  return KEY_HEX_REGEX.test(String(process.env.DATA_ENCRYPTION_KEY || '').trim());
}

export function encryptSensitiveValue(plaintext) {
  const value = String(plaintext ?? '').trim();
  if (!value) {
    throw new Error('Cannot encrypt empty sensitive value.');
  }
  const key = getEncryptionKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSensitiveValue(payload) {
  const raw = String(payload || '').trim();
  const parts = raw.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted payload format.');
  }
  const key = getEncryptionKeyBuffer();
  const iv = Buffer.from(parts[1], 'hex');
  const tag = Buffer.from(parts[2], 'hex');
  const ciphertext = Buffer.from(parts[3], 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskAccountNumber(accountNumber) {
  const digits = String(accountNumber || '').replace(/\s+/g, '');
  if (digits.length <= 4) return 'XXXX';
  return `${'X'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function maskIfscCode(ifscCode) {
  const code = String(ifscCode || '').trim().toUpperCase();
  if (code.length < 7) return 'XXXX';
  return `${code.slice(0, 4)}XXXX${code.slice(-3)}`;
}
