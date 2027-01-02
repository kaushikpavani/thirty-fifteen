import { HR_ZONE_BOUNDS, POWER_ZONE_BOUNDS } from './zones';
import type { ActivityRecord, AgeRange, DailyTrainingLoad, LoadMethod, PowerCurvePoint, RiderProfile } from './types';
import { round1, round2 } from './copy';

/**
 * Monotonic version tag stamped on derived activity metrics (NP, IF, TSS, hrTSS, TRIMP,
 * power/HR zones, eFTP) and daily_training_load (CTL/ATL/TSB) so formula upgrades can
 * identify stale rows and recompute cleanly from raw inputs.
 */
export const DERIVED_METRICS_VERSION = 'v2';

export const CANONICAL_PDC_DURATIONS = [
  5, 10, 15, 30, 60, 120, 180, 300, 480, 600, 900, 1200, 1800, 2400, 3600, 5400, 7200,
] as const;

export interface RiderThresholds {
  ftp_w?: number | null;
  lthr_bpm?: number | null;
  max_hr_bpm?: number | null;
  resting_hr_bpm?: number | null;
}

export interface RawActivityInput {
  duration_s: number;
  moving_s?: number | null;
  distance_m?: number | null;
  elevation_gain_m?: number | null;
  rpe?: number | null;
  avg_power_w?: number | null;
  np_w?: number | null;
  avg_hr_bpm?: number | null;
  max_hr_bpm?: number | null;
  avg_cadence_rpm?: number | null;
  has_gps?: boolean;
  /** Optional 1 Hz streams */
  power_stream?: number[] | null;
  hr_stream?: number[] | null;
  cadence_stream?: number[] | null;
  /** Optional precomputed peaks (e.g. from Intervals.icu) */
  peaks?: Partial<Record<number, number>> | null;
}

export interface ComputedActivityMetrics {
  has_power: boolean;
  has_hr: boolean;
  has_cadence: boolean;
  has_gps: boolean;
  has_rpe: boolean;
  avg_speed_mps: number | null;
  avg_power_w: number | null;
  np_w: number | null;
  if_ratio: number | null;
  tss: number | null;
  peak_5s_w: number | null;
  peak_1m_w: number | null;
  peak_5m_w: number | null;
  peak_20m_w: number | null;
  peak_60m_w: number | null;
  eftp_w: number | null;
  avg_hr_bpm: number | null;
  max_hr_bpm: number | null;
  hr_tss: number | null;
  trimp: number | null;
  avg_cadence_rpm: number | null;
  efficiency_factor: number | null;
  aerobic_decoupling_pct: number | null;
  session_rpe_load: number | null;
  primary_load: number | null;
  load_method: LoadMethod;
  power_zone_seconds: Record<string, number> | null;
  hr_zone_seconds: Record<string, number> | null;
  power_curve: Array<{ duration_s: number; watts: number }>;
}

/** Standard Coggan 30-second rolling average 4th-power Normalized Power. */
export function computeNormalizedPower(powerStream: number[]): number | null {
  const valid = powerStream.map((w) => (Number.isFinite(w) && w >= 0 ? w : 0));
  if (valid.length === 0) return null;
  if (valid.length < 30) {
    const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
    return mean > 0 ? round1(mean) : null;
  }
  let windowSum = 0;
  let fourthSum = 0;
  let count = 0;
  for (let i = 0; i < valid.length; i++) {
    windowSum += valid[i];
    if (i >= 30) windowSum -= valid[i - 30];
    if (i >= 29) {
      const avg30 = windowSum / 30;
      fourthSum += avg30 ** 4;
      count++;
    }
  }
  if (count === 0) return null;
  const np = (fourthSum / count) ** 0.25;
  return np > 0 ? round1(np) : null;
}

