import { buildRidePrescription, hasRepeatedOvercookedZ2 } from './prescription';
import type { ActivityRecord, RecentAdherenceRecord } from './types';
import type {
  EventRecord,
  FuelDayType,
  GoalRecord,
  PlanDay,
  RiderProfile,
  RiderSex,
  TrainingPlan,
  WorkoutType,
} from './types';
import { isoWeekStart } from './query';
import { round1 } from './copy';
import { isMastersAgeRange, weeklyRampCapPct } from './metrics';
import { distanceLabel, goalPlanContext, type GoalPlanContext } from './goals';

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface GoalConflict {
  goal_a_id: string;
  goal_b_id: string;
  severity: 'info' | 'warning';
  message: string;
  recommendation: string;
}

/**
 * Checks active goals for physiological conflicts (e.g., aggressive weight loss alongside FTP gain or A-race peak).
 */
export function detectGoalConflicts(goals: GoalRecord[]): GoalConflict[] {
  const active = goals.filter((g) => g.status === 'active');
  const conflicts: GoalConflict[] = [];

  const weightLoss = active.find(
    (g) => g.measure === 'weight_kg' && g.baseline != null && g.target != null && g.target < g.baseline
  );
  const ftpGain = active.find(
    (g) => (g.measure === 'ftp_w' || g.measure === 'eftp_w') && g.baseline != null && g.target != null && g.target > g.baseline
  );
  const muscleGain = active.find((g) => g.measure === 'strength_sessions' || g.measure === 'muscle_mass');

  if (weightLoss && ftpGain) {
    const primary = weightLoss.priority <= ftpGain.priority ? weightLoss : ftpGain;
    conflicts.push({
      goal_a_id: weightLoss.id,
      goal_b_id: ftpGain.id,
      severity: 'warning',
      message: `"${weightLoss.title}" (weight loss) and "${ftpGain.title}" (FTP gain) compete for fueling on hard days.`,
      recommendation: `Fuel hard and long rides normally (carbs on the bike), keep a mild deficit only on easy/rest days, and prioritize "${primary.title}" (priority ${primary.priority}).`,
    });
  }

  if (weightLoss && muscleGain) {
    conflicts.push({
      goal_a_id: weightLoss.id,
      goal_b_id: muscleGain.id,
      severity: 'info',
      message: `"${weightLoss.title}" and "${muscleGain.title}" benefit from higher daily protein (~1.6–2.0 g/kg).`,
      recommendation: 'Keep deficit modest (~250–350 kcal/day) and hit protein targets around strength days.',
    });
  }

  return conflicts;
}

export interface DayFuelCue {
  fuel_day_type: FuelDayType;
  carbs_g_per_kg: string;
  on_bike_carbs_g_hr: number;
  sleep_cue: string;
  summary: string;
}

export function getDayTypeFuelCue(
  fuelDayType: FuelDayType,
  weightKg?: number | null,
  sex?: RiderSex | null
): DayFuelCue {
  const w = weightKg && weightKg > 35 ? weightKg : 75;
  const femaleNote =
    sex === 'female' && (fuelDayType === 'hard' || fuelDayType === 'long' || fuelDayType === 'race')
      ? ' Avoid fasted hard sessions; pair carbs + 25–35 g protein within 45 min after, and keep iron-rich foods on your radar for endurance recovery.'
      : '';
  switch (fuelDayType) {
    case 'race':
      return {
        fuel_day_type: 'race',
        carbs_g_per_kg: '7–9 g/kg',
        on_bike_carbs_g_hr: 75,
        sleep_cue: 'Aim for 8+ hours the two nights before; morning caffeine only if practiced.',
        summary: `Event/race fueling: ~${Math.round(w * 7.5)} g carbs today, 60–90 g/hr on the bike, 500–750 ml/hr fluid.${femaleNote}`,
      };
    case 'long':
      return {
        fuel_day_type: 'long',
        carbs_g_per_kg: '6–7 g/kg',
        on_bike_carbs_g_hr: 65,
        sleep_cue: 'Prioritize 8 hours tonight to absorb the aerobic volume.',
        summary: `Long-ride fueling: start eating at 30 min (~60–70 g carbs/hr) and replenish with carbs + 25–35 g protein within 45 min after.${femaleNote}`,
      };
    case 'hard':
      return {
        fuel_day_type: 'hard',
        carbs_g_per_kg: '5–6 g/kg',
        on_bike_carbs_g_hr: 50,
        sleep_cue: '7.5–8.5 hours sleep tonight — intervals only pay off during recovery.',
        summary: `Hard-day fueling: carb-rich meal 2–3 h before intervals, 40–60 g/hr during work sets, protein + carbs after.${femaleNote}`,
      };
    case 'moderate':
      return {
        fuel_day_type: 'moderate',
        carbs_g_per_kg: '4–5 g/kg',
        on_bike_carbs_g_hr: 35,
        sleep_cue: 'Aim for a consistent 7.5–8 hours.',
        summary: `Moderate-day fueling: balanced meals, 30–40 g/hr if riding over 75 minutes.`,
      };
    case 'easy':
    default:
      return {
        fuel_day_type: 'easy',
        carbs_g_per_kg: '3–4 g/kg',
        on_bike_carbs_g_hr: 0,
        sleep_cue: 'Keep a steady bedtime; easy days are where adaptation happens.',
        summary: 'Easy/rest fueling: normal balanced meals, water/electrolytes on the bike, plenty of protein and colorful produce.',
      };
  }
}

export interface EventFuelingPlan {
  on_bike_carbs_g_hr: number;
  total_carbs_g: number;
  fluid_ml_hr: number;
  night_before_cue: string;
  morning_cue: string;
}

export function computeEventFueling(weightKg?: number | null, estimatedDurationHours = 3): EventFuelingPlan {
  const w = weightKg && weightKg > 35 ? weightKg : 75;
  const carbsPerHr = estimatedDurationHours >= 3 ? 70 : estimatedDurationHours >= 1.5 ? 55 : 35;
  const totalCarbs = Math.round(carbsPerHr * estimatedDurationHours);
  const fluidMlHr = w >= 80 ? 700 : 600;
  return {
    on_bike_carbs_g_hr: carbsPerHr,
    total_carbs_g: totalCarbs,
    fluid_ml_hr: fluidMlHr,
    night_before_cue: `Familiar carb-forward dinner (~${Math.round(w * 2)} g carbs), low fiber/fat, extra glass of water with a pinch of salt.`,
    morning_cue: `Eat 2–3 hours before rollout (~${Math.round(w * 1.5)} g easy carbs like oats/rice/toast + banana). Start sipping and nibbling 20–30 min in.`,
  };
}

