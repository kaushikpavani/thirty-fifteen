/**
 * Orchestrates inbound email reply processing:
 * 1. Auto-reply loop filter
 * 2. Signed Reply-To token verification
 * 3. Strict sender match against profile.email / verified_email_aliases
 * 4. Per-user 20 replies / 24h rate limit
 * 5. Zero raw-body storage (parsed in memory and immediately discarded)
 * 6. Forbidden-action refusal (delete/export/connect/email-change)
 * 7. Safe intent dispatch (log, catchup, adjust_plan, status_query, pause, unclear)
 * 8. Threaded Re: confirmation sent ONLY to profile.email (never arbitrary From)
 */

import { parseEmailReply } from '@pedalcrew/ai';
import { BRAND } from '@pedalcrew/coach-core';
import { appBaseUrl } from '../mcp/config';
import type { PedalCrewStore } from '../mcp/store';
import {
  runAdjustPlan,
  runLogActivity,
  runLogMeasurement,
  runQueryData,
  runSetPreferences,
} from '../mcp/tools';
import { autoReplySkipReason, extractReplyBody, isAuthorizedReplySender } from './inboundEmail';
import { verifyReplyToRecipients } from './replyToken';

export const MAX_REPLIES_PER_USER_24H = 20;

export interface InboundEmailMessage {
  emailId: string;
  from: string;
  to: string[];
  subject: string;
  text: string;
  headers?: Record<string, string | undefined>;
  messageId?: string;
}

export interface InboundReplyDeps {
  resolveStore(userId: string): Promise<PedalCrewStore | null>;
  countRecentUserReplies(userId: string): Promise<number>;
  hasProcessedEmail(emailId: string): Promise<boolean>;
  recordInboundMetadata(input: {
    userId: string | null;
    emailId: string;
    action: string;
    model?: string;
    latencyMs?: number;
  }): Promise<void>;
  sendReplyEmail(input: {
    to: string;
    subject: string;
    text: string;
    inReplyTo?: string;
    idempotencyKey: string;
    kind: 'reply_confirmation' | 'security_notice';
    userId: string;
  }): Promise<void>;
  replyTokenSecret?: string;
}

export interface InboundReplyOutcome {
  status:
    | 'skipped_auto_reply'
    | 'invalid_token'
    | 'duplicate'
    | 'sender_mismatch'
    | 'rate_limited'
    | 'forbidden_refused'
    | 'ai_fallback_replied'
    | 'processed';
  action?: string;
  userId?: string;
}