/** Max mean power for every canonical duration <= stream length. */
export function computePowerCurve(powerStream: number[]): Array<{ duration_s: number; watts: number }> {
  const n = powerStream.length;
  if (n === 0) return [];
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const v = Number.isFinite(powerStream[i]) && powerStream[i] > 0 ? powerStream[i] : 0;
    prefix[i + 1] = prefix[i] + v;
  }
  const curve: Array<{ duration_s: number; watts: number }> = [];
  for (const dur of CANONICAL_PDC_DURATIONS) {
    if (dur > n) break;
    let best = 0;
    for (let i = dur; i <= n; i++) {
      const avg = (prefix[i] - prefix[i - dur]) / dur;
      if (avg > best) best = avg;
    }
    const watts = Math.round(best);
    if (watts > 0) curve.push({ duration_s: dur, watts });
  }
  return curve;
}

export function computeIntensityFactor(npW: number, ftpW: number): number | null {
  if (!Number.isFinite(npW) || !Number.isFinite(ftpW) || ftpW <= 0 || npW <= 0) return null;
  return Math.round((npW / ftpW) * 1000) / 1000;
}

export function computePowerTss(durationS: number, npW: number, ftpW: number): number | null {
  const ifRatio = computeIntensityFactor(npW, ftpW);
  if (ifRatio == null || durationS <= 0) return null;
  return round1(((durationS * npW * ifRatio) / (ftpW * 3600)) * 100);
}

/** Conservative eFTP from peak 20m or 60m power. Returns null when no power peaks exist. */
export function estimateEftp(peak20mW?: number | null, peak60mW?: number | null): number | null {
  const from20 = peak20mW && peak20mW > 0 ? Math.round(peak20mW * 0.95) : null;
  const from60 = peak60mW && peak60mW > 0 ? Math.round(peak60mW) : null;
  if (from20 != null && from60 != null) return Math.max(from20, from60);
  return from20 ?? from60 ?? null;
}

/** Banister TRIMP using heart rate reserve. */
export function computeBanisterTrimp(
  durationS: number,
  avgHrBpm: number,
  restingHrBpm = 60,
  maxHrBpm = 190
): number | null {
  if (durationS <= 0 || avgHrBpm <= restingHrBpm || maxHrBpm <= restingHrBpm) return null;
  const hrr = Math.min(1, Math.max(0, (avgHrBpm - restingHrBpm) / (maxHrBpm - restingHrBpm)));
  const durationMin = durationS / 60;
  const trimp = durationMin * hrr * 0.64 * Math.exp(1.92 * hrr);
  return round1(trimp);
}

/** HR-based TSS approximation when LTHR is known. */
export function computeHrTss(durationS: number, avgHrBpm: number, lthrBpm: number): number | null {
  if (durationS <= 0 || avgHrBpm <= 0 || lthrBpm <= 0) return null;
  const hrIf = avgHrBpm / lthrBpm;
  return round1((durationS / 3600) * hrIf * hrIf * 100);
}

/** Foster session RPE load = RPE (1-10) * duration in minutes. */
export function computeSessionRpeLoad(durationS: number, rpe: number): number | null {
  if (durationS <= 0 || !Number.isFinite(rpe) || rpe < 1 || rpe > 10) return null;
  return round1(rpe * (durationS / 60));
}

