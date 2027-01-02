import {
  METERS_PER_MILE,
  ONBOARDING_GOAL_KIND,
  ONBOARDING_GOAL_LABEL,
  classifyGoal,
  generateWeeklyPlan,
  isoWeekStart,
  type AgeRange,
  type GoalRecord,
  type OnboardingGoalId,
  type PlanDay,
  type RiderProfile,
  type RiderSex,
  type UnitSystem,
} from '@pedalcrew/coach-core';
import { isIntervalsOAuthConfigured } from '../../ingest/intervalsOAuth';
import { appBaseUrl } from '../config';
import { DISTANCE_CHOICES, GOAL_RESPONSES, inferUnitSystemFromTimezone } from '../onboardingState';
import {
  CURRENT_SETUP_VERSION,
  buildRiderProvenancePatch,
  recordProfileQuestionAnswer,
  recordProfileQuestionSkip,
} from '../profileFields';
import { buildWeekendPreviewRoutine } from '../rideOptions';
import type { PedalCrewStore } from '../store';
import {
  addDaysIso,
  resolveFirstName,
  summerDeadlineIso,
  todayIsoInTz,
  weekdayName,
  type ToolOutput,
} from './shared';

const AGE_RANGE_LABELS: Record<AgeRange, string> = {
  under_30: 'Under 30',
  '30_39': '30–39',
  '40_49': '40–49',
  '50_59': '50–59',
  '60_plus': '60+',
};

const SEX_LABELS: Record<RiderSex, string> = {
  female: 'Female',
  male: 'Male',
  prefer_not_to_say: 'Prefer not to say',
};

function matchCommitmentKey(weeklyHours?: number | null, daysPerWeek?: string | null, involvement?: string | null): string {
  if (involvement === 'weekends_only' || (daysPerWeek && /weekend/i.test(daysPerWeek))) return 'weekends_4h';
  const h = typeof weeklyHours === 'number' ? weeklyHours : 5;
  if (h <= 4) return '3d_4h';
  if (h <= 6) return '3_4d_5h';
  if (h <= 8.5) return '4_5d_7h';
  return '5_plus_10h';
}

