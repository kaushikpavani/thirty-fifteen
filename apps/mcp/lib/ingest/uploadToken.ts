import { createHmac, timingSafeEqual } from 'node:crypto';

function signingSecret(): string {
  return (
    process.env.CREDENTIALS_ENCRYPTION_KEY?.trim() ||
    process.env.CRON_SECRET?.trim() ||
    'pedalcrew-local-dev-upload-secret'
  );
}

export interface ActivityUploadTokenPayload {
  userId: string;
  exp: number;
  purpose: 'activity_upload';
}

export function signActivityUploadToken(userId: string, ttlSeconds = 3600): string {
  const payload: ActivityUploadTokenPayload = {
    userId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    purpose: 'activity_upload',
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', signingSecret()).update('v1.' + encoded).digest('base64url');
  return 'v1.' + encoded + '.' + sig;
}

export function verifyActivityUploadToken(token: string): ActivityUploadTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const [, encoded, sig] = parts;
  const expected = createHmac('sha256', signingSecret()).update('v1.' + encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as ActivityUploadTokenPayload;
    if (parsed.purpose !== 'activity_upload' || !parsed.userId) return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}
