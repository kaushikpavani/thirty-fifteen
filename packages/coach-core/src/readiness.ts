import { addCalendarDays } from './dates';
import { buildRidePrescription } from './prescription';
import type {
  ActivityRecord,
  DailyReadinessRecord,
  DailyTrainingLoad,
  ObservationRecord,
  PlanDay,
  ReadinessAction,
  ReadinessConfidence,
  ReadinessSignalDetail,
  ReadinessStatus,
  RiderProfile,
} from './types';

export const READINESS_DERIVED_VERSION = 'readiness-v1';

const HRV_CODES = new Set(['hrv_rmssd', 'hrv_rmssd_ms', 'hrv_ms']);
const RHR_CODES = new Set(['resting_hr', 'resting_hr_bpm']);
const SLEEP_DUR_CODES = new Set(['sleep_hours', 'sleep_session']);
const READINESS_SCORE_CODES = new Set(['training_readiness', 'recovery_score', 'readiness_score']);

export interface DeviceVocabulary {
  source: string;
  display_name: string;
  hrv: string;
  hrv_status: string;
  rhr: string;
  sleep: string;
  sleep_score: string;
  readiness_score: string;
  readiness_unit: string;
  body_battery: string;
  stress: string;
  strain: string;
}

export const DEVICE_VOCABULARY: Record<string, DeviceVocabulary> = {
  garmin: {
    source: 'garmin',
    display_name: 'Garmin',
    hrv: 'HRV',
    hrv_status: 'HRV status',
    rhr: 'resting HR',
    sleep: 'sleep',
    sleep_score: 'Sleep Score',
    readiness_score: 'Training Readiness',
    readiness_unit: '',
    body_battery: 'Body Battery',
    stress: 'stress',
    strain: 'load',
  },
  whoop: {
    source: 'whoop',
    display_name: 'WHOOP',
    hrv: 'HRV',
    hrv_status: 'HRV status',
    rhr: 'resting HR',
    sleep: 'sleep',
    sleep_score: 'Sleep Performance',
    readiness_score: 'Recovery',
    readiness_unit: '%',
    body_battery: 'Recovery',
    stress: 'stress',
    strain: 'Strain',
  },
  oura: {
    source: 'oura',
    display_name: 'Oura',
    hrv: 'HRV',
    hrv_status: 'HRV balance',
    rhr: 'resting HR',
    sleep: 'sleep',
    sleep_score: 'Sleep Score',
    readiness_score: 'Readiness',
    readiness_unit: '',
    body_battery: 'Readiness',
    stress: 'stress',
    strain: 'activity',
  },
  apple_health: {
    source: 'apple_health',
    display_name: 'Apple Health',
    hrv: 'Heart rate variability',
    hrv_status: 'Heart rate variability',
    rhr: 'Resting heart rate',
    sleep: 'Sleep',
    sleep_score: 'Sleep',
    readiness_score: 'Recovery',
    readiness_unit: '',
    body_battery: 'Recovery',
    stress: 'stress',
    strain: 'effort',
  },
  google_health_connect: {
    source: 'google_health_connect',
    display_name: 'Google Health Connect',
    hrv: 'Heart rate variability',
    hrv_status: 'Heart rate variability',
    rhr: 'Resting heart rate',
    sleep: 'Sleep',
    sleep_score: 'Sleep',
    readiness_score: 'Recovery',
    readiness_unit: '',
    body_battery: 'Recovery',
    stress: 'stress',
    strain: 'effort',
  },
  manual: {
    source: 'manual',
    display_name: 'Check-in',
    hrv: 'HRV',
    hrv_status: 'HRV',
    rhr: 'resting HR',
    sleep: 'sleep',
    sleep_score: 'sleep quality',
    readiness_score: 'readiness',
    readiness_unit: '',
    body_battery: 'energy',
    stress: 'stress',
    strain: 'effort',
  },
};

export function getDeviceVocabulary(source: string): DeviceVocabulary {
  return DEVICE_VOCABULARY[source] ?? DEVICE_VOCABULARY.manual;
}

