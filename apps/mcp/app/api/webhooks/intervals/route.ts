import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/mcp/jwt';
import {
  intervalsWebhookSecret,
  processIntervalsWebhookEvents,
  verifyIntervalsWebhookSecret,
  type IntervalsWebhookPayload,
} from '@/lib/ingest/intervalsOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  if (!intervalsWebhookSecret()) {
    return NextResponse.json({ error: 'Intervals.icu webhook secret is not configured.' }, { status: 503 });
  }

  let body: IntervalsWebhookPayload;
  try {
    body = (await request.json()) as IntervalsWebhookPayload;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  if (!verifyIntervalsWebhookSecret(body.secret)) {
    return NextResponse.json({ error: 'Invalid webhook secret.' }, { status: 401 });
  }

  const events = Array.isArray(body.events) ? body.events : [];
  if (events.length === 0) {
    return NextResponse.json({ ok: true, processed: 0, emails_sent: 0, skipped: 0 });
  }

  const serviceClient = createServiceSupabaseClient();
  const result = await processIntervalsWebhookEvents(serviceClient, events);
  return NextResponse.json({ ok: true, ...result });
}
