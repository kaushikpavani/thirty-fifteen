/**
 * Profile Evolution, Setup Versioning, Inference & 1-Question-Per-Day Backfill Engine.
 *
 * Existing riders never redo onboarding or reconnect when setup changes:
 *   1. Setup version per rider (rider_profiles.setup_version, currently v4)
 *   2. Field registry declaring introduced_in_version, features, infer(), and 1-tap questions
 *   3. Lazy automatic conversion of legacy answers (e.g. "Ride my first 60-mile ride" -> Ride farther, 60 miles)
 *   4. Infer first with provenance (inferred vs rider vs converted) — never overwrite rider-given values
 *   5. At most 1 backfill question per day across all surfaces, with 30-day (1st skip) & permanent (2nd skip) suppression
 *   6. One-time "What's new" line in the next brief for riders with setup_version < CURRENT_SETUP_VERSION
 *   7. Strict separation from ride_account_statuses and external_connections
 */

import {
  ONBOARDING_GOAL_LABEL,
  classifyGoal,
  parseGoalDistance,
  type ActivityRecord,
  type AgeRange,
  type EventRecord,
  type FieldProvenanceEntry,
  type GoalRecord,
  type ObservationRecord,
  type ProfileQuestionLogRecord,
  type ProfileQuestionSurface,
  type RideType,
  type RiderProfile,
  type RiderSex,
  type UnitSystem,
} from '@pedalcrew/coach-core';
import { inferUnitSystemFromTimezone } from './onboardingState';
import {
  inferRideTypeFromHistory,
  type RideOptionPickRecord,
  type RiderClubMembershipRecord,
} from './rideOptions';
import type { LocalRideResultRecord, PedalCrewStore } from './store';

export const CURRENT_SETUP_VERSION = 4;
export const SKIP_COOLDOWN_DAYS = 30;
export const PERMANENT_SKIP_THRESHOLD = 2;

export interface SetupVersionEntry {
  version: number;
  commit: string;
  label: string;
}

export const SETUP_VERSION_HISTORY: readonly SetupVersionEntry[] = [
  { version: 1, commit: 'initial', label: 'Original onboarding (free-text / road goals, weekly hours)' },
  { version: 2, commit: 'ed20893', label: 'Quick Setup with optional age range and sex' },
  { version: 3, commit: 'bcf3a9a', label: 'Bike-neutral goals, How far? follow-up, and first ride idea' },
  { version: 4, commit: '4d0bc4e', label: 'Defaults-on routines and ride account automation' },
] as const;

export interface WhatsNewEntry {
  version: number;
  line: string;
  summary: string;
}

export const WHATS_NEW_CHANGELOG: readonly WhatsNewEntry[] = [
  {
    version: 2,
    line: 'New: optional age and sex settings for sharper heart-rate zones.',
    summary: 'Age & sex for HR zones',
  },
  {
    version: 3,
    line: 'New: bike-neutral goals for road, gravel, and mountain riders.',
    summary: 'Bike-neutral goals',
  },
  {
    version: 4,
    line: 'New: weekend ride ideas matched to your plan, pre-ride briefings, and automatic ride account setup.',
    summary: 'Weekend ride ideas, pre-ride briefings & defaults-on setup',
  },
] as const;

export type ProfileFieldId =
  | 'goal'
  | 'goal_type'
  | 'target_distance'
  | 'target_date'
  | 'weekly_commitment'
  | 'age_range'
  | 'sex'
  | 'ride_type'
  | 'city'
  | 'weight_kg'
  | 'ftp_w'
  | 'max_hr_bpm'
  | 'units';

export type FeatureKey =
  | 'plan'
  | 'today_brief'
  | 'hr_zones'
  | 'power_zones'
  | 'ride_options'
  | 'local_rides'
  | 'pre_ride_brief'
  | 'fueling'
  | 'units';

export interface ProfileEvolutionContext {
  profile: RiderProfile;
  goals: GoalRecord[];
  events: EventRecord[];
  activities: ActivityRecord[];
  observations: ObservationRecord[];
  memberships: RiderClubMembershipRecord[];
  ridePicks: RideOptionPickRecord[];
  localRides: LocalRideResultRecord[];
  now: Date;
}

export interface InferredFieldResult {
  patch: Partial<RiderProfile>;
  valueSummary: string;
  inferredFrom: string;
}

export interface ProfileQuestionOption {
  label: string;
  value: string | number;
  short_label?: string;
  tool_args: Record<string, unknown>;
}

export interface ProfileQuestionSpec {
  prompt: string;
  why: string;
  options: Array<{
    label: string;
    value: string | number;
    short_label?: string;
    profilePatch: Record<string, unknown>;
  }>;
  confirmation: (value: string | number) => string;
}

export interface ProfileFieldSpec {
  id: ProfileFieldId;
  introduced_in_version: number;
  features: FeatureKey[];
  context_triggers: ProfileQuestionSurface[];
  priority: number;
  isPresent: (ctx: ProfileEvolutionContext) => boolean;
  isFeatureUsed?: (ctx: ProfileEvolutionContext, surface: ProfileQuestionSurface) => boolean;
  infer?: (ctx: ProfileEvolutionContext) => InferredFieldResult | null;
  question?: ProfileQuestionSpec;
}

