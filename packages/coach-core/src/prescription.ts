import {
  resolveMaxHrBpm,
} from './metrics';
import type {
  ActivityRecord,
  AdherenceStatus,
  PaceGroup,
  PrescriptionAdherence,
  PrescriptionMetricBasis,
  RecentAdherenceRecord,
  RecommendedPaceGroup,
  RideOptionKind,
  RidePrescription,
  RidePrescriptionBlock,
  RiderProfile,
  RouteSegment,
  UnitSystem,
  WorkoutType,
} from './types';

const KPH_PER_MPH = 1.609344;
const METERS_PER_MILE = 1609.344;
const FT_PER_METER = 3.28084;

export interface ResolvedMetricBasis {
  basis: PrescriptionMetricBasis;
  ftpW?: number;
  ftpEstimated?: boolean;
  maxHrBpm?: number;
  maxHrEstimated?: boolean;
  flatCruiseMph: number;
  hillyCruiseMph: number;
  speedFromHistory: boolean;
}

function roundInt(n: number): number {
  return Math.round(n);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function formatSpeedValue(mph: number, unit: UnitSystem): number {
  return unit === 'metric' ? round1(mph * KPH_PER_MPH) : round1(mph);
}

function speedUnitLabel(unit: UnitSystem): string {
  return unit === 'metric' ? 'km/h' : 'mph';
}

function formatSpeedRange(minMph: number | null | undefined, maxMph: number | null | undefined, unit: UnitSystem): string {
  const u = speedUnitLabel(unit);
  if (minMph != null && maxMph != null) {
    return `${formatSpeedValue(minMph, unit)}–${formatSpeedValue(maxMph, unit)} ${u}`;
  }
  if (maxMph != null) {
    return `under ${formatSpeedValue(maxMph, unit)} ${u}`;
  }
  if (minMph != null) {
    return `${formatSpeedValue(minMph, unit)}+ ${u}`;
  }
  return '';
}

function estimateTerrainSpeedsMph(activities: ActivityRecord[]): { flatMph: number; hillyMph: number; fromHistory: boolean } {
  const flatSpeeds: number[] = [];
  const hillySpeeds: number[] = [];

  for (const a of activities) {
    if (a.indoor) continue;
    const durS = a.moving_s && a.moving_s > 0 ? a.moving_s : a.duration_s;
    if (!durS || durS < 600) continue;
    let mps = a.avg_speed_mps ?? null;
    if ((mps == null || mps <= 0) && a.distance_m && a.distance_m > 1000) {
      mps = a.distance_m / durS;
    }
    if (mps == null || mps <= 1 || mps > 18) continue;
    const mph = mps * 2.23693629;
    const distMi = a.distance_m && a.distance_m > 0 ? a.distance_m / METERS_PER_MILE : (mph * durS) / 3600;
    const elevFt = a.elevation_gain_m && a.elevation_gain_m > 0 ? a.elevation_gain_m * FT_PER_METER : 0;
    const ftPerMi = distMi > 0 ? elevFt / distMi : 0;
    if (ftPerMi >= 40) hillySpeeds.push(mph);
    else flatSpeeds.push(mph);
  }

  const avg = (arr: number[]) => arr.reduce((s, x) => s + x, 0) / arr.length;
  if (flatSpeeds.length === 0 && hillySpeeds.length === 0) {
    return { flatMph: 14.5, hillyMph: 13.0, fromHistory: false };
  }
  const flatMph = flatSpeeds.length > 0 ? round1(avg(flatSpeeds)) : round1(avg(hillySpeeds) + 1.4);
  const hillyMph = hillySpeeds.length > 0 ? round1(avg(hillySpeeds)) : round1(Math.max(10, flatMph - 1.4));
  return { flatMph, hillyMph, fromHistory: true };
}

export function resolveMetricBasis(
  profile: Pick<RiderProfile, 'ftp_w' | 'max_hr_bpm' | 'age_range' | 'unit_system'>,
  recentActivities: ActivityRecord[] = []
): ResolvedMetricBasis {
  const speeds = estimateTerrainSpeedsMph(recentActivities);

  // Tier 1a: explicit FTP
  if (profile.ftp_w && profile.ftp_w >= 60) {
    return {
      basis: 'power',
      ftpW: Math.round(profile.ftp_w),
      ftpEstimated: false,
      flatCruiseMph: speeds.flatMph,
      hillyCruiseMph: speeds.hillyMph,
      speedFromHistory: speeds.fromHistory,
    };
  }

  // Tier 1b: estimated FTP from recent power rides
  let estFtp = 0;
  for (const a of recentActivities) {
    if (!a.has_power) continue;
    if (a.eftp_w && a.eftp_w >= 60) estFtp = Math.max(estFtp, a.eftp_w);
    else if (a.peak_20m_w && a.peak_20m_w >= 60) estFtp = Math.max(estFtp, Math.round(a.peak_20m_w * 0.95));
    else if (a.np_w && a.np_w >= 60 && a.duration_s >= 1800) estFtp = Math.max(estFtp, Math.round(a.np_w * 1.05));
    else if (a.avg_power_w && a.avg_power_w >= 60 && a.duration_s >= 1800) estFtp = Math.max(estFtp, Math.round(a.avg_power_w * 1.08));
  }
  if (estFtp >= 60) {
    return {
      basis: 'power_estimated',
      ftpW: Math.round(estFtp),
      ftpEstimated: true,
      flatCruiseMph: speeds.flatMph,
      hillyCruiseMph: speeds.hillyMph,
      speedFromHistory: speeds.fromHistory,
    };
  }

  // Tier 2: Heart Rate (measured or age-estimated max HR, or max HR observed in recent rides)
  const hrInfo = resolveMaxHrBpm(profile);
  if (hrInfo.max_hr_bpm) {
    return {
      basis: hrInfo.source === 'estimated_tanaka' ? 'hr_estimated' : 'hr',
      maxHrBpm: hrInfo.max_hr_bpm,
      maxHrEstimated: hrInfo.source === 'estimated_tanaka',
      flatCruiseMph: speeds.flatMph,
      hillyCruiseMph: speeds.hillyMph,
      speedFromHistory: speeds.fromHistory,
    };
  }
  let observedMaxHr = 0;
  for (const a of recentActivities) {
    if (a.has_hr && a.max_hr_bpm && a.max_hr_bpm > observedMaxHr) observedMaxHr = a.max_hr_bpm;
  }
  if (observedMaxHr >= 120) {
    return {
      basis: 'hr_estimated',
      maxHrBpm: observedMaxHr,
      maxHrEstimated: true,
      flatCruiseMph: speeds.flatMph,
      hillyCruiseMph: speeds.hillyMph,
      speedFromHistory: speeds.fromHistory,
    };
  }

  // Tier 3: RPE + terrain-matched speed from recent rides
  return {
    basis: 'rpe_speed',
    flatCruiseMph: speeds.flatMph,
    hillyCruiseMph: speeds.hillyMph,
    speedFromHistory: speeds.fromHistory,
  };
}

export function hasRepeatedOvercookedZ2(recentAdherence: RecentAdherenceRecord[] = []): boolean {
  const recent = recentAdherence.slice(0, 6);
  let count = 0;
  for (const r of recent) {
    const intent = (r.workout_intent ?? '').toLowerCase();
    const isZ2Like = !intent || intent === 'easy' || intent === 'long' || intent.includes('z2') || intent.includes('endurance');
    if (r.status === 'over_cooked' && isZ2Like) count++;
  }
  return count >= 2;
}

function paceGroupBoundsMph(pg: PaceGroup): { minMph: number | null; maxMph: number | null; midMph: number } {
  const minMph = pg.min_mph != null ? pg.min_mph : pg.min_kph != null ? round1(pg.min_kph / KPH_PER_MPH) : null;
  const maxMph = pg.max_mph != null ? pg.max_mph : pg.max_kph != null ? round1(pg.max_kph / KPH_PER_MPH) : null;
  let midMph = 14;
  if (minMph != null && maxMph != null) midMph = (minMph + maxMph) / 2;
  else if (maxMph != null) midMph = Math.max(8, maxMph - 1.5);
  else if (minMph != null) midMph = minMph + 1.5;
  return { minMph, maxMph, midMph };
}

export function recommendPaceGroup(
  paceGroups: PaceGroup[],
  ctx: {
    workoutType: WorkoutType;
    isHilly: boolean;
    flatCruiseMph: number;
    hillyCruiseMph: number;
    unitSystem: UnitSystem;
    overcookedNudge: boolean;
  }
): RecommendedPaceGroup | null {
  if (!Array.isArray(paceGroups) || paceGroups.length === 0) return null;
  const sorted = paceGroups
    .map((pg) => ({ pg, ...paceGroupBoundsMph(pg) }))
    .sort((a, b) => a.midMph - b.midMph);

  // Base comfortable speed for this terrain
  const baseMph = ctx.isHilly ? ctx.hillyCruiseMph : ctx.flatCruiseMph;
  // Adjust target speed by workout intent
  let targetMph = baseMph;
  if (ctx.workoutType === 'easy') targetMph = baseMph - 2.0;
  else if (ctx.workoutType === 'long' || ctx.workoutType === 'event') targetMph = baseMph - (ctx.isHilly ? 0.8 : 0.4);
  else if (ctx.workoutType === 'moderate') targetMph = baseMph + 0.5;
  else if (ctx.workoutType === 'hard') targetMph = baseMph + 1.2;

  if (ctx.overcookedNudge && (ctx.workoutType === 'easy' || ctx.workoutType === 'long')) {
    targetMph -= 1.2;
  }

  // Find closest group by midMph
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < sorted.length; i++) {
    const diff = Math.abs(sorted[i].midMph - targetMph);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }

  // On an easy day, never pick a group whose min speed is at or above the rider's normal cruise if a slower group exists
  if (ctx.workoutType === 'easy' && bestIdx > 0 && sorted[bestIdx].midMph >= baseMph - 0.5) {
    bestIdx = bestIdx - 1;
  }

  const chosen = sorted[bestIdx];
  const rangeStr = formatSpeedRange(chosen.minMph, chosen.maxMph, ctx.unitSystem);
  let reason: string;
  if (ctx.workoutType === 'easy') {
    reason = `Easy day — ride with ${chosen.pg.name} (${rangeStr}) instead of a faster group so you actually recover.`;
  } else if (ctx.overcookedNudge && ctx.workoutType === 'long') {
    reason = `Recent endurance rides ran hot — drop into ${chosen.pg.name} (${rangeStr}) to keep this truly aerobic.`;
  } else if (ctx.isHilly) {
    reason = `Hilly route — ${chosen.pg.name} (${rangeStr}) matches your climbing cruise without blowing up early.`;
  } else if (ctx.workoutType === 'moderate' || ctx.workoutType === 'hard') {
    reason = `Fits your tempo/quality day — ${chosen.pg.name} (${rangeStr}) keeps steady pressure on the pedals.`;
  } else {
    reason = `Matches your aerobic cruise on this terrain so you finish strong.`;
  }

  return {
    name: chosen.pg.name,
    speed_range: rangeStr,
    min_mph: chosen.minMph,
    max_mph: chosen.maxMph,
    reason,
  };
}

