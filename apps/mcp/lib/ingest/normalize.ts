import {
  computeActivityMetrics,
  DERIVED_METRICS_VERSION,
  type ActivityRecord,
  type ActivitySource,
  type AuditActor,
  type RiderThresholds,
} from '@pedalcrew/coach-core';

export interface ActivityIngestRecord {
  user_id: string;
  source: ActivitySource;
  source_record_id?: string | null;
  started_at: string;
  local_date: string;
  sport?: string;
  indoor?: boolean;
  title?: string | null;
  tags?: string[];
  duration_s: number;
  moving_s?: number | null;
  distance_m?: number | null;
  elevation_gain_m?: number | null;
  rpe?: number | null;
  avg_power_w?: number | null;
  np_w?: number | null;
  max_power_w?: number | null;
  calories?: number | null;
  avg_hr_bpm?: number | null;
  max_hr_bpm?: number | null;
  avg_cadence_rpm?: number | null;
  has_gps?: boolean;
  power_stream?: number[] | null;
  hr_stream?: number[] | null;
  cadence_stream?: number[] | null;
  peaks?: Partial<Record<number, number>> | null;
  notes?: string | null;
  raw_payload?: Record<string, unknown> | null;
  ingested_at?: string;
  actor?: AuditActor;
}

export interface NormalizedActivityPayload {
  activity: Omit<ActivityRecord, 'id'>;
  power_curve: Array<{ duration_s: number; watts: number }>;
}

/**
 * Single normalization path for manual chat logs, email replies, 30/15 workouts,
 * Intervals.icu imports, and Garmin / Apple Health / Google Health Connect / WHOOP / Oura feeds.
 */
export function normalizeActivityIngest(
  raw: ActivityIngestRecord,
  thresholds: RiderThresholds = {}
): NormalizedActivityPayload {
  const computed = computeActivityMetrics(
    {
      duration_s: raw.duration_s,
      moving_s: raw.moving_s,
      distance_m: raw.distance_m,
      elevation_gain_m: raw.elevation_gain_m,
      rpe: raw.rpe,
      avg_power_w: raw.avg_power_w,
      np_w: raw.np_w,
      avg_hr_bpm: raw.avg_hr_bpm,
      max_hr_bpm: raw.max_hr_bpm,
      avg_cadence_rpm: raw.avg_cadence_rpm,
      has_gps: raw.has_gps,
      power_stream: raw.power_stream,
      hr_stream: raw.hr_stream,
      cadence_stream: raw.cadence_stream,
      peaks: raw.peaks,
    },
    thresholds
  );

  return {
    activity: {
      user_id: raw.user_id,
      source: raw.source,
      source_record_id: raw.source_record_id ?? null,
      is_primary: true,
      started_at: raw.started_at,
      local_date: raw.local_date,
      sport: raw.sport ?? 'cycling',
      indoor: Boolean(raw.indoor),
      title: raw.title ?? null,
      tags: raw.tags ?? [],
      duration_s: Math.max(1, Math.round(raw.duration_s)),
      moving_s: raw.moving_s ?? Math.max(1, Math.round(raw.duration_s)),
      distance_m: raw.distance_m ?? null,
      elevation_gain_m: raw.elevation_gain_m ?? null,
      avg_speed_mps: computed.avg_speed_mps,
      rpe: raw.rpe ?? null,
      has_power: computed.has_power,
      has_hr: computed.has_hr,
      has_cadence: computed.has_cadence,
      has_gps: computed.has_gps,
      has_rpe: computed.has_rpe,
      avg_power_w: computed.avg_power_w,
      np_w: computed.np_w,
      max_power_w:
        raw.max_power_w != null && Number.isFinite(raw.max_power_w) && raw.max_power_w > 0
          ? Math.round(raw.max_power_w)
          : raw.power_stream && raw.power_stream.length > 0
            ? Math.round(Math.max(0, ...raw.power_stream.filter((v) => Number.isFinite(v)))) || null
            : null,
      calories:
        raw.calories != null && Number.isFinite(raw.calories) && raw.calories > 0
          ? Math.round(raw.calories)
          : null,
      if_ratio: computed.if_ratio,
      tss: computed.tss,
      peak_5s_w: computed.peak_5s_w,
      peak_1m_w: computed.peak_1m_w,
      peak_5m_w: computed.peak_5m_w,
      peak_20m_w: computed.peak_20m_w,
      peak_60m_w: computed.peak_60m_w,
      eftp_w: computed.eftp_w,
      avg_hr_bpm: computed.avg_hr_bpm,
      max_hr_bpm: computed.max_hr_bpm,
      hr_tss: computed.hr_tss,
      trimp: computed.trimp,
      avg_cadence_rpm: computed.avg_cadence_rpm,
      efficiency_factor: computed.efficiency_factor,
      aerobic_decoupling_pct: computed.aerobic_decoupling_pct,
      session_rpe_load: computed.session_rpe_load,
      primary_load: computed.primary_load,
      load_method: computed.load_method,
      power_zone_seconds: computed.power_zone_seconds,
      hr_zone_seconds: computed.hr_zone_seconds,
      notes: raw.notes ?? null,
      raw_payload: raw.raw_payload ?? null,
      ingested_at: raw.ingested_at ?? new Date().toISOString(),
      actor: raw.actor ?? 'rider',
      derived_version: DERIVED_METRICS_VERSION,
      derived_at: new Date().toISOString(),
    },
    power_curve: computed.power_curve,
  };
}
