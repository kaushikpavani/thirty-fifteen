import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ActivityRecord,
  DailyTrainingLoad,
  EventRecord,
  GoalRecord,
  MeasurementRecord,
  PlanDay,
  PowerCurvePoint,
  RiderProfile,
  TrainingPlan,
} from '@pedalcrew/coach-core';

export interface DailyLoopPrefs {
  user_id: string;
  brief_time_local: string;
  email_fallback_enabled: boolean;
  fallback_delay_min: number;
  weekly_email_enabled: boolean;
  weekly_digest_enabled: boolean;
  paused_until?: string | null;
  unanswered_nudges: number;
  last_brief_viewed_at?: string | null;
}

export interface ExternalConnectionRow {
  provider: string;
  status: string;
  external_athlete_id?: string | null;
  last_synced_at?: string | null;
  last_error?: string | null;
}

export interface PedalCrewStore {
  userId: string;
  userEmail: string | null;
  userDisplayName?: string | null;
  getProfile(): Promise<RiderProfile>;
  upsertProfile(patch: Partial<RiderProfile>): Promise<RiderProfile>;
  listActivities(limit?: number): Promise<ActivityRecord[]>;
  getActivityById(id: string): Promise<ActivityRecord | null>;
  insertActivity(activity: Omit<ActivityRecord, 'id'>, powerCurve?: Array<{ duration_s: number; watts: number }>): Promise<ActivityRecord>;
  listPowerCurve(): Promise<PowerCurvePoint[]>;
  listDailyLoad(): Promise<DailyTrainingLoad[]>;
  listMeasurements(limit?: number): Promise<MeasurementRecord[]>;
  insertMeasurement(m: Omit<MeasurementRecord, 'id' | 'recorded_at'>): Promise<MeasurementRecord>;
  listGoals(): Promise<GoalRecord[]>;
  upsertGoal(g: Partial<GoalRecord> & { title: string; measure: string }): Promise<GoalRecord>;
  listEvents(): Promise<EventRecord[]>;
  upsertEvent(ev: Partial<EventRecord> & { title: string; event_date: string }): Promise<EventRecord>;
  cancelEvent(eventId: string): Promise<EventRecord | null>;
  getTrainingPlan(weekStart: string): Promise<TrainingPlan | null>;
  saveTrainingPlan(plan: TrainingPlan): Promise<TrainingPlan>;
  getPrefs(): Promise<DailyLoopPrefs>;
  upsertPrefs(patch: Partial<DailyLoopPrefs>): Promise<DailyLoopPrefs>;
  stampBriefViewed(): Promise<void>;
  listConnections(): Promise<ExternalConnectionRow[]>;
  upsertConnection(provider: string, status: string): Promise<ExternalConnectionRow>;
  getIdempotent<T>(toolName: string, clientId?: string): Promise<T | null>;
  saveIdempotent(toolName: string, clientId: string | undefined, value: unknown): Promise<void>;
  uploadExportFile(path: string, bytes: Uint8Array, contentType: string, expiresInSeconds: number): Promise<string>;
  deleteAccount(): Promise<{ deleted: boolean; phone_note: string }>;
}

const DEFAULT_PROFILE = (userId: string, email: string | null, displayName: string | null = null): RiderProfile => ({
  user_id: userId,
  email,
  ...(displayName ? { display_name: displayName } : {}),
  timezone: 'America/Los_Angeles',
  unit_system: 'imperial',
  segment: 'enthusiast',
  philosophy: 'polarized',
  involvement: 'week_by_week',
  weekly_hours_target: 6,
  availability: {},
  gear: {},
  my_clubs: [],
  verified_email_aliases: [],
});

const DEFAULT_PREFS = (userId: string): DailyLoopPrefs => ({
  user_id: userId,
  brief_time_local: '07:00',
  email_fallback_enabled: true,
  fallback_delay_min: 120,
  weekly_email_enabled: true,
  weekly_digest_enabled: true,
  paused_until: null,
  unanswered_nudges: 0,
  last_brief_viewed_at: null,
});

