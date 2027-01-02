import { NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '../../../../lib/mcp/jwt';
import { MCP_VIEW_SLUGS } from '../../../../lib/mcp/views';
import { verifyViewTelemetryToken } from '../../../../lib/security/secrets';

const MAX_BODY_BYTES = 4096;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;

const ALLOWED_VIEW_SLUGS = new Set<string>(MCP_VIEW_SLUGS);
const ALLOWED_EVENTS = new Set<string>([
  'ui_initialized',
  'ui_message_sent',
  'tools_call_skipped',
  'tools_call_timeout',
  'tools_call_ok',
  'tools_call_bad_result',
  'tools_call_error',
]);

const ipBuckets = new Map<string, { count: number; resetAt: number }>();

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin || origin === 'null') return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'heypedalcrew.com' ||
      host.endsWith('.heypedalcrew.com') ||
      host === 'claude.ai' ||
      host.endsWith('.claude.ai') ||
      host.endsWith('.claudemcpcontent.com') ||
      host === 'chatgpt.com' ||
      host.endsWith('.chatgpt.com') ||
      host.endsWith('.oaiusercontent.com') ||
      host === 'grok.com' ||
      host.endsWith('.grok.com') ||
      host === 'x.com' ||
      host.endsWith('.x.com') ||
      host.endsWith('.cursor.sh') ||
      host.endsWith('.cursor.com')
    );
  } catch {
    return false;
  }
}

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin');
  const allowOrigin =
    origin && isAllowedOrigin(origin)
      ? origin
      : origin === 'null'
        ? 'null'
        : 'https://heypedalcrew.com';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

function checkRateLimit(req: Request): boolean {
  const forwarded = req.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'unknown';
  const now = Date.now();
  if (ipBuckets.size > 2000) {
    for (const [k, v] of ipBuckets.entries()) {
      if (v.resetAt <= now) ipBuckets.delete(k);
    }
  }
  const bucket = ipBuckets.get(ip);
  if (!bucket || bucket.resetAt <= now) {
    ipBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) return false;
  bucket.count += 1;
  return true;
}

function clip(val: unknown, max: number): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

async function parsePayload(req: Request): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; error: string }> {
  const contentLength = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'payload too large' };
  }
  const text = await req.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: 'payload too large' };
  }
  const ct = (req.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/x-www-form-urlencoded')) {
    const sp = new URLSearchParams(text);
    const out: Record<string, unknown> = {};
    for (const [k, val] of sp.entries()) out[k] = val;
    return { ok: true, data: out };
  }
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'invalid payload' };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'invalid payload' };
  }
}

export async function OPTIONS(req: Request) {
  const origin = req.headers.get('origin');
  if (origin && !isAllowedOrigin(origin)) {
    return new NextResponse(null, { status: 403 });
  }
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

/**
 * Lightweight, zero-PII telemetry endpoint for sandboxed ui://pedalcrew/* views
 * to report host capabilities from ui/initialize and tools/call outcomes (ok, error, timeout, fallback).
 * Hardened with signed per-view HMAC token, strict enum allowlists, body size cap, and IP rate limit.
 */
export async function POST(req: Request) {
  const headers = corsHeaders(req);
  const origin = req.headers.get('origin');
  if (origin && !isAllowedOrigin(origin)) {
    return NextResponse.json({ error: 'origin not allowed' }, { status: 403, headers });
  }
  if (!checkRateLimit(req)) {
    return NextResponse.json({ error: 'rate limit exceeded' }, { status: 429, headers });
  }

  const parsed = await parsePayload(req);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status, headers });
  }
  const raw = parsed.data;

  const event = clip(raw.event, 48);
  if (!event || !ALLOWED_EVENTS.has(event)) {
    return NextResponse.json({ error: 'invalid event' }, { status: 400, headers });
  }

  const viewSlug = clip(raw.view_slug, 48);
  if (!viewSlug || !ALLOWED_VIEW_SLUGS.has(viewSlug)) {
    return NextResponse.json({ error: 'invalid view_slug' }, { status: 400, headers });
  }

  const telemetryToken = clip(raw.telemetry_token, 128);
  if (!telemetryToken || !verifyViewTelemetryToken(viewSlug, telemetryToken)) {
    return NextResponse.json({ error: 'invalid telemetry token' }, { status: 401, headers });
  }

  const durationRaw = raw.duration_ms != null ? Number(raw.duration_ms) : NaN;
  const caps =
    raw.host_capabilities && typeof raw.host_capabilities === 'object' && !Array.isArray(raw.host_capabilities)
      ? raw.host_capabilities
      : typeof raw.host_capabilities === 'string'
        ? { keys: raw.host_capabilities.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 32) }
        : null;

  const row = {
    host_name: clip(raw.host_name, 80),
    host_version: clip(raw.host_version, 40),
    host_capabilities: caps,
    view_slug: viewSlug,
    event,
    tool_name: clip(raw.tool_name, 48),
    duration_ms: Number.isFinite(durationRaw) ? Math.max(0, Math.min(600000, Math.round(durationRaw))) : null,
    error_code: raw.error_code != null ? String(raw.error_code).slice(0, 40) : null,
    error_message: clip(raw.error_message, 240),
    used_fallback: raw.used_fallback === true || raw.used_fallback === 'true',
  };

  console.info('[mcp-view-telemetry]', JSON.stringify(row));

  try {
    const sb = createServiceSupabaseClient();
    await sb.from('mcp_view_telemetry').insert(row);
  } catch {
    // Never break view telemetry if DB insert fails; Vercel runtime logs still capture it.
  }

  return NextResponse.json({ ok: true }, { status: 200, headers });
}
