import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ActivityRecord,
  AuditActor,
  AuditEventRecord,
  DailyReadinessRecord,
  DailyTrainingLoad,
  EventRecord,
  GoalRecord,
  MeasurementRecord,
  ObservationRecord,
  ObservationTypeRecord,
  PlanDay,
  PowerCurvePoint,
  ProfileQuestionLogRecord,
  RiderProfile,
  TrainingPlan,
  AdherenceStatus,
  RideRouteData,
  WeatherSnapshot,
} from '@pedalcrew/coach-core';
import {
  DERIVED_METRICS_VERSION,
  recomputeActivityDerivedMetrics,
  recomputeDailyTrainingLoadSeries,
} from '@pedalcrew/coach-core';
import type { ExportBundleInput } from '../dataRights/exportZip';
import type {
  LocalClubRecord,
  RideOptionPickRecord,
  RiderClubMembershipRecord,
  SingleRideType,
} from './rideOptions';
import { ACTIVITY_FILES_BUCKET } from '../dataRights/deleteAccount';
import { revokeIntervalsConnection } from '../ingest/intervalsOAuth';
import type { RideAccountCapability, RideAccountServiceStatus, RideAccountStatusRecord } from './accountSetup';
import type { PreRideBrief } from '@pedalcrew/coach-core';
import { buildPreRideBriefEmail } from '../dailyLoop/preRideEmail';
import { sendGuardedEmail } from '../dailyLoop/resend';
import {
  buildObservationDedupeKey,
  DEFAULT_SOURCE_PRIORITIES,
  observationsOverlap,
  pickPrimaryObservationId,
  type CanonicalObservationInput,
} from '../ingest/adapters';

function observationToMeasurement(o: ObservationRecord): MeasurementRecord {
  return {
    id: o.id,
    user_id: o.user_id,
    local_date: o.local_date,
    recorded_at: o.start_at,
    type_code: o.type_code,
    value: o.value_num ?? null,
    unit: o.unit ?? null,
    text_value: o.value_text ?? null,
    source: o.source,
    source_record_id: o.source_record_id ?? null,
    raw_payload: o.raw_payload ?? null,
    ingested_at: o.ingested_at,
    metadata: o.metadata,
    actor: o.actor,
  };
}

export interface DailyLoopPrefs {
  user_id: string;
  brief_time_local: string;
  email_fallback_enabled: boolean;
  fallback_delay_min: number;
  weekly_email_enabled: boolean;
  weekly_digest_enabled: boolean;
  pre_ride_email_enabled?: boolean;
  morning_brief_routine_enabled?: boolean;
  evening_ride_check_routine_enabled?: boolean;
  weekend_preview_routine_enabled?: boolean;
  paused_until?: string | null;
  unanswered_nudges: number;
  last_brief_viewed_at?: string | null;
  last_ride_sync_at?: string | null;
  last_ride_sync_source?: string | null;
}

export interface ExternalConnectionRow {
  provider: string;
  status: string;
  external_athlete_id?: string | null;
  external_athlete_name?: string | null;
  connected_at?: string | null;
  last_synced_at?: string | null;
  last_error?: string | null;
}

export interface LocalRideResultRecord {
  id: string;
  user_id: string;
  city: string;
  location_source: 'device' | 'memory' | 'ip_guess' | 'rider';
  search_window: string;
  title: string;
  organizer: string;
  ride_date: string;
  start_time: string;
  start_location: string;
  distance_mi: number | null;
  elevation_ft: number | null;
  pace: string | null;
  level: string | null;
  registration_required: boolean | null;
  registration_url: string | null;
  source_url: string;
  notes: string | null;
  dedupe_key: string;
  raw_payload: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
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
  updateActivity(id: string, patch: Partial<ActivityRecord>, powerCurve?: Array<{ duration_s: number; watts: number }>): Promise<ActivityRecord>;
  saveActivityStream(input: {
    activity_id: string;
    file_format: 'fit' | 'gpx' | 'tcx';
    rawBytes?: Uint8Array;
    sample_count: number;
    streams: Record<string, unknown>;
  }): Promise<{ storage_path: string | null }>;
  recordRideSync(source: string): Promise<string>;
  revokeIntervalsOAuth(): Promise<{ revokedRemote: boolean }>;
  listPowerCurve(): Promise<PowerCurvePoint[]>;
  listDailyLoad(): Promise<DailyTrainingLoad[]>;
  getDailyReadiness(localDate: string): Promise<DailyReadinessRecord | null>;
  listDailyReadiness(limit?: number): Promise<DailyReadinessRecord[]>;
  upsertDailyReadiness(record: Omit<DailyReadinessRecord, 'id' | 'user_id'>): Promise<DailyReadinessRecord>;
  listObservations(opts?: { typeCode?: string; primaryOnly?: boolean; limit?: number }): Promise<ObservationRecord[]>;
  upsertObservations(items: CanonicalObservationInput[]): Promise<{ saved: ObservationRecord[]; deduped: number; primaryChanged: number }>;
  listObservationTypes(): Promise<ObservationTypeRecord[]>;
  getSourcePriorities(): Promise<Record<string, { source_order: string[]; overlap_window_minutes: number }>>;
  setUserSourcePriority(typeCode: string, sourceOrder: string[]): Promise<void>;
  recomputeDerivedMetrics(): Promise<{ activitiesUpdated: number; loadDaysUpdated: number; derivedVersion: string }>;
  listMeasurements(limit?: number): Promise<MeasurementRecord[]>;
  insertMeasurement(m: Omit<MeasurementRecord, 'id' | 'recorded_at'>): Promise<MeasurementRecord>;
  listGoals(): Promise<GoalRecord[]>;
  upsertGoal(g: Partial<GoalRecord> & { title: string; measure: string }): Promise<GoalRecord>;
  listEvents(): Promise<EventRecord[]>;
  upsertEvent(ev: Partial<EventRecord> & { title: string; event_date: string }): Promise<EventRecord>;
  cancelEvent(eventId: string): Promise<EventRecord | null>;
  saveLocalRideResults(rides: Array<Omit<LocalRideResultRecord, 'id' | 'user_id' | 'created_at' | 'updated_at'>>): Promise<LocalRideResultRecord[]>;
  listLocalRideResults(city?: string): Promise<LocalRideResultRecord[]>;
  listLocalClubs(areaKey: string): Promise<LocalClubRecord[]>;
  upsertLocalClubs(clubs: Array<Omit<LocalClubRecord, 'id'>>): Promise<LocalClubRecord[]>;
  listClubMemberships(): Promise<RiderClubMembershipRecord[]>;
  upsertClubMembership(input: {
    club_id?: string | null;
    club_name: string;
    club_url?: string | null;
    calendar_url?: string | null;
    ride_types?: SingleRideType[];
    source?: string;
    status?: 'active' | 'muted';
  }): Promise<RiderClubMembershipRecord>;
  listRideOptionPicks(opts?: { fromDate?: string; limit?: number }): Promise<RideOptionPickRecord[]>;
  listRideAccountStatuses(): Promise<RideAccountStatusRecord[]>;
  listProfileQuestionLog(): Promise<ProfileQuestionLogRecord[]>;
  upsertProfileQuestionLog(
    input: Omit<ProfileQuestionLogRecord, 'id' | 'user_id' | 'created_at' | 'updated_at'>
  ): Promise<ProfileQuestionLogRecord>;
  sendPreRideBriefEmailNow(brief: PreRideBrief): Promise<{ sent: boolean; alreadySent?: boolean; to: string | null; skippedReason?: string }>;
  upsertRideAccountStatus(input: {
    service: string;
    service_label: string;
    service_url?: string | null;
    capabilities?: RideAccountCapability[];
    status: RideAccountServiceStatus;
    linked_to?: string[];
    checked_at?: string | null;
  }): Promise<RideAccountStatusRecord>;
  saveRideOptionPick(input: Omit<RideOptionPickRecord, 'id' | 'user_id' | 'picked_at'>): Promise<RideOptionPickRecord>;
  updateRideOptionPickDetails(
    pickId: string,
    patch: {
      title?: string;
      start_time_local?: string | null;
      start_location?: string | null;
      distance_mi?: number | null;
      elevation_ft?: number | null;
      route_url?: string | null;
      route_data?: RideRouteData | null;
      day_before_brief_sent_at?: string | null;
      morning_weather_snapshot?: WeatherSnapshot | null;
      morning_update_sent_at?: string | null;
    }
  ): Promise<RideOptionPickRecord | null>;
  updateRideOptionPickAdherence(
    pickId: string,
    patch: {
      adherence_status: AdherenceStatus;
      adherence_summary: string;
      adherence_detail: Record<string, unknown>;
      matched_activity_id: string;
    }
  ): Promise<void>;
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
  recordAuditEvent(event: {
    event_type: string;
    source?: string;
    actor?: AuditActor;
    client_name?: string | null;
    tool_name?: string | null;
    entity_type?: string | null;
    entity_id?: string | null;
    detail?: Record<string, unknown>;
  }): Promise<void>;
  listAuditEvents(limit?: number): Promise<AuditEventRecord[]>;
  ensureLoginEventLogged(clientName?: string | null): Promise<{ firstConnect: boolean }>;
  exportAllUserData(): Promise<ExportBundleInput>;
  deleteAccount(): Promise<{ deleted: boolean; storage_objects_deleted?: number; phone_note: string }>;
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
  age_range: null,
  sex: null,
  availability: {},
  gear: {},
  ride_type: null,
  ride_type_source: null,
  ride_type_inferred_from: {},
  ride_mix_prefs: {},
  my_clubs: [],
  verified_email_aliases: [],
  setup_version: null,
  whats_new_seen_version: null,
  field_provenance: {},
});