export function createSupabaseStore(
  supabase: SupabaseClient,
  userId: string,
  userEmail: string | null,
  serviceClientFactory?: () => SupabaseClient,
  userDisplayName: string | null = null
): PedalCrewStore {
  return {
    userId,
    userEmail,
    userDisplayName,
    async getProfile() {
      const { data } = await supabase.from('rider_profiles').select('*').eq('user_id', userId).maybeSingle();
      if (!data) return DEFAULT_PROFILE(userId, userEmail, userDisplayName);
      const row = data as RiderProfile;
      if (!row.display_name && userDisplayName) {
        return { ...row, display_name: userDisplayName };
      }
      return row;
    },
    async upsertProfile(patch) {
      const existing = await this.getProfile();
      const merged = {
        ...existing,
        ...patch,
        user_id: userId,
        email: patch.email ?? existing.email ?? userEmail,
        display_name: patch.display_name ?? existing.display_name ?? userDisplayName ?? undefined,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await supabase
        .from('rider_profiles')
        .upsert(merged, { onConflict: 'user_id' })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as RiderProfile;
    },
    async listActivities(limit = 500) {
      const { data } = await supabase
        .from('activities')
        .select('*')
        .eq('user_id', userId)
        .order('local_date', { ascending: false })
        .limit(limit);
      return (data ?? []) as ActivityRecord[];
    },
    async getActivityById(id) {
      const { data } = await supabase
        .from('activities')
        .select('*')
        .eq('user_id', userId)
        .eq('id', id)
        .maybeSingle();
      return (data as ActivityRecord | null) ?? null;
    },
    async insertActivity(activity, powerCurve = []) {
      const { data, error } = await supabase
        .from('activities')
        .insert({ ...activity, user_id: userId })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      const saved = data as ActivityRecord;
      if (powerCurve.length > 0) {
        await supabase.from('activity_power_curve').upsert(
          powerCurve.map((p) => ({ activity_id: saved.id, user_id: userId, duration_s: p.duration_s, watts: p.watts })),
          { onConflict: 'activity_id,duration_s' }
        );
      }
      return saved;
    },
    async listPowerCurve() {
      const { data } = await supabase.from('activity_power_curve').select('*').eq('user_id', userId).limit(2000);
      return (data ?? []) as PowerCurvePoint[];
    },
    async listDailyLoad() {
      const { data } = await supabase
        .from('daily_training_load')
        .select('*')
        .eq('user_id', userId)
        .order('local_date', { ascending: false })
        .limit(365);
      return (data ?? []) as DailyTrainingLoad[];
    },
    async listMeasurements(limit = 500) {
      const { data } = await supabase
        .from('measurements')
        .select('*')
        .eq('user_id', userId)
        .order('local_date', { ascending: false })
        .limit(limit);
      return (data ?? []) as MeasurementRecord[];
    },
    async insertMeasurement(m) {
      const { data, error } = await supabase
        .from('measurements')
        .insert({ ...m, user_id: userId })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as MeasurementRecord;
    },
    async listGoals() {
      const { data } = await supabase
        .from('goals')
        .select('*')
        .eq('user_id', userId)
        .order('priority', { ascending: true });
      return (data ?? []) as GoalRecord[];
    },
    async upsertGoal(g) {
      const row = { ...g, user_id: userId, updated_at: new Date().toISOString() };
      const { data, error } = g.id
        ? await supabase.from('goals').update(row).eq('id', g.id).eq('user_id', userId).select('*').single()
        : await supabase.from('goals').insert(row).select('*').single();
      if (error) throw new Error(error.message);
      return data as GoalRecord;
    },
    async listEvents() {
      const { data } = await supabase
        .from('events')
        .select('*')
        .eq('user_id', userId)
        .order('event_date', { ascending: true });
      return (data ?? []) as EventRecord[];
    },
    async upsertEvent(ev) {
      const row = { ...ev, user_id: userId, updated_at: new Date().toISOString() };
      const { data, error } = ev.id
        ? await supabase.from('events').update(row).eq('id', ev.id).eq('user_id', userId).select('*').single()
        : await supabase.from('events').insert(row).select('*').single();
      if (error) throw new Error(error.message);
      return data as EventRecord;
    },
    async cancelEvent(eventId) {
      const { data } = await supabase
        .from('events')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('id', eventId)
        .eq('user_id', userId)
        .select('*')
        .maybeSingle();
      return (data as EventRecord | null) ?? null;
    },
    async getTrainingPlan(weekStart) {
      const { data: plan } = await supabase
        .from('training_plans')
        .select('*')
        .eq('user_id', userId)
        .eq('week_start', weekStart)
        .maybeSingle();
      if (!plan) return null;
      const { data: days } = await supabase
        .from('plan_days')
        .select('*')
        .eq('plan_id', plan.id)
        .order('local_date', { ascending: true });
      return { ...(plan as Omit<TrainingPlan, 'days'>), days: (days ?? []) as PlanDay[] };
    },
    async saveTrainingPlan(plan) {
      const { data: savedPlan, error } = await supabase
        .from('training_plans')
        .upsert(
          {
            user_id: userId,
            week_start: plan.week_start,
            philosophy: plan.philosophy,
            involvement: plan.involvement,
            target_hours: plan.target_hours,
            summary: plan.summary,
            locked_by_human_coach: plan.locked_by_human_coach,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,week_start' }
        )
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      await supabase.from('plan_days').delete().eq('plan_id', savedPlan.id);
      if (plan.days.length > 0) {
        await supabase.from('plan_days').insert(
          plan.days.map((d) => ({ ...d, plan_id: savedPlan.id, user_id: userId }))
        );
      }
      return { ...plan, id: savedPlan.id };
    },
    async getPrefs() {
      const { data } = await supabase.from('daily_loop_prefs').select('*').eq('user_id', userId).maybeSingle();
      return data ? (data as DailyLoopPrefs) : DEFAULT_PREFS(userId);
    },
    async upsertPrefs(patch) {
      const existing = await this.getPrefs();
      const merged = { ...existing, ...patch, user_id: userId, updated_at: new Date().toISOString() };
      const { data, error } = await supabase
        .from('daily_loop_prefs')
        .upsert(merged, { onConflict: 'user_id' })
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as DailyLoopPrefs;
    },
    async stampBriefViewed() {
      const existing = await this.getPrefs();
      await supabase.from('daily_loop_prefs').upsert(
        {
          ...existing,
          user_id: userId,
          last_brief_viewed_at: new Date().toISOString(),
          unanswered_nudges: 0,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
    },
    async listConnections() {
      const { data } = await supabase
        .from('external_connections')
        .select('provider, status, external_athlete_id, last_synced_at, last_error')
        .eq('user_id', userId);
      return (data ?? []) as ExternalConnectionRow[];
    },
    async upsertConnection(provider, status) {
      const { data, error } = await supabase
        .from('external_connections')
        .upsert({ user_id: userId, provider, status, updated_at: new Date().toISOString() }, { onConflict: 'user_id,provider' })
        .select('provider, status, external_athlete_id, last_synced_at, last_error')
        .single();
      if (error) throw new Error(error.message);
      return data as ExternalConnectionRow;
    },
    async getIdempotent<T>(toolName: string, clientId?: string) {
      if (!clientId) return null;
      const { data } = await supabase
        .from('mcp_write_idempotency')
        .select('response_json')
        .eq('user_id', userId)
        .eq('tool_name', toolName)
        .eq('client_id', clientId)
        .maybeSingle();
      return (data?.response_json as T | undefined) ?? null;
    },
    async saveIdempotent(toolName, clientId, value) {
      if (!clientId) return;
      await supabase.from('mcp_write_idempotency').upsert(
        { user_id: userId, tool_name: toolName, client_id: clientId, response_json: value },
        { onConflict: 'user_id,tool_name,client_id' }
      );
    },
    async uploadExportFile(path, bytes, contentType, expiresInSeconds) {
      const fullPath = `${userId}/${path}`;
      const { error: upErr } = await supabase.storage
        .from('pedalcrew-exports')
        .upload(fullPath, bytes, { contentType, upsert: true });
      if (upErr) throw new Error(`Storage upload failed: ${upErr.message}`);
      const { data, error: signErr } = await supabase.storage
        .from('pedalcrew-exports')
        .createSignedUrl(fullPath, expiresInSeconds);
      if (signErr || !data?.signedUrl) throw new Error(`Signed URL failed: ${signErr?.message ?? 'unknown'}`);
      return data.signedUrl;
    },
    async deleteAccount() {
      const svc = serviceClientFactory ? serviceClientFactory() : null;
      if (!svc) {
        throw new Error('Service role client is required to execute account deletion.');
      }
      const { executeAccountDeletion } = await import('../dataRights/deleteAccount');
      const res = await executeAccountDeletion(svc, userId);
      return { deleted: res.deleted, phone_note: res.phone_note };
    },
  };
}

/** In-memory store for deterministic unit & end-to-end MCP server tests. */
export function createMemoryStore(
  userId = '00000000-0000-4000-8000-000000000001',
  userEmail = 'rider@example.com',
  userDisplayName: string | null = null
): PedalCrewStore {
  let profile = DEFAULT_PROFILE(userId, userEmail, userDisplayName);
  let prefs = DEFAULT_PREFS(userId);
  const activities: ActivityRecord[] = [];
  const powerCurve: PowerCurvePoint[] = [];
  const measurements: MeasurementRecord[] = [];
  const goals: GoalRecord[] = [];
  const events: EventRecord[] = [];
  const plans = new Map<string, TrainingPlan>();
  const connections = new Map<string, ExternalConnectionRow>();
  const idempotency = new Map<string, unknown>();
  let seq = 1;
  const nextId = (p: string) => `${p}-${seq++}`;

  return {
    userId,
    userEmail,
    userDisplayName,
    async getProfile() { return { ...profile }; },
    async upsertProfile(patch) { profile = { ...profile, ...patch, user_id: userId }; return { ...profile }; },
    async listActivities() { return [...activities]; },
    async getActivityById(id) { return activities.find((a) => a.id === id) ?? null; },
    async insertActivity(act, pc = []) {
      const saved: ActivityRecord = { ...act, id: nextId('act'), user_id: userId };
      activities.unshift(saved);
      for (const p of pc) powerCurve.push({ activity_id: saved.id, user_id: userId, ...p });
      return saved;
    },
    async listPowerCurve() { return [...powerCurve]; },
    async listDailyLoad() { return []; },
    async listMeasurements() { return [...measurements]; },
    async insertMeasurement(m) {
      const saved: MeasurementRecord = { ...m, id: nextId('meas'), user_id: userId, recorded_at: new Date().toISOString() };
      measurements.unshift(saved);
      return saved;
    },
    async listGoals() { return [...goals]; },
    async upsertGoal(g) {
      if (g.id) {
        const idx = goals.findIndex((x) => x.id === g.id);
        if (idx >= 0) {
          goals[idx] = { ...goals[idx], ...g } as GoalRecord;
          return goals[idx];
        }
      }
      const saved: GoalRecord = {
        id: nextId('goal'),
        user_id: userId,
        title: g.title,
        measure: g.measure,
        measure_params: g.measure_params ?? {},
        baseline: g.baseline ?? null,
        target: g.target ?? null,
        deadline: g.deadline ?? null,
        priority: g.priority ?? 2,
        why: g.why ?? null,
        status: g.status ?? 'active',
      };
      goals.push(saved);
      return saved;
    },
    async listEvents() { return [...events]; },
    async upsertEvent(ev) {
      if (ev.id) {
        const idx = events.findIndex((x) => x.id === ev.id);
        if (idx >= 0) {
          events[idx] = { ...events[idx], ...ev } as EventRecord;
          return events[idx];
        }
      }
      const saved: EventRecord = {
        id: nextId('ev'),
        user_id: userId,
        title: ev.title,
        event_date: ev.event_date,
        start_time_local: ev.start_time_local ?? null,
        distance_m: ev.distance_m ?? null,
        elevation_gain_m: ev.elevation_gain_m ?? null,
        start_location: ev.start_location ?? null,
        source_url: ev.source_url ?? null,
        priority: ev.priority ?? 'B',
        status: ev.status ?? 'planned',
      };
      events.push(saved);
      return saved;
    },
    async cancelEvent(eventId) {
      const ev = events.find((e) => e.id === eventId);
      if (!ev) return null;
      ev.status = 'cancelled';
      return ev;
    },
    async getTrainingPlan(weekStart) { return plans.get(weekStart) ?? null; },
    async saveTrainingPlan(plan) { plans.set(plan.week_start, plan); return plan; },
    async getPrefs() { return { ...prefs }; },
    async upsertPrefs(patch) { prefs = { ...prefs, ...patch, user_id: userId }; return { ...prefs }; },
    async stampBriefViewed() { prefs.last_brief_viewed_at = new Date().toISOString(); prefs.unanswered_nudges = 0; },
    async listConnections() { return [...connections.values()]; },
    async upsertConnection(provider, status) {
      const row: ExternalConnectionRow = { provider, status, last_synced_at: null };
      connections.set(provider, row);
      return row;
    },
    async getIdempotent<T>(toolName: string, clientId?: string) {
      if (!clientId) return null;
      return (idempotency.get(`${toolName}:${clientId}`) as T | undefined) ?? null;
    },
    async saveIdempotent(toolName, clientId, value) {
      if (!clientId) return;
      idempotency.set(`${toolName}:${clientId}`, value);
    },
    async uploadExportFile(path) {
      return `https://heypedalcrew.com/signed-test/${path}?token=test`;
    },
    async deleteAccount() {
      activities.length = 0;
      measurements.length = 0;
      goals.length = 0;
      events.length = 0;
      plans.clear();
      return {
        deleted: true,
        phone_note:
          'Your cloud Pedal Crew and 30/15 account data is permanently deleted. Any workouts saved locally on your phone in the 30/15 Coach app remain on that device until you choose "Erase this phone" in the phone app settings.',
      };
    },
  };
}