/**
 * Generates a realistic 7-day plan tailored to the rider's philosophy, involvement, target hours, and events.
 */
export function generateWeeklyPlan(
  profile: RiderProfile,
  weekStartInput: string,
  events: EventRecord[] = [],
  lockedByHumanCoach = false,
  opts?: { recentActivities?: ActivityRecord[]; recentAdherence?: RecentAdherenceRecord[]; goals?: GoalRecord[] }
): TrainingPlan {
  const weekStart = isoWeekStart(weekStartInput);
  const targetHours = profile.weekly_hours_target ?? (profile.involvement === 'weekends_only' ? 3.5 : 6);
  const totalMin = Math.round(targetHours * 60);

  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const weekEvents = new Map<string, EventRecord>();
  for (const ev of events) {
    if (ev.status === 'planned' && ev.event_date >= weekDates[0] && ev.event_date <= weekDates[6]) {
      weekEvents.set(ev.event_date, ev);
    }
  }

  // Base templates by involvement & philosophy (Mon=0 .. Sun=6)
  type DayTemplate = { title: string; type: WorkoutType; share: number; fuel: FuelDayType; note: string };
  let template: DayTemplate[];

  if (profile.involvement === 'weekends_only') {
    template = [
      { title: 'Rest / Mobility', type: 'rest', share: 0, fuel: 'easy', note: 'Off the bike.' },
      { title: 'Rest', type: 'rest', share: 0, fuel: 'easy', note: 'Optional walk or core.' },
      { title: 'Optional 30/15 or Short Spin', type: 'easy', share: 0.15, fuel: 'easy', note: 'Only if energy and schedule allow.' },
      { title: 'Rest', type: 'rest', share: 0, fuel: 'easy', note: 'Save legs for the weekend.' },
      { title: 'Rest / Prep Bike', type: 'rest', share: 0, fuel: 'easy', note: 'Check tires and bottles.' },
      { title: 'Weekend Endurance Ride', type: 'long', share: 0.55, fuel: 'long', note: 'Conversational pace; enjoy the miles.' },
      { title: 'Easy Coffee Spin', type: 'easy', share: 0.30, fuel: 'moderate', note: 'Keep cadence smooth and effort relaxed.' },
    ];
  } else if (profile.philosophy === 'sweet_spot') {
    template = [
      { title: 'Rest / Recovery', type: 'rest', share: 0, fuel: 'easy', note: 'Full recovery day.' },
      { title: 'Sweet-Spot Intervals (2×15–20m)', type: 'hard', share: 0.18, fuel: 'hard', note: '88–94% FTP or RPE 7/10, steady cadence.' },
      { title: 'Zone 2 Endurance Spin', type: 'easy', share: 0.16, fuel: 'easy', note: 'Conversational pace; nasal-breathing check.' },
      { title: 'Sweet-Spot / Tempo Progression', type: 'moderate', share: 0.18, fuel: 'moderate', note: 'Controlled aerobic pressure.' },
      { title: 'Rest / Easy Spin', type: 'rest', share: 0, fuel: 'easy', note: 'Fresh legs for weekend volume.' },
      { title: 'Long Aerobic Ride', type: 'long', share: 0.32, fuel: 'long', note: 'Steady endurance; fuel early.' },
      { title: 'Easy Recovery Spin', type: 'easy', share: 0.16, fuel: 'easy', note: 'Keep effort light.' },
    ];
  } else if (profile.philosophy === 'time_crunched') {
    template = [
      { title: 'Rest', type: 'rest', share: 0, fuel: 'easy', note: 'Recover between high-quality sessions.' },
      { title: '30/15 Rønnestad VO2 Intervals', type: 'hard', share: 0.22, fuel: 'hard', note: '3×13 × (30s hard / 15s easy) — great in the 30/15 Coach app.' },
      { title: 'Easy Spin or Strength', type: 'easy', share: 0.15, fuel: 'easy', note: 'Keep legs moving without fatigue.' },
      { title: 'Threshold / Over-Unders', type: 'hard', share: 0.22, fuel: 'hard', note: 'RPE 8/10 or ~95–105% FTP.' },
      { title: 'Rest', type: 'rest', share: 0, fuel: 'easy', note: 'Recharge for Saturday.' },
      { title: 'Weekend Endurance Ride', type: 'long', share: 0.41, fuel: 'long', note: 'Longest ride of the week; steady pace.' },
      { title: 'Rest / Optional Easy Spin', type: 'rest', share: 0, fuel: 'easy', note: 'Listen to your legs.' },
    ];
  } else {
    // Default: polarized / pyramidal / co_pilot
    template = [
      { title: 'Rest / Recovery', type: 'rest', share: 0, fuel: 'easy', note: 'Full rest; prioritize sleep.' },
      { title: '30/15 VO2 Intervals', type: 'hard', share: 0.16, fuel: 'hard', note: 'High-quality hard work (RPE 8–9 or ~115% FTP), easy between sets.' },
      { title: 'Easy Endurance Ride (Z2)', type: 'easy', share: 0.18, fuel: 'easy', note: 'Truly easy — conversational pace (RPE 3–4).' },
      { title: 'Easy Endurance + Cadence Drills', type: 'easy', share: 0.16, fuel: 'easy', note: 'Smooth pedaling, low stress.' },
      { title: 'Rest / Openers if Event Sat', type: 'rest', share: 0, fuel: 'easy', note: 'Absorb the mid-week work.' },
      { title: 'Long Endurance Ride', type: 'long', share: 0.34, fuel: 'long', note: 'Aerobic anchor ride; 60 g carbs/hr.' },
      { title: 'Easy Spin / Recovery', type: 'easy', share: 0.16, fuel: 'moderate', note: 'Keep it relaxed; stop while you still feel good.' },
    ];
  }

  const days: PlanDay[] = weekDates.map((date, idx) => {
    const ev = weekEvents.get(date);
    if (ev) {
      const estMin = ev.distance_m ? Math.max(60, Math.round((ev.distance_m / 24000) * 60)) : 180;
      return {
        local_date: date,
        workout_title: `Event: ${ev.title}`,
        workout_type: 'event',
        target_duration_min: estMin,
        fuel_day_type: ev.priority === 'A' ? 'race' : 'long',
        linked_event_id: ev.id,
        notes: ev.start_location ? `Start: ${ev.start_location}. Fuel early and pace the first half conservatively.` : 'Fuel early and pace the first half conservatively.',
      };
    }
    const t = template[idx];
    const durMin = t.type === 'rest' ? 0 : Math.max(30, Math.round((totalMin * t.share) / 5) * 5);
    return {
      local_date: date,
      workout_title: t.title,
      workout_type: t.type,
      target_duration_min: durMin,
      fuel_day_type: t.fuel,
      linked_event_id: null,
      notes: t.note,
    };
  });

  // Taper / lead-in adjustment: make the day before any planned event easy openers
  for (let i = 1; i < days.length; i++) {
    if (days[i].workout_type === 'event') {
      days[i - 1] = {
        ...days[i - 1],
        workout_title: 'Pre-Event Easy Spin & Openers',
        workout_type: 'easy',
        target_duration_min: 35,
        fuel_day_type: 'moderate',
        notes: `Light 35m spin with 3×30s brisk pickups; carb-load dinner ahead of ${days[i].workout_title}.`,
      };
    }
  }

  // Goal + ride-type shaping (bike-neutral onboarding goals)
  const goalCtx = goalPlanContext(opts?.goals, profile.ride_type ?? null);
  if (goalCtx) applyGoalAndRideType(days, goalCtx);

  const masters = isMastersAgeRange(profile.age_range);
  if (masters) {
    // Masters (50+): avoid back-to-back hard/long sessions and keep at most one high-intensity day
    let hardSeen = false;
    for (let i = 0; i < days.length; i++) {
      if (days[i].workout_type === 'hard') {
        if (hardSeen) {
          days[i] = {
            ...days[i],
            workout_title: 'Aerobic Tempo / Endurance',
            workout_type: 'moderate',
            fuel_day_type: 'moderate',
            notes: 'Masters recovery spacing: steady aerobic work instead of a second high-intensity day.',
          };
        } else {
          hardSeen = true;
        }
      }
      if (i > 0 && (days[i].workout_type === 'hard' || days[i].workout_type === 'long') && (days[i - 1].workout_type === 'hard' || days[i - 1].workout_type === 'long')) {
        days[i] = {
          ...days[i],
          workout_title: 'Easy Recovery Spin',
          workout_type: 'easy',
          fuel_day_type: 'easy',
          notes: 'Masters recovery buffer between demanding sessions.',
        };
      }
    }
  }

  const recentActivities = opts?.recentActivities ?? [];
  const recentAdherence = opts?.recentAdherence ?? [];
  const overcookedZ2 = hasRepeatedOvercookedZ2(recentAdherence);

  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    if (d.workout_type === 'rest' || d.target_duration_min <= 0) continue;
    const presc = buildRidePrescription({
      profile,
      recentActivities,
      recentAdherence,
      workoutType: d.workout_type,
      durationMin: d.target_duration_min,
      optionKind: 'plan_day',
    });
    days[i] = {
      ...d,
      prescription: presc,
      ...(overcookedZ2 && (d.workout_type === 'easy' || d.workout_type === 'long')
        ? { notes: `${d.notes ? d.notes + ' ' : ''}Recent endurance rides ran hot — keep flats capped or pick one pace group down.` }
        : {}),
    };
  }

  const plannedHours = round1(days.reduce((sum, d) => sum + d.target_duration_min, 0) / 60);
  const rampCap = weeklyRampCapPct(profile.age_range);
  const mastersTag = masters ? `, masters recovery spacing · ≤${rampCap}%/wk ramp cap` : '';
  const goalTag = goalCtx ? primaryGoalTag(goalCtx) : null;
  const adherenceTag = overcookedZ2 ? ' · calmer Z2 pacing after recent hot endurance rides' : '';
  const summary = `${plannedHours}h ${profile.philosophy.replace('_', '-')} week${goalTag ? ` · ${goalTag}` : ''} (${profile.involvement.replace('_', ' ')}${mastersTag}${adherenceTag})${weekEvents.size > 0 ? ` built around ${weekEvents.size} planned event${weekEvents.size > 1 ? 's' : ''}` : ''}.`;

  return {
    user_id: profile.user_id,
    week_start: weekStart,
    philosophy: profile.philosophy,
    involvement: profile.involvement,
    target_hours: plannedHours,
    summary,
    locked_by_human_coach: lockedByHumanCoach,
    days,
  };
}

