/**
 * Resend inbound webhook verification (Svix HMAC-SHA256 + 300s replay protection),
 * auto-reply loop filter, quoted-thread stripping, and strict sender matching.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { BRAND } from '@pedalcrew/coach-core';
import { extractEmailAddress } from './replyToken';

const MAX_REPLAY_AGE_SEC = 300;

export function verifySvixSignature(input: {
  rawBody: string;
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
  secret: string;
  nowSec?: number;
}): { ok: boolean; reason?: string } {
  const { rawBody, svixId, svixTimestamp, svixSignature, secret } = input;
  if (!svixId || !svixTimestamp || !svixSignature) {
    return { ok: false, reason: 'missing_svix_headers' };
  }
  const ts = Number(svixTimestamp);
  const nowSec = input.nowSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > MAX_REPLAY_AGE_SEC) {
    return { ok: false, reason: 'timestamp_out_of_window' };
  }

  const rawKey = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  const keyBytes = Buffer.from(rawKey, 'base64');
  const signedPayload = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expected = createHmac('sha256', keyBytes).update(signedPayload).digest('base64');

  const candidates = svixSignature
    .split(/\s+/)
    .map((part) => part.split(',')[1])
    .filter((v): v is string => Boolean(v));

  for (const sig of candidates) {
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return { ok: true };
    }
  }
  return { ok: false, reason: 'signature_mismatch' };
}

/**
 * Returns a skip reason if the email is an auto-reply, bounce, mailing list, or self-loop.
 * Never reply to skipped messages.
 */
export function autoReplySkipReason(input: {
  from: string;
  subject?: string;
  headers?: Record<string, string | undefined>;
}): string | null {
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.headers ?? {})) {
    if (v) headers[k.toLowerCase()] = v.toLowerCase();
  }

  const autoSub = headers['auto-submitted'];
  if (autoSub && autoSub !== 'no') return 'auto_submitted';
  const prec = headers['precedence'];
  if (prec && /(bulk|junk|list|auto_reply)/.test(prec)) return 'precedence_bulk';
  if (headers['x-auto-response-suppress'] || headers['x-autoreply']) return 'x_autoreply';

  const sender = extractEmailAddress(input.from) ?? '';
  if (/^(mailer-daemon|postmaster|noreply|no-reply|bounce)@/.test(sender)) return 'system_sender';
  if (sender.endsWith(`@${BRAND.mailDomain}`) || sender.endsWith(`@${BRAND.replyDomain}`)) {
    return 'self_domain_loop';
  }

  const subj = (input.subject ?? '').toLowerCase();
  if (/\b(out of office|automatic reply|auto-reply|delivery status notification|undeliverable)\b/.test(subj)) {
    return 'ooo_subject';
  }
  return null;
}

/**
 * Strips quoted reply history ("On ... wrote:", "> ...", Outlook divider) so only the rider's new text is parsed.
 */
export function extractReplyBody(rawText: string): string {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const kept: string[] = [];
  for (const line of lines) {
    if (/^On .+ wrote:$/.test(line.trim())) break;
    if (/^-{2,}\s*Original Message\s*-{2,}$/i.test(line.trim())) break;
    if (/^From:\s+/i.test(line.trim()) && kept.length > 0) break;
    if (line.trim().startsWith('>')) continue;
    if (line.trim() === '--') break;
    kept.push(line);
  }
  return kept.join('\n').trim();
}

/**
 * Strict sender match: sender must match profile.email or a user-verified alias.
 */
export function isAuthorizedReplySender(
  fromHeader: string,
  profileEmail: string | null | undefined,
  verifiedAliases: string[] = []
): boolean {
  const sender = extractEmailAddress(fromHeader);
  if (!sender) return false;
  const allowed = new Set<string>();
  if (profileEmail) allowed.add(profileEmail.trim().toLowerCase());
  for (const a of verifiedAliases) {
    if (a.trim()) allowed.add(a.trim().toLowerCase());
  }
  return allowed.has(sender);
}
