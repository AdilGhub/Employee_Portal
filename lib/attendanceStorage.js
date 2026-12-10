import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const PRIVATE_ROOT_DIR = path.join(process.cwd(), '.private-storage');
const ALLOWED_FOLDERS = new Set([
  'attendance-selfies',
  'leave-attachments',
  'travel-receipts',
  'learning-resources',
  'learning-assignments',
  'service-desk-attachments',
  'profile-documents',
]);

function resolveStorageFolderAndName(storageKey, defaultFolder = 'attendance-selfies') {
  const raw = String(storageKey || '').replace(/\\/g, '/');
  const parts = raw.split('/').filter(Boolean);
  if (parts.length === 2 && ALLOWED_FOLDERS.has(parts[0])) {
    const safeName = path.basename(parts[1]);
    if (!safeName || safeName.includes('..')) return null;
    return { folder: parts[0], safeName, keyPath: `${parts[0]}/${safeName}` };
  }
  const safeName = path.basename(raw);
  if (!safeName || safeName.includes('..')) return null;
  const folder = ALLOWED_FOLDERS.has(defaultFolder) ? defaultFolder : 'attendance-selfies';
  return { folder, safeName, keyPath: `${folder}/${safeName}` };
}

export function getConfiguredStorageProvider() {
  const configured = String(process.env.ATTENDANCE_STORAGE_PROVIDER || '').trim().toLowerCase();
  if (configured) return configured;
  return process.env.NODE_ENV === 'production' ? 'unconfigured' : 'local-private';
}

function getS3Config() {
  const bucket = process.env.ATTENDANCE_S3_BUCKET || '';
  const region = process.env.ATTENDANCE_S3_REGION || 'us-east-1';
  const accessKeyId = process.env.ATTENDANCE_S3_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.ATTENDANCE_S3_SECRET_ACCESS_KEY || '';
  const endpoint = (
    process.env.ATTENDANCE_S3_ENDPOINT || `https://s3.${region}.amazonaws.com`
  ).replace(/\/+$/, '');

  if (!bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }
  return { bucket, region, accessKeyId, secretAccessKey, endpoint };
}

function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function signS3Request({ method, url, region, accessKeyId, secretAccessKey, payloadHash, headers = {} }) {
  const parsed = new URL(url);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);

  const canonicalHeadersObj = {
    host: parsed.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...headers,
  };
  const sortedKeys = Object.keys(canonicalHeadersObj).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${canonicalHeadersObj[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const canonicalRequest = [
    method,
    parsed.pathname,
    parsed.search ? parsed.search.slice(1) : '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  return {
    ...canonicalHeadersObj,
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export async function putPrivateObject({
  employeeId,
  buffer,
  ext,
  mimeType,
  folder = 'attendance-selfies',
}) {
  const targetFolder = ALLOWED_FOLDERS.has(folder) ? folder : 'attendance-selfies';
  const provider = getConfiguredStorageProvider();
  const objectName = `${employeeId}-${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const storageKey = `${targetFolder}/${objectName}`;

  if (provider === 's3-private') {
    const s3 = getS3Config();
    if (!s3) {
      throw new Error(
        'ATTENDANCE_STORAGE_PROVIDER=s3-private requires ATTENDANCE_S3_BUCKET, ATTENDANCE_S3_ACCESS_KEY_ID, and ATTENDANCE_S3_SECRET_ACCESS_KEY.'
      );
    }
    const targetUrl = `${s3.endpoint}/${s3.bucket}/${storageKey}`;
    const payloadHash = sha256Hex(buffer);
    const headers = signS3Request({
      method: 'PUT',
      url: targetUrl,
      region: s3.region,
      accessKeyId: s3.accessKeyId,
      secretAccessKey: s3.secretAccessKey,
      payloadHash,
      headers: { 'content-type': mimeType },
    });
    const res = await fetch(targetUrl, { method: 'PUT', headers, body: buffer });
    if (!res.ok) {
      throw new Error(`Private object upload failed (${res.status}).`);
    }
    return { storageProvider: 's3-private', storageKey };
  }

  if (provider === 'local-private') {
    const targetDir = path.join(PRIVATE_ROOT_DIR, targetFolder);
    await fs.mkdir(targetDir, { recursive: true });
    const fullPath = path.join(targetDir, objectName);
    await fs.writeFile(fullPath, buffer);
    return { storageProvider: 'local-private', storageKey };
  }

  throw new Error(
    'Persistent private selfie storage is not configured for production. Configure ATTENDANCE_STORAGE_PROVIDER=s3-private with bucket credentials.'
  );
}

export async function getPrivateObject({ storageProvider = 'local-private', storageKey }) {
  const resolved = resolveStorageFolderAndName(storageKey);
  if (!resolved) return null;

  if (storageProvider === 's3-private') {
    const s3 = getS3Config();
    if (!s3) throw new Error('S3 private storage credentials are not configured.');
    const targetUrl = `${s3.endpoint}/${s3.bucket}/${resolved.keyPath}`;
    const payloadHash = sha256Hex('');
    const headers = signS3Request({
      method: 'GET',
      url: targetUrl,
      region: s3.region,
      accessKeyId: s3.accessKeyId,
      secretAccessKey: s3.secretAccessKey,
      payloadHash,
    });
    const res = await fetch(targetUrl, { method: 'GET', headers });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Private object read failed (${res.status}).`);
    return Buffer.from(await res.arrayBuffer());
  }

  const fullPath = path.join(PRIVATE_ROOT_DIR, resolved.folder, resolved.safeName);
  try {
    return await fs.readFile(fullPath);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

export async function deletePrivateObject({ storageProvider = 'local-private', storageKey }) {
  const resolved = resolveStorageFolderAndName(storageKey);
  if (!resolved) {
    return { ok: true };
  }

  if (storageProvider === 's3-private') {
    const s3 = getS3Config();
    if (!s3) {
      return { ok: false, error: 'S3 private storage credentials are not configured.' };
    }
    const targetUrl = `${s3.endpoint}/${s3.bucket}/${resolved.keyPath}`;
    const payloadHash = sha256Hex('');
    const headers = signS3Request({
      method: 'DELETE',
      url: targetUrl,
      region: s3.region,
      accessKeyId: s3.accessKeyId,
      secretAccessKey: s3.secretAccessKey,
      payloadHash,
    });
    const res = await fetch(targetUrl, { method: 'DELETE', headers });
    if (res.ok || res.status === 204 || res.status === 404) {
      return { ok: true };
    }
    return { ok: false, error: `Private object delete failed (${res.status}).` };
  }

  const fullPath = path.join(PRIVATE_ROOT_DIR, resolved.folder, resolved.safeName);
  try {
    await fs.unlink(fullPath);
    return { ok: true };
  } catch (err) {
    if (err.code === 'ENOENT') return { ok: true };
    return { ok: false, error: err?.message || 'Failed to delete local private file.' };
  }
}