export interface ProfileQuestionCard {
  field_id: ProfileFieldId;
  surface: ProfileQuestionSurface;
  prompt: string;
  why: string;
  save_tool: 'set_profile';
  options: ProfileQuestionOption[];
  skip_tool_args: {
    skip_question_field: ProfileFieldId;
    question_surface: ProfileQuestionSurface;
  };
}

export interface WhatsNewBanner {
  version: number;
  from_version: number;
  line: string;
}

export interface ProfileEvolutionResult {
  profile: RiderProfile;
  goals: GoalRecord[];
  converted_goals: Array<{ goal_id: string; before_title: string; after_title: string; measure: string }>;
  inferred_fields: Array<{ field_id: ProfileFieldId; value: string; inferred_from: string }>;
  whats_new: WhatsNewBanner | null;
  profile_question: ProfileQuestionCard | null;
}

function activeGoalsOf(goals: GoalRecord[]): GoalRecord[] {
  return goals.filter((g) => g.status === 'active');
}

function latestObservationNumber(observations: ObservationRecord[], typeCode: string): ObservationRecord | null {
  const hits = observations
    .filter((o) => o.type_code === typeCode && o.is_primary !== false && typeof o.value_num === 'number' && Number.isFinite(o.value_num))
    .sort((a, b) => String(b.start_at).localeCompare(String(a.start_at)));
  return hits[0] ?? null;
}

function isRiderLocked(profile: RiderProfile, fieldId: ProfileFieldId): boolean {
  const prov = profile.field_provenance?.[fieldId];
  return prov?.source === 'rider';
}

