/**
 * Pure selection-state and submission-payload helpers for Pedal Crew's
 * onboarding-questions MCP App card (Set 1 & Set 2).
 *
 * Kept dependency-free so unit tests verify the exact auto-advance,
 * default-handling, free-text, and set_profile payload rules used in the view.
 */

export interface OnboardingOption {
  label: string;
  value?: string | number;
  short_label?: string;
  is_default?: boolean;
  message?: string;
}

export interface OnboardingQuestion {
  id: string;
  label: string;
  optional?: boolean;
  chip?: string;
  default_value?: string | number;
  default_display?: string;
  options?: Array<string | OnboardingOption>;
  why?: string;
}

export interface OnboardingSelectionState {
  /** Choice question IDs that participate in auto-advance. */
  choiceQuestionIds: string[];
  /** Current selected value per question ID (pre-populated with defaults). */
  values: Record<string, string | number>;
  /** Current selected display label per question ID. */
  labels: Record<string, string>;
  /** Question IDs explicitly tapped by the rider during this view session. */
  touched: string[];
  /** Optional free-text fields (custom_goal, weekly_notes). Never block auto-advance. */
  freeText: Record<string, string>;
  /** True while the rider is actively typing in a free-text input (pauses auto-advance). */
  freeTextFocused: boolean;
  /** True once a submit has been fired for the current step. */
  submitted: boolean;
}

function normalizeOption(opt: string | OnboardingOption): OnboardingOption {
  return typeof opt === 'string' ? { label: opt, value: opt } : opt;
}

export function createOnboardingSelectionState(
  questions: OnboardingQuestion[]
): OnboardingSelectionState {
  const choiceQuestionIds: string[] = [];
  const values: Record<string, string | number> = {};
  const labels: Record<string, string> = {};

  for (const q of questions) {
    const opts = Array.isArray(q.options) ? q.options.map(normalizeOption) : [];
    if (opts.length > 0) {
      choiceQuestionIds.push(q.id);
      const def =
        opts.find((o) => o.is_default) ??
        opts.find((o) => o.label === q.default_display || o.value === q.default_value) ??
        opts[0];
      if (def) {
        values[q.id] = def.value !== undefined ? def.value : def.label;
        labels[q.id] = def.short_label || def.label;
      }
    } else if (q.default_value !== undefined) {
      values[q.id] = q.default_value;
      labels[q.id] = q.default_display || String(q.default_value);
    }
  }

  return {
    choiceQuestionIds,
    values,
    labels,
    touched: [],
    freeText: {},
    freeTextFocused: false,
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
  return {
    ...state,
    freeText: { ...state.freeText, [field]: text },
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
 * Defaults count as answered, so manual submit ("Looks right" / "Continue") is always enabled
 * until the step has already been submitted.
 */
export function canSubmitOnboarding(state: OnboardingSelectionState): boolean {
  return !state.submitted;
}

/**
 * Auto-advance fires once the rider has explicitly selected an answer for every
 * multiple-choice question in the set (free-text inputs stay optional and never block).
 * Paused while a free-text input is focused so we never submit mid-sentence.
 */
export function shouldAutoAdvanceOnboarding(state: OnboardingSelectionState): boolean {
  if (state.submitted || state.freeTextFocused) return false;
  if (state.choiceQuestionIds.length === 0) return false;
  return state.choiceQuestionIds.every((id) => state.touched.includes(id));
}

export function buildSetProfileArgs(
  stepNumber: number,
  state: OnboardingSelectionState
): Record<string, unknown> {
  if (stepNumber === 1) {
    const customGoal = (state.freeText.custom_goal || '').trim();
    const rawGoal = customGoal || String(state.values.goal || 'Ride my first 60-mile ride');
    const rawDeadline = String(state.values.target_date || '');
    const hoursRaw = Number(state.values.weekly_hours_target ?? 5);
    const weekly_hours_target = Number.isFinite(hoursRaw) && hoursRaw > 0 ? hoursRaw : 5;

    const args: Record<string, unknown> = {
      onboarding_step: 'set_1',
      goal_title: rawGoal.slice(0, 120),
      weekly_hours_target,
    };
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDeadline)) {
      args.goal_deadline = rawDeadline;
    }
    return args;
  }

  const levelVal = String(state.values.riding_level || 'Regular amateur');
  const daysVal = String(state.values.days_per_week || '3–4 days');
  const unitsVal = String(state.values.unit_system || 'imperial');
  const sourceVal = String(state.values.data_sources || 'chat');
  const weeklyNotes = (state.freeText.weekly_notes || '').trim();

  let segment: 'beginner' | 'enthusiast' | 'racer' = 'enthusiast';
  if (levelVal === 'beginner' || levelVal === 'New to it') segment = 'beginner';
  else if (levelVal === 'racer' || levelVal === 'Racer') segment = 'racer';

  const involvement: 'week_by_week' | 'weekends_only' =
    levelVal === 'Weekend rider' || daysVal === 'Weekends only' ? 'weekends_only' : 'week_by_week';

  const unit_system: 'imperial' | 'metric' =
    unitsVal === 'metric' || unitsVal.toLowerCase().includes('km') ? 'metric' : 'imperial';

  const args: Record<string, unknown> = {
    onboarding_step: 'complete',
    segment,
    involvement,
    days_per_week: daysVal,
    unit_system,
    ride_source_preference: sourceVal,
  };
  if (weeklyNotes) {
    args.weekly_notes = weeklyNotes.slice(0, 500);
  }
  return args;
}

export function buildCompactOnboardingMessage(
  stepNumber: number,
  state: OnboardingSelectionState
): string {
  if (stepNumber === 1) {
    const customGoal = (state.freeText.custom_goal || '').trim();
    const goalLabel = customGoal || state.labels.goal || String(state.values.goal || '60-mile ride');
    const targetLabel = state.labels.target_date || String(state.values.target_date || 'No fixed date');
    const hoursLabel = state.labels.weekly_hours_target || String(state.values.weekly_hours_target || '5 hrs/wk');
    return `Pedal Crew setup: save my Set 1 answers (goal=${goalLabel}, target=${targetLabel}, hours=${hoursLabel}) and show Set 2.`;
  }

  const levelLabel = state.labels.riding_level || String(state.values.riding_level || 'Regular amateur');
  const daysLabel = state.labels.days_per_week || String(state.values.days_per_week || '3–4 days');
  const unitsLabel = state.labels.unit_system || String(state.values.unit_system || 'Miles (mi)');
  const ridesLabel = state.labels.data_sources || String(state.values.data_sources || 'Log in chat');
  const weeklyNotes = (state.freeText.weekly_notes || '').trim();
  const fields = `level=${levelLabel}, days=${daysLabel}, units=${unitsLabel}, rides=${ridesLabel}` + (weeklyNotes ? `, notes=${weeklyNotes}` : '');
  return `Pedal Crew setup: save my Set 2 answers (${fields}) and finish setup.`;
}
