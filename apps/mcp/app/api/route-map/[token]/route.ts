import { NextResponse } from 'next/server';
import { renderRouteMapPng, verifyRouteMapToken } from '@/lib/dailyLoop/routeMap';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const payload = verifyRouteMapToken(token);
  if (!payload) {
    return NextResponse.json({ error: 'invalid_or_expired_route_map_token' }, { status: 404 });
  }
  const { bytes, contentType } = await renderRouteMapPng(payload);
  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400, immutable',
    },
  });
}