export const PROFILE_FIELDS: readonly ProfileFieldSpec[] = [
  {
    id: 'goal',
    introduced_in_version: 1,
    features: ['plan', 'today_brief'],
    context_triggers: [],
    priority: 100,
    isPresent: (ctx) => activeGoalsOf(ctx.goals).length > 0,
  },
  {
    id: 'goal_type',
    introduced_in_version: 3,
    features: ['plan', 'ride_options'],
    context_triggers: [],
    priority: 95,
    isPresent: (ctx) => {
      const ag = activeGoalsOf(ctx.goals);
      if (ag.length === 0) return true;
      return ag.every((g) => {
        const params = (g.measure_params ?? {}) as Record<string, unknown>;
        return typeof params.onboarding_goal === 'string' || ['distance', 'performance', 'event', 'fitness', 'consistency'].includes(g.measure);
      });
    },
  },
  {
    id: 'target_distance',
    introduced_in_version: 3,
    features: ['plan', 'fueling'],
    context_triggers: [],
    priority: 90,
    isPresent: (ctx) => {
      const distGoals = activeGoalsOf(ctx.goals).filter((g) => classifyGoal(g).kind === 'distance');
      if (distGoals.length === 0) return true;
      return distGoals.every((g) => {
        const params = (g.measure_params ?? {}) as Record<string, unknown>;
        return params.target_distance_value != null || params.adventure === true || parseGoalDistance(g.title) != null;
      });
    },
  },
  {
    id: 'target_date',
    introduced_in_version: 1,
    features: ['plan'],
    context_triggers: [],
    priority: 85,
    isPresent: (ctx) =>
      activeGoalsOf(ctx.goals).some((g) => Boolean(g.deadline)) ||
      ctx.events.some((e) => e.status === 'planned' && Boolean(e.event_date)),
  },
  {
    id: 'ride_type',
    introduced_in_version: 3,
    features: ['ride_options', 'local_rides'],
    context_triggers: ['ride_options', 'today_brief'],
    priority: 80,
    isPresent: (ctx) => Boolean(ctx.profile.ride_type),
    isFeatureUsed: (ctx, surface) =>
      surface === 'ride_options' || ctx.memberships.length > 0 || ctx.ridePicks.length > 0 || ctx.localRides.length > 0,
    infer: (ctx) => {
      const res = inferRideTypeFromHistory(ctx.activities, ctx.memberships, ctx.profile.gear);
      if (!res.ride_type || !res.source) return null;
      return {
        patch: {
          ride_type: res.ride_type,
          ride_type_source: res.source,
          ride_type_inferred_from: res.inferred_from,
        },
        valueSummary: res.ride_type,
        inferredFrom: res.source === 'inferred_clubs' ? 'club_memberships' : 'ride_history',
      };
    },
    question: {
      prompt: 'Which bike is this for?',
      why: 'Matches local rides and weekend routes strictly to your bike.',
      options: [
        { label: 'Road', value: 'road', short_label: 'Road', profilePatch: { ride_type: 'road' as RideType, ride_type_source: 'rider' } },
        { label: 'Gravel', value: 'gravel', short_label: 'Gravel', profilePatch: { ride_type: 'gravel' as RideType, ride_type_source: 'rider' } },
        { label: 'Mountain', value: 'mtb', short_label: 'MTB', profilePatch: { ride_type: 'mtb' as RideType, ride_type_source: 'rider' } },
        { label: 'Mix', value: 'mixed', short_label: 'Mix', profilePatch: { ride_type: 'mixed' as RideType, ride_type_source: 'rider' } },
      ],
      confirmation: (v) => `Saved — ${v === 'mtb' ? 'Mountain' : v === 'mixed' ? 'Mixed bikes' : String(v).charAt(0).toUpperCase() + String(v).slice(1)}. We’ll filter ride ideas to match.`,
    },
  },
  {
    id: 'age_range',
    introduced_in_version: 2,
    features: ['hr_zones', 'plan'],
    context_triggers: ['today_brief'],
    priority: 70,
    isPresent: (ctx) => Boolean(ctx.profile.age_range),
    isFeatureUsed: (_ctx, surface) => surface === 'today_brief',
    question: {
      prompt: 'What’s your age range?',
      why: 'Sharpens your heart-rate zones and recovery pace.',
      options: [
        { label: 'Under 30', value: 'under_30', profilePatch: { age_range: 'under_30' as AgeRange } },
        { label: '30–39', value: '30_39', profilePatch: { age_range: '30_39' as AgeRange } },
        { label: '40–49', value: '40_49', profilePatch: { age_range: '40_49' as AgeRange } },
        { label: '50–59', value: '50_59', profilePatch: { age_range: '50_59' as AgeRange } },
        { label: '60+', value: '60_plus', profilePatch: { age_range: '60_plus' as AgeRange } },
      ],
      confirmation: (v) => {
        const labels: Record<string, string> = {
          under_30: 'Under 30',
          '30_39': '30–39',
          '40_49': '40–49',
          '50_59': '50–59',
          '60_plus': '60+',
        };
        return `Saved — ${labels[String(v)] ?? String(v)}. Your heart-rate zones are updated.`;
      },
    },
  },
  {
    id: 'sex',
    introduced_in_version: 2,
    features: ['hr_zones', 'fueling'],
    context_triggers: ['today_brief'],
    priority: 60,
    isPresent: (ctx) => Boolean(ctx.profile.sex),
    isFeatureUsed: (_ctx, surface) => surface === 'today_brief',
    question: {
      prompt: 'Optional: how should we tune HR & fueling norms?',
      why: 'Helps estimate max heart rate when no lab test is logged.',
      options: [
        { label: 'Female', value: 'female', profilePatch: { sex: 'female' as RiderSex } },
        { label: 'Male', value: 'male', profilePatch: { sex: 'male' as RiderSex } },
        { label: 'Prefer not to say', value: 'prefer_not_to_say', profilePatch: { sex: 'prefer_not_to_say' as RiderSex } },
      ],
      confirmation: () => 'Saved — thanks. We’ll use this for your training norms.',
    },
  },
  {
    id: 'weekly_commitment',
    introduced_in_version: 1,
    features: ['plan', 'today_brief'],
    context_triggers: ['today_brief'],
    priority: 55,
    isPresent: (ctx) => typeof ctx.profile.weekly_hours_target === 'number' && ctx.profile.weekly_hours_target > 0,
    isFeatureUsed: (_ctx, surface) => surface === 'today_brief',
    infer: (ctx) => {
      const cutoffMs = ctx.now.getTime() - 28 * 86_400_000;
      const recent = ctx.activities.filter((a) => {
        const t = Date.parse(a.started_at || a.local_date);
        return Number.isFinite(t) && t >= cutoffMs && a.duration_s > 0;
      });
      if (recent.length < 3) return null;
      const totalHours = recent.reduce((sum, a) => sum + a.duration_s / 3600, 0);
      const avgPerWeek = Math.max(2, Math.min(20, Math.round((totalHours / 4) * 2) / 2));
      return {
        patch: { weekly_hours_target: avgPerWeek },
        valueSummary: `${avgPerWeek} h/wk`,
        inferredFrom: `last_28d_activities(${recent.length})`,
      };
    },
    question: {
      prompt: 'About how many hours a week can you ride?',
      why: 'Sizes your weekly training plan to fit your schedule.',
      options: [
        { label: '3–4 h', value: 4, profilePatch: { weekly_hours_target: 4 } },
        { label: '5–6 h', value: 5.5, profilePatch: { weekly_hours_target: 5.5 } },
        { label: '7–9 h', value: 8, profilePatch: { weekly_hours_target: 8 } },
        { label: '10+ h', value: 10, profilePatch: { weekly_hours_target: 10 } },
      ],
      confirmation: (v) => `Saved — ${v} h/wk. Your weekly plan will scale to fit.`,
    },
  },
  {
    id: 'city',
    introduced_in_version: 1,
    features: ['local_rides', 'ride_options', 'pre_ride_brief'],
    context_triggers: [],
    priority: 50,
    isPresent: (ctx) => Boolean(ctx.profile.city && ctx.profile.city.trim()),
    infer: (ctx) => {
      const fromLocal = ctx.localRides.find((r) => r.city && r.city.trim())?.city?.trim();
      if (fromLocal) {
        return { patch: { city: fromLocal }, valueSummary: fromLocal, inferredFrom: 'local_ride_results' };
      }
      for (const act of ctx.activities) {
        const raw = (act.raw_payload && typeof act.raw_payload === 'object' ? act.raw_payload : {}) as Record<string, unknown>;
        const c = typeof raw.location_city === 'string' ? raw.location_city.trim() : typeof raw.city === 'string' ? raw.city.trim() : '';
        const st = typeof raw.location_state === 'string' ? raw.location_state.trim() : '';
        if (c) {
          const full = st ? `${c}, ${st}` : c;
          return { patch: { city: full }, valueSummary: full, inferredFrom: 'activity_location' };
        }
      }
      return null;
    },
  },
  {
    id: 'weight_kg',
    introduced_in_version: 1,
    features: ['fueling', 'power_zones'],
    context_triggers: [],
    priority: 45,
    isPresent: (ctx) => typeof ctx.profile.weight_kg === 'number' && ctx.profile.weight_kg > 25,
    infer: (ctx) => {
      const obs = latestObservationNumber(ctx.observations, 'weight') ?? latestObservationNumber(ctx.observations, 'weight_kg');
      if (!obs || obs.value_num == null || obs.value_num < 30 || obs.value_num > 220) return null;
      const rounded = Math.round(obs.value_num * 10) / 10;
      return {
        patch: { weight_kg: rounded },
        valueSummary: `${rounded} kg`,
        inferredFrom: `observation:${obs.source}`,
      };
    },
  },
  {
    id: 'ftp_w',
    introduced_in_version: 1,
    features: ['power_zones', 'plan'],
    context_triggers: [],
    priority: 40,
    isPresent: (ctx) => typeof ctx.profile.ftp_w === 'number' && ctx.profile.ftp_w >= 50,
    infer: (ctx) => {
      const obs = latestObservationNumber(ctx.observations, 'ftp_w');
      if (obs && obs.value_num != null && obs.value_num >= 60 && obs.value_num <= 600) {
        const w = Math.round(obs.value_num);
        return { patch: { ftp_w: w }, valueSummary: `${w} W`, inferredFrom: `observation:${obs.source}` };
      }
      let best = 0;
      let src = 'activity_power';
      for (const a of ctx.activities) {
        if (typeof a.eftp_w === 'number' && a.eftp_w > best && a.eftp_w <= 600) {
          best = Math.round(a.eftp_w);
          src = 'activity_eftp';
        } else if (typeof a.peak_20m_w === 'number' && a.peak_20m_w > 0) {
          const est = Math.round(a.peak_20m_w * 0.95);
          if (est > best && est <= 600) {
            best = est;
            src = 'activity_peak_20m';
          }
        }
      }
      if (best >= 60) {
        return { patch: { ftp_w: best }, valueSummary: `${best} W`, inferredFrom: src };
      }
      return null;
    },
  },
  {
    id: 'max_hr_bpm',
    introduced_in_version: 1,
    features: ['hr_zones'],
    context_triggers: [],
    priority: 35,
    isPresent: (ctx) => typeof ctx.profile.max_hr_bpm === 'number' && ctx.profile.max_hr_bpm >= 120,
    infer: (ctx) => {
      const obs = latestObservationNumber(ctx.observations, 'max_hr_bpm');
      if (obs && obs.value_num != null && obs.value_num >= 130 && obs.value_num <= 225) {
        const hr = Math.round(obs.value_num);
        return { patch: { max_hr_bpm: hr }, valueSummary: `${hr} bpm`, inferredFrom: `observation:${obs.source}` };
      }
      let best = 0;
      for (const a of ctx.activities) {
        if (typeof a.max_hr_bpm === 'number' && a.max_hr_bpm >= 140 && a.max_hr_bpm <= 225 && a.max_hr_bpm > best) {
          best = Math.round(a.max_hr_bpm);
        }
      }
      if (best >= 140) {
        return { patch: { max_hr_bpm: best }, valueSummary: `${best} bpm`, inferredFrom: 'activity_max_hr' };
      }
      return null;
    },
  },
  {
    id: 'units',
    introduced_in_version: 1,
    features: ['units', 'today_brief', 'ride_options'],
    context_triggers: [],
    priority: 30,
    isPresent: (ctx) => ctx.profile.unit_system === 'imperial' || ctx.profile.unit_system === 'metric',
    infer: (ctx) => {
      const inferred: UnitSystem = inferUnitSystemFromTimezone(ctx.profile.timezone);
      return { patch: { unit_system: inferred }, valueSummary: inferred, inferredFrom: `timezone:${ctx.profile.timezone}` };
    },
  },
];

