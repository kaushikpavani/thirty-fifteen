import type { ActivityRecord } from './types';

const MAX_START_DIFF_MS = 5 * 60 * 1000; // ±5 minutes
const MAX_DURATION_RATIO_DIFF = 0.05; // ±5%

/**
 * Checks whether an incoming activity duplicates an existing one for the same rider
 * (±5 min started_at AND ±5% duration_s).
 */
export function findDuplicateActivity(
  candidate: Pick<ActivityRecord, 'started_at' | 'duration_s' | 'source' | 'source_record_id'>,
  existing: ActivityRecord[]
): ActivityRecord | null {
  const candMs = Date.parse(candidate.started_at);
  if (!Number.isFinite(candMs) || candidate.duration_s <= 0) return null;

  for (const act of existing) {
    if (
      candidate.source_record_id &&
      act.source === candidate.source &&
      act.source_record_id === candidate.source_record_id
    ) {
      return act;
    }
    const actMs = Date.parse(act.started_at);
    if (!Number.isFinite(actMs)) continue;
    const startDiff = Math.abs(candMs - actMs);
    if (startDiff > MAX_START_DIFF_MS) continue;
    const durDiffRatio = Math.abs(candidate.duration_s - act.duration_s) / Math.max(candidate.duration_s, act.duration_s);
    if (durDiffRatio <= MAX_DURATION_RATIO_DIFF) {
      return act;
    }
  }
  return null;
}

/**
 * Merges missing sensor channels from a duplicate import into the primary activity
 * so we keep the richest dataset without double-counting mileage or load.
 */
export function mergeActivityChannels(
  primary: ActivityRecord,
  incoming: Partial<ActivityRecord>
): ActivityRecord {
  const mergedTags = Array.from(new Set([...(primary.tags ?? []), ...(incoming.tags ?? [])]));
  return {
    ...primary,
    tags: mergedTags,
    distance_m: primary.distance_m ?? incoming.distance_m ?? null,
    elevation_gain_m: primary.elevation_gain_m ?? incoming.elevation_gain_m ?? null,
    avg_speed_mps: primary.avg_speed_mps ?? incoming.avg_speed_mps ?? null,
    has_gps: primary.has_gps || Boolean(incoming.has_gps),
    has_power: primary.has_power || Boolean(incoming.has_power),
    avg_power_w: primary.avg_power_w ?? incoming.avg_power_w ?? null,
    np_w: primary.np_w ?? incoming.np_w ?? null,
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
    session_rpe_load: primary.session_rpe_load ?? incoming.session_rpe_load ?? null,
    primary_load: primary.tss ?? incoming.tss ?? primary.primary_load ?? incoming.primary_load ?? null,
    load_method:
      primary.tss != null || incoming.tss != null
        ? 'tss'
        : primary.load_method !== 'none'
          ? primary.load_method
          : (incoming.load_method ?? 'none'),
  };
}
