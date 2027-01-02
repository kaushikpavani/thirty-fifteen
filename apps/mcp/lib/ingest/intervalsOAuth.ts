import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  findDuplicateActivity,
  mergeActivityChannels,
  type ActivityRecord,
  type GoalRecord,
  type PlanDay,
  type RiderProfile,
  type RiderThresholds,
} from '@pedalcrew/coach-core';
import { appBaseUrl } from '../mcp/config';
import { decryptSecret, encryptSecret } from './crypto';
import { mapIntervalsActivityToIngest, type IntervalsActivityDto } from './intervalsIcu';
import { buildPostRideEmailContent, buildPostRideNote } from './postRideNote';
import { sendGuardedEmail } from '../dailyLoop/resend';

const INTERVALS_AUTHORIZE_URL = 'https://intervals.icu/oauth/authorize';
const INTERVALS_TOKEN_URL = 'https://intervals.icu/api/oauth/token';
const INTERVALS_DISCONNECT_URL = 'https://intervals.icu/api/v1/disconnect-app';
const INTERVALS_SCOPES = 'ACTIVITY:READ,WELLNESS:READ';

export function intervalsClientId(): string {
  return process.env.INTERVALS_CLIENT_ID?.trim() || '';
}

export function intervalsClientSecret(): string {
  return process.env.INTERVALS_CLIENT_SECRET?.trim() || '';
}

export function intervalsWebhookSecret(): string {
  return process.env.INTERVALS_WEBHOOK_SECRET?.trim() || '';
}

export function isIntervalsOAuthConfigured(): boolean {
  return Boolean(intervalsClientId() && intervalsClientSecret());
}

export function intervalsRedirectUri(requestUrl?: string): string {
  return `${appBaseUrl(requestUrl)}/api/intervals/callback`;
}

function stateSecret(): string {
  return (
    process.env.CREDENTIALS_ENCRYPTION_KEY?.trim() ||
    intervalsClientSecret() ||
    process.env.CRON_SECRET?.trim() ||
    'pedalcrew-local-intervals-state-secret'
  );
}

export interface IntervalsOAuthState {
  userId: string;
  nonce: string;
  exp: number;
}