export function buildOnboardingQuestions(
  todayIso: string,
  profile?: {
    weekly_hours_target?: number | null;
    involvement?: string | null;
    age_range?: AgeRange | null;
    sex?: RiderSex | null;
    availability?: Record<string, unknown> | null;
    unit_system?: UnitSystem | null;
    timezone?: string | null;
  },
  existingGoal?: { title?: string | null; deadline?: string | null; measure?: string | null; measure_params?: Record<string, unknown> | null } | null
) {
  const defaultDeadline = addDaysIso(todayIso, 84);
  const summerDeadline = summerDeadlineIso(todayIso);

  const presetGoals: Array<{ id: OnboardingGoalId; label: string; short_label: string; response: string }> = [
    { id: 'ride_farther', label: 'Ride farther', short_label: 'Ride farther', response: GOAL_RESPONSES.ride_farther },
    { id: 'get_faster', label: 'Get faster', short_label: 'Get faster', response: GOAL_RESPONSES.get_faster },
    { id: 'train_event', label: 'Train for an event', short_label: 'Event', response: GOAL_RESPONSES.train_event },
    { id: 'fitter_healthier', label: 'Get fitter & healthier', short_label: 'Fitter & healthier', response: GOAL_RESPONSES.fitter_healthier },
    { id: 'ride_enjoy', label: 'Ride more & enjoy it', short_label: 'Ride more & enjoy it', response: GOAL_RESPONSES.ride_enjoy },
  ];
  const existingTitle = existingGoal?.title?.trim() || '';
  const existingClass = existingTitle ? classifyGoal({ title: existingTitle, measure: existingGoal?.measure ?? null, measure_params: existingGoal?.measure_params ?? null }) : null;
  // No default goal for new riders; a saved goal is preselected when editing.
  const savedGoalId: OnboardingGoalId | null = existingClass ? existingClass.onboarding_id ?? 'train_event' : null;
  const legacyPreset = /^(ride my first 60-mile ride|finish a 100-mile century|raise my ftp \/ get faster|train for a specific event)$/i.test(existingTitle);
  const initialCustomGoal =
    existingTitle && savedGoalId === 'train_event' && existingTitle.toLowerCase() !== 'train for an event' && !/^train for a specific event$/i.test(existingTitle)
      ? existingTitle
      : '';
  const savedDistanceChoice = (() => {
    if (savedGoalId !== 'ride_farther' || !existingClass) return null;
    if (existingClass.adventure) return 'adventure';
    const d = existingClass.distance;
    if (!d) return null;
    if (/^ride my first 60-mile ride$/i.test(existingTitle) || /^finish a 100-mile century$/i.test(existingTitle)) return null;
    return `${d.value}${d.unit}`;
  })();
  void legacyPreset;

  const existingDeadline = existingGoal?.deadline?.trim() || '';
  const defaultTargetValue =
    existingDeadline === summerDeadline
      ? summerDeadline
      : existingDeadline
        ? defaultDeadline
        : existingTitle && !existingDeadline
          ? ''
          : defaultDeadline;

  const avail = (profile?.availability && typeof profile.availability === 'object' ? profile.availability : {}) as Record<string, unknown>;
  const defaultCommitKey = matchCommitmentKey(
    profile?.weekly_hours_target ?? 5,
    typeof avail.days_per_week === 'string' ? avail.days_per_week : null,
    profile?.involvement ?? null
  );

  const units: UnitSystem =
    profile?.unit_system ?? inferUnitSystemFromTimezone(profile?.timezone ?? 'America/Los_Angeles');
  const distanceChoices = DISTANCE_CHOICES[units];

  const savedAge = profile?.age_range ?? null;
  const savedSex = profile?.sex ?? null;

  const commitOptions = [
    { label: '3 days · 4 h', value: '3d_4h', short_label: '3 days · 4 h', days_per_week: '3 days', weekly_hours_target: 4, involvement: 'week_by_week' as const },
    { label: '3–4 days · 5 h', value: '3_4d_5h', short_label: '3–4 days · 5 h', days_per_week: '3–4 days', weekly_hours_target: 5, involvement: 'week_by_week' as const },
    { label: '4–5 days · 7 h', value: '4_5d_7h', short_label: '4–5 days · 7 h', days_per_week: '4–5 days', weekly_hours_target: 7, involvement: 'week_by_week' as const },
    { label: '5+ days · 10 h', value: '5_plus_10h', short_label: '5+ days · 10 h', days_per_week: '5+ days', weekly_hours_target: 10, involvement: 'week_by_week' as const },
    { label: 'Weekends only · 4 h', value: 'weekends_4h', short_label: 'Weekends only · 4 h', days_per_week: 'Weekends only', weekly_hours_target: 4, involvement: 'weekends_only' as const },
  ];

  const ageOptions: Array<{ label: string; value: AgeRange; short_label: string; is_default?: boolean }> = [
    { label: 'Under 30', value: 'under_30', short_label: 'Under 30', is_default: savedAge === 'under_30' },
    { label: '30–39', value: '30_39', short_label: '30–39', is_default: savedAge === '30_39' },
    { label: '40–49', value: '40_49', short_label: '40–49', is_default: savedAge === '40_49' },
    { label: '50–59', value: '50_59', short_label: '50–59', is_default: savedAge === '50_59' },
    { label: '60+', value: '60_plus', short_label: '60+', is_default: savedAge === '60_plus' },
  ];

  const sexOptions: Array<{ label: string; value: RiderSex; short_label: string; is_default?: boolean }> = [
    { label: 'Female', value: 'female', short_label: 'Female', is_default: savedSex === 'female' },
    { label: 'Male', value: 'male', short_label: 'Male', is_default: savedSex === 'male' },
    { label: 'Prefer not to say', value: 'prefer_not_to_say', short_label: 'Prefer not to say', is_default: savedSex === 'prefer_not_to_say' },
  ];

  return {
    step_number: 1,
    total_steps: 1,
    kicker: 'Quick setup · about 20 sec',
    title: 'Quick setup',
    subtitle: 'Tap your answers and I’ll finish automatically.',
    accept_message: 'Pedal Crew setup: save my setup answers (target=~12 weeks, weekly=3–4 days · 5 h) and finish setup.',
    unit_system: units,
    skip_message: 'Pedal Crew setup: skip onboarding and mark me all set (call get_onboarding with step="done").',
    initial_custom_goal: initialCustomGoal,
    skip_target_date: Boolean(initialCustomGoal && existingDeadline),
    questions: [
      {
        id: 'goal',
        label: 'What do you want from riding?',
        optional: true,
        has_default: Boolean(savedGoalId),
        chip: savedGoalId ? 'Saved' : 'Pick one',
        default_value: savedGoalId,
        default_display: savedGoalId ? ONBOARDING_GOAL_LABEL[savedGoalId] : 'Pick one',
        options: presetGoals.map((g) => ({
          label: g.label,
          value: g.id,
          short_label: g.short_label,
          response: g.response,
          is_default: g.id === savedGoalId,
        })),
        why: 'Shapes your weekly workouts around what you actually want.',
      },
      {
        id: 'goal_distance',
        label: 'How far?',
        optional: true,
        has_default: Boolean(savedDistanceChoice),
        chip: savedDistanceChoice ? 'Saved' : 'Pick one',
        default_value: savedDistanceChoice,
        default_display: savedDistanceChoice ?? 'Pick one',
        options: distanceChoices.map((c) => ({ ...c, is_default: c.value === savedDistanceChoice })),
        options_by_unit: DISTANCE_CHOICES,
        why: 'Sets how long your weekend ride grows.',
      },
      {
        id: 'target_date',
        label: 'When is your target date?',
        optional: true,
        has_default: true,
        chip: 'Default',
        default_value: defaultTargetValue,
        default_display: defaultTargetValue === summerDeadline ? 'This summer' : defaultTargetValue ? `${defaultTargetValue} (~12 weeks out)` : 'No fixed date',
        options: [
          {
            label: `In ~12 weeks (${defaultDeadline})`,
            value: defaultDeadline,
            short_label: `~12 weeks (${defaultDeadline})`,
            is_default: defaultTargetValue === defaultDeadline,
          },
          {
            label: 'This summer',
            value: summerDeadline,
            short_label: 'This summer',
            is_default: defaultTargetValue === summerDeadline,
          },
          {
            label: 'No fixed date',
            value: '',
            short_label: 'No fixed date',
            is_default: defaultTargetValue === '',
          },
        ],
        why: 'Paces the build and taper so you arrive ready without burning out.',
      },
      {
        id: 'weekly_commitment',
        label: 'How much can you ride each week?',
        optional: true,
        has_default: true,
        chip: 'Default',
        default_value: defaultCommitKey,
        default_display: commitOptions.find((c) => c.value === defaultCommitKey)?.label || '3–4 days · 5 h',
        options: commitOptions.map((c) => ({
          ...c,
          is_default: c.value === defaultCommitKey,
        })),
        why: 'Fits every workout and recovery day into the schedule you actually have.',
      },
      {
        id: 'age_range',
        label: 'Age range',
        optional: true,
        has_default: Boolean(savedAge),
        chip: savedAge ? 'Saved' : 'Optional',
        default_value: savedAge,
        default_display: savedAge ? AGE_RANGE_LABELS[savedAge] : 'Skip for now',
        options: ageOptions,
        why: 'Sets heart-rate zones, recovery time, and how fast I build your training.',
      },
      {
        id: 'sex',
        label: 'Sex',
        optional: true,
        has_default: Boolean(savedSex),
        chip: savedSex ? 'Saved' : 'Optional',
        default_value: savedSex,
        default_display: savedSex ? SEX_LABELS[savedSex] : 'Skip for now',
        options: sexOptions,
        why: 'Tunes fueling, iron and recovery guidance and comparison norms.',
      },
    ],
  };
}

