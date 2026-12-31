import { NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/mcp/jwt';
import { createSupabaseStore } from '@/lib/mcp/store';
import { verifySvixSignature } from '@/lib/dailyLoop/inboundEmail';
import { processInboundReply } from '@/lib/dailyLoop/processInboundReply';
import { sendGuardedEmail } from '@/lib/dailyLoop/resend';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(request: Request) {
  const rawBody = await request.text();
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return NextResponse.json({ error: 'webhook_not_configured' }, { status: 503 });
  }

  const sigCheck = verifySvixSignature({
    rawBody,
    svixId: request.headers.get('svix-id'),
    svixTimestamp: request.headers.get('svix-timestamp'),
    svixSignature: request.headers.get('svix-signature'),
    secret: webhookSecret,
  });
  if (!sigCheck.ok) {
    return NextResponse.json({ error: sigCheck.reason }, { status: 401 });
  }

  const payload = JSON.parse(rawBody) as {
    type?: string;
    data?: {
      email_id?: string;
      from?: string;
      to?: string[];
      subject?: string;
      text?: string;
      headers?: Record<string, string>;
      message_id?: string;
    };
  };

  if (payload.type !== 'email.received' || !payload.data?.email_id) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const supabase = createServiceSupabaseClient();
  const emailData = payload.data;
  const emailId: string = payload.data.email_id!;

  // Record inbound email toward UTC daily/monthly Resend free-tier quota (inbound counts too!)
  await supabase.from('daily_loop_sends').upsert(
    {
      user_id: null,
      direction: 'inbound',
      kind: 'inbound_reply',
      idempotency_key: `inbound/${emailId}`,
    },
    { onConflict: 'idempotency_key' }
  );

  // Fetch full inbound email text from Resend Receiving API if webhook only carried metadata
  let textBody = emailData.text ?? '';
  let headers = emailData.headers ?? {};
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (!textBody && resendKey) {
    const r = await fetch(`https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`, {
      headers: { Authorization: `Bearer ${resendKey}` },
    });
    if (r.ok) {
      const full = (await r.json()) as { text?: string; headers?: Record<string, string> };
      textBody = full.text ?? '';
      headers = { ...headers, ...(full.headers ?? {}) };
    }
  }

  // Always return HTTP 200 to Resend after verification so Resend never enters retry storms
  try {
    const outcome = await processInboundReply(
      {
        emailId: emailId,
        from: emailData.from ?? '',
        to: emailData.to ?? [],
        subject: emailData.subject ?? '',
        text: textBody,
        headers,
        messageId: emailData.message_id,
      },
      {
        async resolveStore(userId) {
          const { data } = await supabase.from('rider_profiles').select('email').eq('user_id', userId).maybeSingle();
          if (!data) return null;
          return createSupabaseStore(supabase, userId, data.email ?? null, () => supabase);
        },
        async countRecentUserReplies(userId) {
          const since = new Date(Date.now() - 24 * 3600_000).toISOString();
          const { count } = await supabase
            .from('daily_loop_sends')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('kind', 'reply_confirmation')
            .gte('created_at', since);
          return count ?? 0;
        },
        async hasProcessedEmail(emailId) {
          const { data } = await supabase
            .from('daily_loop_sends')
            .select('id')
            .eq('idempotency_key', `email-reply/${emailId}`)
            .maybeSingle();
          return Boolean(data);
        },
        async recordInboundMetadata(meta) {
          await supabase.from('app_events').insert({
            event_name: 'email_reply_processed',
            user_id: meta.userId,
            properties: {
              action: meta.action,
              model: meta.model ?? null,
              latency_ms: meta.latencyMs ?? null,
            },
          });
        },
        async sendReplyEmail(msg) {
          await sendGuardedEmail({
            supabase,
            userId: msg.userId,
            to: msg.to,
            subject: msg.subject,
            text: msg.text,
            inReplyTo: msg.inReplyTo,
            idempotencyKey: msg.idempotencyKey,
            kind: msg.kind,
          });
        },
      }
    );
    return NextResponse.json({ ok: true, outcome });
  } catch {
    return NextResponse.json({ ok: true, handledError: true });
  }
}