export function getProfileFieldSpec(fieldId: string): ProfileFieldSpec | undefined {
  return PROFILE_FIELDS.find((f) => f.id === fieldId);
}

/**
 * Computes the canonical title for a legacy onboarding goal string.
 * E.g. "Ride my first 60-mile ride" -> "Ride farther, 60 miles"
 */
export function buildConvertedGoal(
  goal: GoalRecord,
  fromSetupVersion: number
): {
  title: string;
  measure: string;
  measure_params: Record<string, unknown>;
} | null {
  if (goal.status !== 'active') return null;
  const existingParams = (goal.measure_params && typeof goal.measure_params === 'object' ? goal.measure_params : {}) as Record<string, unknown>;
  const classified = classifyGoal(goal);
  if (!classified.onboarding_id) return null;

  const alreadyHasOnboardingGoal = typeof existingParams.onboarding_goal === 'string';
  const alreadyCanonicalMeasure = goal.measure === classified.kind;
  if (alreadyHasOnboardingGoal && alreadyCanonicalMeasure) {
    return null;
  }

  const baseLabel = ONBOARDING_GOAL_LABEL[classified.onboarding_id];
  let newTitle = goal.title;
  const nextParams: Record<string, unknown> = {
    ...existingParams,
    onboarding_goal: classified.onboarding_id,
    converted_from_version: fromSetupVersion,
  };
  if (!existingParams.legacy_title && goal.title !== baseLabel) {
    nextParams.legacy_title = goal.title;
  }

  if (classified.onboarding_id === 'ride_farther' && classified.distance) {
    const unitWord = classified.distance.unit === 'km' ? 'km' : 'miles';
    newTitle = `${baseLabel}, ${classified.distance.value} ${unitWord}`;
    nextParams.target_distance_value = classified.distance.value;
    nextParams.target_distance_unit = classified.distance.unit;
  } else if (classified.onboarding_id === 'ride_farther' && classified.adventure) {
    newTitle = `${baseLabel} — all-day adventure`;
    nextParams.adventure = true;
  } else if (
    /^raise my ftp/i.test(goal.title.trim()) ||
    /^train for a specific event$/i.test(goal.title.trim())
  ) {
    newTitle = baseLabel;
  }

  return {
    title: newTitle,
    measure: classified.kind,
    measure_params: nextParams,
  };
}

