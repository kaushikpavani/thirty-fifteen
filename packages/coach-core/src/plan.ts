import type {
  EventRecord,
  FuelDayType,
  GoalRecord,
  PlanDay,
  RiderProfile,
  TrainingPlan,
  WorkoutType,
} from './types';
import { isoWeekStart } from './query';
import { round1 } from './copy';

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

export function getDayTypeFuelCue(fuelDayType: FuelDayType, weightKg?: number | null): DayFuelCue {
  const w = weightKg && weightKg > 35 ? weightKg : 75;
  switch (fuelDayType) {
    case 'race':
      return {
        fuel_day_type: 'race',
        carbs_g_per_kg: '7–9 g/kg',
        on_bike_carbs_g_hr: 75,
        sleep_cue: 'Aim for 8+ hours the two nights before; morning caffeine only if practiced.',
        summary: `Event/race fueling: ~${Math.round(w * 7.5)} g carbs today, 60–90 g/hr on the bike, 500–750 ml/hr fluid.`,
      };
    case 'long':
      return {
        fuel_day_type: 'long',
        carbs_g_per_kg: '6–7 g/kg',
        on_bike_carbs_g_hr: 65,
        sleep_cue: 'Prioritize 8 hours tonight to absorb the aerobic volume.',
        summary: `Long-ride fueling: start eating at 30 min (~60–70 g carbs/hr) and replenish with carbs + 25–35 g protein within 45 min after.`,
      };
    case 'hard':
      return {
        fuel_day_type: 'hard',
        carbs_g_per_kg: '5–6 g/kg',
        on_bike_carbs_g_hr: 50,
        sleep_cue: '7.5–8.5 hours sleep tonight — intervals only pay off during recovery.',
        summary: `Hard-day fueling: carb-rich meal 2–3 h before intervals, 40–60 g/hr during work sets, protein + carbs after.`,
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
  lockedByHumanCoach = false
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

  const plannedHours = round1(days.reduce((sum, d) => sum + d.target_duration_min, 0) / 60);
  const summary = `${plannedHours}h ${profile.philosophy.replace('_', '-')} week (${profile.involvement.replace('_', ' ')})${weekEvents.size > 0 ? ` built around ${weekEvents.size} planned event${weekEvents.size > 1 ? 's' : ''}` : ''}.`;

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