function buildFuelingCue(durationMin: number, workoutType: WorkoutType, weightKg?: number | null): string {
  const hrs = durationMin / 60;
  const fluidMl = weightKg && weightKg >= 80 ? 700 : 600;
  if (hrs < 1.0 && workoutType !== 'hard') {
    return `Water or light electrolytes (~${Math.round(fluidMl * 0.75)} ml); no extra carbs needed on the bike.`;
  }
  const carbsPerHr = hrs >= 2.5 || workoutType === 'event' ? 65 : hrs >= 1.5 || workoutType === 'hard' ? 55 : 40;
  return `${carbsPerHr} g carbs/hr + ${fluidMl} ml fluid/hr (start sipping and eating at 25 min).`;
}

function pickPrimaryClimb(segments: RouteSegment[] = []): RouteSegment | null {
  if (!Array.isArray(segments) || segments.length === 0) return null;
  const climbs = segments.filter((s) => (s.grade_pct ?? 0) >= 3 || (s.elevation_ft ?? 0) >= 250 || (s.elevation_m ?? 0) >= 75);
  const pool = climbs.length > 0 ? climbs : segments;
  return [...pool].sort((a, b) => ((b.grade_pct ?? 0) * 100 + (b.elevation_ft ?? 0)) - ((a.grade_pct ?? 0) * 100 + (a.elevation_ft ?? 0)))[0] ?? null;
}