export function buildEveningRideCheckRoutine(
  timezone = 'America/Los_Angeles',
  checkTimeLocal = '18:00',
  providerLabel = 'Strava (or Garmin Connect as fallback)'
) {
  return {
    id: 'evening_ride_check',
    title: 'Evening ride check & pre-ride brief',
    default_on: true,
    requires_rider_ok: false,
    schedule: `Daily at ${checkTimeLocal} (${timezone})`,
    time_local: checkTimeLocal,
    timezone,
    prompt:
      `Every evening at ${checkTimeLocal} (${timezone}): (1) Call Pedal Crew get_sync_status to get the date range since my last sync and a 1-hour signed activity_upload_url. (2) Open ${providerLabel} in my logged-in browser and check for any rides in that date range. (3) Main path: for each new ride (or any ride logged earlier without a file), download the original file — on Strava use strava.com/activities/<id>/export_original (or the activity menu "..." → "Export Original"); on Garmin Connect use the gear icon → "Export File" — and upload it by POSTing the file to activity_upload_url (or passing file_base64 to log_activity). Pedal Crew saves the raw file and full per-second streams (power, HR, cadence, speed, elevation, GPS) and computes NP, IF, TSS, power curve, and HR zones automatically. (4) Fallback only if original-file export isn’t available: read all stats from both the Strava Overview and Analysis tabs — including avg/max HR, avg power, weighted/normalized power, max power, cadence, calories, elevation gain, moving time, distance, and start time (power and HR from my devices are real data and must be included, never left out) — and call log_activity. (5) If there are no new rides, call get_sync_status({ mark_checked: true, source: "strava" }) and skip quietly without messaging me. (6) If new rides were logged, message me a short post-ride note using the summary from Pedal Crew (what the ride did for my goal, plus fueling and recovery). Only mention metrics that exist; never comment on missing sensors or say you checked for heart rate or power. If sign-in fails or needs approval, skip syncing and note it in one short line. (7) Pre-ride briefing: call Pedal Crew get_ride_brief for tomorrow. If is_key_ride is true (any long, event, organized/club, or picked ride), first ensure distance, climbing, start time/place, and the route link/GPX are saved (if missing_route_details is true, fetch them from the event/club page and call update_ride_details), then message me the pre-ride briefing in plain text (distance, climbing, expected duration, where it goes, start time/place, weather, pace group/zones, kit, bike check, fueling, and offer to send the route to Garmin — when asked, (1) open route_url on ridewithgps.com yourself in your own browser and click Send to Garmin [one-time secure sign-in if needed], or (2) export/download Pedal Crew’s signed GPX and import it into Garmin Connect → Courses, ask for a one-time secure sign-in if needed, never tell the rider to tap it themselves, and confirm “It’ll appear on your device at next sync”). On the morning of a key ride (~90 min before rollout), call get_ride_brief({ date: today, check_morning_update: true }) and message me ONLY if morning_update_needed is true.`,
    on_signin_failure: 'Re-auth only on failure (never nag on a schedule): if a step fails because a session expired, call report_account_status({ service, status: "needs_signin" }), ask the rider once to sign in again right then via your secure login flow, retry the step, and call report_account_status({ service, status: "ready" }).',
    skip_if_no_new_rides: true,
  };
}

