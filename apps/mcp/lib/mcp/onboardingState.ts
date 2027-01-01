/**
 * Pure selection-state and submission-payload helpers for Pedal Crew's
 * single-card onboarding MCP App view (Welcome -> Quick Setup -> All set).
 *
 * Kept dependency-free so unit tests verify the exact auto-advance,
 * optional no-default (age/sex), event-date auto-skip, locale unit inference,
 * and set_profile payload rules used in the view.
 */

import type { AgeRange, RiderSex, UnitSystem } from '@pedalcrew/coach-core';

export interface OnboardingOption {
  label: string;
  value?: string | number;
  short_label?: string;
  is_default?: boolean;
  message?: string;
  days_per_week?: string;
  weekly_hours_target?: number;
  involvement?: 'week_by_week' | 'weekends_only';
}

export interface OnboardingQuestion {
  id: string;
  label: string;
  optional?: boolean;
  has_default?: boolean;
  chip?: string;
  default_value?: string | number | null;
  default_display?: string;
  options?: Array<string | OnboardingOption>;
  why?: string;
}

export interface WeeklyCommitmentSpec {
  days_per_week: string;
  weekly_hours_target: number;
  involvement: 'week_by_week' | 'weekends_only';
  label: string;
}

export const WEEKLY_COMMITMENT_MAP: Record<string, WeeklyCommitmentSpec> = {
  '3d_4h': { days_per_week: '3 days', weekly_hours_target: 4, involvement: 'week_by_week', label: '3 days · 4 h' },
  '3_4d_5h': { days_per_week: '3–4 days', weekly_hours_target: 5, involvement: 'week_by_week', label: '3–4 days · 5 h' },
  '4_5d_7h': { days_per_week: '4–5 days', weekly_hours_target: 7, involvement: 'week_by_week', label: '4–5 days · 7 h' },
  '5_plus_10h': { days_per_week: '5+ days', weekly_hours_target: 10, involvement: 'week_by_week', label: '5+ days · 10 h' },
  weekends_4h: { days_per_week: 'Weekends only', weekly_hours_target: 4, involvement: 'weekends_only', label: 'Weekends only · 4 h' },
};

export interface OnboardingSelectionState {
  /** Choice question IDs present in the card. */
  choiceQuestionIds: string[];
  /** Question IDs currently hidden/auto-skipped (e.g. target_date when event date is known). */
  hiddenQuestionIds: string[];
  /** Current selected value per question ID (only pre-populated for questions with a default). */
  values: Record<string, string | number>;
  /** Current selected display label per question ID. */
  labels: Record<string, string>;
  /** Question IDs explicitly tapped by the rider during this view session. */
  touched: string[];
  /** Optional free-text fields (e.g. custom_goal). Never block auto-advance. */
  freeText: Record<string, string>;
  /** True while the rider is actively typing in a free-text input (pauses auto-advance). */
  freeTextFocused: boolean;
  /** Optional inferred unit system from hostContext.locale. */
  inferredUnits?: UnitSystem;
  /** True once a submit has been fired for the current card. */
  submitted: boolean;
}

function normalizeOption(opt: string | OnboardingOption): OnboardingOption {
  return typeof opt === 'string' ? { label: opt, value: opt } : opt;
}

/**
 * Infers imperial vs metric from a BCP-47 locale string (e.g. "en-US" -> imperial, "en-GB"/"de-DE" -> metric).
 */
export function inferUnitSystemFromLocale(locale?: string | null): UnitSystem | undefined {
  if (!locale || typeof locale !== 'string') return undefined;
  const trimmed = locale.trim();
  if (!trimmed) return undefined;
  const parts = trimmed.replace(/_/g, '-').split('-');
  const region = parts.length >= 2 ? parts[parts.length - 1].toUpperCase() : '';
  if (!region || region.length !== 2) return undefined;
  return region === 'US' || region === 'LR' || region === 'MM' ? 'imperial' : 'metric';
}

