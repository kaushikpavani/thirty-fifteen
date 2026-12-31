import { NextResponse } from 'next/server';
import { BRAND } from '@pedalcrew/coach-core';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return NextResponse.json({
    ok: true,
    service: BRAND.mcpServerName,
    version: BRAND.mcpServerVersion,
    domain: BRAND.domain,
    timestamp: new Date().toISOString(),
  });
}