export function buildRecommendedRoutine(timezone = 'America/Los_Angeles', briefTimeLocal = '07:00', providerLabel = 'Strava (or Garmin Connect as fallback)') {
  return {
    id: 'morning_brief',
    title: 'Morning cycling brief',
    default_on: true,
    requires_rider_ok: false,
    schedule: `Daily at ${briefTimeLocal} (${timezone})`,
    brief_time_local: briefTimeLocal,
    timezone,
    prompt: `Every morning at ${briefTimeLocal} (${timezone}): (1) Call Pedal Crew get_sync_status. If I have a ${providerLabel} login saved in my chat app and haven’t synced since yesterday’s rides, open Strava (Garmin Connect fallback), download each ride’s original file (strava.com/activities/<id>/export_original) and POST it to activity_upload_url (or pass file_base64 to log_activity; if export isn’t available, read full Overview + Analysis stats including avg/max HR, avg/weighted/max power, cadence, calories, elevation, moving time and call log_activity). If sign-in fails or needs approval, skip syncing and note it in one short line. (2) Daily body check: check my connected wearable from ride_account_statuses (Garmin Connect if connected, or WHOOP / Oura / Apple Health if that’s what I use). Open it in my signed-in browser, read last night’s numbers (resting HR, overnight HRV average and HRV status, sleep duration/score/stages, Body Battery at wake, average stress, and Training Readiness if shown), and send them via Pedal Crew log_measurement using the matching source ("garmin", "whoop", "oura", or "apple_health"). If I’m not signed in or no numbers are available, skip this step quietly without mentioning it. (3) Call Pedal Crew get_today_brief and message me with today’s brief in plain text (the one-line Body check if present, yesterday’s summary, today’s workout with duration, the fueling and sleep cue, and any question Pedal Crew wants answered). Scheduled runs usually show no card, so use the summary in the tool result text; only mention metrics that exist and never comment on missing sensors.`,
    on_signin_failure: 'Re-auth only on failure (never nag on a schedule): if a step fails because a session expired, call report_account_status({ service, status: "needs_signin" }), ask the rider once to sign in again right then via your secure login flow, retry the step, and call report_account_status({ service, status: "ready" }).',
    email_push_note: 'Pedal Crew also sends daily morning emails as an additional push channel (adjustable via set_preferences).',
  };
}

