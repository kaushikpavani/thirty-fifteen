import { riderLocalDate } from '@pedalcrew/coach-core';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  findDuplicateActivity,
  mergeActivityChannels,
  type ActivityRecord,
  type RiderThresholds,
} from '@pedalcrew/coach-core';
import { decryptSecret } from './crypto';
import { normalizeActivityIngest } from './normalize';

export interface IntervalsActivityDto {
  id: string;
  start_date_local: string;
  start_date?: string;
  name?: string;
  type?: string;
  trainer?: boolean;
  moving_time?: number;
  elapsed_time?: number;
  distance?: number;
  total_elevation_gain?: number;
  icu_average_watts?: number;
  icu_weighted_avg_watts?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  average_cadence?: number;
  icu_rpe?: number;
  icu_pm_p_max?: number;
  icu_rolling_ftp?: number;
  max_watts?: number;
  calories?: number;
}

export interface IntervalsWellnessDto {
  id: string; // YYYY-MM-DD
  weight?: number;
  restingHR?: number;
  hrv?: number;
  sleepSecs?: number;
}

export interface SyncIntervalsResult {
  imported_activities: number;
  merged_duplicates: number;
  imported_wellness: number;
}

export function mapIntervalsActivityToIngest(
  userId: string,
  dto: IntervalsActivityDto,
  thresholds: RiderThresholds
) {
  const localDate = dto.start_date_local.slice(0, 10);
  const startedAt = dto.start_date ?? (dto.start_date_local.endsWith('Z') ? dto.start_date_local : `${dto.start_date_local}Z`);
  const durationS = dto.moving_time || dto.elapsed_time || 1800;

  return normalizeActivityIngest(
    {
      user_id: userId,
      source: 'intervals_icu',
      source_record_id: String(dto.id),
      started_at: startedAt,
      local_date: localDate,
      sport: (dto.type ?? 'Ride').toLowerCase().includes('ride') ? 'cycling' : (dto.type ?? 'cycling').toLowerCase(),
      indoor: Boolean(dto.trainer),
      title: dto.name ?? 'Intervals.icu Ride',
      tags: dto.trainer ? ['indoor'] : ['outdoor'],
      duration_s: durationS,
      moving_s: dto.moving_time ?? durationS,
      distance_m: dto.distance ?? null,
      elevation_gain_m: dto.total_elevation_gain ?? null,
      avg_power_w: dto.icu_average_watts ?? null,
      np_w: dto.icu_weighted_avg_watts ?? null,
      max_power_w: dto.max_watts ?? null,
      calories: dto.calories ?? null,
      avg_hr_bpm: dto.average_heartrate ?? null,
      max_hr_bpm: dto.max_heartrate ?? null,
      avg_cadence_rpm: dto.average_cadence ?? null,
      rpe: dto.icu_rpe ?? null,
      has_gps: Boolean(dto.distance && dto.distance > 0 && !dto.trainer),
    },
    thresholds
  );
}

/**
 * Polls Intervals.icu activities & wellness for a connected rider, deduplicating against
 * existing rides (±5 min start, ±5% duration) and merging missing channels.
 */