function primaryGoalTag(ctx: GoalPlanContext): string | null {
  switch (ctx.kind) {
    case 'distance': {
      const d = distanceLabel(ctx.distance);
      return d ? `building toward ${d}` : ctx.adventure ? 'building toward an all-day adventure' : 'building toward a big day';
    }
    case 'performance':
      return 'focused on getting faster';
    case 'fitness':
      return 'focused on fitness';
    case 'consistency':
      return 'easy, enjoyable riding';
    default:
      return null;
  }
}

function rideNoun(rt: GoalPlanContext['ride_type']): string {
  if (rt === 'gravel') return 'Gravel';
  if (rt === 'mtb') return 'Trail';
  return '';
}

/**
 * Shapes generated days to the rider's goal kind and stored ride type.
 * Only renames/retunes non-event days; durations and day placement stay the same
 * so masters spacing and event tapers still apply afterwards.
 */
function applyGoalAndRideType(days: PlanDay[], ctx: GoalPlanContext): void {
  const noun = rideNoun(ctx.ride_type);
  const surface =
    ctx.ride_type === 'gravel'
      ? ' Gravel roads are fine — pace by effort, not speed.'
      : ctx.ride_type === 'mtb'
        ? ' Trail time counts — ride by effort, not speed.'
        : '';
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    if (d.workout_type === 'event' || d.workout_type === 'rest') continue;
    let title = d.workout_title;
    let type: WorkoutType = d.workout_type;
    let fuel: FuelDayType = d.fuel_day_type;
    let note = d.notes ?? '';

    if (ctx.kind === 'distance' && type === 'long') {
      const target = distanceLabel(ctx.distance);
      title = target ? `Long Ride — Build Toward ${target}` : ctx.adventure ? 'Long Ride — Build Toward Your All-Day Adventure' : 'Long Ride — Build Endurance';
      note = target
        ? `Steady endurance at a conversational pace; this is the ride that grows toward ${target}. Fuel early and practice eating on the bike.`
        : 'Steady endurance at a conversational pace; time in the saddle is what builds your big day. Fuel early.';
    } else if (ctx.kind === 'performance' && type === 'long' && ctx.ride_type !== 'mtb') {
      note = `${note} Add 2–3 short climbs or pickups at a strong, controlled effort if you feel good.`.trim();
    } else if (ctx.kind === 'fitness') {
      if (type === 'hard') {
        title = 'Tempo Intervals (comfortably hard)';
        type = 'moderate';
        fuel = 'moderate';
        note = 'Controlled, comfortably hard efforts (RPE 6–7) — strong fitness gains without digging too deep.';
      } else if (type === 'long') {
        note = 'Relaxed, steady endurance — the best ride of the week for fitness and energy.';
      }
    } else if (ctx.kind === 'consistency') {
      if (type === 'hard') {
        title = 'Steady Endurance Ride';
        type = 'easy';
        fuel = 'easy';
        note = 'No pressure — steady, conversational riding. Showing up is the win.';
      } else if (type === 'moderate') {
        title = 'Easy Endurance Ride';
        type = 'easy';
        fuel = 'easy';
        note = 'Keep it relaxed and enjoyable.';
      } else if (type === 'long') {
        title = 'Long Ride Somewhere You Enjoy';
        note = 'Pick a route or group you like; conversational pace, stop for coffee if you want.';
      }
    }

    if (noun) {
      if (type === 'long' && !title.startsWith(noun)) title = `${noun} ${title}`;
      if (ctx.ride_type === 'mtb' && type === 'hard' && /VO2|Intervals/.test(title)) {
        title = 'Trail Efforts / Climb Repeats';
      }
    }
    if (surface && (type === 'long' || type === 'easy')) note = `${note}${surface}`.trim();

    days[i] = { ...d, workout_title: title, workout_type: type, fuel_day_type: fuel, notes: note };
  }
}

