import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { evaluateResendQuota } from '../lib/dailyLoop/quota';
import { buildReplyToAddress, verifyReplyToAddress } from '../lib/dailyLoop/replyToken';
import {
  autoReplySkipReason,
  extractReplyBody,
  isAuthorizedReplySender,
  verifySvixSignature,
} from '../lib/dailyLoop/inboundEmail';
import { processInboundReply } from '../lib/dailyLoop/processInboundReply';
import { renderChartPng, signChartToken, verifyChartToken } from '../lib/dailyLoop/charts';
import { decryptSecret, encryptSecret } from '../lib/ingest/crypto';
import { mapIntervalsActivityToIngest } from '../lib/ingest/intervalsIcu';
import { buildUserExportZip } from '../lib/dataRights/exportZip';
import { createMemoryStore } from './helpers/memoryStore';

describe('Resend free-tier quota guard & 3-tier priority ordering', () => {
  it('enforces 70/80/100 UTC daily thresholds and 3,000 monthly cap', () => {
    expect(evaluateResendQuota({ dailyUsed: 69, monthlyUsed: 100, kind: 'morning_fallback' }).allowed).toBe(true);
    expect(evaluateResendQuota({ dailyUsed: 70, monthlyUsed: 100, kind: 'morning_fallback' }).allowed).toBe(false);
    expect(evaluateResendQuota({ dailyUsed: 75, monthlyUsed: 100, kind: 'weekly_insight' }).allowed).toBe(true);
    expect(evaluateResendQuota({ dailyUsed: 80, monthlyUsed: 100, kind: 'event_brief' }).allowed).toBe(false);
    expect(evaluateResendQuota({ dailyUsed: 95, monthlyUsed: 100, kind: 'reply_confirmation' }).allowed).toBe(true);
    expect(evaluateResendQuota({ dailyUsed: 100, monthlyUsed: 100, kind: 'security_notice' }).allowed).toBe(false);
    expect(evaluateResendQuota({ dailyUsed: 10, monthlyUsed: 3000, kind: 'reply_confirmation' }).allowed).toBe(false);
  });
});

describe('Reply-To signing, Svix verification, loop filter & sender match', () => {
  it('signs and verifies Reply-To token and rejects tampering', () => {
    const uid = '12345678-1234-4123-8123-123456789abc';
    const addr = buildReplyToAddress(uid, 'secret-1')!;
    expect(addr).toContain('@reply.heypedalcrew.com');
    expect(verifyReplyToAddress(addr, 'secret-1')).toBe(uid);
    expect(verifyReplyToAddress(addr.replace('reply+', 'reply+0').slice(0, -1), 'secret-1')).toBeNull();
    expect(verifyReplyToAddress(addr, 'wrong-secret')).toBeNull();
  });

  it('verifies Svix HMAC-SHA256 signature and rejects replays > 300s old', () => {
    const rawKey = Buffer.from('super-secret-signing-key').toString('base64');
    const secret = `whsec_${rawKey}`;
    const body = JSON.stringify({ type: 'email.received' });
    const id = 'msg_123';
    const now = 1798760000;
    const sig = createHmac('sha256', Buffer.from(rawKey, 'base64')).update(`${id}.${now}.${body}`).digest('base64');

    expect(
      verifySvixSignature({ rawBody: body, svixId: id, svixTimestamp: String(now), svixSignature: `v1,${sig}`, secret, nowSec: now + 30 }).ok
    ).toBe(true);

    expect(
      verifySvixSignature({ rawBody: body, svixId: id, svixTimestamp: String(now - 350), svixSignature: `v1,${sig}`, secret, nowSec: now }).reason
    ).toBe('timestamp_out_of_window');
  });

  it('drops auto-replies, strips quoted history, and enforces strict sender match', () => {
    expect(autoReplySkipReason({ from: 'rider@example.com', headers: { 'Auto-Submitted': 'auto-replied' } })).toBe('auto_submitted');
    expect(autoReplySkipReason({ from: 'mailer-daemon@google.com' })).toBe('system_sender');
    expect(autoReplySkipReason({ from: 'coach@mail.heypedalcrew.com' })).toBe('self_domain_loop');
    expect(autoReplySkipReason({ from: 'rider@example.com', subject: 'Automatic reply: Out of Office' })).toBe('ooo_subject');

    const stripped = extractReplyBody('did 42 miles today, 172 lb\n\nOn Thu, Dec 31 wrote:\n> Previous coach email');
    expect(stripped).toBe('did 42 miles today, 172 lb');

    expect(isAuthorizedReplySender('Kaushik <rider@example.com>', 'rider@example.com', [])).toBe(true);
    expect(isAuthorizedReplySender('Work <work@company.com>', 'rider@example.com', ['work@company.com'])).toBe(true);
    expect(isAuthorizedReplySender('spoof@evil.com', 'rider@example.com', [])).toBe(false);
  });
});