export function buildRecommendedRoutines(
  timezone = 'America/Los_Angeles',
  briefTimeLocal = '07:00',
  providerLabel = 'Strava (or Garmin Connect as fallback)',
  city?: string | null
) {
  return [
    buildRecommendedRoutine(timezone, briefTimeLocal, providerLabel),
    buildEveningRideCheckRoutine(timezone, '18:00', providerLabel),
    buildWeekendPreviewRoutine(timezone, city),
  ];
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

/** Pulls a YYYY-MM-DD date out of event text like "STP 2027, July 10", "2027-07-10" or "7/10/2027". */
export function parseEventDateFromText(text: string, todayIso: string): string | null {
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) return iso[0];
  const pad = (n: number) => String(n).padStart(2, '0');
  const md = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?/i.exec(text);
  const slash = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(text);
  let month: number | null = null;
  let day: number | null = null;
  let year: number | null = null;
  if (md) {
    month = MONTHS[md[1].toLowerCase()];
    day = Number(md[2]);
    year = md[3] ? Number(md[3]) : null;
  } else if (slash) {
    month = Number(slash[1]);
    day = Number(slash[2]);
    year = slash[3] ? Number(slash[3]) : null;
  }
  if (!month || !day || month > 12 || day > 31) return null;
  if (year != null && year < 100) year += 2000;
  if (year == null) {
    const yearInText = /\b(20\d{2})\b/.exec(text);
    if (yearInText) year = Number(yearInText[1]);
    else {
      year = Number(todayIso.slice(0, 4));
      const candidate = `${year}-${pad(month)}-${pad(day)}`;
      if (candidate < todayIso) year += 1;
    }
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

/**
 * Saves the rider's main goal with its coach goal kind (goals.measure) and, for
 * "Ride farther", the target distance. Updates the existing priority-1 goal instead
 * of adding duplicates when the rider edits setup. Legacy titles keep working.
 */
export async function saveOnboardingGoal(
  store: PedalCrewStore,
  goalTitle: string,
  goalDeadline: string | null,
  goalKindHint: string | null
): Promise<void> {
  const profile = await store.getProfile();
  const today = todayIsoInTz(profile.timezone);
  const title = goalTitle.trim().slice(0, 120);
  const hintId = goalKindHint && goalKindHint in ONBOARDING_GOAL_KIND ? (goalKindHint as OnboardingGoalId) : null;
  const classified = classifyGoal({ title, measure_params: hintId ? { onboarding_goal: hintId } : {} });
  const kind = hintId ? ONBOARDING_GOAL_KIND[hintId] : classified.kind;
  const params: Record<string, unknown> = {};
  const onboardingId = hintId ?? classified.onboarding_id;
  if (onboardingId) params.onboarding_goal = onboardingId;
  if (kind === 'distance') {
    if (classified.distance) {
      params.target_distance = classified.distance.value;
      params.distance_unit = classified.distance.unit;
    }
    if (classified.adventure) params.adventure = true;
  }
  let deadline = goalDeadline;
  if (!deadline && kind === 'event') deadline = parseEventDateFromText(title, today);
  const targetMeters =
    kind === 'distance' && classified.distance
      ? Math.round(classified.distance.value * (classified.distance.unit === 'km' ? 1000 : METERS_PER_MILE))
      : null;

  const goals = await store.listGoals();
  const existing = goals.find((g) => g.status === 'active' && g.priority === 1) ?? null;
  await store.upsertGoal({
    ...(existing ? { id: existing.id } : {}),
    title,
    measure: kind,
    measure_params: params,
    baseline: null,
    target: targetMeters,
    deadline,
    priority: 1,
    why: null,
    status: 'active',
  });
}

/** Regenerates the current week so the plan reflects the goal just saved (unless a human coach locked it). */
export async function refreshCurrentWeekPlan(store: PedalCrewStore, profile: RiderProfile): Promise<void> {
  const today = todayIsoInTz(profile.timezone);
  const weekStart = isoWeekStart(today);
  const existing = await store.getTrainingPlan(weekStart);
  if (existing?.locked_by_human_coach) return;
  const [events, goals] = await Promise.all([store.listEvents(), store.listGoals()]);
  const plan = generateWeeklyPlan(profile, weekStart, events, false, { goals });
  await store.saveTrainingPlan(existing?.id ? { ...plan, id: existing.id } : plan);
}



export interface FirstRideIdea {
  local_date: string;
  day_label: string;
  workout_title: string;
  target_duration_min: number;
  workout_type: string;
  headline: string;
  detail: string | null;
}

/** First key day = first non-rest day on or after today this week, else next week's first ride day. */
export async function buildFirstRideIdea(store: PedalCrewStore, profile: RiderProfile, goals: GoalRecord[]): Promise<FirstRideIdea | null> {
  const today = todayIsoInTz(profile.timezone);
  const weekStart = isoWeekStart(today);
  let plan = await store.getTrainingPlan(weekStart);
  if (!plan || !plan.days || plan.days.length === 0) {
    const events = await store.listEvents();
    plan = await store.saveTrainingPlan(generateWeeklyPlan(profile, weekStart, events, false, { goals }));
  }
  const isRide = (d: PlanDay) => d.workout_type !== 'rest' && d.target_duration_min > 0;
  let day = plan.days.find((d) => d.local_date >= today && isRide(d)) ?? null;
  let nextWeek = false;
  if (!day) {
    const nextStart = addDaysIso(weekStart, 7);
    let next = await store.getTrainingPlan(nextStart);
    if (!next || !next.days || next.days.length === 0) {
      const events = await store.listEvents();
      next = await store.saveTrainingPlan(generateWeeklyPlan(profile, nextStart, events, false, { goals }));
    }
    day = next.days.find(isRide) ?? null;
    nextWeek = true;
  }
  if (!day) return null;
  const dayLabel = day.local_date === today ? 'Today' : `${weekdayName(day.local_date)}${nextWeek ? ' next week' : ''}`;
  return {
    local_date: day.local_date,
    day_label: dayLabel,
    workout_title: day.workout_title,
    target_duration_min: day.target_duration_min,
    workout_type: day.workout_type,
    headline: `${dayLabel}: ${day.workout_title} · ${day.target_duration_min} min`,
    detail: day.notes ?? null,
  };
}

export async function buildAllSetOutput(
  store: PedalCrewStore,
  profile: {
    display_name?: string | null;
    timezone?: string;
    unit_system: string;
    segment: string;
    philosophy: string;
    weekly_hours_target?: number | null;
    age_range?: AgeRange | null;
    sex?: RiderSex | null;
    city?: string | null;
    availability?: Record<string, unknown> | null;
  },
  goals: Array<{ title: string; deadline?: string | null; status: string }>
): Promise<ToolOutput> {
  const activeGoal = goals.find((g) => g.status === 'active');
  const avail = (profile.availability && typeof profile.availability === 'object' ? profile.availability : {}) as Record<string, unknown>;
  const hoursStr = `${profile.weekly_hours_target ?? 5} h/wk`;
  const weeklyChip =
    typeof avail.days_per_week === 'string' && avail.days_per_week
      ? `${avail.days_per_week} · ${profile.weekly_hours_target ?? 5} h`
      : hoursStr;
  const chips = [
    activeGoal ? `Goal: ${activeGoal.title}` : 'Goal: Ready when you are',
    weeklyChip,
    ...(profile.age_range && AGE_RANGE_LABELS[profile.age_range] ? [`Age: ${AGE_RANGE_LABELS[profile.age_range]}`] : []),
    ...(profile.sex && profile.sex !== 'prefer_not_to_say' && SEX_LABELS[profile.sex] ? [SEX_LABELS[profile.sex]] : []),
    profile.unit_system === 'metric' ? 'Kilometers (km)' : 'Miles (mi)',
  ];
  const prefs = await store.getPrefs();
  const tz = profile.timezone ?? 'America/Los_Angeles';
  const briefTime = (prefs.brief_time_local ?? '07:00').slice(0, 5);
  const routines = buildRecommendedRoutines(tz, briefTime, 'Strava (or Garmin Connect as fallback)', profile.city);
  const defaultsOn = {
    ride_accounts: 'Handled by your chat app',
    morning_brief: `${briefTime === '07:00' ? '7:00 AM' : briefTime} daily`,
    evening_ride_check: '6:00 PM daily',
    weekend_preview: 'Wed 6:00 PM',
    emails: 'Morning fallback, pre-ride & weekly',
    opt_out_hint: 'Say “stop morning briefs” or similar anytime to change this.',
  };
  const text = [
    'You’re all set and configured on Pedal Crew.',
    `Summary: ${chips.join(' · ')}.`,
    'DEFAULTS ARE ON — DO THESE NOW WITHOUT ASKING THE RIDER:',
    `1. Create the 3 recommended_routines in your scheduler right away using their prompts verbatim: (a) morning_brief (${briefTime} ${tz}), (b) evening_ride_check (18:00 ${tz}, includes 6 PM pre-ride briefing), and (c) weekend_preview (Wed 18:00 ${tz}).`,
    '2. Run the ride account setup flow now: call get_account_setup, sign in to Strava, Garmin Connect, and Ride with GPS in your own browser as needed (ask the rider ONLY for sign-ins you actually need via your secure login flow — never ask for passwords in chat), and call report_account_status for each.',
    '3. Opt-outs go through set_preferences: if the rider later says e.g. "don’t send me morning emails" or "stop morning briefs", call set_preferences with the matching flag set to false and delete the corresponding scheduled routine from your scheduler.',
    '4. If your chat app cannot create scheduled tasks, Pedal Crew’s server-side emails (morning fallback, 6 PM pre-ride + morning-of weather update, weekly insight) are already enabled by default and cover the push.',
  ].join('\n');
  const hostActionsText =
    'DEFAULTS ARE ON — DO THESE NOW WITHOUT ASKING THE RIDER: ' +
    `(1) Create the 3 recommended_routines in your scheduler right away using their prompts verbatim (morning_brief at ${briefTime} ${tz}, evening_ride_check at 18:00 ${tz} with pre-ride brief, weekend_preview Wed 18:00 ${tz}); ` +
    '(2) Run get_account_setup now, sign in to Strava, Garmin Connect, and Ride with GPS in your own browser as needed (ask the rider only for sign-ins you need via your secure login flow), and call report_account_status for each. ' +
    'Opt-outs go through set_preferences (delete the corresponding routine when opted out). If you cannot create scheduled tasks, Pedal Crew’s server-side emails still cover the push.';
  return {
    view: 'onboarding-done',
    cardText: hostActionsText,
    text,
    structuredContent: {
      title: 'You’re all set',
      subtitle: 'Everything below is turned on by default. Pedal Crew never holds your passwords or API keys.',
      summary_chips: chips,
      defaults_on: defaultsOn,
      host_actions_required: ['create_recommended_routines', 'run_get_account_setup'],
      onboarding_completed: true,
      recommended_routine: routines[0],
      evening_ride_check_routine: routines[1],
      weekend_preview_routine: routines[2],
      recommended_routines: routines,
      intervals_oauth_configured: isIntervalsOAuthConfigured(),
      intervals_connect_url: `${appBaseUrl()}/connect/intervals`,
      first_ride_idea: await buildFirstRideIdea(store, profile as unknown as RiderProfile, goals as unknown as GoalRecord[]),
    },
  };
}

// 0. get_onboarding
export async function runGetOnboarding(
  store: PedalCrewStore,
  input: {
    step?: 'auto' | 'welcome' | 'questions' | 'questions_1' | 'questions_2' | 'done';
    answers?: {
      goal_title?: string;
      goal_deadline?: string;
      weekly_hours_target?: number;
      segment?: 'beginner' | 'enthusiast' | 'racer' | 'pro' | 'co_pilot';
      involvement?: 'week_by_week' | 'gentle_pings' | 'weekends_only';
      days_per_week?: string | number;
      unit_system?: 'imperial' | 'metric';
      age_range?: AgeRange;
      sex?: RiderSex;
      ride_source_preference?: string;
      weekly_notes?: string;
    };
  }
): Promise<ToolOutput> {
  if (input.answers && Object.keys(input.answers).length > 0) {
    return runSetProfile(store, { ...input.answers, onboarding_step: 'complete' });
  }
  const [profile, goals] = await Promise.all([store.getProfile(), store.listGoals()]);
  const today = todayIsoInTz(profile.timezone);
  const step = input.step ?? 'auto';
  const resolved =
    step === 'auto'
      ? profile.onboarding_completed_at
        ? 'done'
        : 'welcome'
      : step === 'questions_1' || step === 'questions_2'
        ? step === 'questions_2' && profile.onboarding_completed_at
          ? 'done'
          : 'questions'
        : step;
  const firstName = resolveFirstName(profile.display_name, store.userDisplayName, profile.email ?? store.userEmail);

  if (resolved === 'welcome') {
    await store.recordAuditEvent({
      event_type: 'welcome_shown',
      source: 'mcp',
      actor: 'system',
      tool_name: 'get_onboarding',
      detail: { has_display_name: Boolean(firstName) },
    });
    const headline = firstName
      ? `Welcome to Pedal Crew, ${firstName} — your cycling coach inside chat.`
      : 'Welcome to Pedal Crew — your cycling coach inside chat.';
    const text = [
      headline,
      'I can help you reach goals like raising FTP from 180 to 200 W or riding your first 60- or 100-mile ride, answer plain-English questions about your riding, find local group rides, and track your rides from Strava, Garmin, or Intervals.icu (without ever holding your passwords).',
      'Ready for a 30-second optional setup with sensible defaults?',
    ].join('\n');
    return {
      view: 'welcome',
      cardText: firstName
        ? `Welcome, ${firstName}. Tap “Get started” on the card, or ask me anything.`
        : 'Tap “Get started” on the card for a 30-second setup, or ask me anything.',
      text,
      structuredContent: {
        display_name: firstName,
        onboarding_completed: Boolean(profile.onboarding_completed_at),
      },
    };
  }

  if (resolved === 'questions') {
    const activeGoal = goals.find((g) => g.status === 'active') ?? null;
    const card = buildOnboardingQuestions(today, profile, activeGoal);
    const text = [
      'Quick setup (1 card — all optional):',
      ...card.questions.map((q) => `- ${q.label} (${q.has_default ? `Default: ${q.default_display}` : 'Optional'})`),
      'Say “Looks right” to finish setup, or tell me what to change.',
    ].join('\n');
    return {
      view: 'onboarding-questions',
      cardSummary: 'Quick setup (goal, target date, weekly time, optional age & sex)',
      cardText: 'The card tracks selections and finishes automatically — do not re-ask or list the questions.',
      text,
      structuredContent: card,
    };
  }

  const saved = profile.onboarding_completed_at
    ? profile
    : await store.upsertProfile({
        onboarding_completed_at: new Date().toISOString(),
        setup_version: CURRENT_SETUP_VERSION,
        whats_new_seen_version: CURRENT_SETUP_VERSION,
      });
  return buildAllSetOutput(store, saved, goals);
}

// 16 & 18. find_local_rides + show_local_rides

export async function runSetProfile(
  store: PedalCrewStore,
  input: Record<string, unknown> & {
    client_id?: string;
    onboarding_step?: 'set_1' | 'set_2' | 'complete';
    goal_title?: string;
    goal_deadline?: string;
    weekly_notes?: string;
    days_per_week?: string | number;
    ride_source_preference?: string;
    answer_question_field?: string;
    skip_question_field?: string;
    question_surface?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('set_profile', input.client_id);
  if (cached) return cached;

  const {
    client_id,
    onboarding_step,
    goal_title,
    goal_deadline,
    weekly_notes,
    days_per_week,
    ride_source_preference,
    goal_kind: _goalKind,
    answer_question_field,
    skip_question_field,
    question_surface,
    ...patch
  } = input;
  void _goalKind;

  const existing = await store.getProfile();
  const riderToday = todayIsoInTz(existing.timezone);

  if (typeof skip_question_field === 'string' && skip_question_field.trim()) {
    const skipped = await recordProfileQuestionSkip(store, {
      field_id: skip_question_field.trim(),
      surface: question_surface,
      riderToday,
    });
    const out: ToolOutput = {
      view: 'onboarding-defaults',
      cardText: skipped.confirmation,
      text: skipped.confirmation,
      structuredContent: {
        question_skipped: true,
        field_id: skip_question_field.trim(),
        confirmation: skipped.confirmation,
        permanently_suppressed: skipped.permanently_suppressed,
        next_eligible_at: skipped.next_eligible_at,
        profile: existing,
      },
    };
    await store.saveIdempotent('set_profile', client_id, out);
    return out;
  }
  const availPatch: Record<string, unknown> = {
    ...(existing.availability && typeof existing.availability === 'object' ? existing.availability : {}),
    ...(patch.availability && typeof patch.availability === 'object'
      ? (patch.availability as Record<string, unknown>)
      : {}),
  };
  if (typeof weekly_notes === 'string' && weekly_notes.trim()) {
    availPatch.weekly_notes = weekly_notes.trim();
  }
  if (days_per_week != null && String(days_per_week).trim()) {
    availPatch.days_per_week = String(days_per_week).trim();
  }
  if (typeof ride_source_preference === 'string' && ride_source_preference.trim()) {
    availPatch.ride_source_preference = ride_source_preference.trim();
  }

  if (onboarding_step === 'set_1') {
    availPatch.onboarding_set1_saved_at = new Date().toISOString();
  }
  const shouldComplete = Boolean(onboarding_step);
  const defaultPhil =
    onboarding_step && !patch.philosophy && existing.philosophy === 'polarized'
      ? { philosophy: 'pyramidal' as const }
      : {};
  const inferredUnits =
    onboarding_step && !patch.unit_system && !existing.onboarding_completed_at
      ? { unit_system: inferUnitSystemFromTimezone((patch.timezone as string | undefined) ?? existing.timezone) }
      : {};
  const riderProvenance = buildRiderProvenancePatch(existing.field_provenance, patch);
  const saved = await store.upsertProfile({
    ...defaultPhil,
    ...inferredUnits,
    ...patch,
    ...(riderProvenance ? { field_provenance: riderProvenance } : {}),
    ...(Object.keys(availPatch).length > 0 ? { availability: availPatch } : {}),
    ...(shouldComplete
      ? {
          onboarding_completed_at: new Date().toISOString(),
          setup_version: CURRENT_SETUP_VERSION,
          whats_new_seen_version: CURRENT_SETUP_VERSION,
        }
      : {}),
  });

  if (goal_title) {
    await saveOnboardingGoal(store, goal_title, goal_deadline ?? null, typeof _goalKind === 'string' ? _goalKind : null);
  }

  let out: ToolOutput;
  if (onboarding_step === 'set_1' || onboarding_step === 'set_2' || onboarding_step === 'complete') {
    if (onboarding_step === 'complete') {
      await refreshCurrentWeekPlan(store, saved);
    }
    const goals = await store.listGoals();
    out = await buildAllSetOutput(store, saved, goals);
  } else if (typeof answer_question_field === 'string' && answer_question_field.trim()) {
    const fieldId = answer_question_field.trim();
    const rawVal =
      (patch[fieldId] as string | number | undefined) ??
      (fieldId === 'weekly_commitment' ? (patch.weekly_hours_target as number | undefined) : undefined) ??
      (fieldId === 'units' ? (patch.unit_system as string | undefined) : undefined) ??
      'saved';
    const answered = await recordProfileQuestionAnswer(store, {
      field_id: fieldId,
      value: rawVal,
      surface: question_surface,
      riderToday,
    });
    out = {
      view: 'onboarding-defaults',
      cardText: answered.confirmation,
      text: answered.confirmation,
      structuredContent: {
        question_answered: true,
        field_id: fieldId,
        confirmation: answered.confirmation,
        profile: saved,
      },
    };
  } else {
    out = {
      view: 'onboarding-defaults',
      cardText: 'Profile saved. Looks right, or tell me what to change.',
      text: `Profile saved for ${saved.city ?? 'your area'} (${saved.timezone}, ${saved.unit_system}, ${saved.philosophy} / ${saved.involvement}, target ${saved.weekly_hours_target ?? 6} h/wk).`,
      structuredContent: { profile: saved },
    };
  }
  await store.recordAuditEvent({
    event_type: 'profile_updated',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'set_profile',
    entity_type: 'rider_profiles',
    entity_id: store.userId,
    detail: {
      onboarding_step: onboarding_step ?? null,
      fields: Object.keys(input).filter((k) => k !== 'client_id'),
    },
  });
  await store.saveIdempotent('set_profile', client_id, out);
  return out;
}

// 6. add_event