export function computeEfficiencyAndDecoupling(
  powerStream: number[],
  hrStream: number[]
): { efficiency_factor: number | null; aerobic_decoupling_pct: number | null } {
  const n = Math.min(powerStream.length, hrStream.length);
  if (n < 60) return { efficiency_factor: null, aerobic_decoupling_pct: null };
  const pAll = powerStream.slice(0, n);
  const hAll = hrStream.slice(0, n).filter((h) => h > 40);
  if (hAll.length < 60) return { efficiency_factor: null, aerobic_decoupling_pct: null };

  const npAll = computeNormalizedPower(pAll);
  const avgHrAll = hAll.reduce((a, b) => a + b, 0) / hAll.length;
  const ef = npAll && avgHrAll > 0 ? Math.round((npAll / avgHrAll) * 1000) / 1000 : null;

  const half = Math.floor(n / 2);
  const np1 = computeNormalizedPower(powerStream.slice(0, half));
  const np2 = computeNormalizedPower(powerStream.slice(half, n));
  const hr1Arr = hrStream.slice(0, half).filter((h) => h > 40);
  const hr2Arr = hrStream.slice(half, n).filter((h) => h > 40);
  if (!np1 || !np2 || hr1Arr.length === 0 || hr2Arr.length === 0) {
    return { efficiency_factor: ef, aerobic_decoupling_pct: null };
  }
  const ef1 = np1 / (hr1Arr.reduce((a, b) => a + b, 0) / hr1Arr.length);
  const ef2 = np2 / (hr2Arr.reduce((a, b) => a + b, 0) / hr2Arr.length);
  const decoupling = ef1 > 0 ? round2(((ef1 - ef2) / ef1) * 100) : null;
  return { efficiency_factor: ef, aerobic_decoupling_pct: decoupling };
}

export function computePowerZones(powerStream: number[], ftpW: number): Record<string, number> | null {
  if (!ftpW || ftpW <= 0 || powerStream.length === 0) return null;
  const zones: Record<string, number> = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0, z6: 0, z7: 0 };
  for (const w of powerStream) {
    if (!Number.isFinite(w) || w < 0) continue;
    const pct = w / ftpW;
    if (pct < POWER_ZONE_BOUNDS.z1Max) zones.z1++;
    else if (pct < POWER_ZONE_BOUNDS.z2Max) zones.z2++;
    else if (pct < POWER_ZONE_BOUNDS.z3Max) zones.z3++;
    else if (pct < POWER_ZONE_BOUNDS.z4Max) zones.z4++;
    else if (pct < POWER_ZONE_BOUNDS.z5Max) zones.z5++;
    else if (pct < POWER_ZONE_BOUNDS.z6Max) zones.z6++;
    else zones.z7++;
  }
  return zones;
}

export function computeHrZones(hrStream: number[], lthrBpm: number): Record<string, number> | null {
  if (!lthrBpm || lthrBpm <= 0 || hrStream.length === 0) return null;
  const zones: Record<string, number> = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
  for (const hr of hrStream) {
    if (!Number.isFinite(hr) || hr <= 40) continue;
    const pct = hr / lthrBpm;
    if (pct < HR_ZONE_BOUNDS.z1Max) zones.z1++;
    else if (pct < HR_ZONE_BOUNDS.z2Max) zones.z2++;
    else if (pct < HR_ZONE_BOUNDS.z3Max) zones.z3++;
    else if (pct < HR_ZONE_BOUNDS.z4Max) zones.z4++;
    else zones.z5++;
  }
  return zones;
}

/**
 * Computes all derived activity metrics following the strict 4-tier graceful degradation ladder.
 * Never fabricates power, NP, eFTP, or power TSS when power is absent.
 */
