import { NextResponse } from 'next/server';
import { buildGpxXml, verifyRouteGpxToken } from '@/lib/dailyLoop/routeMap';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const payload = verifyRouteGpxToken(token);
  if (!payload) {
    return NextResponse.json({ error: 'invalid_or_expired_gpx_token' }, { status: 404 });
  }
  const xml = buildGpxXml(payload);
  const slug = payload.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pedalcrew-route';
  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/gpx+xml; charset=utf-8',
      'Content-Disposition': `attachment; filename="${slug}.gpx"`,
      'Cache-Control': 'public, max-age=86400, immutable',
    },
  });
}