export function signIntervalsState(userId: string, ttlSeconds = 900): string {
  const payload: IntervalsOAuthState = {
    userId,
    nonce: randomBytes(12).toString('base64url'),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', stateSecret()).update('iv1.' + encoded).digest('base64url');
  return 'iv1.' + encoded + '.' + sig;
}

export function verifyIntervalsState(state: string): IntervalsOAuthState | null {
  const parts = state.split('.');
  if (parts.length !== 3 || parts[0] !== 'iv1') return null;
  const [, encoded, sig] = parts;
  const expected = createHmac('sha256', stateSecret()).update('iv1.' + encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as IntervalsOAuthState;
    if (!parsed.userId || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildIntervalsAuthorizeUrl(userId: string, requestUrl?: string): { url: string; state: string } {
  const clientId = intervalsClientId();
  if (!clientId) throw new Error('Intervals.icu OAuth is not configured yet.');
  const state = signIntervalsState(userId);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: intervalsRedirectUri(requestUrl),
    scope: INTERVALS_SCOPES,
    state,
  });
  return { url: `${INTERVALS_AUTHORIZE_URL}?${params.toString()}`, state };
}

export interface IntervalsTokenResponse {
  token_type: string;
  access_token: string;
  scope?: string;
  athlete?: { id?: string | number; name?: string };
}

export async function exchangeIntervalsCode(
  code: string,
  fetchFn: typeof fetch = fetch
): Promise<IntervalsTokenResponse> {
  const clientId = intervalsClientId();
  const clientSecret = intervalsClientSecret();
  if (!clientId || !clientSecret) {
    throw new Error('Intervals.icu OAuth credentials are not configured.');
  }
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
  });
  const resp = await fetchFn(INTERVALS_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Intervals.icu token exchange failed (${resp.status}): ${errText.slice(0, 200)}`);
  }
  const json = (await resp.json()) as IntervalsTokenResponse;
  if (!json.access_token) {
    throw new Error('Intervals.icu token response missing access_token.');
  }
  return json;
}

export async function saveIntervalsConnection(
  serviceClient: SupabaseClient,
  userId: string,
  tokenResp: IntervalsTokenResponse
): Promise<{ athleteId: string; athleteName: string | null }> {
  const athleteId = tokenResp.athlete?.id != null ? String(tokenResp.athlete.id) : '0';
  const athleteName = tokenResp.athlete?.name ?? null;
  const scopes = tokenResp.scope
    ? tokenResp.scope.split(',').map((s) => s.trim()).filter(Boolean)
    : INTERVALS_SCOPES.split(',');
  const now = new Date().toISOString();

  const { error } = await serviceClient.from('external_connections').upsert(
    {
      user_id: userId,
      provider: 'intervals_icu',
      external_athlete_id: athleteId,
      external_athlete_name: athleteName,
      encrypted_credentials: encryptSecret(tokenResp.access_token),
      scopes,
      status: 'connected',
      connected_at: now,
      last_error: null,
      updated_at: now,
    },
    { onConflict: 'user_id,provider' }
  );
  if (error) throw new Error(`Failed to store Intervals.icu connection: ${error.message}`);

  await serviceClient.from('audit_events').insert({
    user_id: userId,
    event_type: 'source_connected',
    source: 'intervals_icu',
    actor: 'rider',
    entity_type: 'external_connections',
    entity_id: athleteId,
    detail: { provider: 'intervals_icu', scopes },
  });

  return { athleteId, athleteName };
}

export async function revokeIntervalsConnection(
  serviceClient: SupabaseClient,
  userId: string,
  fetchFn: typeof fetch = fetch
): Promise<{ revokedRemote: boolean }> {
  const { data: conn } = await serviceClient
    .from('external_connections')
    .select('encrypted_credentials, status')
    .eq('user_id', userId)
    .eq('provider', 'intervals_icu')
    .maybeSingle();

  let revokedRemote = false;
  if (conn?.encrypted_credentials) {
    try {
      const token = decryptSecret(conn.encrypted_credentials);
      const resp = await fetchFn(INTERVALS_DISCONNECT_URL, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      revokedRemote = resp.ok;
    } catch {
      revokedRemote = false;
    }
  }

  await serviceClient
    .from('external_connections')
    .upsert(
      {
        user_id: userId,
        provider: 'intervals_icu',
        encrypted_credentials: null,
        status: 'revoked',
        last_error: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,provider' }
    );

  await serviceClient.from('audit_events').insert({
    user_id: userId,
    event_type: 'source_disconnected',
    source: 'intervals_icu',
    actor: 'rider',
    entity_type: 'external_connections',
    entity_id: 'intervals_icu',
    detail: { provider: 'intervals_icu', revoked_remote: revokedRemote },
  });

  return { revokedRemote };
}

export function verifyIntervalsWebhookSecret(incomingSecret: unknown): boolean {
  const expected = intervalsWebhookSecret();
  if (!expected || typeof incomingSecret !== 'string' || !incomingSecret) return false;
  const a = Buffer.from(incomingSecret, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface IntervalsWebhookEvent {
  athlete_id: string | number;
  type: string;
  timestamp?: string;
  activity?: IntervalsActivityDto;
}

export interface IntervalsWebhookPayload {
  secret?: string;
  events?: IntervalsWebhookEvent[];
}

export async function processIntervalsWebhookEvents(
  serviceClient: SupabaseClient,
  events: IntervalsWebhookEvent[],
  options: { fetchFn?: typeof fetch } = {}
): Promise<{ processed: number; emails_sent: number; skipped: number }> {
  let processed = 0;
  let emailsSent = 0;
  let skipped = 0;

  for (const ev of events) {
    if (ev.type !== 'ACTIVITY_UPLOADED' && ev.type !== 'ACTIVITY_ANALYZED') {
      skipped++;
      continue;
    }
    const athleteId = String(ev.athlete_id ?? '');
    if (!athleteId || !ev.activity) {
      skipped++;
      continue;
    }

    const { data: conn } = await serviceClient
      .from('external_connections')
      .select('user_id, encrypted_credentials')
      .eq('provider', 'intervals_icu')
      .eq('external_athlete_id', athleteId)
      .eq('status', 'connected')
      .maybeSingle();

    if (!conn?.user_id) {
      skipped++;
      continue;
    }
    const userId = conn.user_id as string;

    const { data: profileRow } = await serviceClient
      .from('rider_profiles')
      .select('ftp_w, lthr_bpm, max_hr_bpm, resting_hr_bpm, unit_system, age_range, sex, weekly_hours_target, timezone')
      .eq('user_id', userId)
      .maybeSingle();

    const thresholds: RiderThresholds = profileRow ?? {};
    const normalized = mapIntervalsActivityToIngest(userId, ev.activity, thresholds);

    const { data: existingRows } = await serviceClient
      .from('activities')
      .select('*')
      .eq('user_id', userId)
      .eq('local_date', normalized.activity.local_date);
    const existing = (existingRows ?? []) as ActivityRecord[];

    const dup = findDuplicateActivity(
      {
        started_at: normalized.activity.started_at,
        duration_s: normalized.activity.duration_s,
        source: normalized.activity.source,
        source_record_id: normalized.activity.source_record_id,
        local_date: normalized.activity.local_date,
        distance_m: normalized.activity.distance_m,
      },
      existing
    );

    let savedActivity: ActivityRecord | null = null;
    if (dup) {
      const merged = mergeActivityChannels(dup, normalized.activity);
      const { data: upd } = await serviceClient
        .from('activities')
        .update({ ...merged, updated_at: new Date().toISOString() })
        .eq('id', dup.id)
        .select('*')
        .single();
      savedActivity = (upd as ActivityRecord | null) ?? merged;
    } else {
      const { data: ins } = await serviceClient
        .from('activities')
        .upsert(normalized.activity, { onConflict: 'user_id,source,source_record_id' })
        .select('*')
        .single();
      savedActivity = ins as ActivityRecord | null;
    }

    if (!savedActivity) {
      skipped++;
      continue;
    }

    const now = new Date().toISOString();
    await Promise.all([
      serviceClient
        .from('external_connections')
        .update({ last_synced_at: now, last_error: null, updated_at: now })
        .eq('user_id', userId)
        .eq('provider', 'intervals_icu'),
      serviceClient
        .from('daily_loop_prefs')
        .upsert(
          { user_id: userId, last_ride_sync_at: now, last_ride_sync_source: 'intervals_icu', updated_at: now },
          { onConflict: 'user_id' }
        ),
    ]);

    processed++;

    // Send post-ride email via Resend (idempotent per activity so ACTIVITY_UPLOADED + ACTIVITY_ANALYZED never double-send)
    try {
      const { data: authUser } = await serviceClient.auth.admin.getUserById(userId);
      const toEmail = authUser?.user?.email;
      if (toEmail) {
        const [{ data: goalsRows }, { data: planRows }] = await Promise.all([
          serviceClient.from('goals').select('*').eq('user_id', userId).eq('status', 'active'),
          serviceClient
            .from('plan_days')
            .select('*')
            .eq('user_id', userId)
            .gt('local_date', savedActivity.local_date)
            .order('local_date', { ascending: true })
            .limit(1),
        ]);
        const note = buildPostRideNote(
          savedActivity,
          (profileRow as Pick<RiderProfile, 'unit_system' | 'age_range' | 'sex' | 'weekly_hours_target'>) ?? {
            unit_system: 'imperial',
          },
          (goalsRows ?? []) as GoalRecord[],
          ((planRows ?? [])[0] as PlanDay | undefined) ?? null
        );
        const email = buildPostRideEmailContent(note);
        const sendRes = await sendGuardedEmail({
          supabase: serviceClient,
          userId,
          to: toEmail,
          subject: email.subject,
          text: email.text,
          html: email.html,
          kind: 'post_ride_note',
          idempotencyKey: `post_ride:${userId}:${ev.activity.id}`,
          fetchFn: options.fetchFn,
        });
        if (sendRes.sent) emailsSent++;
      }
    } catch {
      // Email failure must never fail webhook ingestion
    }
  }

  return { processed, emails_sent: emailsSent, skipped };
}
