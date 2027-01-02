import type {
  ActivityRecord,
  PlanDay,
  RideMixPrefs,
  RideOptionKind,
  RideType,
  RideTypeSource,
  AdherenceStatus,
  PaceGroup,
  RidePrescription,
  RideRouteData,
  RouteSegment,
  WeatherSnapshot,
} from '@pedalcrew/coach-core';

export const CLUB_STALE_DAYS = 30;
export const ALLOWED_SINGLE_RIDE_TYPES = ['road', 'gravel', 'mtb'] as const;
export type SingleRideType = (typeof ALLOWED_SINGLE_RIDE_TYPES)[number];

export interface LocalClubRecord {
  id: string;
  area_key: string;
  city: string;
  lat?: number | null;
  lon?: number | null;
  name: string;
  url: string;
  calendar_url?: string | null;
  ride_types: SingleRideType[];
  organizer_kind: 'club' | 'organizer' | 'shop' | 'community';
  source: string;
  added_by_kind: 'rider' | 'host_assistant' | 'system';
  last_verified_at: string;
  notes?: string | null;
  dedupe_key: string;
}

export interface RiderClubMembershipRecord {
  id: string;
  user_id: string;
  club_id?: string | null;
  club_name: string;
  club_url?: string | null;
  calendar_url?: string | null;
  ride_types: SingleRideType[];
  source: string;
  status: 'active' | 'muted';
  created_at?: string;
}

export interface RideOptionPickRecord {
  id: string;
  user_id: string;
  plan_date: string;
  option_kind: RideOptionKind;
  ride_type?: RideType | null;
  title: string;
  organizer?: string | null;
  source_url?: string | null;
  registration_url?: string | null;
  distance_mi?: number | null;
  elevation_ft?: number | null;
  workout_intent?: string | null;
  why_it_fits?: string | null;
  plan_bundle_label?: string | null;
  event_id?: string | null;
  prescription?: RidePrescription | null;
  adherence_status?: AdherenceStatus | null;
  adherence_summary?: string | null;
  adherence_detail?: Record<string, unknown> | null;
  matched_activity_id?: string | null;
  start_time_local?: string | null;
  start_location?: string | null;
  route_url?: string | null;
  route_data?: RideRouteData | null;
  day_before_brief_sent_at?: string | null;
  morning_weather_snapshot?: WeatherSnapshot | null;
  morning_update_sent_at?: string | null;
  picked_at?: string;
}

export interface PastRouteSummary {
  title: string;
  local_date: string;
  distance_mi: number | null;
  elevation_ft: number | null;
  duration_min: number;
  sport: string;
}

export interface RideOptionInput {
  title: string;
  option_kind: RideOptionKind;
  ride_type?: string | null;
  workout_date?: string | null;
  date?: string | null;
  start_time?: string | null;
  start_location?: string | null;
  organizer?: string | null;
  distance_mi?: number | null;
  elevation_ft?: number | null;
  pace?: string | null;
  level?: string | null;
  registration_required?: boolean;
  registration_url?: string | null;
  route_url?: string | null;
  source_url?: string | null;
  why_it_fits?: string | null;
  notes?: string | null;
  segments?: RouteSegment[] | null;
  pace_groups?: PaceGroup[] | null;
}

export interface NormalizedRideOption {
  title: string;
  option_kind: RideOptionKind;
  ride_type: SingleRideType;
  workout_date: string | null;
  date: string | null;
  start_time: string | null;
  start_location: string | null;
  organizer: string | null;
  distance_mi: number | null;
  elevation_ft: number | null;
  pace: string | null;
  level: string | null;
  registration_required: boolean;
  registration_url: string | null;
  route_url: string | null;
  source_url: string | null;
  why_it_fits: string;
  notes: string | null;
  workout_title: string | null;
  workout_type: string | null;
  fit_score: number;
  dedupe_key: string;
  segments?: RouteSegment[];
  pace_groups?: PaceGroup[];
  prescription?: RidePrescription | null;
}

export interface WeekendPlanLegInput extends RideOptionInput {
  day_label?: string | null;
}

export interface WeekendPlanOptionInput {
  label: string;
  style?: RideOptionKind | 'mixed';
  summary?: string | null;
  legs: WeekendPlanLegInput[];
}