function meanAndSd(values: number[]): { mean: number; sd: number } {
  if (values.length === 0) return { mean: 0, sd: 0 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (values.length < 2) return { mean, sd: 0 };
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return { mean, sd: Math.sqrt(variance) };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function extractSleepHours(obs: ObservationRecord): number | null {
  if (obs.type_code === 'sleep_hours' && obs.value_num != null) return obs.value_num;
  if (obs.type_code === 'sleep_session') {
    if (obs.value_num != null) return round1(obs.value_num / 60);
    const totalMin = obs.value_json && typeof obs.value_json.total_min === 'number' ? obs.value_json.total_min : null;
    if (totalMin != null) return round1(totalMin / 60);
  }
  return null;
}

function extractNumericValue(obs: ObservationRecord, metric: 'hrv' | 'rhr' | 'sleep' | 'body_battery' | 'stress_avg' | 'readiness_score' | 'sleep_score'): number | null {
  if (metric === 'sleep') return extractSleepHours(obs);
  if (metric === 'sleep_score') {
    if (obs.type_code === 'sleep_score' && obs.value_num != null) return obs.value_num;
    if (obs.type_code === 'sleep_session' && obs.value_json && typeof obs.value_json.score === 'number') {
      return obs.value_json.score;
    }
    return null;
  }
  return obs.value_num ?? null;
}

function matchesMetric(obs: ObservationRecord, metric: 'hrv' | 'rhr' | 'sleep' | 'body_battery' | 'stress_avg' | 'readiness_score' | 'sleep_score'): boolean {
  if (metric === 'hrv') return HRV_CODES.has(obs.type_code);
  if (metric === 'rhr') return RHR_CODES.has(obs.type_code);
  if (metric === 'sleep') return SLEEP_DUR_CODES.has(obs.type_code);
  if (metric === 'sleep_score') return obs.type_code === 'sleep_score' || (obs.type_code === 'sleep_session' && obs.value_json != null && typeof obs.value_json.score === 'number');
  if (metric === 'body_battery') return obs.type_code === 'body_battery';
  if (metric === 'stress_avg') return obs.type_code === 'stress_avg';
  if (metric === 'readiness_score') return READINESS_SCORE_CODES.has(obs.type_code);
  return false;
}

/**
 * Computes a per-source+metric personal baseline strictly prior to `localDate` (28-42d window).
 * Never mixes different wearable sources (e.g. Apple Health SDNN vs Garmin/Whoop/Oura RMSSD).
 */
function buildSignalWithBaseline(
  primaryObs: ObservationRecord[],
  localDate: string,
  metric: 'hrv' | 'rhr' | 'sleep' | 'body_battery' | 'stress_avg' | 'readiness_score' | 'sleep_score',
  sdFloor: number,
  unit: string | null
): ReadinessSignalDetail | null {
  const todayCandidates = primaryObs.filter((o) => o.local_date === localDate && matchesMetric(o, metric));
  // Prefer sleep_session over sleep_hours if both present for same source, else first primary
  const todayObs =
    metric === 'sleep'
      ? todayCandidates.find((o) => o.type_code === 'sleep_session') ?? todayCandidates[0]
      : todayCandidates[0];
  if (!todayObs) return null;

  const val = extractNumericValue(todayObs, metric);
  if (val == null || !Number.isFinite(val)) return null;

  const source = todayObs.source;
  const vocab = getDeviceVocabulary(source);
  const baselineStart = addCalendarDays(localDate, -42);
  const rollingStart = addCalendarDays(localDate, -6);

  // Strictly SAME source and strictly prior to localDate for personal baseline
  const priorByDate = new Map<string, number>();
  const rollingByDate = new Map<string, number>();

  for (const obs of primaryObs) {
    if (obs.source !== source) continue;
    if (!matchesMetric(obs, metric)) continue;
    const v = extractNumericValue(obs, metric);
    if (v == null || !Number.isFinite(v)) continue;

    if (obs.local_date >= baselineStart && obs.local_date < localDate) {
      if (!priorByDate.has(obs.local_date)) priorByDate.set(obs.local_date, v);
    }
    if (obs.local_date >= rollingStart && obs.local_date <= localDate) {
      if (!rollingByDate.has(obs.local_date)) rollingByDate.set(obs.local_date, v);
    }
  }

  const priorVals = Array.from(priorByDate.values());
  const rollingVals = Array.from(rollingByDate.values());
  const baselineDays = priorVals.length;
  const { mean, sd } = meanAndSd(priorVals);
  const rollingMean = rollingVals.length > 0 ? round1(rollingVals.reduce((a, b) => a + b, 0) / rollingVals.length) : null;

  const hasBaseline = baselineDays >= 7;
  const delta = baselineDays >= 1 ? round1(val - mean) : null;
  const zScore = hasBaseline ? round1((val - mean) / Math.max(sd, sdFloor)) : null;

  const displayLabel =
    metric === 'hrv'
      ? vocab.hrv
      : metric === 'rhr'
        ? vocab.rhr
        : metric === 'sleep'
          ? vocab.sleep
          : metric === 'sleep_score'
            ? vocab.sleep_score
            : metric === 'body_battery'
              ? vocab.body_battery
              : metric === 'stress_avg'
                ? vocab.stress
                : vocab.readiness_score;

  return {
    source,
    value: round1(val),
    unit,
    baseline_mean: baselineDays >= 1 ? round1(mean) : null,
    baseline_sd: baselineDays >= 2 ? round1(sd) : null,
    rolling_7d_mean: rollingMean,
    baseline_days: baselineDays,
    z_score: zScore,
    delta,
    display_label: displayLabel,
  };
}

function isHardWorkoutType(wt?: string): boolean {
  return wt === 'hard' || wt === 'moderate';
}

function parseSubjectiveState(primaryObs: ObservationRecord[], localDate: string): {
  state: 'fresh' | 'normal' | 'tired' | 'sore' | 'sick';
  raw: string;
} | null {
  const todaySubj = primaryObs.filter((o) => o.local_date === localDate);
  const explicit = todaySubj.find((o) => o.type_code === 'subjective_readiness');
  if (explicit?.value_text) {
    const t = explicit.value_text.toLowerCase();
    if (/sick|ill|fever|flu|cold/.test(t)) return { state: 'sick', raw: explicit.value_text };
    if (/tired|exhaust|fatigue|drained|wrecked|heavy/.test(t)) return { state: 'tired', raw: explicit.value_text };
    if (/sore|ache|stiff/.test(t)) return { state: 'sore', raw: explicit.value_text };
    if (/fresh|great|strong|good/.test(t)) return { state: 'fresh', raw: explicit.value_text };
    return { state: 'normal', raw: explicit.value_text };
  }
  const soreness = todaySubj.find((o) => o.type_code === 'soreness' && o.value_num != null);
  if (soreness && soreness.value_num! >= 7) return { state: 'sore', raw: `soreness ${soreness.value_num}/10` };
  const energy = todaySubj.find((o) => o.type_code === 'energy' && o.value_num != null);
  if (energy && energy.value_num! <= 3) return { state: 'tired', raw: `energy ${energy.value_num}/10` };
  const note = todaySubj.find((o) => o.type_code === 'note' && o.value_text);
  if (note?.value_text) {
    const t = note.value_text.toLowerCase();
    if (/\b(sick|fever|ill|flu)\b/.test(t)) return { state: 'sick', raw: note.value_text };
    if (/\b(tired|exhausted|fatigued|drained|heavy legs)\b/.test(t)) return { state: 'tired', raw: note.value_text };
  }
  return null;
}

function checkConsecutiveGreenDays(
  primaryObs: ObservationRecord[],
  localDate: string,
  hrvSource: string | null,
  rhrSource: string | null,
  hrvMean: number | null,
  rhrMean: number | null
): number {
  let streak = 0;
  for (let offset = 1; offset <= 4; offset++) {
    const d = addCalendarDays(localDate, -offset);
    let ok = false;
    let bad = false;
    if (hrvSource && hrvMean != null) {
      const o = primaryObs.find((x) => x.local_date === d && x.source === hrvSource && HRV_CODES.has(x.type_code) && x.value_num != null);
      if (o) {
        if (o.value_num! >= hrvMean * 0.95) ok = true;
        else bad = true;
      }
    }
    if (rhrSource && rhrMean != null) {
      const o = primaryObs.find((x) => x.local_date === d && x.source === rhrSource && RHR_CODES.has(x.type_code) && x.value_num != null);
      if (o) {
        if (o.value_num! <= rhrMean + 2) ok = true;
        else bad = true;
      }
    }
    if (ok && !bad) streak++;
    else break;
  }
  return streak;
}

export interface ComputeDailyReadinessInput {
  userId: string;
  localDate: string;
  observations: ObservationRecord[];
  todayPlan?: PlanDay | null;
  dailyLoad?: DailyTrainingLoad[];
  nowIso?: string;
}

/**
 * Evaluates today's body check ("readiness") from wearable + subjective observations.
 * Returns null when there are no wearable/subjective signals for `localDate` so riders
 * without wearables never see a body check line or missing-sensor commentary.
 */
export function computeDailyReadiness(input: ComputeDailyReadinessInput): DailyReadinessRecord | null {
  const { userId, localDate, todayPlan, dailyLoad = [] } = input;
  const nowIso = input.nowIso ?? new Date().toISOString();
  const primaryObs = input.observations.filter((o) => o.is_primary !== false);

  const hrv = buildSignalWithBaseline(primaryObs, localDate, 'hrv', 5.0, 'ms');
  const rhr = buildSignalWithBaseline(primaryObs, localDate, 'rhr', 2.0, 'bpm');
  const sleep = buildSignalWithBaseline(primaryObs, localDate, 'sleep', 0.7, 'h');
  const sleepScore = buildSignalWithBaseline(primaryObs, localDate, 'sleep_score', 8, 'score');
  const bodyBattery = buildSignalWithBaseline(primaryObs, localDate, 'body_battery', 10, 'score');
  const stressAvg = buildSignalWithBaseline(primaryObs, localDate, 'stress_avg', 8, 'score');
  const readinessScore = buildSignalWithBaseline(primaryObs, localDate, 'readiness_score', 10, 'score');
  const hrvStatusObs = primaryObs.find((o) => o.local_date === localDate && o.type_code === 'hrv_status' && o.value_text);
  const subjective = parseSubjectiveState(primaryObs, localDate);

  // If no wearable or subjective signal exists for today, return null quietly
  if (!hrv && !rhr && !sleep && !sleepScore && !bodyBattery && !stressAvg && !readinessScore && !hrvStatusObs && !subjective) {
    return null;
  }

  const signals: Record<string, ReadinessSignalDetail> = {};
  if (hrv) signals.hrv = hrv;
  if (rhr) signals.rhr = rhr;
  if (sleep) signals.sleep = sleep;
  if (sleepScore) signals.sleep_score = sleepScore;
  if (bodyBattery) signals.body_battery = bodyBattery;
  if (stressAvg) signals.stress_avg = stressAvg;
  if (readinessScore) signals.readiness_score = readinessScore;
  if (hrvStatusObs?.value_text) {
    const vocab = getDeviceVocabulary(hrvStatusObs.source);
    signals.hrv_status = {
      source: hrvStatusObs.source,
      value: hrvStatusObs.value_text,
      baseline_days: hrv?.baseline_days ?? 0,
      display_label: vocab.hrv_status,
    };
  }
  if (subjective) {
    signals.subjective = {
      source: 'manual',
      value: subjective.state,
      baseline_days: 0,
      display_label: 'How you feel',
    };
  }

  // Pick dominant wearable source for phrasing vocabulary
  const primarySource =
    hrv?.source ??
    readinessScore?.source ??
    bodyBattery?.source ??
    rhr?.source ??
    sleep?.source ??
    hrvStatusObs?.source ??
    'manual';
  const vocab = getDeviceVocabulary(primarySource);

  const baselineDays = Math.max(
    hrv?.baseline_days ?? 0,
    rhr?.baseline_days ?? 0,
    sleep?.baseline_days ?? 0
  );
  const confidence: ReadinessConfidence =
    baselineDays >= 14 ? 'high' : baselineDays >= 7 ? 'medium' : 'low';

  const redReasons: string[] = [];
  const yellowReasons: string[] = [];
  const positiveNotes: string[] = [];

  // 1. Illness-like signature: RHR >= +7 bpm AND HRV well below baseline / low
  const rhrDelta = rhr?.delta ?? null;
  const rhrVal = typeof rhr?.value === 'number' ? rhr.value : null;
  const hrvVal = typeof hrv?.value === 'number' ? hrv.value : null;
  const hrvZ = hrv?.z_score ?? null;
  const rhrZ = rhr?.z_score ?? null;
  const sleepVal = typeof sleep?.value === 'number' ? sleep.value : null;
  const sleepZ = sleep?.z_score ?? null;
  const bbVal = typeof bodyBattery?.value === 'number' ? bodyBattery.value : null;
  const stressVal = typeof stressAvg?.value === 'number' ? stressAvg.value : null;
  const readyVal = typeof readinessScore?.value === 'number' ? readinessScore.value : null;
  const hrvStatusText = hrvStatusObs?.value_text?.trim() ?? null;
  const hrvStatusLower = hrvStatusText?.toLowerCase() ?? '';

  const hrvWellBelow =
    (hrvZ != null && hrvZ <= -1.2) ||
    (hrvVal != null && hrv?.baseline_mean != null && hrvVal <= hrv.baseline_mean * 0.8) ||
    hrvStatusLower === 'low' ||
    hrvStatusLower === 'poor';

  let illnessLike = false;
  if (rhrDelta != null && rhrDelta >= 7 && hrvWellBelow) {
    illnessLike = true;
    redReasons.push(
      `${rhr!.display_label} ${Math.round(rhrVal!)} (+${Math.round(rhrDelta)} above usual ${Math.round(rhr!.baseline_mean!)}) with low ${hrv ? hrv.display_label : vocab.hrv}`
    );
  }

  // 2. Per-signal evaluation (personal baseline when >=7d, population-safe when <7d)
  if (hrv && hrvVal != null) {
    const usualPart = hrv.baseline_mean != null && hrv.baseline_days >= 7 ? ` (usual ${Math.round(hrv.baseline_mean)})` : '';
    if (hrvZ != null && hrvZ <= -1.5) {
      redReasons.push(`${hrv.display_label} low at ${Math.round(hrvVal)} ms${usualPart}`);
    } else if (hrvZ != null && hrvZ <= -1.0) {
      yellowReasons.push(`${hrv.display_label} down at ${Math.round(hrvVal)} ms${usualPart}`);
    } else if (confidence === 'low' && hrvVal < 25) {
      redReasons.push(`${hrv.display_label} very low at ${Math.round(hrvVal)} ms`);
    } else if (confidence === 'low' && hrvVal < 32) {
      yellowReasons.push(`${hrv.display_label} on the low side at ${Math.round(hrvVal)} ms`);
    } else if (hrvStatusText && primarySource === 'garmin') {
      positiveNotes.push(`${vocab.hrv_status}: ${hrvStatusText}`);
    } else {
      positiveNotes.push(`${hrv.display_label} ${Math.round(hrvVal)} ms${usualPart}`);
    }
  } else if (hrvStatusText) {
    if (hrvStatusLower === 'poor') {
      redReasons.push(`${vocab.hrv_status}: ${hrvStatusText}`);
    } else if (hrvStatusLower === 'unbalanced' || hrvStatusLower === 'low') {
      yellowReasons.push(`${vocab.hrv_status}: ${hrvStatusText}`);
    } else {
      positiveNotes.push(`${vocab.hrv_status}: ${hrvStatusText}`);
    }
  }

  if (rhr && rhrVal != null) {
    const usualPart = rhr.baseline_mean != null && rhr.baseline_days >= 7 ? ` (usual ${Math.round(rhr.baseline_mean)})` : '';
    if (!illnessLike && ((rhrDelta != null && rhrDelta >= 6) || (rhrZ != null && rhrZ >= 1.8))) {
      redReasons.push(`${rhr.display_label} elevated at ${Math.round(rhrVal)}${usualPart}`);
    } else if (!illnessLike && ((rhrDelta != null && rhrDelta >= 4) || (rhrZ != null && rhrZ >= 1.2))) {
      yellowReasons.push(`${rhr.display_label} up at ${Math.round(rhrVal)}${usualPart}`);
    } else if (confidence === 'low' && rhrVal >= 78) {
      yellowReasons.push(`${rhr.display_label} elevated at ${Math.round(rhrVal)} bpm`);
    } else if (!illnessLike) {
      positiveNotes.push(`${rhr.display_label} ${Math.round(rhrVal)}${usualPart}`);
    }
  }

  if (sleep && sleepVal != null) {
    const usualPart = sleep.baseline_mean != null && sleep.baseline_days >= 7 ? ` (usual ${sleep.baseline_mean} h)` : '';
    if (sleepVal < 5.0 || (sleepZ != null && sleepZ <= -2.0)) {
      redReasons.push(`${sleep.display_label} short at ${sleepVal} h${usualPart}`);
    } else if (sleepVal < 6.0 || (sleepZ != null && sleepZ <= -1.2)) {
      yellowReasons.push(`${sleep.display_label} ${sleepVal} h${usualPart}`);
    } else {
      positiveNotes.push(`${sleep.display_label} ${sleepVal} h`);
    }
  }

  if (bodyBattery && bbVal != null) {
    if (bbVal < 25) {
      redReasons.push(`${bodyBattery.display_label} ${Math.round(bbVal)}`);
    } else if (bbVal < 45) {
      yellowReasons.push(`${bodyBattery.display_label} ${Math.round(bbVal)}`);
    } else if (bbVal >= 70) {
      positiveNotes.push(`${bodyBattery.display_label} ${Math.round(bbVal)}`);
    }
  }

  if (readinessScore && readyVal != null) {
    const unitSuffix = getDeviceVocabulary(readinessScore.source).readiness_unit;
    const labelWithVal = `${readinessScore.display_label} ${Math.round(readyVal)}${unitSuffix}`;
    if (readyVal < 25) {
      redReasons.push(labelWithVal);
    } else if (readyVal < 45) {
      yellowReasons.push(labelWithVal);
    } else {
      positiveNotes.push(labelWithVal);
    }
  }

  if (stressAvg && stressVal != null) {
    if (stressVal >= 65) {
      redReasons.push(`${stressAvg.display_label} high (${Math.round(stressVal)})`);
    } else if (stressVal >= 50) {
      yellowReasons.push(`${stressAvg.display_label} elevated (${Math.round(stressVal)})`);
    }
  }

  if (subjective) {
    if (subjective.state === 'sick') {
      redReasons.push('you reported feeling sick');
    } else if (subjective.state === 'tired') {
      yellowReasons.push('you reported feeling tired');
    } else if (subjective.state === 'sore') {
      yellowReasons.push('you reported feeling sore');
    }
  }

  // 3. Determine overall status (conservative rules)
  let status: ReadinessStatus = 'green';
  if (illnessLike || subjective?.state === 'sick' || redReasons.length >= 2) {
    status = 'red';
  } else if (redReasons.length === 1 || yellowReasons.length >= 1) {
    status = 'yellow';
  }

  // 4. Recommended action
  const wt = todayPlan?.workout_type;
  let recommendedAction: ReadinessAction = 'as_planned';
  if (status === 'red') {
    recommendedAction = wt === 'rest' ? 'as_planned' : 'recovery_or_rest';
  } else if (status === 'yellow') {
    if (isHardWorkoutType(wt)) {
      recommendedAction = 'downgrade_z2';
    } else if (wt === 'long') {
      recommendedAction = 'shorten';
    } else {
      recommendedAction = 'as_planned';
    }
  } else {
    // Green: NEVER make it harder from a single good night.
    // Only offer optional small add-on if >=3 consecutive green days, medium/high confidence, and TSB >= -10.
    const priorGreenStreak =
      confidence !== 'low'
        ? checkConsecutiveGreenDays(
            primaryObs,
            localDate,
            hrv?.source ?? null,
            rhr?.source ?? null,
            hrv?.baseline_mean ?? null,
            rhr?.baseline_mean ?? null
          )
        : 0;
    const latestLoad = dailyLoad.find((l) => l.local_date <= localDate);
    const tsbOk = latestLoad ? latestLoad.tsb >= -10 : true;
    if (priorGreenStreak >= 2 && tsbOk && wt && wt !== 'rest') {
      recommendedAction = 'optional_addon';
    }
  }

  // 5. Summary 0-100 score
  const score =
    readyVal != null
      ? Math.round(readyVal)
      : status === 'green'
        ? 85
        : status === 'yellow'
          ? 58
          : 28;

  // 6. Rider-facing headline in the device's own vocabulary (no internal jargon!)
  const reasons = [...redReasons, ...yellowReasons];
  const workoutLabel = todayPlan?.workout_title ?? 'Today’s ride';
  let headline: string;
  if (status === 'red') {
    const why = reasons.slice(0, 2).join(', ');
    headline =
      recommendedAction === 'recovery_or_rest'
        ? `Take it easy today: ${why}. Scaled to an easy recovery spin or rest.`
        : `Recovery day: ${why}. Rest is the right call today.`;
  } else if (status === 'yellow') {
    const why = reasons.slice(0, 2).join(', ');
    if (recommendedAction === 'downgrade_z2') {
      headline = `Recovery is a bit off (${why}). Swapped hard work to Zone 2 endurance.`;
    } else if (recommendedAction === 'shorten') {
      headline = `Recovery is a bit off (${why}). Trimmed today’s long ride to keep it sustainable.`;
    } else {
      headline = `Recovery is a bit off (${why}). Keep today’s easy spin gentle.`;
    }
  } else {
    const highlights = positiveNotes.slice(0, 3).join(', ');
    const actionCue =
      recommendedAction === 'optional_addon'
        ? `${workoutLabel} is on — legs have been green for a few days if you want an optional +15 min easy spin.`
        : isHardWorkoutType(wt)
          ? 'Intervals are on.'
          : `${workoutLabel} is on.`;
    headline = highlights
      ? `Recovered well: ${highlights}. ${actionCue}`
      : `Recovered well. ${actionCue}`;
  }

  return {
    user_id: userId,
    local_date: localDate,
    status,
    score,
    confidence,
    baseline_days: baselineDays,
    primary_source: primarySource,
    headline,
    reasons: reasons.length > 0 ? reasons : positiveNotes.slice(0, 3),
    signals,
    recommended_action: recommendedAction,
    adjustment_applied: false,
    rider_kept_original: false,
    derived_version: READINESS_DERIVED_VERSION,
    derived_at: nowIso,
  };
}

/**
 * Applies a yellow/red readiness adjustment to today's PlanDay, saving an exact snapshot
 * of the original workout on `planDay.readiness_adjustment` so "Keep original plan" is lossless.
 */
export function applyReadinessToPlanDay(
  planDay: PlanDay,
  readiness: DailyReadinessRecord,
  profile: RiderProfile,
  recentActivities: ActivityRecord[] = []
): { day: PlanDay; adjusted: boolean } {
  if (planDay.readiness_adjustment?.kept_original) {
    return { day: planDay, adjusted: false };
  }
  if (planDay.readiness_adjustment?.applied) {
    return { day: planDay, adjusted: true };
  }
  if (readiness.recommended_action === 'as_planned' || readiness.recommended_action === 'optional_addon') {
    return { day: planDay, adjusted: false };
  }
  if (planDay.workout_type === 'rest') {
    return { day: planDay, adjusted: false };
  }

  const orig = {
    original_workout_title: planDay.workout_title,
    original_workout_type: planDay.workout_type,
    original_target_duration_min: planDay.target_duration_min,
    original_fuel_day_type: planDay.fuel_day_type,
    original_notes: planDay.notes ?? null,
    original_prescription: planDay.prescription ?? null,
  };

  let nextTitle = planDay.workout_title;
  let nextType = planDay.workout_type;
  let nextDur = planDay.target_duration_min;
  let nextFuel = planDay.fuel_day_type;
  let nextNotes = planDay.notes ?? null;

  if (readiness.recommended_action === 'recovery_or_rest') {
    nextTitle = 'Easy Recovery Spin (or Rest)';
    nextType = 'easy';
    nextDur = Math.min(35, Math.max(20, planDay.target_duration_min));
    nextFuel = 'easy';
    nextNotes = `Adjusted from "${planDay.workout_title}" based on today’s body check: ${readiness.reasons.slice(0, 2).join(', ')}.`;
  } else if (readiness.recommended_action === 'downgrade_z2') {
    nextTitle = 'Zone 2 Endurance (Adjusted)';
    nextType = 'easy';
    nextDur = Math.min(60, planDay.target_duration_min);
    nextFuel = 'easy';
    nextNotes = `Scaled down from "${planDay.workout_title}" based on today’s body check: ${readiness.reasons.slice(0, 2).join(', ')}.`;
  } else if (readiness.recommended_action === 'shorten') {
    nextTitle = `${planDay.workout_title} (Shortened)`;
    nextDur = Math.max(60, Math.round((planDay.target_duration_min * 0.75) / 5) * 5);
    nextFuel = nextDur >= 90 ? 'long' : 'easy';
    nextNotes = `Trimmed from ${planDay.target_duration_min} min based on today’s body check: ${readiness.reasons.slice(0, 2).join(', ')}.`;
  }

  const nextDayBase: PlanDay = {
    ...planDay,
    workout_title: nextTitle,
    workout_type: nextType,
    target_duration_min: nextDur,
    fuel_day_type: nextFuel,
    notes: nextNotes,
  };
  const nextPrescription = buildRidePrescription({
    profile,
    workoutType: nextType,
    durationMin: nextDur,
    recentActivities,
  });

  return {
    day: {
      ...nextDayBase,
      prescription: nextPrescription,
      readiness_adjustment: {
        applied: true,
        kept_original: false,
        status: readiness.status,
        reason: readiness.reasons.slice(0, 2).join(', ') || readiness.headline,
        derived_version: readiness.derived_version,
        applied_at: readiness.derived_at,
        ...orig,
      },
    },
    adjusted: true,
  };
}

/**
 * Restores a readiness-adjusted PlanDay back to its exact original workout and marks
 * `kept_original: true` so the brief does not re-apply the adjustment today.
 */
export function revertReadinessAdjustment(planDay: PlanDay): { day: PlanDay; reverted: boolean } {
  const adj = planDay.readiness_adjustment;
  if (!adj || !adj.applied) {
    return { day: planDay, reverted: false };
  }
  return {
    day: {
      ...planDay,
      workout_title: adj.original_workout_title,
      workout_type: adj.original_workout_type,
      target_duration_min: adj.original_target_duration_min,
      fuel_day_type: adj.original_fuel_day_type,
      notes: adj.original_notes ?? null,
      prescription: adj.original_prescription ?? null,
      readiness_adjustment: {
        ...adj,
        applied: false,
        kept_original: true,
      },
    },
    reverted: true,
  };
}