/**
 * Infers a rider's setup_version when onboarding_completed_at is present but setup_version is null.
 */
export function inferBackfillSetupVersion(profile: RiderProfile, goals: GoalRecord[]): number | null {
  if (typeof profile.setup_version === 'number' && profile.setup_version >= 1) {
    return profile.setup_version;
  }
  if (!profile.onboarding_completed_at) return null;
  const hasV3Goal = goals.some((g) => {
    const params = (g.measure_params ?? {}) as Record<string, unknown>;
    return typeof params.onboarding_goal === 'string' || ['distance', 'performance', 'fitness', 'consistency'].includes(g.measure);
  });
  if (hasV3Goal) {
    const ts = Date.parse(profile.onboarding_completed_at);
    if (Number.isFinite(ts) && ts >= Date.parse('2027-01-02T00:00:00.000Z')) return 4;
    return 3;
  }
  if (profile.age_range || profile.sex) return 2;
  return 1;
}

/**
 * Step 3: Lazy automatic conversion of legacy goals & missing setup_version on read.
 * Persists once and logs a profile_auto_converted audit event.
 */
export async function convertLegacyProfileData(
  store: PedalCrewStore,
  ctx: ProfileEvolutionContext
): Promise<{
  profile: RiderProfile;
  goals: GoalRecord[];
  converted_goals: Array<{ goal_id: string; before_title: string; after_title: string; measure: string }>;
}> {
  let profile = ctx.profile;
  const nowIso = ctx.now.toISOString();
  const inferredVersion = inferBackfillSetupVersion(profile, ctx.goals);

  // Backfill setup_version if missing on an onboarded rider
  if (profile.setup_version == null && inferredVersion != null) {
    profile = await store.upsertProfile({
      setup_version: inferredVersion,
      whats_new_seen_version: profile.whats_new_seen_version ?? inferredVersion,
    });
  }

  const fromVersion = profile.setup_version ?? inferredVersion ?? 1;
  const converted: Array<{ goal_id: string; before_title: string; after_title: string; measure: string }> = [];
  const nextGoals: GoalRecord[] = [];

  for (const g of ctx.goals) {
    const conv = buildConvertedGoal(g, fromVersion);
    if (!conv) {
      nextGoals.push(g);
      continue;
    }
    const updated = await store.upsertGoal({
      id: g.id,
      title: conv.title,
      measure: conv.measure,
      measure_params: conv.measure_params,
      target: g.target ?? (typeof conv.measure_params.target_distance_value === 'number' ? conv.measure_params.target_distance_value : null),
      deadline: g.deadline ?? null,
      priority: g.priority,
      status: g.status,
    });
    nextGoals.push(updated);
    converted.push({
      goal_id: g.id,
      before_title: g.title,
      after_title: conv.title,
      measure: conv.measure,
    });
  }

  if (converted.length > 0) {
    const nextProv: Record<string, FieldProvenanceEntry> = {
      ...(profile.field_provenance ?? {}),
      goal_type: { source: 'converted', inferred_from: `setup_v${fromVersion}`, updated_at: nowIso },
    };
    profile = await store.upsertProfile({ field_provenance: nextProv });
    await store.recordAuditEvent({
      event_type: 'profile_auto_converted',
      source: 'system',
      actor: 'system',
      entity_type: 'goals',
      entity_id: store.userId,
      detail: {
        from_setup_version: fromVersion,
        converted_goals: converted,
      },
    });
  }

  return { profile, goals: nextGoals, converted_goals: converted };
}

/**
 * Step 4: Infer missing fields first and save with provenance ('inferred').
 * Never overwrites rider-given values.
 */