export interface NormalizedWeekendPlan {
  label: string;
  style: RideOptionKind | 'mixed';
  summary: string;
  legs: Array<NormalizedRideOption & { day_label: string }>;
  fit_score: number;
}

export interface RideTypeInferenceResult {
  ride_type: RideType | null;
  source: RideTypeSource | null;
  inferred_from: {
    counts: Record<SingleRideType, number>;
    total_classified: number;
    sample_sports: string[];
    clubs: string[];
  };
}

const GRAVEL_RE = /\b(gravel|cyclocross|cx|unpaved|dirt\s+road|fire\s+road|mixed[- ]surface)\b/i;
const MTB_RE = /\b(mtb|mountain\s*bike|mountain\s*biking|singletrack|single\s*track|enduro|downhill|trail\s+ride|xc\s+mtb|e-?mtb|duthie|tiger\s+mountain)\b/i;
const ROAD_RE = /\b(road|road\s*bike|road\s*cycling|tarmac|pavement|paved|peloton|criterium|crit|gran\s*fondo|fondo|century|supersix|ultegra|dura[- ]ace|domane|madone|roubaix|cervelo|sammamish\s+river\s+trail)\b/i;

export function normalizeRideType(raw?: string | null): RideType | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s === 'road' || s === 'road_cycling' || s === 'road_bike' || s === 'roadbiking' || s === 'ride' || s === 'cycling' || s === 'virtualride') {
    return 'road';
  }
  if (s === 'gravel' || s === 'gravelride' || s === 'gravel_ride' || s === 'gravel_cycling' || s === 'cx' || s === 'cyclocross') {
    return 'gravel';
  }
  if (s === 'mtb' || s === 'mountain' || s === 'mountain_bike' || s === 'mountainbikeride' || s === 'emountainbikeride' || s === 'trail') {
    return 'mtb';
  }
  if (s === 'mixed' || s === 'all' || s === 'any' || s === 'mix') {
    return 'mixed';
  }
  if (MTB_RE.test(s)) return 'mtb';
  if (GRAVEL_RE.test(s)) return 'gravel';
  if (ROAD_RE.test(s)) return 'road';
  return null;
}

export function normalizeSingleRideTypes(raw?: string[] | null, fallback: SingleRideType[] = ['road']): SingleRideType[] {
  if (!Array.isArray(raw) || raw.length === 0) return [...fallback];
  const out = new Set<SingleRideType>();
  for (const item of raw) {
    const n = normalizeRideType(item);
    if (n === 'road' || n === 'gravel' || n === 'mtb') out.add(n);
    else if (n === 'mixed') {
      out.add('road');
      out.add('gravel');
      out.add('mtb');
    }
  }
  return out.size > 0 ? Array.from(out) : [...fallback];
}

export function classifyTextRideType(text: string): SingleRideType | null {
  if (!text) return null;
  if (MTB_RE.test(text)) return 'mtb';
  if (GRAVEL_RE.test(text)) return 'gravel';
  if (ROAD_RE.test(text)) return 'road';
  return null;
}

