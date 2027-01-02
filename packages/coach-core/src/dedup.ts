import type { ActivityRecord } from './types';

const MAX_START_DIFF_MS = 5 * 60 * 1000; // ±5 minutes
const MAX_DURATION_RATIO_DIFF = 0.05; // ±5%
const MAX_DISTANCE_RATIO_DIFF = 0.05; // ±5%

/**
 * Checks whether an incoming activity duplicates an existing one for the same rider.
 * Matches by:
 *   1. Exact (source, source_record_id) when source_record_id is present
 *   2. ±5 min started_at AND ±5% duration_s
 *   3. Same local_date AND ±5% duration_s AND (±5% distance_m or either lacks distance)
 *      — catches re-logs where the first log had a defaulted started_at (e.g. T16:00:00Z).
 */
export function findDuplicateActivity(
  candidate: Pick<ActivityRecord, 'started_at' | 'duration_s' | 'source' | 'source_record_id'> & {
    local_date?: string;
    distance_m?: number | null;
  },
  existing: ActivityRecord[]
): ActivityRecord | null {
  if (candidate.duration_s <= 0) return null;
  const candMs = Date.parse(candidate.started_at);

  for (const act of existing) {
    if (
      candidate.source_record_id &&
      act.source === candidate.source &&
      act.source_record_id === candidate.source_record_id
    ) {
      return act;
    }
    const durDiffRatio =
      Math.abs(candidate.duration_s - act.duration_s) / Math.max(candidate.duration_s, act.duration_s);
    if (durDiffRatio > MAX_DURATION_RATIO_DIFF) continue;

    const actMs = Date.parse(act.started_at);
    if (Number.isFinite(candMs) && Number.isFinite(actMs)) {
      const startDiff = Math.abs(candMs - actMs);
      if (startDiff <= MAX_START_DIFF_MS) {
        return act;
      }
    }

    if (candidate.local_date && act.local_date === candidate.local_date) {
      if (
        candidate.distance_m != null &&
        candidate.distance_m > 0 &&
        act.distance_m != null &&
        act.distance_m > 0
      ) {
        const distDiffRatio =
          Math.abs(candidate.distance_m - act.distance_m) / Math.max(candidate.distance_m, act.distance_m);
        if (distDiffRatio <= MAX_DISTANCE_RATIO_DIFF) {
          return act;
        }
      } else {
        return act;
      }
    }
  }
  return null;
}

/**
 * Merges missing sensor channels and metrics from a duplicate/re-logged import into the primary
 * activity so we keep the richest dataset without double-counting mileage or load.
 */
export function mergeActivityChannels(
  primary: ActivityRecord,
  incoming: Partial<ActivityRecord>
): ActivityRecord {
  const mergedTags = Array.from(new Set([...(primary.tags ?? []), ...(incoming.tags ?? [])]));
  return {
    ...primary,
    source_record_id: primary.source_record_id ?? incoming.source_record_id ?? null,
    tags: mergedTags,
    moving_s: primary.moving_s ?? incoming.moving_s ?? null,
    distance_m: primary.distance_m ?? incoming.distance_m ?? null,
    elevation_gain_m: primary.elevation_gain_m ?? incoming.elevation_gain_m ?? null,
    avg_speed_mps: primary.avg_speed_mps ?? incoming.avg_speed_mps ?? null,
    has_gps: primary.has_gps || Boolean(incoming.has_gps),
    has_power: primary.has_power || Boolean(incoming.has_power),
    avg_power_w: primary.avg_power_w ?? incoming.avg_power_w ?? null,
    np_w: primary.np_w ?? incoming.np_w ?? null,
    max_power_w: primary.max_power_w ?? incoming.max_power_w ?? null,
    calories: primary.calories ?? incoming.calories ?? null,
    if_ratio: primary.if_ratio ?? incoming.if_ratio ?? null,
    tss: primary.tss ?? incoming.tss ?? null,
    peak_5s_w: primary.peak_5s_w ?? incoming.peak_5s_w ?? null,
    peak_1m_w: primary.peak_1m_w ?? incoming.peak_1m_w ?? null,
    peak_5m_w: primary.peak_5m_w ?? incoming.peak_5m_w ?? null,
    peak_20m_w: primary.peak_20m_w ?? incoming.peak_20m_w ?? null,
    peak_60m_w: primary.peak_60m_w ?? incoming.peak_60m_w ?? null,
    eftp_w: primary.eftp_w ?? incoming.eftp_w ?? null,
    has_hr: primary.has_hr || Boolean(incoming.has_hr),
    avg_hr_bpm: primary.avg_hr_bpm ?? incoming.avg_hr_bpm ?? null,
    max_hr_bpm: primary.max_hr_bpm ?? incoming.max_hr_bpm ?? null,
    hr_tss: primary.hr_tss ?? incoming.hr_tss ?? null,
    trimp: primary.trimp ?? incoming.trimp ?? null,
    has_cadence: primary.has_cadence || Boolean(incoming.has_cadence),
    avg_cadence_rpm: primary.avg_cadence_rpm ?? incoming.avg_cadence_rpm ?? null,
    has_rpe: primary.has_rpe || Boolean(incoming.has_rpe),
    rpe: primary.rpe ?? incoming.rpe ?? null,
    efficiency_factor: primary.efficiency_factor ?? incoming.efficiency_factor ?? null,
    aerobic_decoupling_pct: primary.aerobic_decoupling_pct ?? incoming.aerobic_decoupling_pct ?? null,
    session_rpe_load: primary.session_rpe_load ?? incoming.session_rpe_load ?? null,
    power_zone_seconds: primary.power_zone_seconds ?? incoming.power_zone_seconds ?? null,
    hr_zone_seconds: primary.hr_zone_seconds ?? incoming.hr_zone_seconds ?? null,
    notes: primary.notes ?? incoming.notes ?? null,
    raw_payload: primary.raw_payload ?? incoming.raw_payload ?? null,
    primary_load: primary.tss ?? incoming.tss ?? primary.primary_load ?? incoming.primary_load ?? null,
    load_method:
      primary.tss != null || incoming.tss != null
        ? 'tss'
        : primary.load_method !== 'none'
          ? primary.load_method
          : (incoming.load_method ?? 'none'),
  };
}

const BACKFILL_FIELDS: Array<keyof ActivityRecord> = [
  'source_record_id',
  'moving_s',
  'distance_m',
  'elevation_gain_m',
  'avg_power_w',
  'np_w',
  'max_power_w',
  'calories',
  'if_ratio',
  'tss',
  'peak_5s_w',
  'peak_1m_w',
  'peak_5m_w',
  'peak_20m_w',
  'peak_60m_w',
  'eftp_w',
  'avg_hr_bpm',
  'max_hr_bpm',
  'hr_tss',
  'trimp',
  'avg_cadence_rpm',
  'rpe',
  'efficiency_factor',
  'aerobic_decoupling_pct',
  'primary_load',
  'power_zone_seconds',
  'hr_zone_seconds',
  'notes',
];

/** Returns list of field names that were null/missing on `primary` and populated on `merged`. */
export function listBackfilledFields(primary: ActivityRecord, merged: ActivityRecord): string[] {
  const filled: string[] = [];
  for (const key of BACKFILL_FIELDS) {
    if (primary[key] == null && merged[key] != null) {
      filled.push(String(key));
    }
  }
  return filled;
}