export async function inferMissingProfileFields(
  store: PedalCrewStore,
  ctx: ProfileEvolutionContext
): Promise<{
  profile: RiderProfile;
  inferred_fields: Array<{ field_id: ProfileFieldId; value: string; inferred_from: string }>;
}> {
  let profile = ctx.profile;
  const nowIso = ctx.now.toISOString();
  const profilePatch: Partial<RiderProfile> = {};
  const nextProv: Record<string, FieldProvenanceEntry> = { ...(profile.field_provenance ?? {}) };
  const inferred: Array<{ field_id: ProfileFieldId; value: string; inferred_from: string }> = [];

  for (const field of PROFILE_FIELDS) {
    if (!field.infer) continue;
    if (isRiderLocked(profile, field.id)) continue;
    if (field.isPresent({ ...ctx, profile })) continue;

    const result = field.infer({ ...ctx, profile });
    if (!result) continue;

    Object.assign(profilePatch, result.patch);
    nextProv[field.id] = {
      source: 'inferred',
      inferred_from: result.inferredFrom,
      updated_at: nowIso,
    };
    inferred.push({
      field_id: field.id,
      value: result.valueSummary,
      inferred_from: result.inferredFrom,
    });
  }

  if (inferred.length > 0) {
    profile = await store.upsertProfile({
      ...profilePatch,
      field_provenance: nextProv,
    });
    await store.recordAuditEvent({
      event_type: 'profile_fields_inferred',
      source: 'system',
      actor: 'system',
      entity_type: 'rider_profiles',
      entity_id: store.userId,
      detail: { inferred },
    });
  }

  return { profile, inferred_fields: inferred };
}

/**
 * Step 6: One-time "What's new" line for riders with setup_version < CURRENT_SETUP_VERSION.
 * Returns at most 1 concise line once, then records whats_new_seen_version = CURRENT_SETUP_VERSION.
 */
export async function consumeWhatsNewLine(
  store: PedalCrewStore,
  profile: RiderProfile
): Promise<{ profile: RiderProfile; whats_new: WhatsNewBanner | null }> {
  if (!profile.onboarding_completed_at) return { profile, whats_new: null };
  const setupVer = profile.setup_version ?? 1;
  if (setupVer >= CURRENT_SETUP_VERSION) return { profile, whats_new: null };

  const seenVer = profile.whats_new_seen_version ?? setupVer;
  if (seenVer >= CURRENT_SETUP_VERSION) return { profile, whats_new: null };

  const unseenEntries = WHATS_NEW_CHANGELOG.filter(
    (entry) => entry.version > seenVer && entry.version <= CURRENT_SETUP_VERSION
  );
  const latest = unseenEntries[unseenEntries.length - 1];
  if (!latest) return { profile, whats_new: null };

  const updated = await store.upsertProfile({
    whats_new_seen_version: CURRENT_SETUP_VERSION,
  });
  await store.recordAuditEvent({
    event_type: 'whats_new_shown',
    source: 'system',
    actor: 'system',
    entity_type: 'rider_profiles',
    entity_id: store.userId,
    detail: { from_version: seenVer, to_version: CURRENT_SETUP_VERSION, line: latest.line },
  });

  return {
    profile: updated,
    whats_new: {
      version: latest.version,
      from_version: seenVer,
      line: latest.line,
    },
  };
}

function buildQuestionCard(field: ProfileFieldSpec, surface: ProfileQuestionSurface): ProfileQuestionCard | null {
  if (!field.question) return null;
  return {
    field_id: field.id,
    surface,
    prompt: field.question.prompt,
    why: field.question.why,
    save_tool: 'set_profile',
    options: field.question.options.map((opt) => ({
      label: opt.label,
      value: opt.value,
      ...(opt.short_label ? { short_label: opt.short_label } : {}),
      tool_args: {
        ...opt.profilePatch,
        answer_question_field: field.id,
        question_surface: surface,
      },
    })),
    skip_tool_args: {
      skip_question_field: field.id,
      question_surface: surface,
    },
  };
}

function isSuppressed(row: ProfileQuestionLogRecord | undefined, nowMs: number): boolean {
  if (!row) return false;
  if (row.status === 'answered') return true;
  if (row.permanently_suppressed || row.skip_count >= PERMANENT_SKIP_THRESHOLD) return true;
  if (row.status === 'skipped' && row.next_eligible_at) {
    const nextMs = Date.parse(row.next_eligible_at);
    if (Number.isFinite(nextMs) && nextMs > nowMs) return true;
  }
  return false;
}

/**
 * Step 5: Pick at most ONE backfill question per day across all surfaces.
 * Enforces:
 *   - Onboarding must be completed first
 *   - Max 1 question asked/answered/skipped per riderToday across all surfaces
 *   - 30-day cooldown after 1st skip; permanent suppression after 2nd skip
 *   - Only asks fields whose context_triggers include this surface, feature is used, and field is still missing after inference
 */