export function inferRideTypeFromHistory(
  activities: ActivityRecord[],
  memberships: RiderClubMembershipRecord[] = [],
  profileGear?: Record<string, unknown> | null
): RideTypeInferenceResult {
  const counts: Record<SingleRideType, number> = { road: 0, gravel: 0, mtb: 0 };
  const sampleSports = new Set<string>();
  const clubNames: string[] = [];

  for (const act of activities) {
    const raw = (act.raw_payload && typeof act.raw_payload === 'object' ? act.raw_payload : {}) as Record<string, unknown>;
    const rawSport = typeof raw.sport_type === 'string' ? raw.sport_type : typeof raw.type === 'string' ? raw.type : '';
    const gearName = typeof raw.gear_name === 'string' ? raw.gear_name : typeof raw.bike_name === 'string' ? raw.bike_name : '';
    const sportLabel = rawSport || act.sport || '';
    if (sportLabel) sampleSports.add(sportLabel);

    const combinedText = [rawSport, gearName, act.title ?? '', ...(act.tags ?? [])].join(' ');
    let detected: SingleRideType | null = null;
    if (MTB_RE.test(combinedText)) detected = 'mtb';
    else if (GRAVEL_RE.test(combinedText)) detected = 'gravel';
    else {
      const fromSport = normalizeRideType(rawSport || act.sport);
      if (fromSport === 'road' || fromSport === 'gravel' || fromSport === 'mtb') {
        detected = fromSport;
      } else if (ROAD_RE.test(combinedText)) {
        detected = 'road';
      }
    }
    if (detected) counts[detected]++;
  }

  if (profileGear && typeof profileGear === 'object') {
    const gearType = classifyTextRideType(JSON.stringify(profileGear));
    if (gearType && counts.road + counts.gravel + counts.mtb === 0) {
      counts[gearType]++;
    }
  }

  const clubCounts: Record<SingleRideType, number> = { road: 0, gravel: 0, mtb: 0 };
  for (const m of memberships) {
    if (m.status !== 'active') continue;
    clubNames.push(m.club_name);
    for (const rt of m.ride_types ?? []) {
      if (rt === 'road' || rt === 'gravel' || rt === 'mtb') clubCounts[rt]++;
    }
  }

  const totalActs = counts.road + counts.gravel + counts.mtb;
  if (totalActs > 0) {
    const entries = (['road', 'gravel', 'mtb'] as SingleRideType[]).map((k) => [k, counts[k]] as const);
    entries.sort((a, b) => b[1] - a[1]);
    const [topType, topCount] = entries[0];
    const [, secondCount] = entries[1];
    const topShare = topCount / totalActs;
    const secondShare = secondCount / totalActs;
    const rideType: RideType = topShare >= 0.8 || secondShare < 0.2 ? topType : 'mixed';
    return {
      ride_type: rideType,
      source: 'inferred_history',
      inferred_from: {
        counts,
        total_classified: totalActs,
        sample_sports: Array.from(sampleSports).slice(0, 6),
        clubs: clubNames.slice(0, 6),
      },
    };
  }

  const totalClubSignals = clubCounts.road + clubCounts.gravel + clubCounts.mtb;
  if (totalClubSignals > 0) {
    const activeTypes = (['road', 'gravel', 'mtb'] as SingleRideType[]).filter((k) => clubCounts[k] > 0);
    return {
      ride_type: activeTypes.length === 1 ? activeTypes[0] : 'mixed',
      source: 'inferred_clubs',
      inferred_from: {
        counts: clubCounts,
        total_classified: totalClubSignals,
        sample_sports: [],
        clubs: clubNames.slice(0, 6),
      },
    };
  }

  return {
    ride_type: null,
    source: null,
    inferred_from: {
      counts: { road: 0, gravel: 0, mtb: 0 },
      total_classified: 0,
      sample_sports: [],
      clubs: [],
    },
  };
}

export function resolveOptionRideType(opt: { ride_type?: string | null; title?: string; notes?: string | null }, fallback: RideType | null): SingleRideType {
  const explicit = normalizeRideType(opt.ride_type);
  if (explicit === 'road' || explicit === 'gravel' || explicit === 'mtb') return explicit;
  const textSignal = classifyTextRideType((opt.title ?? '') + ' ' + (opt.notes ?? ''));
  if (textSignal) return textSignal;
  if (fallback === 'road' || fallback === 'gravel' || fallback === 'mtb') return fallback;
  return 'road';
}

export function matchesStrictRideType(
  opt: { ride_type?: string | null; title?: string; notes?: string | null },
  riderRideType: RideType | null | undefined
): boolean {
  if (!riderRideType || riderRideType === 'mixed') return true;
  const textSignal = classifyTextRideType((opt.title ?? '') + ' ' + (opt.notes ?? ''));
  if (textSignal && textSignal !== riderRideType) return false;
  const explicit = normalizeRideType(opt.ride_type);
  if (explicit && explicit !== 'mixed' && explicit !== riderRideType) return false;
  return true;
}

export function clubMatchesRideType(clubRideTypes: string[], riderRideType: RideType | null | undefined): boolean {
  if (!riderRideType || riderRideType === 'mixed') return true;
  return clubRideTypes.some((rt) => normalizeRideType(rt) === riderRideType);
}

