import { NextRequest, NextResponse } from 'next/server';
import { appBaseUrl } from '@/lib/mcp/config';
import { createServiceSupabaseClient } from '@/lib/mcp/jwt';
import {
  exchangeIntervalsCode,
  isIntervalsOAuthConfigured,
  saveIntervalsConnection,
  verifyIntervalsState,
} from '@/lib/ingest/intervalsOAuth';
import { syncIntervalsIcu } from '@/lib/ingest/intervalsIcu';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const base = appBaseUrl(request.url);
  const errorParam = request.nextUrl.searchParams.get('error');
  if (errorParam) {
    return NextResponse.redirect(`${base}/connect/intervals?error=${encodeURIComponent(errorParam)}`);
  }

  if (!isIntervalsOAuthConfigured()) {
    return NextResponse.redirect(`${base}/connect/intervals?error=not_configured`);
  }

  const code = request.nextUrl.searchParams.get('code')?.trim() ?? '';
  const state = request.nextUrl.searchParams.get('state')?.trim() ?? '';
  const verified = verifyIntervalsState(state);
  if (!code || !verified) {
    return NextResponse.redirect(`${base}/connect/intervals?error=invalid_state`);
  }

  try {
    const tokenResp = await exchangeIntervalsCode(code);
    const serviceClient = createServiceSupabaseClient();
    await saveIntervalsConnection(serviceClient, verified.userId, tokenResp);

    // Best-effort initial 14-day pull so recent Garmin rides appear right away
    try {
      const oldestDate = new Date(Date.now() - 14 * 86400_000).toISOString().slice(0, 10);
      await syncIntervalsIcu(serviceClient, verified.userId, { oldestDate });
    } catch {
      // Non-fatal: webhook will deliver new rides and user can also sync later
    }

    return NextResponse.redirect(`${base}/connect/intervals?connected=1`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'token_exchange_failed';
    return NextResponse.redirect(`${base}/connect/intervals?error=${encodeURIComponent(msg.slice(0, 120))}`);
  }
}