const DEFAULT_PREFS = (userId: string): DailyLoopPrefs => ({
  user_id: userId,
  brief_time_local: '07:00',
  email_fallback_enabled: true,
  fallback_delay_min: 120,
  weekly_email_enabled: true,
  weekly_digest_enabled: true,
  pre_ride_email_enabled: true,
  morning_brief_routine_enabled: true,
  evening_ride_check_routine_enabled: true,
  weekend_preview_routine_enabled: true,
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
    async updateActivity(id, patch, powerCurve = []) {
      const { id: _ignoreId, user_id: _ignoreUid, ...safePatch } = patch as Record<string, unknown>;
      void _ignoreId;
      void _ignoreUid;
      const { data, error } = await supabase
        .from('activities')
        .update({ ...safePatch, updated_at: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('id', id)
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
    async saveActivityStream(input) {
      let storagePath: string | null = null;
      if (input.rawBytes && input.rawBytes.length > 0) {
        const path = `${userId}/${input.activity_id}.${input.file_format}`;
        const contentType =
          input.file_format === 'fit'
            ? 'application/octet-stream'
            : input.file_format === 'gpx'
              ? 'application/gpx+xml'
              : 'application/vnd.garmin.tcx+xml';
        const client = serviceClientFactory ? serviceClientFactory() : supabase;
        const { error: upErr } = await client.storage.from(ACTIVITY_FILES_BUCKET).upload(path, input.rawBytes, {
          contentType,
          upsert: true,
        });
        if (!upErr) storagePath = path;
      }
      await supabase.from('activity_streams').upsert(
        {
          activity_id: input.activity_id,
          user_id: userId,
          file_format: input.file_format,
          storage_path: storagePath,
          file_size_bytes: input.rawBytes ? input.rawBytes.length : null,
          sample_count: input.sample_count,
          streams: input.streams,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'activity_id' }
      );
      return { storage_path: storagePath };
    },
    async recordRideSync(source) {
      const now = new Date().toISOString();
      await supabase.from('daily_loop_prefs').upsert(
        { user_id: userId, last_ride_sync_at: now, last_ride_sync_source: source, updated_at: now },
        { onConflict: 'user_id' }
      );
      return now;
    },
    async revokeIntervalsOAuth() {
      const client = serviceClientFactory ? serviceClientFactory() : supabase;
      return revokeIntervalsConnection(client, userId);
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
    async getDailyReadiness(localDate) {
      const { data } = await supabase
        .from('daily_readiness')
        .select('*')
        .eq('user_id', userId)
        .eq('local_date', localDate)
        .maybeSingle();
      return (data as DailyReadinessRecord | null) ?? null;
    },
    async listDailyReadiness(limit = 60) {
      const { data } = await supabase
        .from('daily_readiness')
        .select('*')
        .eq('user_id', userId)
        .order('local_date', { ascending: false })
        .limit(limit);
      return (data ?? []) as DailyReadinessRecord[];
    },
    async upsertDailyReadiness(record) {
      const nowIso = new Date().toISOString();
      const { data, error } = await supabase
        .from('daily_readiness')
        .upsert(
          {
            user_id: userId,
            local_date: record.local_date,
            status: record.status,
            score: record.score ?? null,
            confidence: record.confidence,
            baseline_days: record.baseline_days,
            headline: record.headline,
            reasons: record.reasons,
            signals: record.signals,
            recommended_action: record.recommended_action,
            adjustment_applied: record.adjustment_applied,
            rider_kept_original: record.rider_kept_original,
            derived_version: record.derived_version,
            derived_at: record.derived_at ?? nowIso,
            updated_at: nowIso,
          },
          { onConflict: 'user_id,local_date' }
        )
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return { ...(data as DailyReadinessRecord), primary_source: record.primary_source };
    },
    async listObservationTypes() {
      const { data } = await supabase.from('observation_types').select('*').order('code', { ascending: true });
      return (data ?? []) as ObservationTypeRecord[];
    },
    async getSourcePriorities() {
      const merged: Record<string, { source_order: string[]; overlap_window_minutes: number }> = { ...DEFAULT_SOURCE_PRIORITIES };
      const [{ data: globalRows }, { data: userRows }] = await Promise.all([
        supabase.from('source_priorities').select('*'),
        supabase.from('user_source_priorities').select('*').eq('user_id', userId),
      ]);
      for (const r of (globalRows ?? []) as Array<{ type_code: string; source_order: string[]; overlap_window_minutes: number }>) {
        merged[r.type_code] = { source_order: r.source_order, overlap_window_minutes: r.overlap_window_minutes ?? 720 };
      }
      for (const r of (userRows ?? []) as Array<{ type_code: string; source_order: string[] }>) {
        merged[r.type_code] = {
          source_order: r.source_order,
          overlap_window_minutes: merged[r.type_code]?.overlap_window_minutes ?? 720,
        };
      }
      return merged;
    },
    async setUserSourcePriority(typeCode, sourceOrder) {
      const { error } = await supabase
        .from('user_source_priorities')
        .upsert(
          { user_id: userId, type_code: typeCode, source_order: sourceOrder, updated_at: new Date().toISOString() },
          { onConflict: 'user_id,type_code' }
        );
      if (error) throw new Error(error.message);
    },
    async listObservations(opts) {
      const limit = opts?.limit ?? 500;
      let q = supabase
        .from('observations')
        .select('*')
        .eq('user_id', userId)
        .order('start_at', { ascending: false })
        .limit(limit);
      if (opts?.typeCode) q = q.eq('type_code', opts.typeCode);
      if (opts?.primaryOnly) q = q.eq('is_primary', true);
      const { data } = await q;
      return (data ?? []) as ObservationRecord[];
    },
    async upsertObservations(items) {
      if (items.length === 0) return { saved: [], deduped: 0, primaryChanged: 0 };
      const priorities = await this.getSourcePriorities();
      const nowIso = new Date().toISOString();

      // 1. Pre-fetch existing rows for all dedupe_keys in a single query
      const uniqueDedupeKeys = Array.from(new Set(items.map((i) => i.dedupe_key)));
      const { data: existingRows } = await supabase
        .from('observations')
        .select('id, dedupe_key, device, raw_payload, raw_file_path')
        .eq('user_id', userId)
        .in('dedupe_key', uniqueDedupeKeys);
      const existingByKey = new Map<string, { id: string; dedupe_key: string; device?: string | null; raw_payload?: Record<string, unknown> | null; raw_file_path?: string | null }>();
      for (const r of (existingRows ?? []) as Array<{ id: string; dedupe_key: string; device?: string | null; raw_payload?: Record<string, unknown> | null; raw_file_path?: string | null }>) {
        existingByKey.set(r.dedupe_key, r);
      }

      // Deduplicate within the incoming batch itself (last write wins)
      const byDedupeKey = new Map<string, typeof items[number]>();
      let deduped = 0;
      for (const item of items) {
        if (existingByKey.has(item.dedupe_key) || byDedupeKey.has(item.dedupe_key)) deduped++;
        byDedupeKey.set(item.dedupe_key, item);
      }

      // 2. Single batch upsert for all items
      const upsertPayloads = Array.from(byDedupeKey.values()).map((item) => {
        const existing = existingByKey.get(item.dedupe_key);
        return {
          user_id: userId,
          type_code: item.type_code,
          start_at: item.start_at,
          end_at: item.end_at ?? null,
          local_date: item.local_date,
          value_num: item.value_num ?? null,
          value_json: item.value_json ?? null,
          value_text: item.value_text ?? null,
          value_bool: item.value_bool ?? null,
          unit: item.unit ?? null,
          original_value: item.original_value ?? null,
          original_unit: item.original_unit ?? null,
          source: item.source,
          source_record_id: item.source_record_id ?? null,
          device: item.device ?? existing?.device ?? null,
          confidence: item.confidence,
          is_primary: true,
          dedupe_key: item.dedupe_key,
          raw_payload: item.raw_payload ?? existing?.raw_payload ?? null,
          raw_file_path: item.raw_file_path ?? existing?.raw_file_path ?? null,
          metadata: item.metadata ?? {},
          actor: item.actor ?? 'rider',
          ingested_at: nowIso,
          updated_at: nowIso,
          schema_version: item.schema_version ?? 1,
        };
      });

      const { data: upsertedRows, error: upsertErr } = await supabase
        .from('observations')
        .upsert(upsertPayloads, { onConflict: 'user_id,dedupe_key' })
        .select('*');
      if (upsertErr) throw new Error(upsertErr.message);
      const saved = (upsertedRows ?? []) as ObservationRecord[];

      // 3. Single batch peer lookup across affected (type_code, local_date) pairs
      const typeCodes = Array.from(new Set(saved.map((r) => r.type_code)));
      const localDates = Array.from(new Set(saved.map((r) => r.local_date)));
      const { data: candidatePeers } = await supabase
        .from('observations')
        .select('*')
        .eq('user_id', userId)
        .in('type_code', typeCodes)
        .in('local_date', localDates);
      const peersByBucket = new Map<string, ObservationRecord[]>();
      for (const p of (candidatePeers ?? []) as ObservationRecord[]) {
        const key = `${p.type_code}|${p.local_date}`;
        const arr = peersByBucket.get(key) ?? [];
        arr.push(p);
        peersByBucket.set(key, arr);
      }

      // 4. Resolve is_primary in memory and batch-update only changed rows (at most 2 queries)
      const toTrueIds = new Set<string>();
      const toFalseIds = new Set<string>();
      const savedById = new Map(saved.map((r) => [r.id, r]));
      const seenBuckets = new Set<string>();

      for (const row of saved) {
        const bucketKey = `${row.type_code}|${row.local_date}`;
        if (seenBuckets.has(bucketKey)) continue;
        seenBuckets.add(bucketKey);
        const prio = priorities[row.type_code] ?? { source_order: [], overlap_window_minutes: 720 };
        const bucketPeers = peersByBucket.get(bucketKey) ?? [];
        if (bucketPeers.length <= 1) continue;
        const overlapping = bucketPeers.filter((p) =>
          observationsOverlap(p, row, prio.overlap_window_minutes)
        );
        if (overlapping.length <= 1) continue;
        const winnerId = pickPrimaryObservationId(overlapping, prio.source_order);
        for (const peer of overlapping) {
          const shouldBePrimary = peer.id === winnerId;
          if (peer.is_primary !== shouldBePrimary) {
            if (shouldBePrimary) {
              toTrueIds.add(peer.id);
              toFalseIds.delete(peer.id);
            } else {
              toFalseIds.add(peer.id);
              toTrueIds.delete(peer.id);
            }
            const s = savedById.get(peer.id);
            if (s) savedById.set(peer.id, { ...s, is_primary: shouldBePrimary });
          }
        }
      }

      const updatePromises: PromiseLike<unknown>[] = [];
      if (toTrueIds.size > 0) {
        updatePromises.push(
          supabase
            .from('observations')
            .update({ is_primary: true, updated_at: nowIso })
            .in('id', Array.from(toTrueIds))
        );
      }
      if (toFalseIds.size > 0) {
        updatePromises.push(
          supabase
            .from('observations')
            .update({ is_primary: false, updated_at: nowIso })
            .in('id', Array.from(toFalseIds))
        );
      }
      if (updatePromises.length > 0) await Promise.all(updatePromises);

      const primaryChanged = toTrueIds.size + toFalseIds.size;
      return { saved: saved.map((r) => savedById.get(r.id) ?? r), deduped, primaryChanged };
    },
    async recomputeDerivedMetrics() {
      const [prof, acts] = await Promise.all([this.getProfile(), this.listActivities(2000)]);
      const nowIso = new Date().toISOString();
      const thresholds = {
        ftp_w: prof.ftp_w ?? null,
        lthr_bpm: prof.lthr_bpm ?? null,
        max_hr_bpm: prof.max_hr_bpm ?? null,
        resting_hr_bpm: prof.resting_hr_bpm ?? null,
      };
      // Process activity updates in bounded concurrent batches of 10
      const updatedActs: ActivityRecord[] = [];
      const CONCURRENCY = 10;
      for (let i = 0; i < acts.length; i += CONCURRENCY) {
        const chunk = acts.slice(i, i + CONCURRENCY);
        const results = await Promise.all(
          chunk.map((act) => {
            const { patch, power_curve } = recomputeActivityDerivedMetrics(act, thresholds, undefined, nowIso);
            return this.updateActivity(act.id, patch, power_curve);
          })
        );
        updatedActs.push(...results);
      }
      const loadRows = recomputeDailyTrainingLoadSeries(userId, updatedActs, nowIso);
      if (loadRows.length > 0) {
        await supabase.from('daily_training_load').upsert(loadRows, { onConflict: 'user_id,local_date' });
      }
      if (prof.ftp_w != null) {
        await this.upsertProfile({ ftp_derived_version: DERIVED_METRICS_VERSION, ftp_derived_at: nowIso });
      }
      return { activitiesUpdated: updatedActs.length, loadDaysUpdated: loadRows.length, derivedVersion: DERIVED_METRICS_VERSION };
    },
    async listMeasurements(limit = 500) {
      const obs = await this.listObservations({ primaryOnly: true, limit });
      return obs.map(observationToMeasurement);
    },
    async insertMeasurement(m) {
      const startAt = new Date().toISOString();
      const { saved } = await this.upsertObservations([
        {
          type_code: m.type_code,
          start_at: startAt,
          end_at: null,
          local_date: m.local_date,
          value_num: m.value ?? null,
          value_text: m.text_value ?? null,
          unit: m.unit ?? null,
          original_value: m.value ?? null,
          original_unit: m.unit ?? null,
          source: m.source,
          source_record_id: m.source_record_id ?? null,
          confidence: m.source === 'manual' ? 0.5 : 0.85,
          dedupe_key: buildObservationDedupeKey({
            source: m.source,
            type_code: m.type_code,
            source_record_id: m.source_record_id ?? null,
            start_at: startAt,
            local_date: m.local_date,
          }),
          raw_payload: m.raw_payload ?? null,
          metadata: m.metadata ?? {},
          actor: m.actor ?? 'rider',
          schema_version: 1,
        },
      ]);
      return observationToMeasurement(saved[0]);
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
      const { error: delErr } = await supabase.from('plan_days').delete().eq('plan_id', savedPlan.id);
      if (delErr) throw new Error(delErr.message);
      if (plan.days.length > 0) {
        const { error: insErr } = await supabase.from('plan_days').insert(
          plan.days.map((d) => ({
            plan_id: savedPlan.id,
            user_id: userId,
            local_date: d.local_date,
            workout_title: d.workout_title,
            workout_type: d.workout_type,
            target_duration_min: d.target_duration_min,
            fuel_day_type: d.fuel_day_type,
            linked_event_id: d.linked_event_id ?? null,
            notes: d.notes ?? null,
            prescription: d.prescription ?? null,
            start_time_local: d.start_time_local ?? null,
            start_location: d.start_location ?? null,
            route_url: d.route_url ?? null,
            route_data: d.route_data ?? null,
            day_before_brief_sent_at: d.day_before_brief_sent_at ?? null,
            morning_weather_snapshot: d.morning_weather_snapshot ?? null,
            morning_update_sent_at: d.morning_update_sent_at ?? null,
            readiness_adjustment: d.readiness_adjustment ?? null,
          }))
        );
        if (insErr) throw new Error(insErr.message);
      }
      return { ...plan, id: savedPlan.id };
    },
    async saveLocalRideResults(rides) {
      if (rides.length === 0) return [];
      const now = new Date().toISOString();
      const rows = rides.map((r) => ({
        user_id: userId,
        city: r.city,
        location_source: r.location_source,
        search_window: r.search_window,
        title: r.title,
        organizer: r.organizer,
        ride_date: r.ride_date,
        start_time: r.start_time,
        start_location: r.start_location,
        distance_mi: r.distance_mi,
        elevation_ft: r.elevation_ft,
        pace: r.pace,
        level: r.level,
        registration_required: r.registration_required,
        registration_url: r.registration_url,
        source_url: r.source_url,
        notes: r.notes,
        dedupe_key: r.dedupe_key,
        raw_payload: r.raw_payload,
        updated_at: now,
      }));
      const { data, error } = await supabase
        .from('local_ride_results')
        .upsert(rows, { onConflict: 'user_id,dedupe_key' })
        .select('*');
      if (error) throw new Error(error.message);
      return (data ?? []) as LocalRideResultRecord[];
    },
    async listLocalRideResults(city) {
      let query = supabase
        .from('local_ride_results')
        .select('*')
        .eq('user_id', userId)
        .order('ride_date', { ascending: true })
        .limit(100);
      if (city) query = query.eq('city', city);
      const { data } = await query;
      return (data ?? []) as LocalRideResultRecord[];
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
        .select('provider, status, external_athlete_id, external_athlete_name, connected_at, last_synced_at, last_error')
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
    async recordAuditEvent(event) {
      const { error } = await supabase.from('audit_events').insert({
        user_id: userId,
        event_type: event.event_type,
        source: event.source ?? 'mcp',
        actor: event.actor ?? 'rider',
        client_name: event.client_name ?? null,
        tool_name: event.tool_name ?? null,
        entity_type: event.entity_type ?? null,
        entity_id: event.entity_id ?? null,
        detail: event.detail ?? {},
      });
      if (error) {
        console.error('[pedal-crew] audit_events insert failed:', error.message);
      }
    },
    async listAuditEvents(limit = 500) {
      const { data } = await supabase
        .from('audit_events')
        .select('*')
        .eq('user_id', userId)
        .order('at', { ascending: false })
        .limit(limit);
      return (data ?? []) as AuditEventRecord[];
    },
    async ensureLoginEventLogged(clientName = null) {
      const { data: existingFirst } = await supabase
        .from('audit_events')
        .select('id')
        .eq('user_id', userId)
        .eq('event_type', 'first_connect')
        .limit(1);
      if (!existingFirst || existingFirst.length === 0) {
        await this.recordAuditEvent({
          event_type: 'first_connect',
          source: 'oauth',
          actor: 'rider',
          client_name: clientName,
          detail: { email_present: Boolean(userEmail), display_name_present: Boolean(userDisplayName) },
        });
        return { firstConnect: true };
      }
      // Record a sign_in at most once every 30 minutes per user to avoid spamming per-tool-call
      const cutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const { data: recentSignIn } = await supabase
        .from('audit_events')
        .select('id')
        .eq('user_id', userId)
        .in('event_type', ['first_connect', 'sign_in'])
        .gte('at', cutoff)
        .limit(1);
      if (!recentSignIn || recentSignIn.length === 0) {
        await this.recordAuditEvent({
          event_type: 'sign_in',
          source: 'oauth',
          actor: 'rider',
          client_name: clientName,
        });
      }
      return { firstConnect: false };
    },
    async listLocalClubs(areaKey) {
      const db = serviceClientFactory ? serviceClientFactory() : supabase;
      const { data } = await db
        .from('local_clubs')
        .select('*')
        .eq('area_key', areaKey)
        .order('last_verified_at', { ascending: false })
        .limit(50);
      return (data ?? []) as LocalClubRecord[];
    },
    async upsertLocalClubs(clubs) {
      if (clubs.length === 0) return [];
      const db = serviceClientFactory ? serviceClientFactory() : supabase;
      const now = new Date().toISOString();
      const rows = clubs.map((c) => ({
        area_key: c.area_key,
        city: c.city,
        lat: c.lat ?? null,
        lon: c.lon ?? null,
        name: c.name,
        url: c.url,
        calendar_url: c.calendar_url ?? null,
        ride_types: c.ride_types,
        organizer_kind: c.organizer_kind,
        source: c.source,
        added_by_kind: c.added_by_kind,
        last_verified_at: c.last_verified_at || now,
        notes: c.notes ?? null,
        dedupe_key: c.dedupe_key,
        updated_at: now,
      }));
      const { data, error } = await db
        .from('local_clubs')
        .upsert(rows, { onConflict: 'dedupe_key' })
        .select();
      if (error) {
        console.error('[pedal-crew] local_clubs upsert failed:', error.message);
        return [];
      }
      return (data ?? []) as LocalClubRecord[];
    },
    async listClubMemberships() {
      const { data } = await supabase
        .from('rider_club_memberships')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50);
      return (data ?? []) as RiderClubMembershipRecord[];
    },
    async upsertClubMembership(input) {
      const now = new Date().toISOString();
      const cleanName = input.club_name.trim();
      const existing = await this.listClubMemberships();
      const found = existing.find((m) => m.club_name.toLowerCase() === cleanName.toLowerCase());
      if (found) {
        const { data, error } = await supabase
          .from('rider_club_memberships')
          .update({
            club_id: input.club_id ?? found.club_id ?? null,
            club_url: input.club_url ?? found.club_url ?? null,
            calendar_url: input.calendar_url ?? found.calendar_url ?? null,
            ride_types: input.ride_types && input.ride_types.length > 0 ? input.ride_types : found.ride_types,
            source: input.source ?? found.source,
            status: input.status ?? 'active',
            updated_at: now,
          })
          .eq('id', found.id)
          .eq('user_id', userId)
          .select()
          .single();
        if (error) throw new Error(`rider_club_memberships update failed: ${error.message}`);
        return data as RiderClubMembershipRecord;
      }
      const { data, error } = await supabase
        .from('rider_club_memberships')
        .insert({
          user_id: userId,
          club_id: input.club_id ?? null,
          club_name: cleanName,
          club_url: input.club_url ?? null,
          calendar_url: input.calendar_url ?? null,
          ride_types: input.ride_types ?? [],
          source: input.source ?? 'rider',
          status: input.status ?? 'active',
          updated_at: now,
        })
        .select()
        .single();
      if (error) throw new Error(`rider_club_memberships insert failed: ${error.message}`);
      return data as RiderClubMembershipRecord;
    },
    async sendPreRideBriefEmailNow(brief) {
      const prof = await this.getProfile();
      const to = prof.email || userEmail;
      if (!to) return { sent: false, to: null, skippedReason: 'no_email_on_account' };
      const bucket10m = Math.floor(Date.now() / 600_000);
      const idempotencyKey = `pre-ride-ondemand/${userId}/${brief.date}/${bucket10m}`;
      const email = buildPreRideBriefEmail(brief);
      const client = supabase;
      const res = await sendGuardedEmail({
        supabase: client,
        userId,
        to,
        subject: email.subject,
        text: email.text,
        html: email.html,
        kind: 'event_brief',
        idempotencyKey,
      });
      return {
        sent: res.sent,
        alreadySent: res.skippedReason === 'already_sent',
        to,
        skippedReason: res.skippedReason,
      };
    },
    async listRideAccountStatuses() {
      const { data } = await supabase
        .from('ride_account_statuses')
        .select('*')
        .eq('user_id', userId)
        .order('service', { ascending: true });
      return (data ?? []) as RideAccountStatusRecord[];
    },
    async upsertRideAccountStatus(input) {
      const now = new Date().toISOString();
      const { data, error } = await supabase
        .from('ride_account_statuses')
        .upsert(
          {
            user_id: userId,
            service: input.service.trim().toLowerCase(),
            service_label: input.service_label.trim(),
            service_url: input.service_url ?? null,
            capabilities: input.capabilities ?? [],
            status: input.status,
            linked_to: input.linked_to ?? [],
            checked_at: input.checked_at ?? now,
            updated_at: now,
          },
          { onConflict: 'user_id,service' }
        )
        .select('*')
        .single();
      if (error) throw new Error(`ride_account_statuses upsert failed: ${error.message}`);
      return data as RideAccountStatusRecord;
    },
    async listRideOptionPicks(opts) {
      let q = supabase
        .from('ride_option_picks')
        .select('*')
        .eq('user_id', userId)
        .order('plan_date', { ascending: false })
        .limit(opts?.limit ?? 100);
      if (opts?.fromDate) q = q.gte('plan_date', opts.fromDate);
      const { data } = await q;
      return (data ?? []) as RideOptionPickRecord[];
    },
    async saveRideOptionPick(input) {
      const { data, error } = await supabase
        .from('ride_option_picks')
        .insert({
          user_id: userId,
          plan_date: input.plan_date,
          option_kind: input.option_kind,
          ride_type: input.ride_type ?? null,
          title: input.title,
          organizer: input.organizer ?? null,
          source_url: input.source_url ?? null,
          registration_url: input.registration_url ?? null,
          distance_mi: input.distance_mi ?? null,
          elevation_ft: input.elevation_ft ?? null,
          workout_intent: input.workout_intent ?? null,
          why_it_fits: input.why_it_fits ?? null,
          plan_bundle_label: input.plan_bundle_label ?? null,
          event_id: input.event_id ?? null,
          prescription: input.prescription ?? null,
          start_time_local: input.start_time_local ?? null,
          start_location: input.start_location ?? null,
          route_url: input.route_url ?? null,
          route_data: input.route_data ?? null,
        })
        .select()
        .single();
      if (error) throw new Error(`ride_option_picks insert failed: ${error.message}`);
      return data as RideOptionPickRecord;
    },
    async updateRideOptionPickDetails(pickId, patch) {
      const { data, error } = await supabase
        .from('ride_option_picks')
        .update(patch)
        .eq('id', pickId)
        .eq('user_id', userId)
        .select('*')
        .maybeSingle();
      if (error) throw new Error(`ride_option_picks details update failed: ${error.message}`);
      return (data as RideOptionPickRecord | null) ?? null;
    },
    async updateRideOptionPickAdherence(pickId, patch) {
      const { error } = await supabase
        .from('ride_option_picks')
        .update({
          adherence_status: patch.adherence_status,
          adherence_summary: patch.adherence_summary,
          adherence_detail: patch.adherence_detail,
          matched_activity_id: patch.matched_activity_id,
        })
        .eq('id', pickId)
        .eq('user_id', userId);
      if (error) {
        console.error('[pedal-crew] ride_option_picks adherence update failed:', error.message);
      }
    },
    async listProfileQuestionLog() {
      const { data } = await supabase
        .from('profile_question_log')
        .select('*')
        .eq('user_id', userId)
        .order('last_shown_at', { ascending: false });
      return (data ?? []) as ProfileQuestionLogRecord[];
    },
    async upsertProfileQuestionLog(input) {
      const { data, error } = await supabase
        .from('profile_question_log')
        .upsert(
          {
            ...input,
            user_id: userId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,field_id' }
        )
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as ProfileQuestionLogRecord;
    },
    async exportAllUserData() {
      // Use service client (strictly scoped to userId) when available so 30/15 tables
      // with restricted rider SELECT policies (app_events, app_feedback) are included.
      const db = serviceClientFactory ? serviceClientFactory() : supabase;
      const fetchTable = async (table: string, col = 'user_id') => {
        const { data, error } = await db.from(table).select('*').eq(col, userId).limit(10000);
        if (error) {
          console.error(`[pedal-crew] export read failed for ${table}:`, error.message);
          return [] as Record<string, unknown>[];
        }
        return (data ?? []) as Record<string, unknown>[];
      };
      const [
        rider_profiles,
        activities,
        activity_power_curve,
        activity_laps,
        activity_streams,
        daily_training_load,
        daily_readiness,
        observations,
        user_source_priorities,
        observation_types,
        goals,
        events,
        training_plans,
        plan_days,
        external_connections,
        local_ride_results,
        rider_club_memberships,
        ride_option_picks,
        profile_question_log,
        daily_loop_prefs,
        daily_loop_sends,
        mcp_write_idempotency,
        audit_events,
        thirty_fifteen_profiles,
        thirty_fifteen_devices,
        thirty_fifteen_app_events,
        thirty_fifteen_workout_sessions,
        thirty_fifteen_app_feedback,
        thirty_fifteen_connections,
        thirty_fifteen_imported_activities,
      ] = await Promise.all([
        fetchTable('rider_profiles'),
        fetchTable('activities'),
        fetchTable('activity_power_curve'),
        fetchTable('activity_laps'),
        fetchTable('activity_streams'),
        fetchTable('daily_training_load'),
        fetchTable('daily_readiness'),
        fetchTable('observations'),
        fetchTable('user_source_priorities'),
        supabase.from('observation_types').select('*').then((r) => (r.data ?? []) as Record<string, unknown>[]),
        fetchTable('goals'),
        fetchTable('events'),
        fetchTable('training_plans'),
        fetchTable('plan_days'),
        fetchTable('external_connections'),
        fetchTable('local_ride_results'),
        fetchTable('rider_club_memberships'),
        fetchTable('ride_option_picks'),
        fetchTable('profile_question_log'),
        fetchTable('daily_loop_prefs'),
        fetchTable('daily_loop_sends'),
        fetchTable('mcp_write_idempotency'),
        fetchTable('audit_events'),
        fetchTable('profiles', 'id'),
        fetchTable('devices'),
        fetchTable('app_events'),
        fetchTable('workout_sessions'),
        fetchTable('app_feedback'),
        fetchTable('connections'),
        fetchTable('imported_activities'),
      ]);
      return {
        exported_at: new Date().toISOString(),
        user_id: userId,
        rider_profiles,
        activities,
        activity_power_curve,
        activity_laps,
        activity_streams,
        daily_training_load,
        daily_readiness,
        observations,
        user_source_priorities,
        observation_types,
        goals,
        events,
        training_plans,
        plan_days,
        external_connections,
        local_ride_results,
        rider_club_memberships,
        ride_option_picks,
        profile_question_log,
        daily_loop_prefs,
        daily_loop_sends,
        mcp_write_idempotency,
        audit_events,
        thirty_fifteen_profiles,
        thirty_fifteen_devices,
        thirty_fifteen_app_events,
        thirty_fifteen_workout_sessions,
        thirty_fifteen_app_feedback,
        thirty_fifteen_connections,
        thirty_fifteen_imported_activities,
      };
    },
    async deleteAccount() {
      const svc = serviceClientFactory ? serviceClientFactory() : null;
      if (!svc) {
        throw new Error('Service role client is required to execute account deletion.');
      }
      const { executeAccountDeletion } = await import('../dataRights/deleteAccount');
      const res = await executeAccountDeletion(svc, userId);
      return {
        deleted: res.deleted,
        storage_objects_deleted: res.storage_objects_deleted,
        phone_note: res.phone_note,
      };
    },
  };
}

/** In-memory store for deterministic unit & end-to-end MCP server tests. */
export function createMemoryStore(
  userId = '00000000-0000-4000-8000-000000000001',
  userEmail = 'rider@example.com',
  userDisplayName: string | null = null,
  seed?: { profile?: Partial<RiderProfile>; localClubs?: LocalClubRecord[] }
): PedalCrewStore {
  let profile: RiderProfile = { ...DEFAULT_PROFILE(userId, userEmail, userDisplayName), ...(seed?.profile ?? {}), user_id: userId };
  let prefs = DEFAULT_PREFS(userId);
  const activities: ActivityRecord[] = [];
  const powerCurve: PowerCurvePoint[] = [];
  const observations: ObservationRecord[] = [];
  const userPriorities = new Map<string, string[]>();
  const dailyLoad: DailyTrainingLoad[] = [];
  const dailyReadiness = new Map<string, DailyReadinessRecord>();
  const goals: GoalRecord[] = [];
  const events: EventRecord[] = [];
  const localRideResults: LocalRideResultRecord[] = [];
  const localClubs: LocalClubRecord[] = seed?.localClubs ?? [];
  const clubMemberships: RiderClubMembershipRecord[] = [];
  const rideOptionPicks: RideOptionPickRecord[] = [];
  const rideAccountStatuses: RideAccountStatusRecord[] = [];
  const profileQuestionLog: ProfileQuestionLogRecord[] = [];
  const sentBriefEmailKeys = new Set<string>();
  const plans = new Map<string, TrainingPlan>();
  const connections = new Map<string, ExternalConnectionRow>();
  const activityStreams = new Map<string, Record<string, unknown>>();
  const idempotency = new Map<string, unknown>();
  const auditEvents: AuditEventRecord[] = [];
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
    async updateActivity(id, patch, pc = []) {
      const idx = activities.findIndex((a) => a.id === id);
      if (idx < 0) throw new Error('Activity not found');
      activities[idx] = { ...activities[idx], ...patch, id, user_id: userId };
      for (const p of pc) {
        const pIdx = powerCurve.findIndex((x) => x.activity_id === id && x.duration_s === p.duration_s);
        if (pIdx >= 0) powerCurve[pIdx] = { activity_id: id, user_id: userId, ...p };
        else powerCurve.push({ activity_id: id, user_id: userId, ...p });
      }
      return activities[idx];
    },
    async saveActivityStream(input) {
      const storagePath = input.rawBytes ? `${userId}/${input.activity_id}.${input.file_format}` : null;
      activityStreams.set(input.activity_id, {
        activity_id: input.activity_id,
        user_id: userId,
        file_format: input.file_format,
        storage_path: storagePath,
        file_size_bytes: input.rawBytes ? input.rawBytes.length : null,
        sample_count: input.sample_count,
        streams: input.streams,
      });
      return { storage_path: storagePath };
    },
    async recordRideSync(source) {
      const now = new Date().toISOString();
      prefs = { ...prefs, last_ride_sync_at: now, last_ride_sync_source: source };
      return now;
    },
    async revokeIntervalsOAuth() {
      const prev = connections.get('intervals_icu');
      connections.set('intervals_icu', { ...(prev ?? { provider: 'intervals_icu' }), provider: 'intervals_icu', status: 'revoked' });
      return { revokedRemote: false };
    },
    async listPowerCurve() { return [...powerCurve]; },
    async listDailyLoad() { return [...dailyLoad]; },
    async getDailyReadiness(localDate) { return dailyReadiness.get(localDate) ?? null; },
    async listDailyReadiness(limit = 60) {
      return Array.from(dailyReadiness.values()).sort((a, b) => b.local_date.localeCompare(a.local_date)).slice(0, limit);
    },
    async upsertDailyReadiness(record) {
      const saved: DailyReadinessRecord = { ...record, id: dailyReadiness.get(record.local_date)?.id ?? nextId('rdy'), user_id: userId };
      dailyReadiness.set(record.local_date, saved);
      return saved;
    },
    async listObservationTypes() { return []; },
    async getSourcePriorities() {
      const merged: Record<string, { source_order: string[]; overlap_window_minutes: number }> = { ...DEFAULT_SOURCE_PRIORITIES };
      for (const [tc, order] of userPriorities.entries()) {
        merged[tc] = { source_order: order, overlap_window_minutes: merged[tc]?.overlap_window_minutes ?? 720 };
      }
      return merged;
    },
    async setUserSourcePriority(typeCode, sourceOrder) {
      userPriorities.set(typeCode, [...sourceOrder]);
    },
    async listObservations(opts) {
      let rows = [...observations];
      if (opts?.typeCode) rows = rows.filter((o) => o.type_code === opts.typeCode);
      if (opts?.primaryOnly) rows = rows.filter((o) => o.is_primary);
      rows.sort((a, b) => b.start_at.localeCompare(a.start_at));
      return opts?.limit ? rows.slice(0, opts.limit) : rows;
    },
    async upsertObservations(items) {
      const priorities = await this.getSourcePriorities();
      const saved: ObservationRecord[] = [];
      let deduped = 0;
      let primaryChanged = 0;
      const nowIso = new Date().toISOString();

      for (const item of items) {
        const existingIdx = observations.findIndex((o) => o.dedupe_key === item.dedupe_key);
        let row: ObservationRecord;
        if (existingIdx >= 0) {
          deduped++;
          row = {
            ...observations[existingIdx],
            ...item,
            id: observations[existingIdx].id,
            user_id: userId,
            ingested_at: nowIso,
            updated_at: nowIso,
          };
          observations[existingIdx] = row;
        } else {
          row = {
            ...item,
            id: nextId('obs'),
            user_id: userId,
            is_primary: true,
            ingested_at: nowIso,
            created_at: nowIso,
            updated_at: nowIso,
          };
          observations.unshift(row);
        }

        const prio = priorities[item.type_code] ?? { source_order: [], overlap_window_minutes: 720 };
        const peers = observations.filter(
          (o) => o.type_code === item.type_code && observationsOverlap(o, row, prio.overlap_window_minutes)
        );
        if (peers.length > 1) {
          const winnerId = pickPrimaryObservationId(peers, prio.source_order);
          for (const peer of peers) {
            const shouldBePrimary = peer.id === winnerId;
            if (peer.is_primary !== shouldBePrimary) {
              peer.is_primary = shouldBePrimary;
              primaryChanged++;
            }
          }
          row = peers.find((p) => p.id === row.id) ?? row;
        }
        saved.push({ ...row });
      }
      return { saved, deduped, primaryChanged };
    },
    async recomputeDerivedMetrics() {
      const nowIso = new Date().toISOString();
      const thresholds = {
        ftp_w: profile.ftp_w ?? null,
        lthr_bpm: profile.lthr_bpm ?? null,
        max_hr_bpm: profile.max_hr_bpm ?? null,
        resting_hr_bpm: profile.resting_hr_bpm ?? null,
      };
      for (let i = 0; i < activities.length; i++) {
        const { patch } = recomputeActivityDerivedMetrics(activities[i], thresholds, undefined, nowIso);
        activities[i] = { ...activities[i], ...patch };
      }
      const series = recomputeDailyTrainingLoadSeries(userId, activities, nowIso);
      dailyLoad.length = 0;
      dailyReadiness.clear();
      dailyLoad.push(...series);
      if (profile.ftp_w != null) {
        profile = { ...profile, ftp_derived_version: DERIVED_METRICS_VERSION, ftp_derived_at: nowIso };
      }
      return { activitiesUpdated: activities.length, loadDaysUpdated: series.length, derivedVersion: DERIVED_METRICS_VERSION };
    },
    async listMeasurements(limit = 500) {
      const obs = await this.listObservations({ primaryOnly: true, limit });
      return obs.map(observationToMeasurement);
    },
    async insertMeasurement(m) {
      const startAt = new Date().toISOString();
      const { saved } = await this.upsertObservations([
        {
          type_code: m.type_code,
          start_at: startAt,
          end_at: null,
          local_date: m.local_date,
          value_num: m.value ?? null,
          value_text: m.text_value ?? null,
          unit: m.unit ?? null,
          original_value: m.value ?? null,
          original_unit: m.unit ?? null,
          source: m.source,
          source_record_id: m.source_record_id ?? null,
          confidence: m.source === 'manual' ? 0.5 : 0.85,
          dedupe_key: buildObservationDedupeKey({
            source: m.source,
            type_code: m.type_code,
            source_record_id: m.source_record_id ?? null,
            start_at: startAt,
            local_date: m.local_date,
          }),
          raw_payload: m.raw_payload ?? null,
          metadata: m.metadata ?? {},
          actor: m.actor ?? 'rider',
          schema_version: 1,
        },
      ]);
      return observationToMeasurement(saved[0]);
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
    async saveLocalRideResults(rides) {
      const now = new Date().toISOString();
      const saved: LocalRideResultRecord[] = [];
      for (const r of rides) {
        const idx = localRideResults.findIndex((x) => x.dedupe_key === r.dedupe_key);
        const row: LocalRideResultRecord = {
          ...r,
          id: idx >= 0 ? localRideResults[idx].id : nextId('lr'),
          user_id: userId,
          created_at: idx >= 0 ? localRideResults[idx].created_at : now,
          updated_at: now,
        };
        if (idx >= 0) localRideResults[idx] = row;
        else localRideResults.push(row);
        saved.push(row);
      }
      return saved;
    },
    async listLocalRideResults(city) {
      return localRideResults
        .filter((r) => (!city || r.city === city))
        .sort((a, b) => a.ride_date.localeCompare(b.ride_date));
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
    async recordAuditEvent(event) {
      auditEvents.unshift({
        id: nextId('evt'),
        user_id: userId,
        at: new Date().toISOString(),
        event_type: event.event_type,
        source: event.source ?? 'mcp',
        actor: event.actor ?? 'rider',
        client_name: event.client_name ?? null,
        tool_name: event.tool_name ?? null,
        entity_type: event.entity_type ?? null,
        entity_id: event.entity_id ?? null,
        detail: event.detail ?? {},
      });
    },
    async listAuditEvents(limit = 500) {
      return auditEvents.slice(0, limit);
    },
    async ensureLoginEventLogged(clientName = null) {
      const hasFirst = auditEvents.some((e) => e.event_type === 'first_connect');
      if (!hasFirst) {
        await this.recordAuditEvent({ event_type: 'first_connect', source: 'oauth', actor: 'rider', client_name: clientName });
        return { firstConnect: true };
      }
      return { firstConnect: false };
    },
    async listLocalClubs(areaKey) {
      return localClubs.filter((c) => c.area_key === areaKey);
    },
    async upsertLocalClubs(clubs) {
      const saved: LocalClubRecord[] = [];
      for (const c of clubs) {
        const idx = localClubs.findIndex((x) => x.dedupe_key === c.dedupe_key);
        if (idx >= 0) {
          localClubs[idx] = { ...localClubs[idx], ...c, id: localClubs[idx].id };
          saved.push(localClubs[idx]);
        } else {
          const rec: LocalClubRecord = { ...c, id: nextId('club') };
          localClubs.push(rec);
          saved.push(rec);
        }
      }
      return saved;
    },
    async listClubMemberships() {
      return [...clubMemberships];
    },
    async upsertClubMembership(input) {
      const cleanName = input.club_name.trim();
      const idx = clubMemberships.findIndex((m) => m.club_name.toLowerCase() === cleanName.toLowerCase());
      if (idx >= 0) {
        clubMemberships[idx] = {
          ...clubMemberships[idx],
          club_id: input.club_id ?? clubMemberships[idx].club_id ?? null,
          club_url: input.club_url ?? clubMemberships[idx].club_url ?? null,
          calendar_url: input.calendar_url ?? clubMemberships[idx].calendar_url ?? null,
          ride_types: input.ride_types && input.ride_types.length > 0 ? input.ride_types : clubMemberships[idx].ride_types,
          source: input.source ?? clubMemberships[idx].source,
          status: input.status ?? 'active',
        };
        return clubMemberships[idx];
      }
      const rec: RiderClubMembershipRecord = {
        id: nextId('mem'),
        user_id: userId,
        club_id: input.club_id ?? null,
        club_name: cleanName,
        club_url: input.club_url ?? null,
        calendar_url: input.calendar_url ?? null,
        ride_types: input.ride_types ?? [],
        source: input.source ?? 'rider',
        status: input.status ?? 'active',
        created_at: new Date().toISOString(),
      };
      clubMemberships.unshift(rec);
      return rec;
    },
    async sendPreRideBriefEmailNow(brief) {
      const to = profile.email || userEmail;
      if (!to) return { sent: false, to: null, skippedReason: 'no_email_on_account' };
      const bucket10m = Math.floor(Date.now() / 600_000);
      const key = `pre-ride-ondemand/${userId}/${brief.date}/${bucket10m}`;
      if (sentBriefEmailKeys.has(key)) {
        return { sent: false, alreadySent: true, to, skippedReason: 'already_sent' };
      }
      sentBriefEmailKeys.add(key);
      return { sent: true, alreadySent: false, to };
    },
    async listRideAccountStatuses() {
      return [...rideAccountStatuses].sort((a, b) => a.service.localeCompare(b.service));
    },
    async upsertRideAccountStatus(input) {
      const now = new Date().toISOString();
      const svc = input.service.trim().toLowerCase();
      const existing = rideAccountStatuses.find((r) => r.service === svc);
      if (existing) {
        existing.service_label = input.service_label.trim();
        if (input.service_url !== undefined) existing.service_url = input.service_url;
        if (input.capabilities) existing.capabilities = input.capabilities;
        existing.status = input.status;
        if (input.linked_to) existing.linked_to = input.linked_to;
        existing.checked_at = input.checked_at ?? now;
        existing.updated_at = now;
        return existing;
      }
      const rec: RideAccountStatusRecord = {
        id: nextId('acct'),
        user_id: userId,
        service: svc,
        service_label: input.service_label.trim(),
        service_url: input.service_url ?? null,
        capabilities: input.capabilities ?? [],
        status: input.status,
        linked_to: input.linked_to ?? [],
        checked_at: input.checked_at ?? now,
        updated_at: now,
      };
      rideAccountStatuses.push(rec);
      return rec;
    },
    async listRideOptionPicks(opts) {
      let rows = [...rideOptionPicks].sort((a, b) => b.plan_date.localeCompare(a.plan_date));
      if (opts?.fromDate) rows = rows.filter((r) => r.plan_date >= opts.fromDate!);
      return rows.slice(0, opts?.limit ?? 100);
    },
    async saveRideOptionPick(input) {
      const rec: RideOptionPickRecord = {
        ...input,
        id: nextId('pick'),
        user_id: userId,
        picked_at: new Date().toISOString(),
      };
      rideOptionPicks.unshift(rec);
      return rec;
    },
    async updateRideOptionPickDetails(pickId, patch) {
      const row = rideOptionPicks.find((r) => r.id === pickId);
      if (!row) return null;
      Object.assign(row, patch);
      return row;
    },
    async updateRideOptionPickAdherence(pickId, patch) {
      const row = rideOptionPicks.find((r) => r.id === pickId);
      if (row) {
        row.adherence_status = patch.adherence_status;
        row.adherence_summary = patch.adherence_summary;
        row.adherence_detail = patch.adherence_detail;
        row.matched_activity_id = patch.matched_activity_id;
      }
    },
    async listProfileQuestionLog() {
      return profileQuestionLog.map((r) => ({ ...r }));
    },
    async upsertProfileQuestionLog(input) {
      const nowIso = new Date().toISOString();
      const idx = profileQuestionLog.findIndex((r) => r.field_id === input.field_id);
      if (idx >= 0) {
        const updated: ProfileQuestionLogRecord = {
          ...profileQuestionLog[idx],
          ...input,
          user_id: userId,
          updated_at: nowIso,
        };
        profileQuestionLog[idx] = updated;
        return { ...updated };
      }
      const created: ProfileQuestionLogRecord = {
        ...input,
        id: nextId('pql'),
        user_id: userId,
        created_at: nowIso,
        updated_at: nowIso,
      };
      profileQuestionLog.push(created);
      return { ...created };
    },
    async exportAllUserData() {
      const planRows = Array.from(plans.values()).map((p) => ({
        week_start: p.week_start,
        philosophy: p.philosophy,
        involvement: p.involvement,
        target_hours: p.target_hours,
        summary: p.summary,
        locked_by_human_coach: p.locked_by_human_coach,
      }));
      const planDayRows = Array.from(plans.values()).flatMap((p) =>
        p.days.map((d) => ({ week_start: p.week_start, ...d }))
      );
      return {
        exported_at: new Date().toISOString(),
        user_id: userId,
        rider_profiles: [{ ...profile } as unknown as Record<string, unknown>],
        activities: activities as unknown as Record<string, unknown>[],
        activity_power_curve: powerCurve as unknown as Record<string, unknown>[],
        activity_laps: [],
        activity_streams: Array.from(activityStreams.values()),
        daily_training_load: dailyLoad as unknown as Record<string, unknown>[],
        daily_readiness: Array.from(dailyReadiness.values()) as unknown as Record<string, unknown>[],
        observations: observations as unknown as Record<string, unknown>[],
        user_source_priorities: Array.from(userPriorities.entries()).map(([type_code, source_order]) => ({ user_id: userId, type_code, source_order })),
        observation_types: [],
        goals: goals as unknown as Record<string, unknown>[],
        events: events as unknown as Record<string, unknown>[],
        training_plans: planRows as unknown as Record<string, unknown>[],
        plan_days: planDayRows as unknown as Record<string, unknown>[],
        external_connections: Array.from(connections.values()) as unknown as Record<string, unknown>[],
        ride_account_statuses: rideAccountStatuses as unknown as Record<string, unknown>[],
        local_ride_results: localRideResults as unknown as Record<string, unknown>[],
        rider_club_memberships: clubMemberships as unknown as Record<string, unknown>[],
        ride_option_picks: rideOptionPicks as unknown as Record<string, unknown>[],
        profile_question_log: profileQuestionLog as unknown as Record<string, unknown>[],
        daily_loop_prefs: [{ ...prefs } as unknown as Record<string, unknown>],
        daily_loop_sends: [],
        mcp_write_idempotency: Array.from(idempotency.entries()).map(([k, v]) => ({ key: k, response_json: v })),
        audit_events: auditEvents as unknown as Record<string, unknown>[],
        thirty_fifteen_profiles: [],
        thirty_fifteen_devices: [],
        thirty_fifteen_app_events: [],
        thirty_fifteen_workout_sessions: [],
        thirty_fifteen_app_feedback: [],
        thirty_fifteen_connections: [],
        thirty_fifteen_imported_activities: [],
      };
    },
    async deleteAccount() {
      activities.length = 0;
      observations.length = 0;
      dailyReadiness.clear();
      userPriorities.clear();
      dailyLoad.length = 0;
      goals.length = 0;
      events.length = 0;
      localRideResults.length = 0;
      clubMemberships.length = 0;
      rideOptionPicks.length = 0;
      profileQuestionLog.length = 0;
      plans.clear();
      auditEvents.length = 0;
      return {
        deleted: true,
        storage_objects_deleted: 0,
        phone_note:
          'Your Pedal Crew account and cloud data have been permanently deleted.',
      };
    },
  };
}