/**
 * Infers imperial vs metric from an IANA timezone when no explicit locale or unit preference exists.
 */
export function inferUnitSystemFromTimezone(timezone?: string | null): UnitSystem {
  if (!timezone) return 'imperial';
  const usZones = new Set([
    'America/Los_Angeles',
    'America/Denver',
    'America/Chicago',
    'America/New_York',
    'America/Phoenix',
    'America/Anchorage',
    'America/Detroit',
    'America/Indiana/Indianapolis',
    'Pacific/Honolulu',
  ]);
  return usZones.has(timezone) ? 'imperial' : 'metric';
}

/**
 * Detects whether a free-text event goal already contains a concrete date
 * (e.g. "STP 2027, July 10", "2027-07-10", "7/10/2027") so target_date can be skipped automatically.
 */
export function hasKnownEventDate(text?: string | null): boolean {
  if (!text || typeof text !== 'string') return false;
  const s = text.trim();
  if (!s) return false;
  if (/\b\d{4}-\d{2}-\d{2}\b/.test(s)) return true;
  if (/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\b/i.test(s)) return true;
  if (/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/.test(s)) return true;
  return false;
}

export function createOnboardingSelectionState(
  questions: OnboardingQuestion[],
  opts?: { skipTargetDate?: boolean; hostLocale?: string | null; initialCustomGoal?: string }
): OnboardingSelectionState {
  const choiceQuestionIds: string[] = [];
  const values: Record<string, string | number> = {};
  const labels: Record<string, string> = {};

  for (const q of questions) {
    const options = Array.isArray(q.options) ? q.options.map(normalizeOption) : [];
    if (options.length > 0) {
      choiceQuestionIds.push(q.id);
      const def =
        options.find((o) => o.is_default) ??
        (q.has_default !== false && q.default_value != null
          ? options.find((o) => o.value === q.default_value || o.label === q.default_display)
          : undefined);
      if (def) {
        values[q.id] = def.value !== undefined ? def.value : def.label;
        labels[q.id] = def.short_label || def.label;
      }
    } else if (q.default_value != null) {
      values[q.id] = q.default_value;
      labels[q.id] = q.default_display || String(q.default_value);
    }
  }

  const initialCustomGoal = opts?.initialCustomGoal || '';
  const hiddenQuestionIds: string[] = [];
  if (opts?.skipTargetDate || hasKnownEventDate(initialCustomGoal)) {
    if (choiceQuestionIds.includes('target_date')) hiddenQuestionIds.push('target_date');
  }

  return {
    choiceQuestionIds,
    hiddenQuestionIds,
    values,
    labels,
    touched: [],
    freeText: initialCustomGoal ? { custom_goal: initialCustomGoal } : {},
    freeTextFocused: false,
    inferredUnits: inferUnitSystemFromLocale(opts?.hostLocale),
    submitted: false,
  };
}

export function selectOnboardingOption(
  state: OnboardingSelectionState,
  questionId: string,
  value: string | number,
  label: string
): OnboardingSelectionState {
  const touched = state.touched.includes(questionId)
    ? state.touched
    : [...state.touched, questionId];
  return {
    ...state,
    values: { ...state.values, [questionId]: value },
    labels: { ...state.labels, [questionId]: label },
    touched,
  };
}

export function setOnboardingFreeText(
  state: OnboardingSelectionState,
  field: string,
  text: string
): OnboardingSelectionState {
  const nextFree = { ...state.freeText, [field]: text };
  let hiddenQuestionIds = state.hiddenQuestionIds;
  if (field === 'custom_goal' && state.choiceQuestionIds.includes('target_date')) {
    const skip = hasKnownEventDate(text);
    const hasHidden = hiddenQuestionIds.includes('target_date');
    if (skip && !hasHidden) hiddenQuestionIds = [...hiddenQuestionIds, 'target_date'];
    else if (!skip && hasHidden) hiddenQuestionIds = hiddenQuestionIds.filter((id) => id !== 'target_date');
  }
  return {
    ...state,
    freeText: nextFree,
    hiddenQuestionIds,
  };
}