export function computeActivityMetrics(
  input: RawActivityInput,
  rider: RiderThresholds = {}
): ComputedActivityMetrics {
  const durationS = Math.max(1, Math.round(input.duration_s));
  const powerStream = input.power_stream?.filter((v) => Number.isFinite(v) && v >= 0) ?? null;
  const hrStream = input.hr_stream?.filter((v) => Number.isFinite(v) && v > 30) ?? null;
  const cadenceStream = input.cadence_stream?.filter((v) => Number.isFinite(v) && v > 0) ?? null;

  const hasPowerStream = !!powerStream && powerStream.some((w) => w > 0);
  const avgPowerFromStream = hasPowerStream
    ? round1(powerStream!.reduce((a, b) => a + b, 0) / powerStream!.length)
    : null;
  const avgPowerW =
    input.avg_power_w != null && input.avg_power_w > 0
      ? round1(input.avg_power_w)
      : avgPowerFromStream;
  const hasPower = avgPowerW != null && avgPowerW > 0;

  const hasHrStream = !!hrStream && hrStream.length > 0;
  const avgHrBpm =
    input.avg_hr_bpm != null && input.avg_hr_bpm > 0
      ? Math.round(input.avg_hr_bpm)
      : hasHrStream
        ? Math.round(hrStream!.reduce((a, b) => a + b, 0) / hrStream!.length)
        : null;
  const maxHrBpm =
    input.max_hr_bpm != null && input.max_hr_bpm > 0
      ? Math.round(input.max_hr_bpm)
      : hasHrStream
        ? Math.round(Math.max(...hrStream!))
        : null;
  const hasHr = avgHrBpm != null && avgHrBpm > 0;

  const avgCadenceRpm =
    input.avg_cadence_rpm != null && input.avg_cadence_rpm > 0
      ? Math.round(input.avg_cadence_rpm)
      : cadenceStream && cadenceStream.length > 0
        ? Math.round(cadenceStream.reduce((a, b) => a + b, 0) / cadenceStream.length)
        : null;
  const hasCadence = avgCadenceRpm != null && avgCadenceRpm > 0;
  const hasGps = Boolean(input.has_gps || (input.distance_m != null && input.distance_m > 0));
  const hasRpe = input.rpe != null && input.rpe >= 1 && input.rpe <= 10;

  const avgSpeedMps =
    input.distance_m != null && input.distance_m > 0
      ? Math.round((input.distance_m / (input.moving_s || durationS)) * 1000) / 1000
      : null;

  // Power metrics — strictly null when hasPower === false
  let npW: number | null = null;
  let ifRatio: number | null = null;
  let tss: number | null = null;
  let powerCurve: Array<{ duration_s: number; watts: number }> = [];
  let peak5s: number | null = null;
  let peak1m: number | null = null;
  let peak5m: number | null = null;
  let peak20m: number | null = null;
  let peak60m: number | null = null;
  let eftpW: number | null = null;
  let powerZones: Record<string, number> | null = null;

  if (hasPower) {
    npW =
      input.np_w != null && input.np_w > 0
        ? round1(input.np_w)
        : hasPowerStream
          ? computeNormalizedPower(powerStream!)
          : avgPowerW;

    if (hasPowerStream) {
      powerCurve = computePowerCurve(powerStream!);
    } else if (input.peaks) {
      powerCurve = Object.entries(input.peaks)
        .filter(([, w]) => w != null && w > 0)
        .map(([d, w]) => ({ duration_s: Number(d), watts: Math.round(w as number) }))
        .sort((a, b) => a.duration_s - b.duration_s);
    }

    const byDur = new Map(powerCurve.map((p) => [p.duration_s, p.watts]));
    peak5s = byDur.get(5) ?? null;
    peak1m = byDur.get(60) ?? null;
    peak5m = byDur.get(300) ?? null;
    peak20m = byDur.get(1200) ?? null;
    peak60m = byDur.get(3600) ?? null;
    eftpW = estimateEftp(peak20m, peak60m);

    const effectiveFtp = rider.ftp_w ?? eftpW;
    if (effectiveFtp && npW) {
      ifRatio = computeIntensityFactor(npW, effectiveFtp);
      tss = computePowerTss(durationS, npW, effectiveFtp);
    }
    if (hasPowerStream && effectiveFtp) {
      powerZones = computePowerZones(powerStream!, effectiveFtp);
    }
  }

  // HR metrics
  const lthr = rider.lthr_bpm ?? (rider.max_hr_bpm ? Math.round(rider.max_hr_bpm * 0.88) : null);
  const hrTss = hasHr && lthr ? computeHrTss(durationS, avgHrBpm!, lthr) : null;
  const trimp = hasHr
    ? computeBanisterTrimp(durationS, avgHrBpm!, rider.resting_hr_bpm ?? 60, rider.max_hr_bpm ?? 190)
    : null;
  const hrZones = hasHrStream && lthr ? computeHrZones(hrStream!, lthr) : null;

  // Cross-channel metrics (only when BOTH power and HR exist)
  let efficiencyFactor: number | null = null;
  let aerobicDecouplingPct: number | null = null;
  if (hasPower && hasHr) {
    if (hasPowerStream && hasHrStream) {
      const res = computeEfficiencyAndDecoupling(powerStream!, hrStream!);
      efficiencyFactor = res.efficiency_factor;
      aerobicDecouplingPct = res.aerobic_decoupling_pct;
    } else if (npW && avgHrBpm) {
      efficiencyFactor = Math.round((npW / avgHrBpm) * 1000) / 1000;
    }
  }

  // Session RPE fallback
  const sessionRpeLoad = hasRpe ? computeSessionRpeLoad(durationS, input.rpe!) : null;

  // Select primary_load & load_method via graceful degradation ladder
  let primaryLoad: number | null = null;
  let loadMethod: LoadMethod = 'none';
  if (tss != null) {
    primaryLoad = tss;
    loadMethod = 'tss';
  } else if (hrTss != null) {
    primaryLoad = hrTss;
    loadMethod = 'hrtss';
  } else if (trimp != null) {
    primaryLoad = trimp;
    loadMethod = 'trimp';
  } else if (sessionRpeLoad != null) {
    primaryLoad = sessionRpeLoad;
    loadMethod = 'srpe';
  }

  return {
    has_power: hasPower,
    has_hr: hasHr,
    has_cadence: hasCadence,
    has_gps: hasGps,
    has_rpe: hasRpe,
    avg_speed_mps: avgSpeedMps,
    avg_power_w: avgPowerW,
    np_w: npW,
    if_ratio: ifRatio,
    tss,
    peak_5s_w: peak5s,
    peak_1m_w: peak1m,
    peak_5m_w: peak5m,
    peak_20m_w: peak20m,
    peak_60m_w: peak60m,
    eftp_w: eftpW,
    avg_hr_bpm: avgHrBpm,
    max_hr_bpm: maxHrBpm,
    hr_tss: hrTss,
    trimp,
    avg_cadence_rpm: avgCadenceRpm,
    efficiency_factor: efficiencyFactor,
    aerobic_decoupling_pct: aerobicDecouplingPct,
    session_rpe_load: sessionRpeLoad,
    primary_load: primaryLoad,
    load_method: loadMethod,
    power_zone_seconds: powerZones,
    hr_zone_seconds: hrZones,
    power_curve: powerCurve,
  };
}