export async function processInboundReply(
  email: InboundEmailMessage,
  deps: InboundReplyDeps
): Promise<InboundReplyOutcome> {
  // 1. Auto-reply loop filter — silent drop, never reply
  const skip = autoReplySkipReason({ from: email.from, subject: email.subject, headers: email.headers });
  if (skip) {
    return { status: 'skipped_auto_reply', action: skip };
  }

  // 2. Signed Reply-To verification
  const userId = verifyReplyToRecipients(email.to, deps.replyTokenSecret);
  if (!userId) {
    return { status: 'invalid_token' };
  }

  // 3. Idempotency check
  if (await deps.hasProcessedEmail(email.emailId)) {
    return { status: 'duplicate', userId };
  }

  const store = await deps.resolveStore(userId);
  if (!store) {
    return { status: 'invalid_token' };
  }

  const profile = await store.getProfile();
  const ownerEmail = profile.email ?? store.userEmail;
  if (!ownerEmail) {
    return { status: 'sender_mismatch', userId };
  }

  // 4. Strict sender match
  if (!isAuthorizedReplySender(email.from, ownerEmail, profile.verified_email_aliases ?? [])) {
    await deps.recordInboundMetadata({ userId, emailId: email.emailId, action: 'sender_mismatch_refused' });
    await deps.sendReplyEmail({
      to: ownerEmail,
      subject: `[${BRAND.name}] Security notice: unverified email reply ignored`,
      text: `Someone replied to your ${BRAND.name} coach thread from an address not listed on your account. Nothing was logged. If that was you from another inbox, ask your coach in chat to add it as a reply address.`,
      inReplyTo: email.messageId,
      idempotencyKey: `email-security/${email.emailId}`,
      kind: 'security_notice',
      userId,
    });
    return { status: 'sender_mismatch', userId };
  }

  // 5. Per-user 24h rate limit (20 replies/day)
  const recentCount = await deps.countRecentUserReplies(userId);
  if (recentCount >= MAX_REPLIES_PER_USER_24H) {
    await deps.recordInboundMetadata({ userId, emailId: email.emailId, action: 'rate_limited_24h' });
    return { status: 'rate_limited', userId };
  }

  // 6. Strip quoted thread history in memory; never persist raw email text
  const replyText = extractReplyBody(email.text);
  const todayIso = new Date().toISOString().slice(0, 10);
  const aiRes = await parseEmailReply({
    replyText,
    todayIso,
    unitSystem: profile.unit_system,
  });

  const reSubject = email.subject.toLowerCase().startsWith('re:') ? email.subject : `Re: ${email.subject || BRAND.name}`;

  if (!aiRes.ok || !aiRes.parsed) {
    await deps.recordInboundMetadata({
      userId,
      emailId: email.emailId,
      action: aiRes.rateLimited ? 'ai_rate_limited' : 'ai_error',
      model: aiRes.model,
      latencyMs: aiRes.latencyMs,
    });
    await deps.sendReplyEmail({
      to: ownerEmail,
      subject: reSubject,
      text: 'We couldn’t read that right now — please reply again in a minute or log it directly in chat.',
      inReplyTo: email.messageId,
      idempotencyKey: `email-reply/${email.emailId}`,
      kind: 'reply_confirmation',
      userId,
    });
    return { status: 'ai_fallback_replied', userId, action: aiRes.errorCode };
  }

  const parsed = aiRes.parsed;

  // 7. Forbidden-action refusal
  if (parsed.intent === 'forbidden') {
    await deps.recordInboundMetadata({
      userId,
      emailId: email.emailId,
      action: `forbidden_${parsed.forbidden_action ?? 'unknown'}`,
      model: aiRes.model,
      latencyMs: aiRes.latencyMs,
    });
    await deps.sendReplyEmail({
      to: ownerEmail,
      subject: reSubject,
      text: `For your security, ${BRAND.name} cannot delete accounts, export full data archives, connect external sources, or change your account email via email replies. Please ask your coach in your chat app instead.`,
      inReplyTo: email.messageId,
      idempotencyKey: `email-reply/${email.emailId}`,
      kind: 'reply_confirmation',
      userId,
    });
    return { status: 'forbidden_refused', userId, action: parsed.forbidden_action };
  }

  // 8. Dispatch allowed intents
  const confirmLines: string[] = [];

  if (parsed.intent === 'log' || parsed.intent === 'catchup') {
    for (let i = 0; i < parsed.activities.length; i++) {
      const a = parsed.activities[i];
      const out = await runLogActivity(store, {
        title: a.title ?? 'Logged via email',
        local_date: a.local_date ?? todayIso,
        duration_min: a.duration_min ?? 45,
        distance: a.distance,
        distance_unit: a.distance_unit,
        avg_power_w: a.avg_power_w,
        avg_hr_bpm: a.avg_hr_bpm,
        rpe: a.rpe,
        indoor: a.indoor,
        notes: a.notes,
        client_id: `email:${email.emailId}:act:${i}`,
      });
      confirmLines.push(out.text);
    }
    for (let i = 0; i < parsed.measurements.length; i++) {
      const m = parsed.measurements[i];
      const out = await runLogMeasurement(store, {
        type_code: m.type_code,
        value: m.value,
        unit: m.unit,
        text_value: m.text_value,
        local_date: m.local_date ?? todayIso,
        client_id: `email:${email.emailId}:meas:${i}`,
      });
      confirmLines.push(out.text);
    }
  } else if (parsed.intent === 'adjust_plan' && parsed.adjust_plan) {
    const out = await runAdjustPlan(store, {
      reason: parsed.adjust_plan.reason,
      intent: parsed.adjust_plan.changes,
      note: parsed.adjust_plan.changes,
      client_id: `email:${email.emailId}:adj`,
    });
    confirmLines.push(out.text);
  } else if (parsed.intent === 'pause' && parsed.pause_days) {
    const until = new Date(Date.now() + parsed.pause_days * 86400_000).toISOString().slice(0, 10);
    const out = await runSetPreferences(store, {
      paused_until: until,
      client_id: `email:${email.emailId}:pause`,
    });
    confirmLines.push(out.text);
  } else if (parsed.intent === 'status_query') {
    const out = await runQueryData(store, {
      entity: 'activities',
      metrics: [{ field: 'duration_s', agg: 'sum' }, { field: 'id', agg: 'count' }],
      filters: { date_range: { preset: 'last_5w' } },
      group_by: 'week',
      fill_empty_buckets: true,
    });
    confirmLines.push(out.text);
  } else {
    confirmLines.push(
      parsed.clarifying_question ?? 'Could you clarify whether you want to log a ride, record weight/sleep, or adjust this week’s plan?'
    );
  }

  await deps.recordInboundMetadata({
    userId,
    emailId: email.emailId,
    action: parsed.intent,
    model: aiRes.model,
    latencyMs: aiRes.latencyMs,
  });

  await deps.sendReplyEmail({
    to: ownerEmail,
    subject: reSubject,
    text: confirmLines.join('\n\n') + `\n\n— ${BRAND.name} Coach (${appBaseUrl()}/insights)`,
    inReplyTo: email.messageId,
    idempotencyKey: `email-reply/${email.emailId}`,
    kind: 'reply_confirmation',
    userId,
  });

  return { status: 'processed', userId, action: parsed.intent };
}