export async function selectProfileQuestion(
  store: PedalCrewStore,
  ctx: ProfileEvolutionContext,
  surface: ProfileQuestionSurface,
  riderToday: string
): Promise<ProfileQuestionCard | null> {
  if (!ctx.profile.onboarding_completed_at) return null;

  const logs = await store.listProfileQuestionLog();
  const byField = new Map<string, ProfileQuestionLogRecord>();
  for (const row of logs) byField.set(row.field_id, row);

  const nowMs = ctx.now.getTime();
  const nowIso = ctx.now.toISOString();

  // Check 1-question-per-day cap across ALL surfaces
  const todayLogs = logs.filter((l) => l.asked_date === riderToday);
  if (todayLogs.some((l) => l.status === 'answered' || l.status === 'skipped')) {
    return null;
  }

  // If a question was already shown today (and not yet answered/skipped), only re-surface that SAME field
  // when it belongs on this surface and is still missing; never ask a second different question today.
  const shownToday = todayLogs.find((l) => l.status === 'shown');
  if (shownToday) {
    const spec = getProfileFieldSpec(shownToday.field_id);
    if (
      spec &&
      spec.question &&
      spec.context_triggers.includes(surface) &&
      !spec.isPresent(ctx) &&
      !isSuppressed(shownToday, nowMs)
    ) {
      return buildQuestionCard(spec, surface);
    }
    return null;
  }

  // Pick highest-priority eligible field for this surface
  const candidates = PROFILE_FIELDS.filter((field) => {
    if (!field.question) return false;
    if (!field.context_triggers.includes(surface)) return false;
    if (field.isPresent(ctx)) return false;
    if (field.isFeatureUsed && !field.isFeatureUsed(ctx, surface)) return false;
    if (isSuppressed(byField.get(field.id), nowMs)) return false;
    return true;
  }).sort((a, b) => b.priority - a.priority);

  const chosen = candidates[0];
  if (!chosen) return null;

  const prev = byField.get(chosen.id);
  await store.upsertProfileQuestionLog({
    field_id: chosen.id,
    surface,
    status: 'shown',
    asked_date: riderToday,
    shown_count: (prev?.shown_count ?? 0) + 1,
    skip_count: prev?.skip_count ?? 0,
    last_shown_at: nowIso,
    last_skipped_at: prev?.last_skipped_at ?? null,
    next_eligible_at: prev?.next_eligible_at ?? null,
    permanently_suppressed: prev?.permanently_suppressed ?? false,
    answered_at: null,
    answer_value: null,
  });

  return buildQuestionCard(chosen, surface);
}

/** Records that the rider answered a backfill question (from card tools/call or chat). */
export async function recordProfileQuestionAnswer(
  store: PedalCrewStore,
  input: {
    field_id: string;
    value: string | number;
    surface?: ProfileQuestionSurface | string;
    riderToday: string;
    now?: Date;
  }
): Promise<{ confirmation: string; log: ProfileQuestionLogRecord }> {
  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const logs = await store.listProfileQuestionLog();
  const prev = logs.find((l) => l.field_id === input.field_id);

  const log = await store.upsertProfileQuestionLog({
    field_id: input.field_id,
    surface: input.surface ?? prev?.surface ?? 'today_brief',
    status: 'answered',
    asked_date: input.riderToday,
    shown_count: Math.max(1, prev?.shown_count ?? 1),
    skip_count: prev?.skip_count ?? 0,
    last_shown_at: prev?.last_shown_at ?? nowIso,
    last_skipped_at: prev?.last_skipped_at ?? null,
    next_eligible_at: null,
    permanently_suppressed: false,
    answered_at: nowIso,
    answer_value: String(input.value),
  });

  await store.recordAuditEvent({
    event_type: 'profile_question_answered',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'set_profile',
    entity_type: 'profile_question_log',
    entity_id: log.id,
    detail: { field_id: input.field_id, value: String(input.value), surface: log.surface },
  });

  const spec = getProfileFieldSpec(input.field_id);
  const confirmation = spec?.question
    ? spec.question.confirmation(input.value)
    : `Saved — ${String(input.value)}.`;

  return { confirmation, log };
}

/**
 * Records that the rider skipped a backfill question.
 *   - 1st skip -> suppressed for 30 days
 *   - 2nd skip -> permanently suppressed (never asked again)
 */
export async function recordProfileQuestionSkip(
  store: PedalCrewStore,
  input: {
    field_id: string;
    surface?: ProfileQuestionSurface | string;
    riderToday: string;
    now?: Date;
  }
): Promise<{ confirmation: string; permanently_suppressed: boolean; next_eligible_at: string | null; log: ProfileQuestionLogRecord }> {
  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  const logs = await store.listProfileQuestionLog();
  const prev = logs.find((l) => l.field_id === input.field_id);

  const nextSkipCount = (prev?.skip_count ?? 0) + 1;
  const permanentlySuppressed = nextSkipCount >= PERMANENT_SKIP_THRESHOLD;
  const nextEligibleAt = permanentlySuppressed
    ? null
    : new Date(now.getTime() + SKIP_COOLDOWN_DAYS * 86_400_000).toISOString();

  const log = await store.upsertProfileQuestionLog({
    field_id: input.field_id,
    surface: input.surface ?? prev?.surface ?? 'today_brief',
    status: 'skipped',
    asked_date: input.riderToday,
    shown_count: Math.max(1, prev?.shown_count ?? 1),
    skip_count: nextSkipCount,
    last_shown_at: prev?.last_shown_at ?? nowIso,
    last_skipped_at: nowIso,
    next_eligible_at: nextEligibleAt,
    permanently_suppressed: permanentlySuppressed,
    answered_at: null,
    answer_value: null,
  });

  await store.recordAuditEvent({
    event_type: 'profile_question_skipped',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'set_profile',
    entity_type: 'profile_question_log',
    entity_id: log.id,
    detail: {
      field_id: input.field_id,
      surface: log.surface,
      skip_count: nextSkipCount,
      permanently_suppressed: permanentlySuppressed,
      next_eligible_at: nextEligibleAt,
    },
  });

  const confirmation = permanentlySuppressed
    ? 'Got it — we won’t ask this again.'
    : 'Got it — we won’t ask again for a month.';

  return {
    confirmation,
    permanently_suppressed: permanentlySuppressed,
    next_eligible_at: nextEligibleAt,
    log,
  };
}

