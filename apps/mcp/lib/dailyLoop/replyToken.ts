/**
 * Per-user HMAC-SHA256 signed Reply-To tokens for Pedal Crew inbound email replies.
 * Format: reply+<32-lowercase-hex-uuid>.<24-lowercase-hex-hmac>@reply.heypedalcrew.com
 * Mirrors BioAge's proven replyToken.ts pattern.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { BRAND } from '@pedalcrew/coach-core';

const DOMAIN_SEP = 'pedalcrew-email-reply-v1:';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCAL_TOKEN_RE = /^reply\+([0-9a-f]{32})\.([0-9a-f]{24})$/i;

export function inboundEmailDomain(): string {
  return (process.env.EMAIL_INBOUND_DOMAIN?.trim() || BRAND.replyDomain).toLowerCase();
}

function resolveSecret(overrideSecret?: string): string | null {
  return (
    overrideSecret?.trim() ||
    process.env.EMAIL_REPLY_TOKEN_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim() ||
    null
  );
}

function signHex(userHex: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(`${DOMAIN_SEP}${userHex.toLowerCase()}`)
    .digest('hex')
    .slice(0, 24);
}

export function buildReplyToAddress(userId: string, secretOverride?: string): string | null {
  if (!UUID_RE.test(userId)) return null;
  const secret = resolveSecret(secretOverride);
  if (!secret) return null;
  const userHex = userId.replace(/-/g, '').toLowerCase();
  const sig = signHex(userHex, secret);
  return `reply+${userHex}.${sig}@${inboundEmailDomain()}`;
}

export function verifyReplyToAddress(address: string, secretOverride?: string): string | null {
  const secret = resolveSecret(secretOverride);
  if (!secret) return null;
  const email = extractEmailAddress(address);
  if (!email) return null;
  const atIdx = email.lastIndexOf('@');
  if (atIdx <= 0) return null;
  const local = email.slice(0, atIdx);
  const match = local.match(LOCAL_TOKEN_RE);
  if (!match) return null;

  const userHex = match[1].toLowerCase();
  const providedSig = match[2].toLowerCase();
  const expectedSig = signHex(userHex, secret);

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  return `${userHex.slice(0, 8)}-${userHex.slice(8, 12)}-${userHex.slice(12, 16)}-${userHex.slice(16, 20)}-${userHex.slice(20)}`;
}

export function verifyReplyToRecipients(recipients: string[], secretOverride?: string): string | null {
  for (const r of recipients) {
    const uid = verifyReplyToAddress(r, secretOverride);
    if (uid) return uid;
  }
  return null;
}

export function extractEmailAddress(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const angle = raw.match(/<([^<>\s]+@[^<>\s]+)>/);
  if (angle) return angle[1].trim().toLowerCase();
  const plain = raw.match(/([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i);
  return plain ? plain[1].trim().toLowerCase() : null;
}