/**
 * Computes daily training load rollup + Banister CTL (42d), ATL (7d), TSB (CTL - ATL).
 */
export function computeDailyTrainingLoad(
  userId: string,
  activities: Pick<ActivityRecord, 'local_date' | 'duration_s' | 'distance_m' | 'primary_load' | 'load_method'>[]
): DailyTrainingLoad[] {
  if (activities.length === 0) return [];
  const byDate = new Map<
    string,
    { duration_s: number; distance_m: number; load: number; method: LoadMethod }
  >();
  const methodRank: Record<LoadMethod, number> = {
    tss: 4,
    hrtss: 3,
    trimp: 2,
    srpe: 1,
    none: 0,
  };

  for (const a of activities) {
    const cur = byDate.get(a.local_date) ?? {
      duration_s: 0,
      distance_m: 0,
      load: 0,
      method: 'none' as LoadMethod,
    };
    cur.duration_s += a.duration_s;
    cur.distance_m += a.distance_m ?? 0;
    cur.load += a.primary_load ?? 0;
    if (methodRank[a.load_method] > methodRank[cur.method]) {
      cur.method = a.load_method;
    }
    byDate.set(a.local_date, cur);
  }

  const sortedDates = [...byDate.keys()].sort();
  const start = new Date(`${sortedDates[0]}T00:00:00Z`);
  const end = new Date(`${sortedDates[sortedDates.length - 1]}T00:00:00Z`);

  const rows: DailyTrainingLoad[] = [];
  let ctl = 0;
  let atl = 0;
  const ctlAlpha = 1 / 42;
  const atlAlpha = 1 / 7;

  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    const entry = byDate.get(iso);
    const dayLoad = entry?.load ?? 0;
    const prevCtl = ctl;
    const prevAtl = atl;
    ctl = ctl + (dayLoad - ctl) * ctlAlpha;
    atl = atl + (dayLoad - atl) * atlAlpha;
    const tsb = prevCtl - prevAtl;

    if (entry) {
      rows.push({
        user_id: userId,
        local_date: iso,
        total_duration_s: entry.duration_s,
        total_distance_m: round1(entry.distance_m),
        primary_load: round1(dayLoad),
        load_method: entry.method,
        ctl: round1(ctl),
        atl: round1(atl),
        tsb: round1(tsb),
      });
    }
  }
  return rows;
}