export async function syncIntervalsIcu(
  supabase: SupabaseClient,
  userId: string,
  options: { oldestDate?: string; fetchFn?: typeof fetch } = {}
): Promise<SyncIntervalsResult> {
  const { data: conn } = await supabase
    .from('external_connections')
    .select('external_athlete_id, encrypted_credentials, status')
    .eq('user_id', userId)
    .eq('provider', 'intervals_icu')
    .maybeSingle();

  if (!conn || conn.status !== 'connected' || !conn.encrypted_credentials || !conn.external_athlete_id) {
    return { imported_activities: 0, merged_duplicates: 0, imported_wellness: 0 };
  }

  const token = decryptSecret(conn.encrypted_credentials);
  const authHeader = `Bearer ${token}`;
  const athleteId = encodeURIComponent(conn.external_athlete_id);
  const oldest = options.oldestDate ?? riderLocalDate(undefined, -30);
  const newest = riderLocalDate();
  const fetchFn = options.fetchFn ?? fetch;

  const { data: profile } = await supabase
    .from('rider_profiles')
    .select('ftp_w, lthr_bpm, max_hr_bpm, resting_hr_bpm')
    .eq('user_id', userId)
    .maybeSingle();

  const thresholds: RiderThresholds = profile ?? {};

  const [actResp, wellResp] = await Promise.all([
    fetchFn(`https://intervals.icu/api/v1/athlete/${athleteId}/activities?oldest=${oldest}&newest=${newest}`, {
      headers: { Authorization: authHeader },
    }),
    fetchFn(`https://intervals.icu/api/v1/athlete/${athleteId}/wellness?oldest=${oldest}&newest=${newest}`, {
      headers: { Authorization: authHeader },
    }),
  ]);

  const activitiesDto: IntervalsActivityDto[] = actResp.ok ? ((await actResp.json()) as IntervalsActivityDto[]) : [];
  const wellnessDto: IntervalsWellnessDto[] = wellResp.ok ? ((await wellResp.json()) as IntervalsWellnessDto[]) : [];

  const { data: existingRows } = await supabase
    .from('activities')
    .select('*')
    .eq('user_id', userId)
    .gte('local_date', oldest);
  const existing = (existingRows ?? []) as ActivityRecord[];

  let importedActivities = 0;
  let mergedDuplicates = 0;

  for (const dto of activitiesDto) {
    const normalized = mapIntervalsActivityToIngest(userId, dto, thresholds);
    const dup = findDuplicateActivity(
      {
        started_at: normalized.activity.started_at,
        duration_s: normalized.activity.duration_s,
        source: normalized.activity.source,
        source_record_id: normalized.activity.source_record_id,
      },
      existing
    );

    if (dup && dup.source !== 'intervals_icu') {
      const merged = mergeActivityChannels(dup, normalized.activity);
      await supabase.from('activities').update(merged).eq('id', dup.id);
      mergedDuplicates++;
      continue;
    }

    const { error } = await supabase
      .from('activities')
      .upsert(normalized.activity, { onConflict: 'user_id,source,source_record_id' });
    if (!error) importedActivities++;
  }

  let importedWellness = 0;
  for (const w of wellnessDto) {
    const rows: Array<Record<string, unknown>> = [];
    const startAt = `${w.id}T08:00:00.000Z`;
    const pushObs = (type_code: string, value_num: number, unit: string) => {
      rows.push({
        user_id: userId,
        type_code,
        start_at: startAt,
        local_date: w.id,
        value_num,
        unit,
        original_value: value_num,
        original_unit: unit,
        source: 'intervals_icu',
        source_record_id: `${w.id}:${type_code}`,
        confidence: 0.85,
        is_primary: true,
        dedupe_key: `intervals_icu:${type_code}:rec:${w.id}`,
        raw_payload: w,
        actor: 'system',
        schema_version: 1,
      });
    };
    if (typeof w.weight === 'number' && w.weight > 20) {
      pushObs('weight_kg', w.weight, 'kg');
    }
    if (typeof w.restingHR === 'number' && w.restingHR > 25) {
      pushObs('resting_hr_bpm', w.restingHR, 'bpm');
    }
    if (typeof w.hrv === 'number' && w.hrv > 5) {
      pushObs('hrv_ms', w.hrv, 'ms');
    }
    if (typeof w.sleepSecs === 'number' && w.sleepSecs > 600) {
      pushObs('sleep_hours', Math.round((w.sleepSecs / 3600) * 100) / 100, 'h');
    }
    if (rows.length > 0) {
      await supabase.from('observations').upsert(rows, { onConflict: 'user_id,dedupe_key' });
      importedWellness += rows.length;
    }
  }

  await supabase
    .from('external_connections')
    .update({ last_synced_at: new Date().toISOString(), last_error: null, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('provider', 'intervals_icu');

  return { imported_activities: importedActivities, merged_duplicates: mergedDuplicates, imported_wellness: importedWellness };
}