export function isClubStale(lastVerifiedAt: string | null | undefined, nowMs = Date.now(), maxAgeDays = CLUB_STALE_DAYS): boolean {
  if (!lastVerifiedAt) return true;
  const ts = Date.parse(lastVerifiedAt);
  if (!Number.isFinite(ts)) return true;
  return nowMs - ts > maxAgeDays * 86_400_000;
}

export function normalizeClubDedupeKey(areaKey: string, name: string, url?: string | null): string {
  const cleanName = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (url) {
    try {
      const u = new URL(url.trim());
      const host = u.hostname.replace(/^www\./i, '').toLowerCase();
      return areaKey + '|' + cleanName + '|' + host;
    } catch {
      // ignore
    }
  }
  return areaKey + '|' + cleanName;
}

export function extractPastRoutes(activities: ActivityRecord[], limit = 8): PastRouteSummary[] {
  const seen = new Set<string>();
  const routes: PastRouteSummary[] = [];
  const sorted = [...activities]
    .filter((a) => !a.indoor && (a.title?.trim() || (a.distance_m ?? 0) > 5000))
    .sort((a, b) => b.local_date.localeCompare(a.local_date));

  for (const a of sorted) {
    const title = (a.title?.trim() || 'Outdoor ride').slice(0, 80);
    const key = title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seen.has(key)) continue;
    seen.add(key);
    routes.push({
      title,
      local_date: a.local_date,
      distance_mi: a.distance_m != null && a.distance_m > 0 ? Math.round((a.distance_m / 1609.344) * 10) / 10 : null,
      elevation_ft: a.elevation_gain_m != null && a.elevation_gain_m > 0 ? Math.round(a.elevation_gain_m * 3.28084) : null,
      duration_min: Math.round(a.duration_s / 60),
      sport: a.sport,
    });
    if (routes.length >= limit) break;
  }
  return routes;
}

export function computeMixWeights(
  savedPrefs?: RideMixPrefs | null,
  picks: RideOptionPickRecord[] = []
): { organized: number; club: number; solo: number; total_picks: number } {
  const counts = {
    organized: Number(savedPrefs?.organized ?? 0),
    club: Number(savedPrefs?.club ?? 0),
    solo: Number(savedPrefs?.solo ?? 0),
  };
  if (counts.organized + counts.club + counts.solo === 0 && picks.length > 0) {
    for (const p of picks) {
      if (p.option_kind === 'organized' || p.option_kind === 'club' || p.option_kind === 'solo') {
        counts[p.option_kind]++;
      }
    }
  }
  const total = counts.organized + counts.club + counts.solo;
  if (total === 0) {
    return { organized: 1, club: 1, solo: 1, total_picks: 0 };
  }
  return {
    organized: Math.round((1 + (counts.organized / total) * 0.5) * 100) / 100,
    club: Math.round((1 + (counts.club / total) * 0.5) * 100) / 100,
    solo: Math.round((1 + (counts.solo / total) * 0.5) * 100) / 100,
    total_picks: total,
  };
}

export function bumpMixPrefs(current: RideMixPrefs | null | undefined, kind: RideOptionKind): RideMixPrefs {
  const next: RideMixPrefs = {
    organized: Number(current?.organized ?? 0),
    club: Number(current?.club ?? 0),
    solo: Number(current?.solo ?? 0),
  };
  next[kind] = (next[kind] ?? 0) + 1;
  return next;
}

function estimateTargetMiles(workout: PlanDay | undefined): number | null {
  if (!workout || !workout.target_duration_min || workout.workout_type === 'rest') return null;
  const mph = workout.workout_type === 'easy' ? 13.5 : workout.workout_type === 'hard' ? 15.5 : 15;
  return Math.round((workout.target_duration_min / 60) * mph);
}

function findClosestPastRoute(pastRoutes: PastRouteSummary[], distanceMi: number | null): PastRouteSummary | null {
  if (pastRoutes.length === 0) return null;
  if (distanceMi == null) return pastRoutes[0];
  let best: PastRouteSummary | null = null;
  let bestDiff = Infinity;
  for (const r of pastRoutes) {
    if (r.distance_mi == null) continue;
    const diff = Math.abs(r.distance_mi - distanceMi);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = r;
    }
  }
  return best ?? pastRoutes[0];
}