export function attachPowerCurveRows(
  activityId: string,
  userId: string,
  curve: Array<{ duration_s: number; watts: number }>
): PowerCurvePoint[] {
  return curve.map((p) => ({
    activity_id: activityId,
    user_id: userId,
    duration_s: p.duration_s,
    watts: p.watts,
  }));
}


export const AGE_RANGE_MIDPOINTS: Record<AgeRange, number> = {
  under_30: 25,
  '30_39': 35,
  '40_49': 45,
  '50_59': 55,
  '60_plus': 65,
};

/**
 * Tanaka (2001) conservative max HR estimate (208 - 0.7 * age) from age range midpoint.
 * Used only as a fallback for HR zones when the rider has no measured max_hr_bpm.
 */
export function estimateMaxHrFromAgeRange(ageRange?: AgeRange | null): number | null {
  if (!ageRange || !(ageRange in AGE_RANGE_MIDPOINTS)) return null;
  return Math.round(208 - 0.7 * AGE_RANGE_MIDPOINTS[ageRange]);
}

export function resolveMaxHrBpm(
  profile: Pick<RiderProfile, 'max_hr_bpm' | 'age_range'>
): { max_hr_bpm: number | null; source: 'measured' | 'estimated_tanaka' | 'unknown' } {
  if (typeof profile.max_hr_bpm === 'number' && profile.max_hr_bpm >= 100 && profile.max_hr_bpm <= 230) {
    return { max_hr_bpm: Math.round(profile.max_hr_bpm), source: 'measured' };
  }
  const est = estimateMaxHrFromAgeRange(profile.age_range);
  if (est != null) return { max_hr_bpm: est, source: 'estimated_tanaka' };
  return { max_hr_bpm: null, source: 'unknown' };
}

export function isMastersAgeRange(ageRange?: AgeRange | null): boolean {
  return ageRange === '50_59' || ageRange === '60_plus';
}

/**
 * Conservative weekly training-load ramp cap (% per week).
 * Masters riders (50+) use a slower ramp (6%/wk, within 5-8%/wk) vs 10%/wk for younger riders.
 */
export function weeklyRampCapPct(ageRange?: AgeRange | null): number {
  return isMastersAgeRange(ageRange) ? 6 : 10;
}

export interface RecomputedActivityPatch {
  avg_speed_mps: number | null;
  avg_power_w: number | null;
  np_w: number | null;
  if_ratio: number | null;
  tss: number | null;
  peak_5s_w: number | null;
  peak_1m_w: number | null;
  peak_5m_w: number | null;
  peak_20m_w: number | null;
  peak_60m_w: number | null;
  eftp_w: number | null;
  hr_tss: number | null;
  trimp: number | null;
  efficiency_factor: number | null;
  aerobic_decoupling_pct: number | null;
  session_rpe_load: number | null;
  primary_load: number | null;
  load_method: LoadMethod;
  power_zone_seconds: Record<string, number> | null;
  hr_zone_seconds: Record<string, number> | null;
  derived_version: string;
  derived_at: string;
}

