import { NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/mcp/jwt';
import { runHourlyDailyLoop } from '@/lib/dailyLoop/runner';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = request.headers.get('authorization');
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const supabase = createServiceSupabaseClient();
  const summary = await runHourlyDailyLoop(supabase);
  return NextResponse.json({ ok: true, summary });
}