export function buildWhyItFits(
  opt: {
    option_kind: RideOptionKind;
    distance_mi: number | null;
    elevation_ft: number | null;
    title: string;
    organizer: string | null;
  },
  workout: PlanDay | undefined,
  pastRoutes: PastRouteSummary[]
): string {
  const parts: string[] = [];
  if (workout) {
    const durStr = workout.target_duration_min >= 60
      ? String(Math.round((workout.target_duration_min / 60) * 10) / 10) + ' h'
      : String(workout.target_duration_min) + ' min';
    parts.push('Fits ' + workout.local_date + '’s ' + durStr + ' ' + workout.workout_title.toLowerCase());
  } else {
    parts.push(
      opt.option_kind === 'organized'
        ? 'Organized ride with route support'
        : opt.option_kind === 'club'
          ? 'Group ride with a local crew'
          : 'Flexible solo route on your schedule'
    );
  }

  const ref = findClosestPastRoute(pastRoutes, opt.distance_mi);
  if (ref && ref.title.toLowerCase() !== opt.title.toLowerCase()) {
    if (opt.elevation_ft != null && ref.elevation_ft != null && opt.elevation_ft > ref.elevation_ft + 400) {
      parts.push('like your ' + ref.title + ' with extra climbing (+' + opt.elevation_ft.toLocaleString() + ' ft)');
    } else if (opt.distance_mi != null && ref.distance_mi != null && opt.distance_mi > ref.distance_mi + 6) {
      parts.push('builds past your ' + ref.title + ' (' + ref.distance_mi + ' mi)');
    } else if (workout?.workout_type === 'easy' && (opt.elevation_ft == null || opt.elevation_ft < 900)) {
      parts.push('flat, low-stress spin similar to ' + ref.title);
    } else {
      parts.push('similar feel to your ' + ref.title);
    }
  } else if (workout?.workout_type === 'hard' && opt.elevation_ft != null && opt.elevation_ft >= 1500) {
    parts.push('adds ' + opt.elevation_ft.toLocaleString() + ' ft of climbing for the hard session');
  } else if (workout?.workout_type === 'easy' && (opt.elevation_ft == null || opt.elevation_ft < 800)) {
    parts.push('flat and quiet for easy recovery');
  }

  return parts.join(' — ') + '.';
}

export function scoreRideOption(
  opt: {
    option_kind: RideOptionKind;
    distance_mi: number | null;
    elevation_ft: number | null;
    organizer: string | null;
  },
  workout: PlanDay | undefined,
  mixWeights: { organized: number; club: number; solo: number },
  myClubNames: string[]
): number {
  let score = 50;
  const targetMi = estimateTargetMiles(workout);
  if (targetMi != null && opt.distance_mi != null) {
    const ratioDiff = Math.abs(opt.distance_mi - targetMi) / Math.max(targetMi, 10);
    score += Math.max(0, 25 - ratioDiff * 30);
  }
  if (workout?.workout_type === 'hard' && opt.elevation_ft != null && opt.elevation_ft >= 1500) {
    score += 12;
  } else if (workout?.workout_type === 'easy' && (opt.elevation_ft == null || opt.elevation_ft <= 800)) {
    score += 10;
  } else if (workout?.workout_type === 'long' && opt.distance_mi != null && opt.distance_mi >= 30) {
    score += 10;
  }
  if (opt.organizer && myClubNames.some((c) => opt.organizer!.toLowerCase().includes(c.toLowerCase()))) {
    score += 10;
  }
  const mult = mixWeights[opt.option_kind] ?? 1;
  return Math.round(score * mult * 10) / 10;
}

function isValidHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateAndRankRideOptions(
  inputs: RideOptionInput[],
  ctx: {
    todayIso: string;
    riderRideType: RideType | null;
    targetWorkouts: PlanDay[];
    pastRoutes: PastRouteSummary[];
    mixWeights: { organized: number; club: number; solo: number };
    myClubNames: string[];
  }
): {
  accepted: NormalizedRideOption[];
  rejected_ride_type_count: number;
  rejected_past_count: number;
  rejected_invalid_count: number;
  deduped_count: number;
} {
  const workoutByDate = new Map(ctx.targetWorkouts.map((w) => [w.local_date, w]));
  const seen = new Set<string>();
  const accepted: NormalizedRideOption[] = [];
  let rejected_ride_type_count = 0;
  let rejected_past_count = 0;
  let rejected_invalid_count = 0;
  let deduped_count = 0;

  for (const raw of inputs) {
    const title = raw.title?.trim();
    const kind = raw.option_kind;
    if (!title || (kind !== 'organized' && kind !== 'club' && kind !== 'solo')) {
      rejected_invalid_count++;
      continue;
    }
    if (!matchesStrictRideType(raw, ctx.riderRideType)) {
      rejected_ride_type_count++;
      continue;
    }
    const date = raw.date?.trim() || raw.workout_date?.trim() || null;
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < ctx.todayIso) {
      rejected_past_count++;
      continue;
    }
    const sourceUrl = isValidHttpUrl(raw.source_url) ? raw.source_url!.trim() : null;
    const routeUrl = isValidHttpUrl(raw.route_url) ? raw.route_url!.trim() : null;
    const regUrl = isValidHttpUrl(raw.registration_url) ? raw.registration_url!.trim() : null;
    if (kind !== 'solo' && !sourceUrl && !regUrl) {
      rejected_invalid_count++;
      continue;
    }

    const workoutDate = raw.workout_date?.trim() || date || ctx.targetWorkouts[0]?.local_date || null;
    const workout = workoutDate ? workoutByDate.get(workoutDate) : ctx.targetWorkouts[0];
    const resolvedType = resolveOptionRideType(raw, ctx.riderRideType);
    const distanceMi = typeof raw.distance_mi === 'number' && Number.isFinite(raw.distance_mi) && raw.distance_mi >= 0 ? Math.round(raw.distance_mi * 10) / 10 : null;
    const elevationFt = typeof raw.elevation_ft === 'number' && Number.isFinite(raw.elevation_ft) && raw.elevation_ft >= 0 ? Math.round(raw.elevation_ft) : null;
    const organizer = raw.organizer?.trim() || null;

    const dedupeKey = kind + '|' + (date ?? 'any') + '|' + title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seen.has(dedupeKey)) {
      deduped_count++;
      continue;
    }
    seen.add(dedupeKey);

    const why = raw.why_it_fits?.trim() || buildWhyItFits({ option_kind: kind, distance_mi: distanceMi, elevation_ft: elevationFt, title, organizer }, workout, ctx.pastRoutes);
    const fitScore = scoreRideOption({ option_kind: kind, distance_mi: distanceMi, elevation_ft: elevationFt, organizer }, workout, ctx.mixWeights, ctx.myClubNames);

    accepted.push({
      title,
      option_kind: kind,
      ride_type: resolvedType,
      workout_date: workoutDate,
      date,
      start_time: raw.start_time?.trim() || null,
      start_location: raw.start_location?.trim() || null,
      organizer,
      distance_mi: distanceMi,
      elevation_ft: elevationFt,
      pace: raw.pace?.trim() || null,
      level: raw.level?.trim() || null,
      registration_required: Boolean(raw.registration_required || regUrl),
      registration_url: regUrl,
      route_url: routeUrl,
      source_url: sourceUrl || routeUrl || regUrl,
      why_it_fits: why,
      notes: raw.notes?.trim() || null,
      workout_title: workout?.workout_title ?? null,
      workout_type: workout?.workout_type ?? null,
      fit_score: fitScore,
      dedupe_key: dedupeKey,
      ...(Array.isArray(raw.segments) && raw.segments.length > 0 ? { segments: raw.segments } : {}),
      ...(Array.isArray(raw.pace_groups) && raw.pace_groups.length > 0 ? { pace_groups: raw.pace_groups } : {}),
    });
  }

  accepted.sort((a, b) => b.fit_score - a.fit_score);
  return { accepted, rejected_ride_type_count, rejected_past_count, rejected_invalid_count, deduped_count };
}