/**
 * Recomputes all derived metrics for an existing activity from its stored summary fields
 * and optional 1 Hz streams, tagging the result with DERIVED_METRICS_VERSION and derived_at.
 */
export function recomputeActivityDerivedMetrics(
  activity: Pick<
    ActivityRecord,
    | 'duration_s'
    | 'moving_s'
    | 'distance_m'
    | 'elevation_gain_m'
    | 'rpe'
    | 'avg_power_w'
    | 'np_w'
    | 'avg_hr_bpm'
    | 'max_hr_bpm'
    | 'avg_cadence_rpm'
    | 'has_gps'
  >,
  thresholds: RiderThresholds,
  streams?: {
    power_stream?: number[] | null;
    hr_stream?: number[] | null;
    cadence_stream?: number[] | null;
  },
  nowIso: string = new Date().toISOString()
): { patch: RecomputedActivityPatch; power_curve: Array<{ duration_s: number; watts: number }> } {
  const computed = computeActivityMetrics(
    {
      duration_s: activity.duration_s,
      moving_s: activity.moving_s,
      distance_m: activity.distance_m,
      elevation_gain_m: activity.elevation_gain_m,
      rpe: activity.rpe,
      avg_power_w: activity.avg_power_w,
      np_w: activity.np_w,
      avg_hr_bpm: activity.avg_hr_bpm,
      max_hr_bpm: activity.max_hr_bpm,
      avg_cadence_rpm: activity.avg_cadence_rpm,
      has_gps: activity.has_gps,
      power_stream: streams?.power_stream ?? null,
      hr_stream: streams?.hr_stream ?? null,
      cadence_stream: streams?.cadence_stream ?? null,
    },
    thresholds
  );

  return {
    patch: {
      avg_speed_mps: computed.avg_speed_mps,
      avg_power_w: computed.avg_power_w,
      np_w: computed.np_w,
      if_ratio: computed.if_ratio,
      tss: computed.tss,
      peak_5s_w: computed.peak_5s_w,
      peak_1m_w: computed.peak_1m_w,
      peak_5m_w: computed.peak_5m_w,
      peak_20m_w: computed.peak_20m_w,
      peak_60m_w: computed.peak_60m_w,
      eftp_w: computed.eftp_w,
      hr_tss: computed.hr_tss,
      trimp: computed.trimp,
      efficiency_factor: computed.efficiency_factor,
      aerobic_decoupling_pct: computed.aerobic_decoupling_pct,
      session_rpe_load: computed.session_rpe_load,
      primary_load: computed.primary_load,
      load_method: computed.load_method,
      power_zone_seconds: computed.power_zone_seconds,
      hr_zone_seconds: computed.hr_zone_seconds,
      derived_version: DERIVED_METRICS_VERSION,
      derived_at: nowIso,
    },
    power_curve: computed.power_curve,
  };
}

/**
 * Recomputes daily_training_load (CTL/ATL/TSB) from primary activities and tags each
 * row with DERIVED_METRICS_VERSION and derived_at.
 */
export function recomputeDailyTrainingLoadSeries(
  userId: string,
  activities: Pick<ActivityRecord, 'local_date' | 'duration_s' | 'distance_m' | 'primary_load' | 'load_method' | 'is_primary'>[],
  nowIso: string = new Date().toISOString()
): DailyTrainingLoad[] {
  const primary = activities.filter((a) => a.is_primary !== false);
  return computeDailyTrainingLoad(userId, primary).map((row) => ({
    ...row,
    derived_version: DERIVED_METRICS_VERSION,
    derived_at: nowIso,
  }));
}