// ============================================================================
// Weekly plan adjustment engine (structured day ops + high-level coach intents)
// ============================================================================

export type PlanAdjustReason = 'travel' | 'weather' | 'fatigue' | 'illness' | 'schedule';

export type PlanDayAction = 'rest' | 'swap' | 'move' | 'set_workout' | 'shorten' | 'lengthen';

export interface PlanDayWorkoutPatch {
  title?: string;
  type?: WorkoutType;
  duration_min?: number;
  intensity?: FuelDayType;
  description?: string;
}

export interface PlanDayOperation {
  /** Target day: ISO date YYYY-MM-DD or weekday ('mon'..'sun' / 'monday'..'sunday' / 'today' / 'tomorrow'). */
  date?: string;
  weekday?: string;
  action: PlanDayAction;
  /** Destination day for 'swap' or 'move' (ISO date or weekday). */
  to_date?: string;
  to_weekday?: string;
  /** Minutes to add/subtract for 'shorten' or 'lengthen'. */
  delta_min?: number;
  /** Explicit target duration in minutes for 'shorten', 'lengthen', or 'set_workout'. */
  duration_min?: number;
  /** Percentage change (1..90) for 'shorten' or 'lengthen'. */
  percent?: number;
  /** Workout details for 'set_workout' (or optional overrides on other actions). */
  workout?: PlanDayWorkoutPatch;
}

export interface AdjustPlanRequest {
  reason?: PlanAdjustReason;
  changes?: PlanDayOperation[];
  intent?: string;
  note?: string;
  /** Rider's local today YYYY-MM-DD; dates strictly before this cannot be edited. */
  today?: string;
  goals?: GoalRecord[];
}

export interface PlanDaySnapshot {
  workout_title: string;
  workout_type: WorkoutType;
  target_duration_min: number;
  fuel_day_type: FuelDayType;
}

export interface PlanDayDiff {
  local_date: string;
  before: PlanDaySnapshot;
  after: PlanDaySnapshot;
  summary: string;
}

export type AdjustPlanErrorCode =
  | 'locked_by_human_coach'
  | 'past_date'
  | 'out_of_week'
  | 'invalid_operation'
  | 'no_changes_applied';

export type AdjustPlanResult =
  | {
      ok: true;
      plan: TrainingPlan;
      changed_days: PlanDayDiff[];
      previous_hours: number;
      new_hours: number;
      delta_min: number;
      change_summary: string;
      warnings: string[];
    }
  | {
      ok: false;
      blocked: true;
      error_code: AdjustPlanErrorCode;
      reason: string;
      alternatives: string[];
      plan: TrainingPlan;
    };

const WEEKDAY_TO_INDEX: Record<string, number> = {
  mon: 0,
  monday: 0,
  tue: 1,
  tues: 1,
  tuesday: 1,
  wed: 2,
  weds: 2,
  wednesday: 2,
  thu: 3,
  thur: 3,
  thurs: 3,
  thursday: 3,
  fri: 4,
  friday: 4,
  sat: 5,
  saturday: 5,
  sun: 6,
  sunday: 6,
};

const SHORT_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function defaultFuelForWorkoutType(type: WorkoutType): FuelDayType {
  switch (type) {
    case 'hard':
      return 'hard';
    case 'long':
      return 'long';
    case 'event':
      return 'race';
    case 'moderate':
      return 'moderate';
    default:
      return 'easy';
  }
}

function defaultTitleForWorkoutType(type: WorkoutType): string {
  switch (type) {
    case 'rest':
      return 'Rest Day';
    case 'easy':
      return 'Easy Endurance Spin';
    case 'moderate':
      return 'Tempo / Aerobic Ride';
    case 'hard':
      return 'Interval Session';
    case 'long':
      return 'Long Endurance Ride';
    case 'event':
      return 'Event Ride';
    case 'strength':
      return 'Strength & Mobility';
  }
}

function roundTo5(min: number): number {
  return Math.round(min / 5) * 5;
}

function makeRestDay(localDate: string, note = 'Adjusted to rest day.'): PlanDay {
  return {
    local_date: localDate,
    workout_title: 'Rest Day',
    workout_type: 'rest',
    target_duration_min: 0,
    fuel_day_type: 'easy',
    linked_event_id: null,
    notes: note,
  };
}

