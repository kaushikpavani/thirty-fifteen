import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ActivityRecord,
  AuditEventRecord,
  DailyReadinessRecord,
  DailyTrainingLoad,
  EventRecord,
  GoalRecord,
  ObservationRecord,
  ObservationTypeRecord,
  PlanDay,
  PowerCurvePoint,
  ProfileQuestionLogRecord,
  RiderProfile,
  TrainingPlan,
} from '@pedalcrew/coach-core';
import {
  DERIVED_METRICS_VERSION,
  recomputeActivityDerivedMetrics,
  recomputeDailyTrainingLoadSeries,
} from '@pedalcrew/coach-core';
import { ACTIVITY_FILES_BUCKET } from '../../dataRights/deleteAccount';
import { buildPreRideBriefEmail } from '../../dailyLoop/preRideEmail';
import { sendGuardedEmail } from '../../dailyLoop/resend';
import {
  buildObservationDedupeKey,
  DEFAULT_SOURCE_PRIORITIES,
  observationsOverlap,
  pickPrimaryObservationId,
} from '../../ingest/adapters';
import { revokeIntervalsConnection } from '../../ingest/intervalsOAuth';
import type { RideAccountStatusRecord } from '../accountSetup';
import type {
  LocalClubRecord,
  RideOptionPickRecord,
  RiderClubMembershipRecord,
} from '../rideOptions';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE,
  observationToMeasurement,
  type DailyLoopPrefs,
  type ExternalConnectionRow,
  type LocalRideResultRecord,
  type PedalCrewStore,
} from './types';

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
      const { executeAccountDeletion } = await import('../../dataRights/deleteAccount');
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
