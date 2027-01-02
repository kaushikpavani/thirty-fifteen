/**
 * Bike-neutral onboarding goals -> coach goal kinds.
 *
 * Quick Setup asks "What do you want from riding?" with five outcome goals that
 * work for road, gravel and mountain riders. Each maps to a coach goal kind that
 * shapes weekly plan generation. Older stored goal titles (the road-oriented
 * "Ride my first 60-mile ride" etc.) are classified too, so existing riders keep
 * working plans.
 */

import type { GoalRecord, RideType } from './types';

export type OnboardingGoalId = 'ride_farther' | 'get_faster' | 'train_event' | 'fitter_healthier' | 'ride_enjoy';

/** Coach goal kinds stored in goals.measure. */
export type CoachGoalKind = 'distance' | 'performance' | 'event' | 'fitness' | 'consistency';

export interface GoalDistance {
  value: number;
  unit: 'mi' | 'km';
}

export interface ClassifiedGoal {
  /** Onboarding goal id when the title matches a known onboarding choice; null for free-form goals. */
  onboarding_id: OnboardingGoalId | null;
  kind: CoachGoalKind;
  distance: GoalDistance | null;
  /** "An all-day adventure" — a big day with no fixed distance. */
  adventure: boolean;
}

export const ONBOARDING_GOAL_KIND: Record<OnboardingGoalId, CoachGoalKind> = {
  ride_farther: 'distance',
  get_faster: 'performance',
  train_event: 'event',
  fitter_healthier: 'fitness',
  ride_enjoy: 'consistency',
};

export const ONBOARDING_GOAL_LABEL: Record<OnboardingGoalId, string> = {
  ride_farther: 'Ride farther',
  get_faster: 'Get faster',
  train_event: 'Train for an event',
  fitter_healthier: 'Get fitter & healthier',
  ride_enjoy: 'Ride more & enjoy it',
};

const KIND_VALUES = new Set<string>(['distance', 'performance', 'event', 'fitness', 'consistency']);

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extracts a distance such as "50 miles", "80 km", "60-mile" from text. */
export function parseGoalDistance(text?: string | null): GoalDistance | null {
  if (!text) return null;
  const m = /(\d{1,3}(?:\.\d+)?)\s*-?\s*(miles?|mi|kilometers?|kilometres?|km)\b/i.exec(text);
  if (!m) return null;
  const value = Number(m[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = /^k/i.test(m[2]) ? 'km' : 'mi';
  return { value, unit };
}

function onboardingIdFromTitle(title: string): OnboardingGoalId | null {
  const t = norm(title);
  if (!t) return null;
  if (/^ride farther\b/.test(t)) return 'ride_farther';
  if (/^get faster\b/.test(t)) return 'get_faster';
  if (/^train for an event\b/.test(t)) return 'train_event';
  if (/^get fitter\b/.test(t)) return 'fitter_healthier';
  if (/^ride more\b/.test(t)) return 'ride_enjoy';
  // Legacy road-oriented onboarding choices (commit ed20893 and earlier)
  if (/^ride my first 60-mile ride$/.test(t) || /^finish a 100-mile century$/.test(t)) return 'ride_farther';
  if (/^raise my ftp \/ get faster$/.test(t) || /^raise my ftp$/.test(t)) return 'get_faster';
  if (/^train for a specific event$/.test(t)) return 'train_event';
  return null;
}

/**
 * Classifies a stored goal. Title wins for known onboarding choices and legacy
 * choices; otherwise a stored coach-kind measure is used; otherwise heuristics
 * (a distance in the title -> distance, FTP/faster -> performance, fitness
 * words -> fitness, consistency words -> consistency, anything else -> event).
 */
export function classifyGoal(
  goal: { title?: string | null; measure?: string | null; measure_params?: Record<string, unknown> | null; target?: number | null }
): ClassifiedGoal {
  const title = String(goal.title ?? '');
  const params = (goal.measure_params && typeof goal.measure_params === 'object' ? goal.measure_params : {}) as Record<string, unknown>;
  const t = norm(title);
  let onboardingId = onboardingIdFromTitle(title);
  if (!onboardingId && typeof params.onboarding_goal === 'string' && params.onboarding_goal in ONBOARDING_GOAL_KIND) {
    onboardingId = params.onboarding_goal as OnboardingGoalId;
  }

  let distance: GoalDistance | null = null;
  if (typeof params.target_distance === 'number' && params.target_distance > 0) {
    distance = { value: params.target_distance, unit: params.distance_unit === 'km' ? 'km' : 'mi' };
  } else {
    distance = parseGoalDistance(title);
  }
  const adventure = params.adventure === true || /all-day adventure/.test(t);

  let kind: CoachGoalKind;
  if (onboardingId) {
    kind = ONBOARDING_GOAL_KIND[onboardingId];
  } else if (goal.measure && KIND_VALUES.has(goal.measure) && goal.measure !== 'event') {
    kind = goal.measure as CoachGoalKind;
  } else if (/\b(ftp|faster|speed|power|climb)/.test(t)) {
    kind = 'performance';
  } else if (/\b(fit|fitness|health|weight|energy)/.test(t)) {
    kind = 'fitness';
  } else if (/\b(consisten|enjoy|habit|regular)/.test(t)) {
    kind = 'consistency';
  } else if (distance && /\b(first|ride|century|finish)\b/.test(t) && !/\b(race|fondo|event|gran|marathon|challenge)\b/.test(t)) {
    kind = 'distance';
  } else {
    kind = 'event';
  }

  if (kind !== 'distance') {
    // Distance only matters for distance goals.
    return { onboarding_id: onboardingId, kind, distance: null, adventure: false };
  }
  return { onboarding_id: onboardingId, kind, distance, adventure };
}

/** Picks the rider's primary active goal (lowest priority number first). */
export function primaryActiveGoal<T extends Pick<GoalRecord, 'status' | 'priority'>>(goals: T[] | undefined | null): T | null {
  if (!goals || goals.length === 0) return null;
  const active = goals.filter((g) => g.status === 'active');
  if (active.length === 0) return null;
  return [...active].sort((a, b) => (a.priority ?? 9) - (b.priority ?? 9))[0];
}

export interface GoalPlanContext {
  kind: CoachGoalKind;
  distance: GoalDistance | null;
  adventure: boolean;
  ride_type: RideType | null;
}

export function goalPlanContext(
  goals: GoalRecord[] | undefined | null,
  rideType?: RideType | null
): GoalPlanContext | null {
  const primary = primaryActiveGoal(goals);
  const rt = rideType ?? null;
  if (!primary) {
    return rt ? { kind: 'event', distance: null, adventure: false, ride_type: rt } : null;
  }
  const c = classifyGoal(primary);
  return { kind: c.kind, distance: c.distance, adventure: c.adventure, ride_type: rt };
}

export function distanceLabel(d: GoalDistance | null): string | null {
  if (!d) return null;
  const v = Number.isInteger(d.value) ? String(d.value) : d.value.toFixed(1);
  return d.unit === 'km' ? `${v} km` : `${v} mile${d.value === 1 ? '' : 's'}`;
}
