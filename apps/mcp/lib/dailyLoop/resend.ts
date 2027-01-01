import type { SupabaseClient } from '@supabase/supabase-js';
import { BRAND } from '@pedalcrew/coach-core';
import { evaluateResendQuota, type EmailKind } from './quota';
import { buildReplyToAddress } from './replyToken';

export interface SendEmailInput {
  supabase: SupabaseClient;
  userId: string | null;
  to: string;
  subject: string;
  text: string;
  html?: string;
  kind: EmailKind;
  idempotencyKey: string;
  inReplyTo?: string;
  fetchFn?: typeof fetch;
}

export interface SendEmailResult {
  sent: boolean;
  skippedReason?: string;
  providerMessageId?: string;
}

export async function getResendUsageCounts(supabase: SupabaseClient): Promise<{ dailyUsed: number; monthlyUsed: number }> {
  const now = new Date();
  const utcDate = now.toISOString().slice(0, 10);
  const utcMonth = utcDate.slice(0, 7);

  const [dayRes, monthRes] = await Promise.all([
    supabase.from('daily_loop_sends').select('id', { count: 'exact', head: true }).eq('utc_date', utcDate),
    supabase.from('daily_loop_sends').select('id', { count: 'exact', head: true }).eq('utc_month', utcMonth),
  ]);

  return {
    dailyUsed: dayRes.count ?? 0,
    monthlyUsed: monthRes.count ?? 0,
  };
}

export async function sendGuardedEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const { supabase, userId, kind, idempotencyKey } = input;

  // Idempotency check
  const { data: existing } = await supabase
    .from('daily_loop_sends')
    .select('id')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();
  if (existing) {
    return { sent: false, skippedReason: 'already_sent' };
  }

  // Quota check
  const counts = await getResendUsageCounts(supabase);
  const decision = evaluateResendQuota({ ...counts, kind });
  if (!decision.allowed) {
    return { sent: false, skippedReason: decision.reason };
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return { sent: false, skippedReason: 'RESEND_API_KEY not configured' };
  }

  const from = process.env.EMAIL_FROM?.trim() || `${BRAND.coachFromName} <${BRAND.coachFromEmail}>`;
  const replyTo = userId ? buildReplyToAddress(userId) : undefined;
  const fetchFn = input.fetchFn ?? fetch;

  const resp = await fetchFn('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      text: input.text,
      ...(input.html ? { html: input.html } : {}),
      ...(replyTo ? { reply_to: replyTo } : {}),
      ...(input.inReplyTo ? { headers: { 'In-Reply-To': input.inReplyTo } } : {}),
    }),
  });

  if (!resp.ok) {
    return { sent: false, skippedReason: `resend_http_${resp.status}` };
  }

  const body = (await resp.json()) as { id?: string };
  await supabase.from('daily_loop_sends').insert({
    user_id: userId,
    direction: 'outbound',
    kind,
    idempotency_key: idempotencyKey,
    provider_message_id: body.id ?? null,
    metadata: { priority: decision.priority },
  });

  if (userId) {
    await supabase.from('audit_events').insert({
      user_id: userId,
      event_type: 'email_sent',
      source: 'email',
      actor: 'system',
      entity_type: 'daily_loop_sends',
      entity_id: body.id ?? idempotencyKey,
      detail: { kind },
    });
  }

  return { sent: true, providerMessageId: body.id };
}