export interface BuildPrescriptionInput {
  profile: Pick<RiderProfile, 'ftp_w' | 'max_hr_bpm' | 'age_range' | 'unit_system' | 'weight_kg'>;
  recentActivities?: ActivityRecord[];
  recentAdherence?: RecentAdherenceRecord[];
  workoutType: WorkoutType;
  durationMin: number;
  optionKind?: RideOptionKind | 'plan_day';
  distanceMi?: number | null;
  elevationFt?: number | null;
  segments?: RouteSegment[] | null;
  paceGroups?: PaceGroup[] | null;
}

export function buildRidePrescription(input: BuildPrescriptionInput): RidePrescription {
  const unit: UnitSystem = input.profile.unit_system === 'metric' ? 'metric' : 'imperial';
  const basis = resolveMetricBasis(input.profile, input.recentActivities ?? []);
  const overcookedNudge = hasRepeatedOvercookedZ2(input.recentAdherence ?? []);
  const ftPerMi = input.distanceMi && input.distanceMi > 0 && input.elevationFt ? input.elevationFt / input.distanceMi : 0;
  const isHilly = ftPerMi >= 40 || (input.elevationFt != null && input.elevationFt >= 1800) || (input.segments ?? []).some((s) => (s.grade_pct ?? 0) >= 4);

  // Zone percentages & RPE by workoutType
  const zoneSpec: Record<WorkoutType, { zone: string; pLow: number; pHigh: number; hLow: number; hHigh: number; rpe: string; speedDeltaMph: number; workZone?: string; wPLow?: number; wPHigh?: number; wHLow?: number; wHHigh?: number; wRpe?: string }> = {
    rest: { zone: 'Z1', pLow: 0.45, pHigh: 0.55, hLow: 0.55, hHigh: 0.65, rpe: '2/10', speedDeltaMph: -2.5 },
    easy: { zone: 'Z1–Z2', pLow: 0.55, pHigh: 0.66, hLow: 0.60, hHigh: 0.70, rpe: '3–4/10', speedDeltaMph: -1.6 },
    long: { zone: 'Z2', pLow: 0.58, pHigh: 0.74, hLow: 0.65, hHigh: 0.76, rpe: '4–5/10', speedDeltaMph: -0.5 },
    moderate: { zone: 'Z2–Z3', pLow: 0.76, pHigh: 0.88, hLow: 0.76, hHigh: 0.84, rpe: '6–7/10', speedDeltaMph: 0.4, workZone: 'Z3 tempo', wPLow: 0.78, wPHigh: 0.90, wHLow: 0.78, wHHigh: 0.86, wRpe: '6–7/10' },
    hard: { zone: 'Z2 + Z4/Z5', pLow: 0.58, pHigh: 0.72, hLow: 0.65, hHigh: 0.75, rpe: '4–5/10 base · 8–9/10 efforts', speedDeltaMph: 0.8, workZone: 'Z4–Z5', wPLow: 0.95, wPHigh: 1.08, wHLow: 0.85, wHHigh: 0.93, wRpe: '8–9/10' },
    event: { zone: 'Z2–Z3', pLow: 0.62, pHigh: 0.78, hLow: 0.68, hHigh: 0.80, rpe: '5–6/10', speedDeltaMph: 0 },
    strength: { zone: 'Z1', pLow: 0.50, pHigh: 0.60, hLow: 0.58, hHigh: 0.68, rpe: '3/10', speedDeltaMph: -2.0 },
  };
  const spec = zoneSpec[input.workoutType] ?? zoneSpec.long;

  // Tighten Z2 cap slightly if recent Z2 rides were repeatedly over-cooked
  const pHighAdj = overcookedNudge && (input.workoutType === 'long' || input.workoutType === 'easy') ? spec.pHigh - 0.03 : spec.pHigh;
  const hHighAdj = overcookedNudge && (input.workoutType === 'long' || input.workoutType === 'easy') ? spec.hHigh - 0.02 : spec.hHigh;

  let targetRange: RidePrescription['target_range'];
  let headline: string;
  let workEffortStr = '';
  let flatCapStr = '';

  if ((basis.basis === 'power' || basis.basis === 'power_estimated') && basis.ftpW) {
    const low = roundInt(basis.ftpW * spec.pLow);
    const high = roundInt(basis.ftpW * pHighAdj);
    const estTag = basis.ftpEstimated ? ` (est. FTP ${basis.ftpW} W)` : '';
    targetRange = { label: `${spec.zone} · ${low}–${high} W`, low, high, unit: 'W', estimated: basis.ftpEstimated };
    headline = `${spec.zone}: ${low}–${high} W${estTag}`;
    flatCapStr = `${high} W`;
    if (spec.wPLow && spec.wPHigh) {
      workEffortStr = `${roundInt(basis.ftpW * spec.wPLow)}–${roundInt(basis.ftpW * spec.wPHigh)} W (${spec.workZone})`;
    }
  } else if ((basis.basis === 'hr' || basis.basis === 'hr_estimated') && basis.maxHrBpm) {
    const low = roundInt(basis.maxHrBpm * spec.hLow);
    const high = roundInt(basis.maxHrBpm * hHighAdj);
    const estTag = basis.maxHrEstimated ? ' (age-est. max HR)' : '';
    targetRange = { label: `${spec.zone} · ${low}–${high} bpm`, low, high, unit: 'bpm', estimated: basis.maxHrEstimated };
    headline = `${spec.zone}: ${low}–${high} bpm${estTag}`;
    flatCapStr = `${high} bpm`;
    if (spec.wHLow && spec.wHHigh) {
      workEffortStr = `${roundInt(basis.maxHrBpm * spec.wHLow)}–${roundInt(basis.maxHrBpm * spec.wHHigh)} bpm (${spec.workZone})`;
    }
  } else {
    const cruise = isHilly ? basis.hillyCruiseMph : basis.flatCruiseMph;
    const lowMph = Math.max(8, round1(cruise + spec.speedDeltaMph - 0.8));
    const highMph = Math.max(lowMph + 1, round1(cruise + spec.speedDeltaMph + 0.8));
    const u = speedUnitLabel(unit);
    const lowVal = formatSpeedValue(lowMph, unit);
    const highVal = formatSpeedValue(highMph, unit);
    const terrainTag = isHilly ? 'hilly' : 'flat';
    targetRange = { label: `RPE ${spec.rpe} · ${lowVal}–${highVal} ${u}`, low: lowVal, high: highVal, unit: u, estimated: !basis.speedFromHistory };
    headline = `RPE ${spec.rpe} · ${lowVal}–${highVal} ${u} (${terrainTag} terrain)`;
    flatCapStr = `${highVal} ${u} / RPE ${spec.rpe.split('–')[1] || '5/10'}`;
    if (spec.wRpe) workEffortStr = `RPE ${spec.wRpe} (${spec.workZone})`;
  }

  // Recommended pace group for organized / club rides when pace_groups are supplied
  const recGroup =
    (input.optionKind === 'organized' || input.optionKind === 'club') && input.paceGroups && input.paceGroups.length > 0
      ? recommendPaceGroup(input.paceGroups, {
          workoutType: input.workoutType,
          isHilly,
          flatCruiseMph: basis.flatCruiseMph,
          hillyCruiseMph: basis.hillyCruiseMph,
          unitSystem: unit,
          overcookedNudge,
        })
      : null;

  // Structured blocks (for solo routes & plain plan days; also brief pacing for group rides)
  const blocks: RidePrescriptionBlock[] = [];
  const primaryClimb = pickPrimaryClimb(input.segments ?? []);

  if (input.optionKind === 'organized' || input.optionKind === 'club') {
    if (recGroup) {
      blocks.push({ label: 'Pace group', detail: `Join ${recGroup.name} (${recGroup.speed_range}). ${recGroup.reason}` });
    }
    blocks.push({ label: 'Main effort', detail: `Hold ${targetRange.label} in the draft; let faster surges go.` });
    if (primaryClimb) {
      const gradeNote = primaryClimb.grade_pct ? ` (${primaryClimb.grade_pct}%)` : '';
      blocks.push({
        label: 'Key climb',
        segment_name: primaryClimb.name,
        detail: `On ${primaryClimb.name}${gradeNote}: spin a light gear and keep effort controlled — regroup at the top.`,
      });
    }
  } else if (input.workoutType === 'hard') {
    blocks.push({ label: 'Warmup', detail: `15 min easy in ${targetRange.label}.` });
    if (primaryClimb) {
      const gradeNote = primaryClimb.grade_pct ? ` (${primaryClimb.grade_pct}%)` : '';
      blocks.push({
        label: 'Intervals on climb',
        segment_name: primaryClimb.name,
        detail: `On ${primaryClimb.name}${gradeNote}: do 3×5 min at ${workEffortStr || 'RPE 8–9/10'}, easy spin 4 min between.`,
      });
    } else {
      blocks.push({ label: 'Main set', detail: `3×5 min at ${workEffortStr || 'RPE 8–9/10'} with 4 min easy recovery between.` });
    }
    blocks.push({ label: 'Cooldown', detail: `Finish easy in ${targetRange.label}.` });
  } else if (input.workoutType === 'moderate') {
    blocks.push({ label: 'Warmup', detail: '15 min relaxed spin.' });
    if (primaryClimb) {
      const gradeNote = primaryClimb.grade_pct ? ` (${primaryClimb.grade_pct}%)` : '';
      blocks.push({
        label: 'Tempo on climb',
        segment_name: primaryClimb.name,
        detail: `On ${primaryClimb.name}${gradeNote}: hold 2×15 min steady at ${workEffortStr || targetRange.label}.`,
      });
    } else {
      blocks.push({ label: 'Main set', detail: `2×15 min steady at ${workEffortStr || targetRange.label}, 5 min easy between.` });
    }
  } else if (input.workoutType === 'easy') {
    blocks.push({ label: 'Steady easy', detail: `Stay in ${targetRange.label} the whole way — conversational breathing.` });
    if (primaryClimb) {
      const gradeNote = primaryClimb.grade_pct ? ` (${primaryClimb.grade_pct}%)` : '';
      blocks.push({
        label: 'Climb pacing',
        segment_name: primaryClimb.name,
        detail: `On ${primaryClimb.name}${gradeNote}: shift into an easy gear, stay seated, and keep effort truly easy.`,
      });
    }
  } else {
    blocks.push({ label: 'Aerobic base', detail: `Ride ${targetRange.label} smoothly throughout.` });
    if (primaryClimb) {
      const gradeNote = primaryClimb.grade_pct ? ` (${primaryClimb.grade_pct}%)` : '';
      blocks.push({
        label: 'Climb pacing',
        segment_name: primaryClimb.name,
        detail: `On ${primaryClimb.name}${gradeNote}: stay seated, high cadence, avoid spiking into threshold.`,
      });
    }
  }

  // Guardrails (strictly in rider's available metric)
  const guardrails: string[] = [];
  if (input.optionKind === 'organized' || input.optionKind === 'club') {
    guardrails.push(`Stay under ${flatCapStr} on the flats; OK to drift slightly above on short climbs.`);
    guardrails.push('Sit in the draft and don’t chase off-the-front surges.');
  } else if (input.workoutType === 'easy' || input.workoutType === 'long') {
    guardrails.push(`Cap flats at ${flatCapStr} so aerobic work stays truly aerobic.`);
  } else {
    guardrails.push('Nail the work blocks, then spin genuinely easy between efforts.');
  }

  const adherenceNudge = overcookedNudge
    ? 'Recent Z2/endurance rides ran hot — keep the flats strictly capped or drop one pace group this week.'
    : null;

  return {
    metric_basis: basis.basis,
    primary_zone: spec.zone,
    headline,
    target_range: targetRange,
    rpe_range: spec.rpe,
    blocks,
    recommended_pace_group: recGroup,
    guardrails,
    fueling_cue: buildFuelingCue(input.durationMin, input.workoutType, input.profile.weight_kg),
    adherence_nudge: adherenceNudge,
  };
}

