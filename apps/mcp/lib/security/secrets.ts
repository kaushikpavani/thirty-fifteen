import { createHmac, timingSafeEqual } from 'node:crypto';

export interface RequireSecretOptions {
  name: string;
  envVars: readonly string[];
  devFallback: string;
}

/**
 * Fail-closed secret resolver: reads the first non-empty env var in priority order.
 * In production (NODE_ENV === 'production'), throws if none is configured rather than
 * falling back to a hardcoded development string.
 */
export function requireSecret(opts: RequireSecretOptions): string {
  for (const key of opts.envVars) {
    const val = process.env[key]?.trim();
    if (val) return val;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      `Missing required production secret "${opts.name}" (configure ${opts.envVars.join(' or ')})`
    );
  }
  return opts.devFallback;
}

export function getCredentialsEncryptionKey(): string {
  return requireSecret({
    name: 'credentials encryption key',
    envVars: ['CREDENTIALS_ENCRYPTION_KEY', 'CRON_SECRET'],
    devFallback: 'pedalcrew-local-dev-key-change-in-prod',
  });
}

export function getUploadTokenSecret(): string {
  return requireSecret({
    name: 'activity upload token secret',
    envVars: ['UPLOAD_TOKEN_SECRET', 'CREDENTIALS_ENCRYPTION_KEY', 'CRON_SECRET'],
    devFallback: 'pedalcrew-local-dev-upload-secret',
  });
}

export function getChartSigningSecret(): string {
  return requireSecret({
    name: 'chart and route signing secret',
    envVars: ['CHART_SIGNING_SECRET', 'CRON_SECRET'],
    devFallback: 'pedalcrew-dev-chart-secret',
  });
}

export function getTelemetrySigningSecret(): string {
  return requireSecret({
    name: 'view telemetry signing secret',
    envVars: ['TELEMETRY_SIGNING_SECRET', 'CHART_SIGNING_SECRET', 'CRON_SECRET'],
    devFallback: 'pedalcrew-dev-telemetry-secret',
  });
}

const TELEMETRY_DOMAIN = 'pedalcrew-view-telemetry-v1:';

export function signViewTelemetryToken(viewSlug: string, ttlSeconds = 86_400): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${viewSlug}.${exp}`;
  const sig = createHmac('sha256', getTelemetrySigningSecret())
    .update(TELEMETRY_DOMAIN + payload)
    .digest('base64url')
    .slice(0, 24);
  return `${exp}.${sig}`;
}

export function verifyViewTelemetryToken(viewSlug: string, token: string): boolean {
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const expStr = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!/^\d{9,12}$/.test(expStr) || !sig || sig.length > 64) return false;
  const exp = Number(expStr);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(exp) || exp < now || exp > now + 86_400 * 7) return false;
  const expected = createHmac('sha256', getTelemetrySigningSecret())
    .update(`${TELEMETRY_DOMAIN}${viewSlug}.${expStr}`)
    .digest('base64url')
    .slice(0, 24);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