export function setOnboardingFreeTextFocused(
  state: OnboardingSelectionState,
  focused: boolean
): OnboardingSelectionState {
  return {
    ...state,
    freeTextFocused: focused,
  };
}

/**
 * Defaults count as answered and optional no-default questions (age_range, sex) never block
 * manual submission via "Looks right — finish setup".
 */
export function canSubmitOnboarding(state: OnboardingSelectionState): boolean {
  return !state.submitted;
}

/**
 * Auto-advance triggers once the rider has interacted with the card (touched.length > 0)
 * AND every visible choice question either has a default or has been tapped.
 * Unanswered no-default optional questions (age_range, sex) do not prematurely fire auto-advance,
 * and do not block manual "Looks right — finish setup".
 */
export function shouldAutoAdvanceOnboarding(state: OnboardingSelectionState): boolean {
  if (state.submitted || state.freeTextFocused) return false;
  if (state.touched.length === 0) return false;
  const visible = state.choiceQuestionIds.filter((id) => !state.hiddenQuestionIds.includes(id));
  if (visible.length === 0) return false;
  return visible.every((id) => state.values[id] !== undefined && state.values[id] !== null);
}

export function buildSetProfileArgs(
  state: OnboardingSelectionState
): Record<string, unknown> {
  const customGoal = (state.freeText.custom_goal || '').trim();
  const rawGoal = customGoal || String(state.values.goal || 'Ride my first 60-mile ride');
  const skipTarget = state.hiddenQuestionIds.includes('target_date');
  const rawDeadline = skipTarget ? '' : String(state.values.target_date || '');

  const commitKey = String(state.values.weekly_commitment || '3_4d_5h');
  const commit = WEEKLY_COMMITMENT_MAP[commitKey] ?? WEEKLY_COMMITMENT_MAP['3_4d_5h'];

  const args: Record<string, unknown> = {
    onboarding_step: 'complete',
    goal_title: rawGoal.slice(0, 120),
    weekly_hours_target: commit.weekly_hours_target,
    days_per_week: commit.days_per_week,
    involvement: commit.involvement,
  };

  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDeadline)) {
    args.goal_deadline = rawDeadline;
  }

  const ageVal = state.values.age_range;
  if (typeof ageVal === 'string' && ageVal) {
    args.age_range = ageVal as AgeRange;
  }

  const sexVal = state.values.sex;
  if (typeof sexVal === 'string' && sexVal) {
    args.sex = sexVal as RiderSex;
  }

  if (state.inferredUnits) {
    args.unit_system = state.inferredUnits;
  }

  return args;
}

export function buildCompactOnboardingMessage(
  state: OnboardingSelectionState
): string {
  const customGoal = (state.freeText.custom_goal || '').trim();
  const goalLabel = customGoal || state.labels.goal || String(state.values.goal || '60-mile ride');
  const skipTarget = state.hiddenQuestionIds.includes('target_date');
  const targetLabel = skipTarget
    ? 'from event'
    : state.labels.target_date || String(state.values.target_date || 'No fixed date');
  const commitLabel = state.labels.weekly_commitment || '3–4 days · 5 h';
  const parts = [
    `goal=${goalLabel}`,
    `target=${targetLabel}`,
    `weekly=${commitLabel}`,
  ];
  if (state.labels.age_range) parts.push(`age=${state.labels.age_range}`);
  if (state.labels.sex) parts.push(`sex=${state.labels.sex}`);
  if (state.inferredUnits) parts.push(`units=${state.inferredUnits}`);
  return `Pedal Crew setup: save my setup answers (${parts.join(', ')}) and finish setup.`;
}