export function evaluatePrescriptionAdherence(
  activity: ActivityRecord,
  prescription: RidePrescription,
  unitSystem: UnitSystem = 'imperial'
): PrescriptionAdherence | null {
  const low = prescription.target_range.low ?? null;
  const high = prescription.target_range.high ?? null;
  const isZ2Target = prescription.primary_zone.includes('Z2') && !prescription.primary_zone.includes('Z4');

  // 1. Power comparison (when rider has power on this ride and prescription is power-based)
  if ((prescription.metric_basis === 'power' || prescription.metric_basis === 'power_estimated') && activity.has_power) {
    const pZones = activity.power_zone_seconds;
    if (pZones && isZ2Target) {
      const total = Object.values(pZones).reduce((s, v) => s + (Number(v) || 0), 0);
      if (total > 0) {
        const z12 = (Number(pZones.z1 ?? 0) + Number(pZones.z2 ?? 0)) / total;
        const z3Plus = (Number(pZones.z3 ?? 0) + Number(pZones.z4 ?? 0) + Number(pZones.z5 ?? 0) + Number(pZones.z6 ?? 0) + Number(pZones.z7 ?? 0)) / total;
        const pctZ2 = Math.round(z12 * 100);
        const pctHigh = Math.round(z3Plus * 100);
        const status: AdherenceStatus = z3Plus > 0.35 ? 'over_cooked' : z12 >= 0.6 ? 'on_target' : 'under_target';
        const line =
          status === 'over_cooked'
            ? `Prescription check: ran hot — ${pctHigh}% of the ride crept into Z3+ vs your ${prescription.target_range.label} target.`
            : `Prescription check: on target — ${pctZ2}% of your ride stayed in Z1–Z2 (${prescription.target_range.label}).`;
        return { status, line, detail: { metric: 'power_zones', pct_z12: pctZ2, pct_z3_plus: pctHigh } };
      }
    }
    const actualW = activity.np_w ?? activity.avg_power_w ?? null;
    if (actualW != null && low != null && high != null) {
      const w = Math.round(actualW);
      const status: AdherenceStatus = w > high * 1.08 ? 'over_cooked' : w < low * 0.85 ? 'under_target' : 'on_target';
      const line =
        status === 'over_cooked'
          ? `Prescription check: ran hot — ${w} W vs your ${low}–${high} W ${prescription.primary_zone} target.`
          : status === 'under_target'
            ? `Prescription check: lighter than planned — ${w} W vs ${low}–${high} W target.`
            : `Prescription check: on target — ${w} W right inside your ${low}–${high} W ${prescription.primary_zone} target.`;
      return { status, line, detail: { metric: 'power', actual_w: w, target_low_w: low, target_high_w: high } };
    }
  }

  // 2. Heart Rate comparison
  if ((prescription.metric_basis === 'hr' || prescription.metric_basis === 'hr_estimated') && activity.has_hr && activity.avg_hr_bpm) {
    const hr = Math.round(activity.avg_hr_bpm);
    if (low != null && high != null) {
      const status: AdherenceStatus = hr > high + 6 ? 'over_cooked' : hr < low - 8 ? 'under_target' : 'on_target';
      const line =
        status === 'over_cooked'
          ? `Prescription check: ran hot — ${hr} bpm avg vs your ${low}–${high} bpm ${prescription.primary_zone} target.`
          : status === 'under_target'
            ? `Prescription check: easier than planned — ${hr} bpm avg vs ${low}–${high} bpm target.`
            : `Prescription check: on target — ${hr} bpm avg right inside your ${low}–${high} bpm ${prescription.primary_zone} target.`;
      return { status, line, detail: { metric: 'hr', actual_bpm: hr, target_low_bpm: low, target_high_bpm: high } };
    }
  }

  // 3. Speed comparison vs recommended pace group or speed target
  const durS = activity.moving_s && activity.moving_s > 0 ? activity.moving_s : activity.duration_s;
  const mps = activity.avg_speed_mps ?? (activity.distance_m && durS > 0 ? activity.distance_m / durS : null);
  if (mps && mps > 1) {
    const actualMph = mps * 2.23693629;
    const dispActual = formatSpeedValue(actualMph, unitSystem);
    const u = speedUnitLabel(unitSystem);
    const pg = prescription.recommended_pace_group;
    if (pg && (pg.min_mph != null || pg.max_mph != null)) {
      const pgMax = pg.max_mph ?? (pg.min_mph! + 2);
      const pgMin = pg.min_mph ?? Math.max(8, pg.max_mph! - 2);
      const status: AdherenceStatus = actualMph > pgMax + 1.0 ? 'over_cooked' : actualMph < pgMin - 1.5 ? 'under_target' : 'on_target';
      const line =
        status === 'over_cooked'
          ? `Prescription check: faster than ${pg.name} (${pg.speed_range}) at ${dispActual} ${u} avg.`
          : status === 'under_target'
            ? `Prescription check: steadier than ${pg.name} (${pg.speed_range}) at ${dispActual} ${u} avg.`
            : `Prescription check: right on ${pg.name} pace (${dispActual} ${u} avg vs ${pg.speed_range}).`;
      return { status, line, detail: { metric: 'group_speed', actual_mph: round1(actualMph), group: pg.name } };
    }
    if (prescription.metric_basis === 'rpe_speed' && low != null && high != null) {
      const status: AdherenceStatus = dispActual > high * 1.08 ? 'over_cooked' : dispActual < low * 0.85 ? 'under_target' : 'on_target';
      const line =
        status === 'over_cooked'
          ? `Prescription check: ran hot at ${dispActual} ${u} vs ${low}–${high} ${u} target.`
          : `Prescription check: on target at ${dispActual} ${u} (target ${low}–${high} ${u}).`;
      return { status, line, detail: { metric: 'speed', actual: dispActual, unit: u } };
    }
  }

  return null;
}