export function validateAndFilterWeekendPlans(
  plans: WeekendPlanOptionInput[] | undefined,
  ctx: {
    todayIso: string;
    riderRideType: RideType | null;
    targetWorkouts: PlanDay[];
    pastRoutes: PastRouteSummary[];
    mixWeights: { organized: number; club: number; solo: number };
    myClubNames: string[];
  }
): { plans: NormalizedWeekendPlan[]; rejected_ride_type_count: number } {
  if (!Array.isArray(plans) || plans.length === 0) {
    return { plans: [], rejected_ride_type_count: 0 };
  }
  const out: NormalizedWeekendPlan[] = [];
  let rejectedRideType = 0;

  for (const plan of plans) {
    const label = plan.label?.trim();
    if (!label || !Array.isArray(plan.legs) || plan.legs.length === 0) continue;
    const legsRes = validateAndRankRideOptions(plan.legs, ctx);
    rejectedRideType += legsRes.rejected_ride_type_count;
    if (legsRes.accepted.length === 0) continue;

    const byKey = new Map(legsRes.accepted.map((l) => [l.dedupe_key, l]));
    const orderedLegs: Array<NormalizedRideOption & { day_label: string }> = [];
    for (const rawLeg of plan.legs) {
      const date = rawLeg.date?.trim() || rawLeg.workout_date?.trim() || null;
      const key = rawLeg.option_kind + '|' + (date ?? 'any') + '|' + (rawLeg.title ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const norm = byKey.get(key);
      if (norm) {
        orderedLegs.push({
          ...norm,
          day_label: rawLeg.day_label?.trim() || (norm.workout_date ? formatShortWeekday(norm.workout_date) : 'Ride'),
        });
      }
    }
    if (orderedLegs.length === 0) continue;

    const avgScore = Math.round((orderedLegs.reduce((s, l) => s + l.fit_score, 0) / orderedLegs.length) * 10) / 10;
    const summary =
      plan.summary?.trim() ||
      orderedLegs.map((l) => l.day_label + ': ' + l.title + (l.distance_mi != null ? ' (' + l.distance_mi + ' mi)' : '')).join(' · ');

    out.push({
      label,
      style: plan.style ?? orderedLegs[0].option_kind,
      summary,
      legs: orderedLegs,
      fit_score: avgScore,
    });
  }

  out.sort((a, b) => b.fit_score - a.fit_score);
  return { plans: out, rejected_ride_type_count: rejectedRideType };
}

function formatShortWeekday(iso: string): string {
  const d = new Date(iso + 'T12:00:00Z');
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
}

export function computeUpcomingWeekendDates(todayIso: string): { saturday: string; sunday: string } {
  const d = new Date(todayIso + 'T12:00:00Z');
  const dow = d.getUTCDay();
  const daysToSat = dow === 0 ? 6 : 6 - dow;
  const sat = new Date(d.getTime() + daysToSat * 86_400_000);
  const sun = new Date(sat.getTime() + 86_400_000);
  return {
    saturday: sat.toISOString().slice(0, 10),
    sunday: sun.toISOString().slice(0, 10),
  };
}

export function buildWeekendPreviewRoutine(timezone = 'America/Los_Angeles', city?: string | null) {
  const areaHint = city ? ' near ' + city : '';
  return {
    id: 'weekend_preview',
    title: 'Weekend ride preview (Wed + Fri nudge)',
    default_on: true,
    requires_rider_ok: false,
    schedule: 'Every Wednesday at 18:00 (' + timezone + ') — plus a quiet Friday 12:00 check only if nothing is picked yet',
    time_local: '18:00',
    day_of_week: 'Wednesday',
    friday_nudge_time_local: '12:00',
    timezone,
    prompt:
      'Every Wednesday at 18:00 (' + timezone + '): (1) Call Pedal Crew get_ride_options({ scope: "weekend", include_plans: true }) to get my weekend workouts, strict ride type, saved home city, known local clubs (and whether any are stale >30 days), and my past routes. (2) If the area has no clubs yet or any club is stale, search the web for real public cycling clubs and organized ride calendars' + areaHint + ' matching my strict ride type, and save them via Pedal Crew add_club. (3) Check each club’s calendar page plus Strava route suggestions / Ride with GPS for upcoming weekend options that match each workout’s distance, climbing, and surface — strictly my ride type only. (4) Call Pedal Crew show_ride_options with 3 alternative weekend plans (e.g., Organized, Group/Club, Solo) and individual options, then message me the summary so I have time to register before Friday. Also run a light check Friday at 12:00 (' + timezone + '): call get_ride_options({ scope: "weekend" }); if has_weekend_pick is true, skip quietly without messaging me; only if nothing is picked yet, send a short one-line reminder.',
    skip_friday_if_picked: true,
  };
}