function fmtShortDay(localDate: string): string {
  const d = new Date(`${localDate}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${SHORT_WEEKDAYS[dow]} ${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function resolveDayToken(
  days: PlanDay[],
  token: string | undefined,
  today?: string
): { index: number } | { error: 'missing' | 'out_of_week' | 'invalid'; raw: string } {
  const raw = (token ?? '').trim();
  if (!raw) return { error: 'missing', raw };
  const lower = raw.toLowerCase();

  if (lower === 'today' && today) {
    const idx = days.findIndex((d) => d.local_date === today);
    return idx >= 0 ? { index: idx } : { error: 'out_of_week', raw: today };
  }
  if (lower === 'tomorrow' && today) {
    const tom = addDays(today, 1);
    const idx = days.findIndex((d) => d.local_date === tom);
    return idx >= 0 ? { index: idx } : { error: 'out_of_week', raw: tom };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const idx = days.findIndex((d) => d.local_date === raw);
    return idx >= 0 ? { index: idx } : { error: 'out_of_week', raw };
  }
  if (lower in WEEKDAY_TO_INDEX) {
    const idx = WEEKDAY_TO_INDEX[lower];
    return idx < days.length ? { index: idx } : { error: 'invalid', raw };
  }
  return { error: 'invalid', raw };
}

function extractWeekdayIndices(text: string, days: PlanDay[], today?: string): number[] {
  const found = new Set<number>();
  const lower = text.toLowerCase();

  // Check ranges like "tue to thu", "tuesday through thursday", "tue-thu"
  const dayWord = '(?:monday|mon|tuesday|tues|tue|wednesday|weds|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)';
  const rangeRe = new RegExp(`\\b(${dayWord})\\s*(?:to|through|thru|-|–)\\s*(${dayWord})\\b`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = rangeRe.exec(lower)) !== null) {
    const start = WEEKDAY_TO_INDEX[m[1]];
    const end = WEEKDAY_TO_INDEX[m[2]];
    if (start != null && end != null) {
      if (start <= end) {
        for (let i = start; i <= end; i++) found.add(i);
      } else {
        for (let i = start; i < 7; i++) found.add(i);
        for (let i = 0; i <= end; i++) found.add(i);
      }
    }
  }

  // Individual weekday mentions
  const singleRe = new RegExp(`\\b(${dayWord})\\b`, 'gi');
  while ((m = singleRe.exec(lower)) !== null) {
    const idx = WEEKDAY_TO_INDEX[m[1]];
    if (idx != null) found.add(idx);
  }

  // ISO dates
  const isoRe = /\b(\d{4}-\d{2}-\d{2})\b/g;
  while ((m = isoRe.exec(lower)) !== null) {
    const idx = days.findIndex((d) => d.local_date === m![1]);
    if (idx >= 0) found.add(idx);
  }

  if (/\btoday\b/i.test(lower) && today) {
    const idx = days.findIndex((d) => d.local_date === today);
    if (idx >= 0) found.add(idx);
  }
  if (/\btomorrow\b/i.test(lower) && today) {
    const idx = days.findIndex((d) => d.local_date === addDays(today, 1));
    if (idx >= 0) found.add(idx);
  }

  return Array.from(found).sort((a, b) => a - b);
}

function splitProtectedClause(intent: string): { mainText: string; protectedText: string } {
  const re = /\b(?:keep|protect|preserve|don't touch|do not touch|leave)\b([^.;!?]*)/gi;
  let protectedText = '';
  const mainText = intent.replace(re, (_match, clause: string) => {
    protectedText += ' ' + clause;
    return ' ';
  });
  return { mainText, protectedText };
}

function snapshot(d: PlanDay): PlanDaySnapshot {
  return {
    workout_title: d.workout_title,
    workout_type: d.workout_type,
    target_duration_min: d.target_duration_min,
    fuel_day_type: d.fuel_day_type,
  };
}

function daysEqual(a: PlanDaySnapshot, b: PlanDaySnapshot): boolean {
  return (
    a.workout_title === b.workout_title &&
    a.workout_type === b.workout_type &&
    a.target_duration_min === b.target_duration_min &&
    a.fuel_day_type === b.fuel_day_type
  );
}

function rebuildPlanSummary(
  originalSummary: string,
  newHours: number,
  reason: PlanAdjustReason,
  historyNote: string
): string {
  // Replace leading "<N>h " with updated hours so summary never shows stale weekly hours.
  const base = originalSummary
    .replace(/^\d+(?:\.\d+)?h\b/, `${newHours}h`)
    .replace(/\s*Adjusted \([^)]*\):.*$/, '')
    .trim();
  const cleanNote = historyNote.trim().slice(0, 180);
  return cleanNote ? `${base} Adjusted (${reason}): ${cleanNote}` : base;
}

/**
 * Applies structured day-level operations and/or high-level coaching intents to a 7-day plan.
 * Always recomputes weekly totals, protects key sessions where appropriate, and refuses
 * unsafe or no-op edits instead of silently recording a note without changing days.
 */
export function applyPlanAdjustment(plan: TrainingPlan, req: AdjustPlanRequest): AdjustPlanResult {
  if (plan.locked_by_human_coach) {
    return {
      ok: false,
      blocked: true,
      error_code: 'locked_by_human_coach',
      reason: 'This week is locked by your human coach in Co-Pilot mode, so I did not modify the workouts.',
      alternatives: [
        'Share this request with your coach so they can update the calendar.',
        'Ask to adjust next week instead, or unlock this week once your coach approves.',
      ],
      plan,
    };
  }

  const reason: PlanAdjustReason = req.reason ?? inferReasonFromText(req.intent ?? req.note ?? '');
  const beforeDays = plan.days.map((d) => ({ ...d }));
  const days = plan.days.map((d) => ({ ...d }));
  const warnings: string[] = [];
  const today = req.today;

  const isPast = (idx: number) => Boolean(today && days[idx] && days[idx].local_date < today);

  // Path A: Structured day-level operations
  if (req.changes && req.changes.length > 0) {
    for (const op of req.changes) {
      const target = resolveDayToken(days, op.date ?? op.weekday, today);
      if ('error' in target) {
        if (target.error === 'out_of_week') {
          const targetWeek = /^\d{4}-\d{2}-\d{2}$/.test(target.raw) ? isoWeekStart(target.raw) : undefined;
          return {
            ok: false,
            blocked: true,
            error_code: 'out_of_week',
            reason: `${target.raw} is outside the week of ${plan.week_start}.`,
            alternatives: [
              targetWeek
                ? `Call adjust_plan with week: "${targetWeek}" to edit ${target.raw}.`
                : `Pick a day between ${days[0]?.local_date} and ${days[days.length - 1]?.local_date}.`,
            ],
            plan,
          };
        }
        return {
          ok: false,
          blocked: true,
          error_code: 'invalid_operation',
          reason: `Could not resolve target day "${target.raw}" for action "${op.action}".`,
          alternatives: ['Specify a weekday (mon–sun) or an ISO date (YYYY-MM-DD) within the target week.'],
          plan,
        };
      }

      const idx = target.index;
      if (isPast(idx)) {
        return {
          ok: false,
          blocked: true,
          error_code: 'past_date',
          reason: `Can’t edit ${fmtShortDay(days[idx].local_date)} (${days[idx].local_date}) because that date is already in the past.`,
          alternatives: [
            'Adjust an upcoming day in this week instead.',
            'Pass week: "next" to edit next week’s plan.',
          ],
          plan,
        };
      }

      if (op.action === 'rest') {
        if (days[idx].workout_type === 'event') {
          warnings.push(`${fmtShortDay(days[idx].local_date)} had a planned event (${days[idx].workout_title}); cleared from this day’s workout.`);
        }
        days[idx] = makeRestDay(days[idx].local_date, op.workout?.description ?? 'Adjusted to rest day.');
      } else if (op.action === 'swap' || op.action === 'move') {
        const dest = resolveDayToken(days, op.to_date ?? op.to_weekday, today);
        if ('error' in dest) {
          return {
            ok: false,
            blocked: true,
            error_code: dest.error === 'out_of_week' ? 'out_of_week' : 'invalid_operation',
            reason:
              dest.error === 'out_of_week'
                ? `Destination ${dest.raw} is outside the week of ${plan.week_start}.`
                : `Action "${op.action}" requires a valid destination day (to_date or to_weekday).`,
            alternatives: ['Provide a destination weekday (mon–sun) or date in the same week.'],
            plan,
          };
        }
        const toIdx = dest.index;
        if (toIdx === idx) {
          return {
            ok: false,
            blocked: true,
            error_code: 'invalid_operation',
            reason: `Source and destination are the same day (${fmtShortDay(days[idx].local_date)}).`,
            alternatives: ['Pick two different days to swap or move.'],
            plan,
          };
        }
        if (isPast(toIdx)) {
          return {
            ok: false,
            blocked: true,
            error_code: 'past_date',
            reason: `Can’t move a workout to ${fmtShortDay(days[toIdx].local_date)} (${days[toIdx].local_date}) because that date is already in the past.`,
            alternatives: ['Choose today or an upcoming day in this week instead.'],
            plan,
          };
        }
        const fromDay = { ...days[idx] };
        const toDay = { ...days[toIdx] };
        if (op.action === 'swap') {
          days[toIdx] = { ...fromDay, local_date: toDay.local_date };
          days[idx] = { ...toDay, local_date: fromDay.local_date };
        } else {
          if (toDay.workout_type !== 'rest') {
            warnings.push(`Replaced ${toDay.workout_title} (${toDay.target_duration_min}m) on ${fmtShortDay(toDay.local_date)}.`);
          }
          days[toIdx] = { ...fromDay, local_date: toDay.local_date };
          days[idx] = makeRestDay(fromDay.local_date, `Moved workout to ${fmtShortDay(toDay.local_date)}.`);
        }
      } else if (op.action === 'set_workout') {
        const w = op.workout ?? {};
        const nextType: WorkoutType = w.type ?? (w.duration_min === 0 ? 'rest' : days[idx].workout_type === 'rest' ? 'easy' : days[idx].workout_type);
        const nextDur =
          nextType === 'rest'
            ? 0
            : Math.max(10, Math.min(360, Math.round(w.duration_min ?? op.duration_min ?? (days[idx].target_duration_min || 45))));
        days[idx] = {
          ...days[idx],
          workout_type: nextType,
          workout_title: w.title ?? defaultTitleForWorkoutType(nextType),
          target_duration_min: nextDur,
          fuel_day_type: w.intensity ?? defaultFuelForWorkoutType(nextType),
          notes: w.description ?? days[idx].notes ?? null,
          linked_event_id: nextType === 'event' ? days[idx].linked_event_id ?? null : null,
        };
      } else if (op.action === 'shorten') {
        const cur = days[idx].target_duration_min;
        if (cur <= 0 || days[idx].workout_type === 'rest') {
          return {
            ok: false,
            blocked: true,
            error_code: 'invalid_operation',
            reason: `${fmtShortDay(days[idx].local_date)} is already a rest day (0 min), so it can’t be shortened.`,
            alternatives: ['Shorten an active riding day instead, or reduce the whole week by a percentage.'],
            plan,
          };
        }
        let nextDur: number;
        if (op.duration_min != null) {
          nextDur = Math.max(15, Math.min(cur - 5, roundTo5(op.duration_min)));
        } else if (op.delta_min != null) {
          nextDur = Math.max(15, roundTo5(cur - Math.abs(op.delta_min)));
        } else {
          const pct = Math.max(5, Math.min(80, op.percent ?? 25));
          nextDur = Math.max(15, roundTo5(cur * (1 - pct / 100)));
        }
        if (nextDur >= cur) nextDur = Math.max(15, cur - 10);
        days[idx] = {
          ...days[idx],
          target_duration_min: nextDur,
          notes: op.workout?.description ?? `Shortened from ${cur}m to ${nextDur}m.`,
        };
      } else if (op.action === 'lengthen') {
        const cur = days[idx].target_duration_min;
        let nextDur: number;
        if (cur <= 0 || days[idx].workout_type === 'rest') {
          nextDur = Math.max(20, Math.min(360, roundTo5(op.duration_min ?? op.delta_min ?? 45)));
          const nextType: WorkoutType = op.workout?.type ?? 'easy';
          days[idx] = {
            ...days[idx],
            workout_type: nextType,
            workout_title: op.workout?.title ?? defaultTitleForWorkoutType(nextType),
            target_duration_min: nextDur,
            fuel_day_type: op.workout?.intensity ?? defaultFuelForWorkoutType(nextType),
            notes: op.workout?.description ?? `Added ${nextDur}m session.`,
          };
        } else {
          if (op.duration_min != null) {
            nextDur = Math.min(360, Math.max(cur + 5, roundTo5(op.duration_min)));
          } else if (op.delta_min != null) {
            nextDur = Math.min(360, roundTo5(cur + Math.abs(op.delta_min)));
          } else {
            const pct = Math.max(5, Math.min(100, op.percent ?? 20));
            nextDur = Math.min(360, Math.max(cur + 5, roundTo5(cur * (1 + pct / 100))));
          }
          days[idx] = {
            ...days[idx],
            target_duration_min: nextDur,
            notes: op.workout?.description ?? `Extended from ${cur}m to ${nextDur}m.`,
          };
        }
      }
    }
  } else {
    // Path B: High-level intent resolved by coach-core rules
    const rawIntent = (req.intent ?? req.note ?? '').trim();
    const { mainText, protectedText } = splitProtectedClause(rawIntent);
    const protectedIndices = new Set<number>(extractWeekdayIndices(protectedText, days, today));
    // Protect planned events and long ride if "long ride" is mentioned in the protected clause
    for (let i = 0; i < days.length; i++) {
      if (days[i].workout_type === 'event') protectedIndices.add(i);
      if (/\blong\b/i.test(protectedText) && days[i].workout_type === 'long') protectedIndices.add(i);
      if (isPast(i)) protectedIndices.add(i);
    }

    const lower = mainText.toLowerCase();

    // 1. Move / swap intent: "move Saturday's long ride to Sunday", "swap Tue and Thu"
    const moveMatch = lower.match(/\b(move|shift|swap)\b(.+?)\b(to|with|and)\b(.+)/i);
    if (moveMatch) {
      const verb = moveMatch[1].toLowerCase();
      const fromDays = extractWeekdayIndices(moveMatch[2], days, today);
      const toDays = extractWeekdayIndices(moveMatch[4], days, today);
      if (fromDays.length > 0 && toDays.length > 0 && fromDays[0] !== toDays[0]) {
        const fromIdx = fromDays[0];
        const toIdx = toDays[0];
        if (isPast(fromIdx) || isPast(toIdx)) {
          const pastIdx = isPast(fromIdx) ? fromIdx : toIdx;
          return {
            ok: false,
            blocked: true,
            error_code: 'past_date',
            reason: `Can’t edit ${fmtShortDay(days[pastIdx].local_date)} (${days[pastIdx].local_date}) because that date is already in the past.`,
            alternatives: ['Choose upcoming days in this week, or pass week: "next".'],
            plan,
          };
        }
        const fromDay = { ...days[fromIdx] };
        const toDay = { ...days[toIdx] };
        if (verb === 'swap') {
          days[toIdx] = { ...fromDay, local_date: toDay.local_date };
          days[fromIdx] = { ...toDay, local_date: fromDay.local_date };
        } else {
          days[toIdx] = { ...fromDay, local_date: toDay.local_date };
          days[fromIdx] = makeRestDay(fromDay.local_date, `Moved workout to ${fmtShortDay(toDay.local_date)}.`);
        }
      }
    }

    // 2. Travel / unavailable / explicit rest / skip days
    const mentionedDays = extractWeekdayIndices(mainText, days, today).filter((i) => !protectedIndices.has(i));
    const isTravel = reason === 'travel' || /\b(travel|traveling|travelling|away|flight|trip|out of town|busy)\b/i.test(lower);
    const isRestSkip = /\b(rest|skip|off|no rid|drop|cancel|remove|clear)\b/i.test(lower);
    const isIllness = reason === 'illness' || /\b(sick|ill|fever|cold|flu|covid|unwell|nausea)\b/i.test(lower);
    const isFatigue = reason === 'fatigue' || /\b(fatigue|tired|exhausted|sore|heavy legs|lighter|recovery|easy week|dial back)\b/i.test(lower);
    const pctMatch = lower.match(/\b(reduce|cut|drop|decrease|lighten|increase|add|boost|lengthen)\b[^\d]{0,30}(\d{1,2})\s*%/i)
      ?? lower.match(/(\d{1,2})\s*%\s*(less|lighter|shorter|reduction|more|longer|increase)/i);

    if (!moveMatch && mentionedDays.length > 0 && (isTravel || isRestSkip)) {
      const displacedKey: PlanDay[] = [];
      for (const idx of mentionedDays) {
        if (isTravel && (days[idx].workout_type === 'long' || days[idx].workout_type === 'hard')) {
          displacedKey.push({ ...days[idx] });
        }
        days[idx] = makeRestDay(
          days[idx].local_date,
          isTravel ? 'Rest (travel).' : 'Adjusted to rest day.'
        );
      }
      // If travel displaced a key session (long/hard), try to relocate it to an open upcoming rest/easy day
      const unavailableSet = new Set(mentionedDays);
      for (const keySession of displacedKey) {
        const candidateIdx =
          days.findIndex(
            (d, i) => !unavailableSet.has(i) && !protectedIndices.has(i) && !isPast(i) && d.workout_type === 'rest'
          ) !== -1
            ? days.findIndex(
                (d, i) => !unavailableSet.has(i) && !protectedIndices.has(i) && !isPast(i) && d.workout_type === 'rest'
              )
            : days.findIndex(
                (d, i) => !unavailableSet.has(i) && !protectedIndices.has(i) && !isPast(i) && d.workout_type === 'easy'
              );
        if (candidateIdx >= 0) {
          days[candidateIdx] = {
            ...keySession,
            local_date: days[candidateIdx].local_date,
            notes: `Shifted from ${fmtShortDay(keySession.local_date)} around travel.`,
          };
          protectedIndices.add(candidateIdx);
        }
      }
    } else if (!moveMatch && pctMatch) {
      const isIncrease = /increase|add|boost|lengthen|more|longer/i.test(pctMatch[1] + ' ' + (pctMatch[2] ?? ''));
      const pct = Math.max(5, Math.min(60, Number(pctMatch[2] && /^\d+$/.test(pctMatch[2]) ? pctMatch[2] : pctMatch[1])));
      scaleWeekVolume(days, isIncrease ? pct : -pct, protectedIndices, isPast);
    } else if (!moveMatch && isIllness) {
      // Illness: rest today + next 2 days (or all upcoming non-rest days if no today), downgrade any remaining hard day
      const startIdx = today ? Math.max(0, days.findIndex((d) => d.local_date >= today)) : 0;
      const restEnd = Math.min(days.length - 1, startIdx + 2);
      for (let i = startIdx; i < days.length; i++) {
        if (protectedIndices.has(i)) continue;
        if (i <= restEnd) {
          if (days[i].workout_type !== 'rest') {
            days[i] = makeRestDay(days[i].local_date, 'Rest to recover from illness.');
          }
        } else if (days[i].workout_type === 'hard' || days[i].workout_type === 'long') {
          days[i] = {
            ...days[i],
            workout_title: 'Easy Return Spin (post-illness)',
            workout_type: 'easy',
            target_duration_min: Math.min(40, days[i].target_duration_min),
            fuel_day_type: 'easy',
            notes: 'Keep heart rate low; stop if symptoms linger.',
          };
        }
      }
    } else if (!moveMatch && isFatigue) {
      // Fatigue: downgrade upcoming hard sessions to easy recovery, protect long ride unless no hard days changed
      let changedAny = false;
      for (let i = 0; i < days.length; i++) {
        if (protectedIndices.has(i)) continue;
        if (days[i].workout_type === 'hard') {
          days[i] = {
            ...days[i],
            workout_title: 'Easy Recovery Spin (adjusted)',
            workout_type: 'easy',
            target_duration_min: Math.min(40, days[i].target_duration_min),
            fuel_day_type: 'easy',
            notes: 'Swapped intensity for easy spinning to clear fatigue.',
          };
          changedAny = true;
        }
      }
      if (!changedAny) {
        scaleWeekVolume(days, -20, protectedIndices, isPast);
      }
    } else if (!moveMatch && (reason === 'weather' || /\b(rain|storm|snow|ice|wind|weather)\b/i.test(lower))) {
      const targets =
        mentionedDays.length > 0
          ? mentionedDays
          : days
              .map((d, i) => ({ d, i }))
              .filter(({ d, i }) => !protectedIndices.has(i) && d.workout_type !== 'rest')
              .slice(0, 1)
              .map(({ i }) => i);
      for (const idx of targets) {
        if (days[idx].workout_type === 'rest') continue;
        const indoorMin = Math.max(30, Math.min(60, roundTo5(days[idx].target_duration_min * 0.8)));
        days[idx] = {
          ...days[idx],
          workout_title: `Indoor Trainer: ${days[idx].workout_title}`,
          target_duration_min: indoorMin,
          notes: 'Moved indoors for weather; shorter steady effort.',
        };
      }
    }
  }

  // Compute day-by-day diff
  const changed_days: PlanDayDiff[] = [];
  for (let i = 0; i < days.length; i++) {
    const b = snapshot(beforeDays[i]);
    const a = snapshot(days[i]);
    if (!daysEqual(b, a)) {
      changed_days.push({
        local_date: days[i].local_date,
        before: b,
        after: a,
        summary:
          a.workout_type === 'rest'
            ? `${fmtShortDay(days[i].local_date)} → Rest Day (was ${b.target_duration_min}m)`
            : `${fmtShortDay(days[i].local_date)} → ${a.workout_title} (${a.target_duration_min}m)`,
      });
    }
  }

  if (changed_days.length === 0) {
    return {
      ok: false,
      blocked: true,
      error_code: 'no_changes_applied',
      reason:
        'No workouts were changed — either those days were already in the requested state, are in the past, or the request didn’t specify which days or volume to change.',
      alternatives: [
        'Pass structured day operations in changes (e.g. [{ weekday: "sun", action: "rest" }]).',
        'Or give a concrete high-level intent (e.g. "traveling Tue to Thu", "reduce this week by 20%", or "I’m sick").',
      ],
      plan,
    };
  }

  const oldTotalMin = beforeDays.reduce((sum, d) => sum + d.target_duration_min, 0);
  const newTotalMin = days.reduce((sum, d) => sum + d.target_duration_min, 0);
  const previous_hours = round1(oldTotalMin / 60);
  const new_hours = round1(newTotalMin / 60);
  const delta_min = newTotalMin - oldTotalMin;

  const deltaLabel = delta_min === 0 ? 'same total' : delta_min > 0 ? `+${delta_min}m` : `${delta_min}m`;
  const change_summary = `${previous_hours}h → ${new_hours}h (${deltaLabel}) · ${changed_days.map((c) => c.summary).join('; ')}`;
  const historyNote = req.note?.trim() || req.intent?.trim() || changed_days.map((c) => c.summary).join('; ');

  const updatedPlan: TrainingPlan = {
    ...plan,
    target_hours: new_hours,
    summary: rebuildPlanSummary(plan.summary, new_hours, reason, historyNote),
    days,
  };

  return {
    ok: true,
    plan: updatedPlan,
    changed_days,
    previous_hours,
    new_hours,
    delta_min,
    change_summary,
    warnings,
  };
}

function inferReasonFromText(text: string): PlanAdjustReason {
  if (/\b(sick|ill|fever|cold|flu|covid)\b/i.test(text)) return 'illness';
  if (/\b(travel|traveling|travelling|flight|trip|out of town)\b/i.test(text)) return 'travel';
  if (/\b(rain|storm|snow|ice|wind|weather)\b/i.test(text)) return 'weather';
  if (/\b(fatigue|tired|exhausted|sore|heavy legs|recovery)\b/i.test(text)) return 'fatigue';
  return 'schedule';
}

function scaleWeekVolume(
  days: PlanDay[],
  deltaPercent: number,
  protectedIndices: Set<number>,
  isPast: (idx: number) => boolean
): void {
  const activeIndices = days
    .map((d, i) => ({ d, i }))
    .filter(({ d, i }) => !protectedIndices.has(i) && !isPast(i) && d.workout_type !== 'rest' && d.target_duration_min > 0)
    .map(({ i }) => i);

  if (activeIndices.length === 0) return;

  if (deltaPercent < 0) {
    const totalActive = activeIndices.reduce((s, i) => s + days[i].target_duration_min, 0);
    let remainingToCut = roundTo5(totalActive * (Math.abs(deltaPercent) / 100));
    if (remainingToCut <= 0) remainingToCut = 10;

    // Protect key long ride first when reducing: trim easy/moderate/hard days first, only trim long ride if needed.
    const nonLong = activeIndices.filter((i) => days[i].workout_type !== 'long');
    const longDays = activeIndices.filter((i) => days[i].workout_type === 'long');
    const tiers = nonLong.length > 0 ? [nonLong, longDays] : [longDays];

    for (const tier of tiers) {
      if (remainingToCut <= 0 || tier.length === 0) continue;
      const tierSum = tier.reduce((s, i) => s + days[i].target_duration_min, 0);
      const maxTierCut = tier.reduce((s, i) => s + Math.max(0, days[i].target_duration_min - 20), 0);
      const cutFromTier = Math.min(remainingToCut, maxTierCut);
      if (cutFromTier <= 0) continue;

      for (const i of tier) {
        const share = days[i].target_duration_min / tierSum;
        const cut = Math.min(days[i].target_duration_min - 20, Math.max(5, roundTo5(cutFromTier * share)));
        if (cut > 0) {
          days[i] = {
            ...days[i],
            target_duration_min: days[i].target_duration_min - cut,
            notes: `Scaled down to reduce weekly load (-${cut}m).`,
          };
          remainingToCut -= cut;
        }
      }
    }
  } else {
    const factor = 1 + deltaPercent / 100;
    for (const i of activeIndices) {
      const next = Math.min(360, Math.max(days[i].target_duration_min + 5, roundTo5(days[i].target_duration_min * factor)));
      days[i] = {
        ...days[i],
        target_duration_min: next,
        notes: `Scaled up (+${next - days[i].target_duration_min}m).`,
      };
    }
  }
}
