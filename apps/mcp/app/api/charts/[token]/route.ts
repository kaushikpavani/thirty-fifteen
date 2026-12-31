import { NextResponse } from 'next/server';
import { renderChartPng, verifyChartToken } from '@/lib/dailyLoop/charts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const payload = verifyChartToken(token);
  if (!payload) {
    return NextResponse.json({ error: 'invalid_or_expired_chart_token' }, { status: 404 });
  }

  const { bytes, contentType } = await renderChartPng(payload);
  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400, immutable',
    },
  });
}
