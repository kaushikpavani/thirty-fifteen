import { NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/mcp/jwt';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function clip(val: unknown, max: number): string | null {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

async function parsePayload(req: Request): Promise<Record<string, unknown>> {
  const ct = (req.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/x-www-form-urlencoded')) {
    const text = await req.text();
    const sp = new URLSearchParams(text);
    const out: Record<string, unknown> = {};
    for (const [k, val] of sp.entries()) out[k] = val;
    return out;
  }
  return (await req.json()) as Record<string, unknown>;
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * Lightweight, zero-PII telemetry endpoint for sandboxed ui://pedalcrew/* views
 * to report host capabilities from ui/initialize and tools/call outcomes (ok, error, timeout, fallback).
 */
export async function POST(req: Request) {
  try {
    const raw = await parsePayload(req);
    const event = clip(raw.event, 48);
    if (!event) {
      return NextResponse.json({ error: 'event required' }, { status: 400, headers: CORS_HEADERS });
    }

    const durationRaw = raw.duration_ms != null ? Number(raw.duration_ms) : NaN;
    const caps =
      raw.host_capabilities && typeof raw.host_capabilities === 'object' && !Array.isArray(raw.host_capabilities)
        ? raw.host_capabilities
        : typeof raw.host_capabilities === 'string'
          ? { keys: raw.host_capabilities.split(',').map((s) => s.trim()).filter(Boolean) }
          : null;

    const row = {
      host_name: clip(raw.host_name, 80),
      host_version: clip(raw.host_version, 40),
      host_capabilities: caps,
      view_slug: clip(raw.view_slug, 48),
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

    return NextResponse.json({ ok: true }, { status: 200, headers: CORS_HEADERS });
  } catch {
    return NextResponse.json({ error: 'invalid payload' }, { status: 400, headers: CORS_HEADERS });
  }
}