/**
 * Full profile evolution pass on read (get_today_brief, get_ride_options, etc.):
 *   1. Lazy convert legacy goals/profile
 *   2. Infer missing fields (with provenance; never overwrites rider-given values)
 *   3. Optional one-time What's New line (today_brief only)
 *   4. Optional 1-question-per-day backfill slot
 * Never touches ride_account_statuses or external_connections.
 */
export async function evolveRiderProfile(
  store: PedalCrewStore,
  opts: {
    surface: ProfileQuestionSurface;
    riderToday: string;
    includeWhatsNew?: boolean;
    includeQuestion?: boolean;
    profile?: RiderProfile;
    goals?: GoalRecord[];
    events?: EventRecord[];
    activities?: ActivityRecord[];
    observations?: ObservationRecord[];
    memberships?: RiderClubMembershipRecord[];
    ridePicks?: RideOptionPickRecord[];
    localRides?: LocalRideResultRecord[];
    now?: Date;
  }
): Promise<ProfileEvolutionResult> {
  const now = opts.now ?? new Date();
  const [profile0, goals0, events, activities, observations, memberships, ridePicks, localRides] = await Promise.all([
    opts.profile ? Promise.resolve(opts.profile) : store.getProfile(),
    opts.goals ? Promise.resolve(opts.goals) : store.listGoals(),
    opts.events ? Promise.resolve(opts.events) : store.listEvents(),
    opts.activities ? Promise.resolve(opts.activities) : store.listActivities(120),
    opts.observations ? Promise.resolve(opts.observations) : store.listObservations({ limit: 200 }),
    opts.memberships ? Promise.resolve(opts.memberships) : store.listClubMemberships(),
    opts.ridePicks ? Promise.resolve(opts.ridePicks) : store.listRideOptionPicks({ limit: 20 }),
    opts.localRides ? Promise.resolve(opts.localRides) : store.listLocalRideResults(),
  ]);

  const baseCtx: ProfileEvolutionContext = {
    profile: profile0,
    goals: goals0,
    events,
    activities,
    observations,
    memberships,
    ridePicks,
    localRides,
    now,
  };

  // 1. Convert legacy data lazily
  const conv = await convertLegacyProfileData(store, baseCtx);
  const ctx1: ProfileEvolutionContext = { ...baseCtx, profile: conv.profile, goals: conv.goals };

  // 2. Infer missing fields first (never overwriting rider answers)
  const inf = await inferMissingProfileFields(store, ctx1);
  const ctx2: ProfileEvolutionContext = { ...ctx1, profile: inf.profile };

  // 3. One-time What's New line (on today_brief)
  let profileFinal = ctx2.profile;
  let whatsNew: WhatsNewBanner | null = null;
  if (opts.includeWhatsNew) {
    const wn = await consumeWhatsNewLine(store, profileFinal);
    profileFinal = wn.profile;
    whatsNew = wn.whats_new;
  }

  // 4. One-question-per-day slot
  const question =
    opts.includeQuestion !== false
      ? await selectProfileQuestion(store, { ...ctx2, profile: profileFinal }, opts.surface, opts.riderToday)
      : null;

  return {
    profile: profileFinal,
    goals: ctx2.goals,
    converted_goals: conv.converted_goals,
    inferred_fields: inf.inferred_fields,
    whats_new: whatsNew,
    profile_question: question,
  };
}

/** Marks explicitly submitted profile fields as source: 'rider' in field_provenance. */
export function buildRiderProvenancePatch(
  existing: Record<string, FieldProvenanceEntry> | undefined,
  patch: Record<string, unknown>,
  nowIso: string = new Date().toISOString()
): Record<string, FieldProvenanceEntry> | null {
  const keyToField: Record<string, ProfileFieldId> = {
    age_range: 'age_range',
    sex: 'sex',
    ride_type: 'ride_type',
    weekly_hours_target: 'weekly_commitment',
    city: 'city',
    weight_kg: 'weight_kg',
    ftp_w: 'ftp_w',
    max_hr_bpm: 'max_hr_bpm',
    unit_system: 'units',
  };
  let changed = false;
  const next: Record<string, FieldProvenanceEntry> = { ...(existing ?? {}) };
  for (const [key, fieldId] of Object.entries(keyToField)) {
    if (patch[key] !== undefined && patch[key] !== null && patch[key] !== '') {
      next[fieldId] = { source: 'rider', updated_at: nowIso };
      changed = true;
    }
  }
  return changed ? next : null;
}