describe('processInboundReply end-to-end security & logging', () => {
  it('logs ride + weight, refuses sender mismatch, refuses forbidden actions, and never stores raw text', async () => {
    const uid = '12345678-1234-4123-8123-123456789abc';
    const secret = 'test-reply-secret';
    const replyTo = buildReplyToAddress(uid, secret)!;
    const store = createMemoryStore(uid, 'rider@example.com');
    const sentEmails: Array<{ to: string; subject: string; text: string; kind: string }> = [];
    const recordedMeta: Array<Record<string, unknown>> = [];

    const deps = {
      resolveStore: async () => store,
      countRecentUserReplies: async () => 0,
      hasProcessedEmail: async () => false,
      recordInboundMetadata: async (m: Record<string, unknown>) => { recordedMeta.push(m); },
      sendReplyEmail: async (e: { to: string; subject: string; text: string; kind: string }) => { sentEmails.push(e); },
      replyTokenSecret: secret,
    };

    // 1. Valid reply logs ride + weight
    const okRes = await processInboundReply(
      { emailId: 'e1', from: 'rider@example.com', to: [replyTo], subject: 'Today: Ride', text: 'did 42 miles today, felt strong, 2h30m, 172 lb' },
      deps
    );
    expect(okRes.status).toBe('processed');
    expect((await store.listActivities())).toHaveLength(1);
    expect((await store.listMeasurements())).toHaveLength(1);
    expect(sentEmails[0].to).toBe('rider@example.com');
    // Zero raw body in recorded metadata
    expect(JSON.stringify(recordedMeta[0])).not.toContain('42 miles');

    // 2. Sender mismatch logs nothing & notifies owner
    const mismatchRes = await processInboundReply(
      { emailId: 'e2', from: 'attacker@evil.com', to: [replyTo], subject: 'Ride', text: 'did 100 miles today' },
      deps
    );
    expect(mismatchRes.status).toBe('sender_mismatch');
    expect((await store.listActivities())).toHaveLength(1); // still 1
    expect(sentEmails[1].kind).toBe('security_notice');
    expect(sentEmails[1].to).toBe('rider@example.com');

    // 3. Forbidden action refused
    const forbRes = await processInboundReply(
      { emailId: 'e3', from: 'rider@example.com', to: [replyTo], subject: 'Delete', text: 'Please delete my account and all data' },
      deps
    );
    expect(forbRes.status).toBe('forbidden_refused');
    expect(sentEmails[2].text).toContain('chat app');
    expect(sentEmails[2].text).not.toContain('/settings');
  });
});

describe('Charts, crypto, Intervals.icu mapping, and export ZIP', () => {
  it('signs/verifies chart tokens and renders PNG or SVG', async () => {
    const token = signChartToken({ title: 'Weekly Hours', unit: 'h', labels: ['W1', 'W2'], values: [2.5, 3.0] });
    const parsed = verifyChartToken(`${token}.png`);
    expect(parsed?.title).toBe('Weekly Hours');
    const rendered = await renderChartPng(parsed!);
    expect(rendered.bytes.length).toBeGreaterThan(100);
    expect(['image/png', 'image/svg+xml']).toContain(rendered.contentType);
  });

  it('encrypts/decrypts credentials and maps Intervals.icu DTO without power', () => {
    const enc = encryptSecret('icu_api_key_12345');
    expect(enc).not.toContain('icu_api_key');
    expect(decryptSecret(enc)).toBe('icu_api_key_12345');

    const mapped = mapIntervalsActivityToIngest(
      'u1',
      { id: 'i99', start_date_local: '2026-12-28T08:00:00', name: 'Garmin Loop', moving_time: 5400, distance: 45000, average_heartrate: 148 },
      { lthr_bpm: 170 }
    );
    expect(mapped.activity.has_power).toBe(false);
    expect(mapped.activity.has_hr).toBe(true);
    expect(mapped.activity.load_method).toBe('hrtss');
  });

  it('builds a valid unzippable user export ZIP with JSON, CSVs, and README', () => {
    const zip = buildUserExportZip({
      user_id: 'u1',
      rider_profiles: [{ user_id: 'u1', city: 'Redmond, WA' }],
      activities: [{ id: 'a1', title: 'Loop', duration_s: 3600 }],
      activity_power_curve: [],
      activity_laps: [],
      activity_streams: [],
      daily_training_load: [],
      observations: [{ id: 'm1', type_code: 'weight_kg', value: 78 }],
      goals: [],
      events: [],
      training_plans: [],
      plan_days: [],
      external_connections: [],
      local_ride_results: [],
      rider_club_memberships: [],
      ride_option_picks: [],
      profile_question_log: [],
      daily_loop_prefs: [],
      daily_loop_sends: [],
      mcp_write_idempotency: [],
      audit_events: [],
      thirty_fifteen_profiles: [],
      thirty_fifteen_devices: [],
      thirty_fifteen_app_events: [],
      thirty_fifteen_workout_sessions: [],
      thirty_fifteen_app_feedback: [],
      thirty_fifteen_connections: [],
      thirty_fifteen_imported_activities: [],
    });
    const unzipped = unzipSync(zip);
    expect(Object.keys(unzipped)).toContain('README.txt');
    expect(Object.keys(unzipped)).toContain('data.json');
    expect(Object.keys(unzipped)).toContain('activities.csv');
    expect(strFromU8(unzipped['activities.csv'])).toContain('Loop');
  });
});
