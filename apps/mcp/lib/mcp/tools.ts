import {
  BRAND,
  KG_PER_LB,
  METERS_PER_MILE,
  buildFitFile,
  detectGoalConflicts,
  executeQueryData,
  formatDistance,
  formatDurationHuman,
  applyPlanAdjustment,
  generateWeeklyPlan,
  type PlanAdjustReason,
  type PlanDayOperation,
  getDayTypeFuelCue,
  isoWeekStart,
  loadMethodLabel,
  resolveMaxHrBpm,
  weeklyRampCapPct,
  type AgeRange,
  type RiderSex,
  type NextAction,
  type QueryDataInput,
} from '@pedalcrew/coach-core';
import { normalizeActivityIngest } from '../ingest/normalize';
import { buildUserExportZip } from '../dataRights/exportZip';
import { USER_OWNED_TABLES } from '../dataRights/userTables';
import { appBaseUrl } from './config';
import type { PedalCrewStore } from './store';
import { MCP_APP_VIEWS, type McpViewSlug } from './views';
import { inferUnitSystemFromTimezone } from './onboardingState';

export interface ToolOutput<T = Record<string, unknown>> {
  text: string;
  structuredContent: T;
  view?: McpViewSlug;
  next_actions?: NextAction[];
  /** Concise description of what the rendered card shows (e.g. "this week's plan (5.1 h)"). */
  cardSummary?: string;
  /**
   * Optional single-line note for the model (e.g. a signed download link or required confirmation)
   * appended after the card no-repeat directive. Keep empty for pure display cards.
   */
  cardText?: string;
  /**
   * Read tools (daily brief, week plan, progress, trends, local rides, sources): the model must be able
   * to relay the answer when no card is on screen (scheduled routines, email/SMS pushes, hosts without
   * MCP Apps). The text then carries a compact summary, and structuredContent keeps the key facts.
   */
  relaySummary?: boolean;
}

function todayIsoInTz(tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
      new Date()
    );
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export const DEFAULT_CARD_TEXT =
  "Shown to the rider in the Pedal Crew card above. Don't list or restate it. Reply with at most one short sentence, and don't offer extra options or reply chips; the card has the actions.";

const CARD_NO_REPEAT_DIRECTIVE =
  "Don't list or restate it. Reply with at most one short sentence, and don't offer extra options or reply chips; the card has the actions.";

export const RELAY_CARD_SHOWN_PREFIX = "If the Pedal Crew card rendered above, don't restate it.";
export const RELAY_NO_CARD_PREFIX =
  'If no card is visible (e.g. scheduled task), summarize this for the rider:';

function compactSummary(text: string): string {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' | ');
}

function buildCardToolText(out: ToolOutput, viewTitle: string): string {
  if (out.relaySummary) {
    const summary = compactSummary(out.text) || out.cardSummary || viewTitle;
    return RELAY_CARD_SHOWN_PREFIX + ' ' + RELAY_NO_CARD_PREFIX + ' ' + summary;
  }
  const shown = out.cardSummary
    ? `Shown to the rider in the Pedal Crew card above: ${out.cardSummary}.`
    : `Shown to the rider in the Pedal Crew "${viewTitle}" card above.`;
  const note = out.cardText?.trim();
  const base = `${shown} ${CARD_NO_REPEAT_DIRECTIVE}`;
  return note ? `${base} ${note}` : base;
}

/**
 * Builds the minimal, model-visible structuredContent for a card tool result.
 * All card render data (questions, options, plan day lists, brief bullets, chart buckets, etc.)
 * travels exclusively in `_meta['pedalcrew/view']` so the host LLM cannot restate the card.
 * Only terse IDs, status flags, and follow-up action metadata stay visible to the model.
 */
function buildModelStructuredContent(
  slug: McpViewSlug,
  sc: Record<string, unknown>,
  nextActions?: NextAction[]
): Record<string, unknown> {
  const withActions =
    nextActions && nextActions.length > 0 ? { next_actions: nextActions } : {};

  switch (slug) {
    case 'welcome':
      return {
        status: 'shown',
        view: 'welcome',
        awaiting: 'rider to tap Get started or Skip in the card',
        onboarding_completed: Boolean(sc.onboarding_completed),
        ...(sc.display_name ? { display_name: sc.display_name } : {}),
      };
    case 'onboarding-questions':
      return {
        status: 'shown',
        view: `onboarding_questions_${sc.step_number ?? 1}`,
        step_number: sc.step_number ?? 1,
        total_steps: sc.total_steps ?? 2,
        awaiting: 'rider answers in the card',
      };
    case 'onboarding-done':
      return {
        status: 'shown',
        view: 'onboarding_done',
        onboarding_completed: true,
        ...(sc.recommended_routine ? { recommended_routine: sc.recommended_routine } : {}),
      };
    case 'today-brief':
      return {
        status: 'shown',
        view: 'today_brief',
        ...(sc.date ? { date: sc.date } : {}),
      };
    case 'week-plan': {
      const plan = (sc.plan && typeof sc.plan === 'object' ? sc.plan : sc) as Record<string, unknown>;
      return {
        status: sc.blocked ? 'blocked' : 'shown',
        view: 'week_plan',
        ...(plan.week_start ? { week_start: plan.week_start } : {}),
        ...(plan.total_hours != null ? { total_hours: plan.total_hours } : {}),
        ...(sc.blocked
          ? {
              blocked: true,
              error_code: sc.error_code,
              reason: sc.reason,
              ...(sc.suggestion ? { suggestion: sc.suggestion } : {}),
            }
          : {}),
        ...(Array.isArray(sc.changed_dates) && sc.changed_dates.length > 0
          ? { changed_dates: sc.changed_dates, delta_min: sc.delta_min }
          : {}),
        ...withActions,
      };
    }
    case 'goal-dashboard':
    case 'goal-conflict':
      return {
        status: 'shown',
        view: slug.replace(/-/g, '_'),
        ...(Array.isArray(sc.goals) ? { goal_count: sc.goals.length } : {}),
        ...(Array.isArray(sc.conflicts) ? { conflict_count: sc.conflicts.length } : {}),
      };
    case 'metric-trends':
      return {
        status: 'shown',
        view: 'metric_trends',
        ...(sc.status ? { query_status: sc.status } : {}),
        ...(sc.no_data_reason ? { no_data_reason: sc.no_data_reason } : {}),
      };
    case 'activity-logged': {
      const act = (sc.activity && typeof sc.activity === 'object' ? sc.activity : null) as Record<string, unknown> | null;
      return {
        status: 'shown',
        view: 'activity_logged',
        ...(act?.id ? { activity_id: act.id } : {}),
        ...(sc.imported_count != null
          ? { imported_count: sc.imported_count, skipped_duplicates: sc.skipped_duplicates ?? 0 }
          : {}),
        ...(sc.fit_url ? { fit_url: sc.fit_url } : {}),
        ...withActions,
      };
    }
    case 'onboarding-defaults': {
      const prof = (sc.profile && typeof sc.profile === 'object' ? sc.profile : null) as Record<string, unknown> | null;
      return {
        status: 'saved',
        view: 'profile_saved',
        ...(prof?.unit_system ? { unit_system: prof.unit_system } : {}),
        ...(prof?.weekly_hours_target != null ? { weekly_hours_target: prof.weekly_hours_target } : {}),
      };
    }
    case 'sources-status':
      return {
        status: 'shown',
        view: 'sources_status',
        requires_api_key: false,
        ...withActions,
      };
    case 'preferences-saved':
      return { status: 'saved', view: 'preferences_saved' };
    case 'local-rides': {
      const state = typeof sc.state === 'string' ? sc.state : sc.needs_city ? 'needs_city' : 'searching';
      if (state === 'needs_city' || sc.needs_city) {
        return {
          status: 'needs_location',
          view: 'local_rides',
          needs_city: true,
          action_for_host: 'determine_location_and_retry_or_wait_for_card',
        };
      }
      if (state === 'results' || state === 'empty') {
        const rides = Array.isArray(sc.rides) ? sc.rides : [];
        return {
          status: rides.length > 0 ? 'shown' : 'empty',
          view: 'local_rides',
          city: sc.city,
          window: sc.window,
          ride_count: rides.length,
          rejected_past_count: sc.rejected_past_count ?? 0,
          deduped_count: sc.deduped_count ?? 0,
          show_confirm_line: Boolean(sc.show_confirm_line),
          is_traveling: Boolean(sc.is_traveling),
          ...(rides.length === 0 && sc.recommended_watch_routine
            ? { recommended_watch_routine: sc.recommended_watch_routine }
            : {}),
        };
      }
      return {
        status: 'searching',
        view: 'local_rides',
        needs_city: false,
        ...(sc.city ? { city: sc.city } : {}),
        ...(sc.home_city ? { home_city: sc.home_city } : {}),
        is_traveling: Boolean(sc.is_traveling),
        show_confirm_line: Boolean(sc.show_confirm_line),
        ...(sc.location_source ? { location_source: sc.location_source } : {}),
        ...(sc.today ? { today: sc.today } : {}),
        ...(sc.window ? { window: sc.window } : {}),
        ...(sc.window_start ? { window_start: sc.window_start } : {}),
        ...(sc.window_end ? { window_end: sc.window_end } : {}),
        ...(sc.max_distance_mi != null ? { max_distance_mi: sc.max_distance_mi } : {}),
        ...(sc.pace ? { pace: sc.pace } : {}),
        ...(Array.isArray(sc.search_queries) ? { search_queries: sc.search_queries } : {}),
        next_tool: 'show_local_rides',
      };
    }
    case 'export-ready':
      return {
        status: 'ready',
        view: 'export_ready',
        ...(sc.download_url ? { download_url: sc.download_url } : {}),
        ...(sc.bytes != null ? { bytes: sc.bytes } : {}),
      };
    case 'delete-warning':
      return { status: 'shown', view: 'delete_warning', confirm_required: true };
    case 'deleted':
      return { status: 'deleted', view: 'deleted', deleted: true };
  }
}

type AnyRec = Record<string, unknown>;
const asRec = (v: unknown): AnyRec | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as AnyRec) : null);

function compactDay(d: unknown): AnyRec | null {
  const day = asRec(d);
  if (!day) return null;
  return {
    date: day.local_date,
    workout: day.workout_title,
    type: day.workout_type,
    duration_min: day.target_duration_min,
    fuel_day_type: day.fuel_day_type,
    ...(day.notes ? { notes: day.notes } : {}),
  };
}

/** Compact key facts for read tools, kept in model-visible structuredContent. */
function relayFacts(slug: McpViewSlug, sc: AnyRec): AnyRec {
  switch (slug) {
    case 'today-brief': {
      const fuel = asRec(sc.fuel_cue);
      const y = Array.isArray(sc.yesterday_activities) ? sc.yesterday_activities : [];
      const goals = Array.isArray(sc.active_goals) ? sc.active_goals : [];
      return {
        today_workout: compactDay(sc.planned_session),
        fuel_cue: fuel?.summary ?? null,
        sleep_cue: fuel?.sleep_cue ?? null,
        yesterday_rides: y.map((a) => {
          const r = asRec(a) ?? {};
          return { title: r.title ?? 'Ride', duration_s: r.duration_s, distance_m: r.distance_m ?? null };
        }),
        active_goals: goals.map((g) => (asRec(g) ?? {}).title),
      };
    }
    case 'week-plan': {
      const plan = asRec(sc.plan) ?? sc;
      const days = Array.isArray(plan.days) ? plan.days : [];
      return {
        ...(sc.today ? { today: sc.today } : {}),
        week_start: plan.week_start,
        target_hours: plan.target_hours,
        week_summary: plan.summary,
        days: days.map(compactDay).filter(Boolean),
      };
    }
    case 'goal-dashboard':
    case 'goal-conflict':
      return {
        ...(Array.isArray(sc.goals) ? { goals: sc.goals.map((g) => (asRec(g) ?? {}).title) } : {}),
        ...(Array.isArray(sc.conflicts) ? { conflicts: sc.conflicts.map((c) => (asRec(c) ?? {}).message) } : {}),
        ...(sc.ride_count != null ? { ride_count: sc.ride_count, total_duration_s: sc.total_duration_s } : {}),
      };
    case 'metric-trends':
      return {
        ...(sc.summary ? { query_summary: sc.summary } : {}),
        ...(sc.coach_hint ? { coach_hint: sc.coach_hint } : {}),
      };
    case 'local-rides':
      // Ride list stays out of structuredContent; the summary text carries the rides.
      return {};
    case 'sources-status':
      return Array.isArray(sc.connections)
        ? { connections: sc.connections.map((c) => { const x = asRec(c) ?? {}; return { provider: x.provider, status: x.status }; }) }
        : {};
    case 'activity-logged': {
      const latest = asRec(sc.latest_activity);
      return latest ? { latest_activity: { date: latest.local_date, title: latest.title ?? 'Ride', duration_s: latest.duration_s } } : {};
    }
    default:
      return {};
  }
}

/**
 * Shapes a tool result for MCP, attaching SEP-1865 MCP Apps metadata when a view is present.
 *
 * When a card (`view`) is attached:
 * - `content[0].text` carries an explicit, honest one-line directive telling the host model what the
 *   card already shows and not to restate it or add duplicate option chips.
 * - Full card render data lives in `_meta['pedalcrew/view']` (alongside `view_slug` and `fallback_text`),
 *   hidden from the model per SEP-1865 and forwarded to the iframe via `ui/notifications/tool-result`.
 * - `structuredContent` holds only minimal, terse action state so the model cannot recite card items.
 */
export function formatToolResult(out: ToolOutput) {
  const viewDef = out.view ? MCP_APP_VIEWS[out.view] : undefined;
  const fullViewPayload = {
    ...out.structuredContent,
    ...(out.next_actions && out.next_actions.length > 0 ? { next_actions: out.next_actions } : {}),
  };
  return {
    content: [
      {
        type: 'text' as const,
        text: viewDef ? buildCardToolText(out, viewDef.title) : out.text,
      },
    ],
    structuredContent: viewDef
      ? out.relaySummary
        ? {
            ...buildModelStructuredContent(viewDef.slug, out.structuredContent, out.next_actions),
            // Key facts stay model-readable so routines and pushes with no card can relay them.
            summary: compactSummary(out.text),
            ...relayFacts(viewDef.slug, out.structuredContent),
          }
        : buildModelStructuredContent(viewDef.slug, out.structuredContent, out.next_actions)
      : fullViewPayload,
    ...(viewDef
      ? {
          _meta: {
            ui: { resourceUri: viewDef.uri },
            'ui/resourceUri': viewDef.uri,
            view_slug: viewDef.slug,
            'pedalcrew/view': fullViewPayload,
            fallback_text: out.text,
          },
        }
      : {}),
  };
}

function resolveFirstName(
  profileDisplayName?: string | null,
  authDisplayName?: string | null,
  email?: string | null
): string | null {
  const candidate = [profileDisplayName, authDisplayName].find(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );
  if (candidate) {
    const first = candidate.trim().split(/\s+/)[0];
    if (first) return first;
  }
  if (typeof email === 'string' && email.includes('@')) {
    const local = email.split('@')[0]?.trim();
    if (local) return local;
  }
  return null;
}


function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function summerDeadlineIso(todayIso: string): string {
  const year = Number(todayIso.slice(0, 4)) || new Date().getUTCFullYear();
  const month = Number(todayIso.slice(5, 7)) || 1;
  const targetYear = month <= 6 ? year : year + 1;
  return `${targetYear}-07-15`;
}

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
  },
  existingGoal?: { title?: string | null; deadline?: string | null } | null
) {
  const defaultDeadline = addDaysIso(todayIso, 84);
  const summerDeadline = summerDeadlineIso(todayIso);

  const presetGoals = [
    { label: 'Ride my first 60-mile ride', value: 'Ride my first 60-mile ride', short_label: '60-mile ride' },
    { label: 'Finish a 100-mile century', value: 'Finish a 100-mile century', short_label: '100-mile century' },
    { label: 'Raise my FTP / get faster', value: 'Raise my FTP / get faster', short_label: 'Raise FTP' },
    { label: 'Train for a specific event', value: 'Train for a specific event', short_label: 'Specific event' },
  ];
  const existingTitle = existingGoal?.title?.trim() || '';
  const matchedPresetGoal = presetGoals.find((g) => g.value.toLowerCase() === existingTitle.toLowerCase());
  const defaultGoalValue = matchedPresetGoal
    ? matchedPresetGoal.value
    : existingTitle
      ? 'Train for a specific event'
      : 'Ride my first 60-mile ride';
  const initialCustomGoal = existingTitle && !matchedPresetGoal ? existingTitle : '';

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
    kicker: 'Quick setup · 30 sec',
    title: 'Quick setup',
    subtitle: 'All optional. Pick your answers to finish automatically — or tap “Looks right” to keep these defaults.',
    accept_message: 'Pedal Crew setup: save my setup answers (goal=60-mile ride, target=~12 weeks, weekly=3–4 days · 5 h) and finish setup.',
    skip_message: 'Pedal Crew setup: skip onboarding and mark me all set (call get_onboarding with step="done").',
    initial_custom_goal: initialCustomGoal,
    skip_target_date: Boolean(initialCustomGoal && existingDeadline),
    questions: [
      {
        id: 'goal',
        label: 'What’s your main cycling goal?',
        optional: true,
        has_default: true,
        chip: 'Default',
        default_value: defaultGoalValue,
        default_display: existingTitle || defaultGoalValue,
        options: presetGoals.map((g) => ({
          label: g.label,
          value: g.value,
          short_label: g.short_label,
          is_default: g.value === defaultGoalValue,
        })),
        why: 'Shapes your weekly workouts and tracks real progress toward something you care about.',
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

/** Backward-compatible alias for buildOnboardingQuestions. */
export function buildOnboardingSet1(
  todayIso: string,
  existing?: { goal_title?: string | null; goal_deadline?: string | null; weekly_hours_target?: number | null }
) {
  return buildOnboardingQuestions(
    todayIso,
    { weekly_hours_target: existing?.weekly_hours_target ?? 5 },
    existing?.goal_title ? { title: existing.goal_title, deadline: existing.goal_deadline ?? null } : null
  );
}

export function buildRecommendedRoutine(timezone = 'America/Los_Angeles', briefTimeLocal = '07:00', providerLabel = 'Strava, Garmin Connect, or Intervals.icu') {
  return {
    requires_rider_ok: true,
    schedule: `Daily at ${briefTimeLocal} (${timezone})`,
    brief_time_local: briefTimeLocal,
    timezone,
    prompt: `Every morning at ${briefTimeLocal} (${timezone}): (1) If I have a ${providerLabel} login saved in my chat app, sign in and check for yesterday’s rides, then log any new rides into Pedal Crew using log_activity (bulk import dedupes automatically). If sign-in fails or needs approval, skip syncing and note it in one short line. (2) Call Pedal Crew get_today_brief and message me with today’s brief in plain text (yesterday’s summary, today’s workout with duration, the fueling and sleep cue, and any question Pedal Crew wants answered). Scheduled runs usually show no card, so use the summary in the tool result text; if the result has no brief because setup isn’t finished, tell me in one short line what to finish.`,
    on_signin_failure: 'Skip ride import, still call get_today_brief, and mention in one short line that sign-in needs attention so the rider can re-approve when convenient.',
    email_push_note: 'Pedal Crew also sends daily morning emails as an additional push channel (adjustable via set_preferences).',
  };
}

function buildAllSetOutput(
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
): ToolOutput {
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
  const text = [
    'You’re all set and configured on Pedal Crew.',
    `Summary: ${chips.join(' · ')}.`,
    'Ask me anything about your riding, or connect Strava, Garmin, or Intervals.icu through your chat app whenever you’re ready.',
  ].join('\n');
  return {
    view: 'onboarding-done',
    cardText: 'You’re all set! Want me to set up a daily morning routine to pull yesterday’s rides and send your brief?',
    text,
    structuredContent: {
      title: 'You’re all set',
      subtitle:
        'Your coaching profile is ready. Connect your rides below or set up a daily morning routine — Pedal Crew never holds your passwords or API keys.',
      summary_chips: chips,
      onboarding_completed: true,
      recommended_routine: buildRecommendedRoutine(profile.timezone ?? 'America/Los_Angeles'),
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
    : await store.upsertProfile({ onboarding_completed_at: new Date().toISOString() });
  return buildAllSetOutput(saved, goals);
}

// 16 & 18. find_local_rides + show_local_rides
export type LocationSource = 'device' | 'memory' | 'ip_guess' | 'rider';
export type LocalRideWhen = 'this_week' | 'next_14_days' | 'next_30_days' | 'date';

export interface LocalRideInput {
  title: string;
  organizer?: string;
  date: string;
  start_time: string;
  start_location: string;
  distance_mi?: number;
  elevation_ft?: number;
  pace?: string;
  level?: string;
  registration_required?: boolean;
  registration_url?: string;
  source_url: string;
  notes?: string;
}

export interface ValidatedLocalRide {
  title: string;
  organizer: string;
  date: string;
  start_time: string;
  start_location: string;
  distance_mi: number | null;
  elevation_ft: number | null;
  pace: string | null;
  level: string | null;
  registration_required: boolean | null;
  registration_url: string | null;
  source_url: string;
  notes: string | null;
  dedupe_key: string;
}

export function normalizeCityKey(city: string): string {
  return city
    .toLowerCase()
    .replace(/[^a-z0-9s]/g, ' ')
    .replace(/s+/g, ' ')
    .trim();
}

export function suggestCityFromTimezone(tz?: string | null): string | null {
  if (!tz) return null;
  const map: Record<string, string> = {
    'America/Los_Angeles': 'Seattle, WA',
    'America/Vancouver': 'Vancouver, BC',
    'America/Denver': 'Denver, CO',
    'America/Phoenix': 'Phoenix, AZ',
    'America/Chicago': 'Chicago, IL',
    'America/New_York': 'New York, NY',
    'America/Toronto': 'Toronto, ON',
    'America/Anchorage': 'Anchorage, AK',
    'Pacific/Honolulu': 'Honolulu, HI',
    'Europe/London': 'London, UK',
    'Europe/Paris': 'Paris, France',
    'Europe/Berlin': 'Berlin, Germany',
    'Europe/Amsterdam': 'Amsterdam, Netherlands',
    'Australia/Sydney': 'Sydney, Australia',
    'Australia/Melbourne': 'Melbourne, Australia',
  };
  return map[tz] ?? null;
}

export function computeLocalRideWindow(
  todayIso: string,
  when?: LocalRideWhen | string,
  specificDate?: string
): { windowKey: string; windowLabel: string; startDate: string; endDate: string } {
  if (when === 'date' && specificDate && /^\d{4}-\d{2}-\d{2}$/.test(specificDate)) {
    const start = specificDate < todayIso ? todayIso : specificDate;
    return {
      windowKey: `date:${start}`,
      windowLabel: start,
      startDate: start,
      endDate: start,
    };
  }
  if (when === 'this_week') {
    return {
      windowKey: 'this_week',
      windowLabel: 'this week',
      startDate: todayIso,
      endDate: addDaysIso(todayIso, 6),
    };
  }
  if (when === 'next_30_days') {
    return {
      windowKey: 'next_30_days',
      windowLabel: 'the next 30 days',
      startDate: todayIso,
      endDate: addDaysIso(todayIso, 30),
    };
  }
  return {
    windowKey: 'next_14_days',
    windowLabel: 'the next 2 weeks',
    startDate: todayIso,
    endDate: addDaysIso(todayIso, 14),
  };
}

function windowLabelFromKey(windowKey?: string): string {
  if (!windowKey || windowKey === 'next_14_days') return 'the next 2 weeks';
  if (windowKey === 'this_week') return 'this week';
  if (windowKey === 'next_30_days') return 'the next 30 days';
  if (windowKey.startsWith('date:')) return windowKey.slice(5);
  return windowKey;
}

function isValidHttpUrl(val?: string | null): boolean {
  if (!val) return false;
  try {
    const u = new URL(val.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function buildLocalRideDedupeKey(ride: { date: string; title: string; start_location: string; source_url: string }): string {
  const normTitle = ride.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const normLoc = ride.start_location.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${ride.date}|${normTitle}|${normLoc}`;
}

function scoreRideCompleteness(r: ValidatedLocalRide): number {
  let score = 0;
  if (r.distance_mi != null) score += 2;
  if (r.elevation_ft != null) score += 1;
  if (r.pace) score += 2;
  if (r.level) score += 1;
  if (r.registration_url) score += 2;
  if (r.notes) score += 1;
  return score;
}

export function validateAndDedupeLocalRides(
  rides: LocalRideInput[],
  todayIso: string
): {
  accepted: ValidatedLocalRide[];
  rejected_past_count: number;
  rejected_invalid_count: number;
  deduped_count: number;
} {
  let rejected_past_count = 0;
  let rejected_invalid_count = 0;
  let deduped_count = 0;
  const byKey = new Map<string, ValidatedLocalRide>();
  const byUrlDate = new Map<string, string>();

  for (const raw of rides) {
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    const date = typeof raw.date === 'string' ? raw.date.trim() : '';
    const start_time = typeof raw.start_time === 'string' ? raw.start_time.trim() : '';
    const start_location = typeof raw.start_location === 'string' ? raw.start_location.trim() : '';
    const source_url = typeof raw.source_url === 'string' ? raw.source_url.trim() : '';

    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !start_time || !start_location || !isValidHttpUrl(source_url)) {
      rejected_invalid_count++;
      continue;
    }
    if (date < todayIso) {
      rejected_past_count++;
      continue;
    }

    const regUrl = raw.registration_url && isValidHttpUrl(raw.registration_url) ? raw.registration_url.trim() : null;
    const organizer = typeof raw.organizer === 'string' && raw.organizer.trim() ? raw.organizer.trim() : 'Local cycling group';
    const dedupe_key = buildLocalRideDedupeKey({ date, title, start_location, source_url });

    const normalized: ValidatedLocalRide = {
      title,
      organizer,
      date,
      start_time,
      start_location,
      distance_mi: typeof raw.distance_mi === 'number' && Number.isFinite(raw.distance_mi) && raw.distance_mi >= 0 ? Math.round(raw.distance_mi * 10) / 10 : null,
      elevation_ft: typeof raw.elevation_ft === 'number' && Number.isFinite(raw.elevation_ft) && raw.elevation_ft >= 0 ? Math.round(raw.elevation_ft) : null,
      pace: typeof raw.pace === 'string' && raw.pace.trim() ? raw.pace.trim() : null,
      level: typeof raw.level === 'string' && raw.level.trim() ? raw.level.trim() : null,
      registration_required: typeof raw.registration_required === 'boolean' ? raw.registration_required : null,
      registration_url: regUrl,
      source_url,
      notes: typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim().slice(0, 280) : null,
      dedupe_key,
    };

    const urlDateKey = `${date}|${source_url.toLowerCase().replace(/\/$/, '')}`;
    const existingKey = byKey.has(dedupe_key) ? dedupe_key : byUrlDate.get(urlDateKey);
    if (existingKey && byKey.has(existingKey)) {
      deduped_count++;
      const prev = byKey.get(existingKey)!;
      if (scoreRideCompleteness(normalized) > scoreRideCompleteness(prev)) {
        byKey.set(existingKey, { ...normalized, dedupe_key: existingKey });
      }
      continue;
    }

    byKey.set(dedupe_key, normalized);
    byUrlDate.set(urlDateKey, dedupe_key);
  }

  const accepted = Array.from(byKey.values()).sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return a.start_time.localeCompare(b.start_time);
  });

  return { accepted, rejected_past_count, rejected_invalid_count, deduped_count };
}

export function buildWeeklyLocalRidesRoutine(city: string, timezone = 'America/Los_Angeles') {
  return {
    schedule: `Every Thursday at 18:00 (${timezone})`,
    prompt: `Every Thursday at 18:00 (${timezone}): call Pedal Crew find_local_rides({ city: "${city}", when: "next_14_days" }), open local cycling club and bike shop ride calendar pages in your browser for upcoming dated rides in the next 14 days, discard past or undated pages, and call Pedal Crew show_local_rides with what you find so I get a card of upcoming rides near ${city}.`,
  };
}

export async function runFindLocalRides(
  store: PedalCrewStore,
  input: {
    city?: string;
    lat?: number;
    lon?: number;
    location_source?: LocationSource;
    save_as_home?: boolean;
    when?: LocalRideWhen;
    date?: string;
    max_distance_mi?: number;
    pace?: string;
    ride_type?: string;
  }
): Promise<ToolOutput> {
  let profile = await store.getProfile();
  const today = todayIsoInTz(profile.timezone);
  const windowInfo = computeLocalRideWindow(today, input.when, input.date);
  const savedHome = profile.city?.trim() || null;

  const coordLabel =
    input.lat != null && input.lon != null && Number.isFinite(input.lat) && Number.isFinite(input.lon)
      ? `${input.lat.toFixed(3)}, ${input.lon.toFixed(3)}`
      : '';
  const providedCity = input.city?.trim() || coordLabel;

  // Case 1: Neither saved home city nor host-provided location
  if (!providedCity && !savedHome) {
    const why = 'Your city lets your assistant check local cycling club and bike shop ride calendars near you.';
    const suggestedCity = suggestCityFromTimezone(profile.timezone);
    return {
      view: 'local-rides',
      cardSummary: 'city picker for local group rides',
      cardText:
        'First check if you already know the rider’s location (device location, memory, or conversation) and call find_local_rides again with city (or lat/lon + city) and location_source. Only if you truly cannot determine it, stop and let the rider enter their city in the card above.',
      text: `Where do you ride? ${why}`,
      structuredContent: {
        state: 'needs_city',
        needs_city: true,
        why,
        suggested_city: suggestedCity,
        timezone: profile.timezone,
        when: windowInfo.windowKey,
      },
    };
  }

  const effectiveCity = providedCity || savedHome!;
  const matchesSavedHome = Boolean(savedHome && normalizeCityKey(effectiveCity) === normalizeCityKey(savedHome));

  const effectiveSource: LocationSource = !providedCity || matchesSavedHome
    ? 'rider'
    : (input.location_source ?? 'device');

  // Save as home ONLY when:
  // - explicitly requested (save_as_home: true), OR
  // - no home city is saved yet AND the rider themselves provided it (location_source: 'rider' and save_as_home !== false)
  const shouldSaveHome =
    Boolean(providedCity) &&
    !matchesSavedHome &&
    (input.save_as_home === true || (!savedHome && input.location_source === 'rider' && input.save_as_home !== false));

  if (shouldSaveHome) {
    profile = await store.upsertProfile({ city: effectiveCity });
    await store.recordAuditEvent({
      event_type: 'local_rides_city_saved',
      source: 'mcp',
      actor: 'rider',
      tool_name: 'find_local_rides',
      entity_type: 'rider_profiles',
      entity_id: store.userId,
      detail: { city: profile.city, location_source: effectiveSource },
    });
  }

  const currentHome = profile.city?.trim() || null;
  const isTraveling = Boolean(currentHome && normalizeCityKey(effectiveCity) !== normalizeCityKey(currentHome));
  const isUnconfirmedGuess = !currentHome && effectiveSource !== 'rider';
  const showConfirmLine = isTraveling || isUnconfirmedGuess;
  const confirmPrefix = isTraveling
    ? 'Near'
    : effectiveSource === 'ip_guess'
      ? 'Best guess:'
      : 'Based on your location:';

  const rideType = input.ride_type?.trim() || 'group cycling rides';
  const yearMonth = today.slice(0, 7);
  const searchQueries = [
    `${effectiveCity} cycling club ride calendar ${yearMonth}`,
    `${rideType} near ${effectiveCity} calendar ${today.slice(0, 4)}`,
    `bike shop group rides ${effectiveCity} schedule`,
  ];

  const filterHints = [
    input.max_distance_mi ? `max distance ${input.max_distance_mi} mi` : null,
    input.pace ? `pace ${input.pace}` : null,
  ].filter(Boolean);

  const hostGuidance =
    `Search for dated local group rides near ${effectiveCity} between ${windowInfo.startDate} and ${windowInfo.endDate} (today is ${today}${filterHints.length ? `, ${filterHints.join(', ')}` : ''}). Open actual local cycling club and bike shop ride calendar pages in your browser (not just stale search snippets), filter strictly to rides dated ${windowInfo.startDate} to ${windowInfo.endDate}, discard any past or undated pages, then call show_local_rides({ city: "${effectiveCity}", location_source: "${effectiveSource}", window: "${windowInfo.windowKey}", rides: [...] }). Pass rides: [] if none found. Never list rides in chat text.`;

  return {
    view: 'local-rides',
    cardSummary: `searching rides near ${effectiveCity} for ${windowInfo.windowLabel}`,
    cardText: hostGuidance,
    text: `Searching for dated local group rides near ${effectiveCity} (${windowInfo.startDate} to ${windowInfo.endDate}). ${hostGuidance}`,
    structuredContent: {
      state: 'searching',
      needs_city: false,
      city: effectiveCity,
      home_city: currentHome,
      is_traveling: isTraveling,
      show_confirm_line: showConfirmLine,
      confirm_prefix: confirmPrefix,
      location_source: effectiveSource,
      today,
      window: windowInfo.windowKey,
      window_label: windowInfo.windowLabel,
      window_start: windowInfo.startDate,
      window_end: windowInfo.endDate,
      max_distance_mi: input.max_distance_mi ?? null,
      pace: input.pace ?? null,
      my_clubs: profile.my_clubs ?? [],
      search_queries: searchQueries,
    },
  };
}

export async function runShowLocalRides(
  store: PedalCrewStore,
  input: {
    city: string;
    location_source?: LocationSource;
    window?: string;
    rides: LocalRideInput[];
  }
): Promise<ToolOutput> {
  const profile = await store.getProfile();
  const today = todayIsoInTz(profile.timezone);
  const city = input.city.trim() || profile.city?.trim() || 'your area';
  const savedHome = profile.city?.trim() || null;
  const matchesSavedHome = Boolean(savedHome && normalizeCityKey(city) === normalizeCityKey(savedHome));

  const locSource: LocationSource = matchesSavedHome ? 'rider' : (input.location_source ?? (savedHome ? 'device' : 'device'));
  const isTraveling = Boolean(savedHome && !matchesSavedHome);
  const isUnconfirmedGuess = !savedHome && locSource !== 'rider';
  const showConfirmLine = isTraveling || isUnconfirmedGuess;
  const confirmPrefix = isTraveling
    ? 'Near'
    : locSource === 'ip_guess'
      ? 'Best guess:'
      : 'Based on your location:';

  const windowKey = input.window?.trim() || 'next_14_days';
  const windowLabel = windowLabelFromKey(windowKey);

  const { accepted, rejected_past_count, rejected_invalid_count, deduped_count } = validateAndDedupeLocalRides(
    Array.isArray(input.rides) ? input.rides : [],
    today
  );

  if (accepted.length > 0) {
    await store.saveLocalRideResults(
      accepted.map((r) => ({
        city,
        location_source: locSource,
        search_window: windowKey,
        title: r.title,
        organizer: r.organizer,
        ride_date: r.date,
        start_time: r.start_time,
        start_location: r.start_location,
        distance_mi: r.distance_mi,
        elevation_ft: r.elevation_ft,
        pace: r.pace,
        level: r.level,
        registration_required: r.registration_required,
        registration_url: r.registration_url,
        source_url: r.source_url,
        notes: r.notes,
        dedupe_key: r.dedupe_key,
        raw_payload: r as unknown as Record<string, unknown>,
      }))
    );
  }

  await store.recordAuditEvent({
    event_type: 'local_rides_shown',
    source: 'mcp',
    actor: 'system',
    tool_name: 'show_local_rides',
    entity_type: 'local_ride_results',
    entity_id: store.userId,
    detail: {
      city,
      location_source: locSource,
      window: windowKey,
      accepted_count: accepted.length,
      rejected_past_count,
      rejected_invalid_count,
      deduped_count,
    },
  });

  const recommendedWatchRoutine = buildWeeklyLocalRidesRoutine(city, profile.timezone);
  const state = accepted.length > 0 ? 'results' : 'empty';

  const fallbackText =
    accepted.length > 0
      ? `Found ${accepted.length} upcoming local ${accepted.length === 1 ? 'ride' : 'rides'} near ${city} (${windowLabel}): ` +
        accepted
          .map((r) => `${r.date} ${r.start_time} — ${r.title} (${r.organizer}, ${r.start_location}${r.distance_mi != null ? `, ${r.distance_mi} mi` : ''}${r.pace ? `, ${r.pace}` : ''}) ${r.source_url}`)
          .join('; ')
      : `No dated local rides found near ${city} for ${windowLabel}. You can widen the search to 30 days or set up a weekly watch routine.`;

  return {
    view: 'local-rides',
    relaySummary: true,
    cardSummary:
      accepted.length > 0
        ? `${accepted.length} upcoming local ${accepted.length === 1 ? 'ride' : 'rides'} near ${city} (${windowLabel})`
        : `no dated rides found near ${city} for ${windowLabel}`,
    text: fallbackText,
    structuredContent: {
      state,
      needs_city: false,
      city,
      home_city: savedHome,
      is_traveling: isTraveling,
      show_confirm_line: showConfirmLine,
      confirm_prefix: confirmPrefix,
      location_source: locSource,
      window: windowKey,
      window_label: windowLabel,
      today,
      rides: accepted,
      rejected_past_count,
      rejected_invalid_count,
      deduped_count,
      recommended_watch_routine: recommendedWatchRoutine,
    },
  };
}

// 1. get_today_brief
export async function runGetTodayBrief(store: PedalCrewStore, input: { date?: string }): Promise<ToolOutput> {
  const [profile, activities, goals, events] = await Promise.all([
    store.getProfile(),
    store.listActivities(30),
    store.listGoals(),
    store.listEvents(),
  ]);
  await store.stampBriefViewed();

  const today = input.date ?? todayIsoInTz(profile.timezone);
  const weekStart = isoWeekStart(today);
  let plan = await store.getTrainingPlan(weekStart);
  if (!plan || !plan.days || plan.days.length === 0) {
    // No saved week yet (e.g. first brief after Quick Setup): generate and save it so the brief is never empty.
    plan = await store.saveTrainingPlan(generateWeeklyPlan(profile, weekStart, events));
  }
  const todayPlan = plan.days.find((d) => d.local_date === today) ?? plan.days[0];
  const fuelCue = getDayTypeFuelCue(todayPlan?.fuel_day_type ?? 'easy', profile.weight_kg, profile.sex);
  const maxHrInfo = resolveMaxHrBpm(profile);
  const rampCapPct = weeklyRampCapPct(profile.age_range);

  const yesterdayDate = new Date(`${today}T00:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterdayIso = yesterdayDate.toISOString().slice(0, 10);
  const yesterdayActivities = activities.filter((a) => a.local_date === yesterdayIso);
  const activeGoals = goals.filter((g) => g.status === 'active');
  if (!profile.onboarding_completed_at && activeGoals.length === 0 && activities.length === 0) {
    // Brand-new rider: keep showing the Welcome card, but make the result readable when no card is
    // on screen (e.g. a scheduled routine) by including a starter brief from default settings.
    const welcome = await runGetOnboarding(store, { step: 'welcome' });
    const starterPlan = plan.days.find((d) => d.local_date === today) ?? plan.days[0];
    return {
      ...welcome,
      relaySummary: true,
      text: [
        'Setup isn’t finished yet. Show the Welcome card, or if no card is visible, share this starter brief and invite the rider to finish Quick Setup (get_onboarding step "questions").',
        `Today (${today}): ${starterPlan?.workout_title ?? 'Easy Ride'} (${starterPlan?.target_duration_min ?? 0} min)`,
        `Fuel & sleep: ${fuelCue.summary} ${fuelCue.sleep_cue}`,
      ].join('\n'),
      structuredContent: {
        ...welcome.structuredContent,
        date: today,
        planned_session: starterPlan ?? null,
        fuel_cue: fuelCue,
        setup_pending: true,
      },
    };
  }

  const yesterdayText =
    yesterdayActivities.length > 0
      ? yesterdayActivities
          .map(
            (a) =>
              `${a.title ?? 'Ride'} (${formatDurationHuman(a.duration_s)}${a.distance_m ? `, ${formatDistance(a.distance_m, profile.unit_system)}` : ''}${a.has_power && a.avg_power_w ? `, ${a.avg_power_w} W` : ''})`
          )
          .join('; ')
      : 'Rest / no ride logged yesterday.';

  const text = [
    `Today (${today}): ${todayPlan?.workout_title ?? 'Easy Ride'} (${todayPlan?.target_duration_min ?? 0} min)`,
    `Fuel & sleep: ${fuelCue.summary} ${fuelCue.sleep_cue}`,
    `Yesterday: ${yesterdayText}`,
    activeGoals.length > 0
      ? `Active goals: ${activeGoals.map((g) => `${g.title} (P${g.priority})`).join(', ')}`
      : 'No active goals set yet — use set_goal anytime.',
  ].join('\n');

  return {
    view: 'today-brief',
    relaySummary: true,
    cardText: 'Here is today’s brief. Tell me if anything changed, like how you feel or your plans.',
    text,
    structuredContent: {
      date: today,
      planned_session: todayPlan ?? null,
      fuel_cue: fuelCue,
      max_hr_info: maxHrInfo,
      weekly_ramp_cap_pct: rampCapPct,
      yesterday_activities: yesterdayActivities,
      active_goals: activeGoals,
      brief_viewed_stamped: true,
    },
  };
}

// 2. get_progress
export async function runGetProgress(
  store: PedalCrewStore,
  input: { scope?: 'goals' | 'readiness' | 'conflicts' | 'latest_activity'; window_days?: number }
): Promise<ToolOutput> {
  const [profile, activities, goals] = await Promise.all([
    store.getProfile(),
    store.listActivities(120),
    store.listGoals(),
  ]);
  const scope = input.scope ?? 'goals';
  const windowDays = input.window_days ?? 28;
  const conflicts = detectGoalConflicts(goals);

  const cutoff = new Date(Date.now() - windowDays * 86400_000).toISOString().slice(0, 10);
  const recent = activities.filter((a) => a.local_date >= cutoff && a.is_primary !== false);
  const totalSec = recent.reduce((s, a) => s + a.duration_s, 0);
  const totalDist = recent.reduce((s, a) => s + (a.distance_m ?? 0), 0);
  const poweredCount = recent.filter((a) => a.has_power).length;
  const primaryMethod = recent.find((a) => a.load_method !== 'none')?.load_method ?? 'none';

  if (scope === 'conflicts') {
    const text =
      conflicts.length > 0
        ? conflicts.map((c) => `[${c.severity.toUpperCase()}] ${c.message} Recommendation: ${c.recommendation}`).join('\n')
        : 'No conflicts detected across your active goals.';
    return {
      view: 'goal-conflict',
      relaySummary: true,
      cardText:
        conflicts.length > 0
          ? 'Your goals have a conflict, shown on the card. Want to adjust one of them?'
          : 'No conflicts between your active goals. Want to review or change a goal?',
      text,
      structuredContent: { scope, conflicts, active_goals: goals.filter((g) => g.status === 'active') },
    };
  }

  if (scope === 'latest_activity') {
    const latest = activities[0] ?? null;
    const text = latest
      ? `Latest ride (${latest.local_date}): ${latest.title ?? 'Ride'} — ${formatDurationHuman(latest.duration_s)}, ${formatDistance(latest.distance_m, profile.unit_system)}, load method: ${loadMethodLabel(latest.load_method)}.`
      : 'No activities logged yet.';
    return {
      view: 'activity-logged',
      relaySummary: true,
      cardText: latest
        ? 'Here is your latest ride. Want to add notes or log another?'
        : 'No rides logged yet. Tell me about a recent ride and I’ll log it.',
      text,
      structuredContent: { scope, latest_activity: latest },
    };
  }

  const text = [
    `Last ${windowDays} days: ${recent.length} rides, ${formatDurationHuman(totalSec)}, ${formatDistance(totalDist, profile.unit_system)}.`,
    `Load tracking: ${loadMethodLabel(primaryMethod)} (power on ${poweredCount} of ${recent.length} rides).`,
    goals.length > 0 ? `Goals (${goals.length}): ${goals.map((g) => g.title).join(', ')}.` : 'No goals set yet.',
    conflicts.length > 0 ? `Note: ${conflicts[0].message}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    view: conflicts.length > 0 && scope === 'goals' ? 'goal-dashboard' : 'goal-dashboard',
    relaySummary: true,
    cardText: 'Here is your progress. Want to dig into a goal or a specific metric?',
    text,
    structuredContent: {
      scope,
      window_days: windowDays,
      ride_count: recent.length,
      total_duration_s: totalSec,
      total_distance_m: totalDist,
      load_method: primaryMethod,
      coverage: {
        matched_records: recent.length,
        records_with_metric: poweredCount,
        coverage_pct: recent.length > 0 ? Math.round((poweredCount / recent.length) * 100) : 0,
      },
      goals,
      conflicts,
    },
  };
}

// 3. query_data
export async function runQueryData(store: PedalCrewStore, input: QueryDataInput): Promise<ToolOutput> {
  const [profile, activities, powerCurve, measurements, goals, events, dailyLoad] = await Promise.all([
    store.getProfile(),
    store.listActivities(1000),
    store.listPowerCurve(),
    store.listMeasurements(1000),
    store.listGoals(),
    store.listEvents(),
    store.listDailyLoad(),
  ]);

  const nowDate = todayIsoInTz(profile.timezone);
  const result = executeQueryData(
    input,
    {
      activities,
      power_curve: powerCurve,
      measurements,
      goals,
      events,
      daily_load: dailyLoad,
    },
    { nowDate, unitSystem: profile.unit_system }
  );

  let text: string;
  if (result.status === 'no_data') {
    text = result.coach_hint ?? 'No matching data found for this query.';
  } else {
    const summaryPairs = Object.entries(result.summary)
      .map(([k, v]) => `${k}: ${v ?? 'n/a'}`)
      .join(', ');
    text = [
      `Query (${input.entity}) status: ${result.status}. ${summaryPairs}`,
      result.bucket_stats
        ? `Buckets: ${result.bucket_stats.non_empty_buckets}/${result.bucket_stats.bucket_count} non-empty, avg/bucket=${result.bucket_stats.avg_per_bucket}, consistency=${result.bucket_stats.consistency}, trend=${result.bucket_stats.trend}.`
        : '',
      result.coach_hint ?? '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return {
    view: input.group_by && input.group_by !== 'none' ? 'metric-trends' : undefined,
    relaySummary: true,
    cardText:
      result.status === 'no_data'
        ? text
        : 'Here is the trend chart. Want a different range, metric, or grouping?',
    text,
    structuredContent: result as unknown as Record<string, unknown>,
  };
}

// 4. get_plan
export async function runGetPlan(store: PedalCrewStore, input: { week?: string }): Promise<ToolOutput> {
  const [profile, events] = await Promise.all([store.getProfile(), store.listEvents()]);
  const today = todayIsoInTz(profile.timezone);
  let targetDate = today;
  if (input.week === 'next') {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 7);
    targetDate = d.toISOString().slice(0, 10);
  } else if (input.week && /^\d{4}-\d{2}-\d{2}$/.test(input.week)) {
    targetDate = input.week;
  }
  const weekStart = isoWeekStart(targetDate);
  let plan = await store.getTrainingPlan(weekStart);
  if (!plan || !plan.days || plan.days.length === 0) {
    plan = await store.saveTrainingPlan(generateWeeklyPlan(profile, weekStart, events));
  }
  const lines = [
    `Week of ${plan.week_start}: ${plan.summary}`,
    ...plan.days.map((d) => `- ${d.local_date}: ${d.workout_title} (${d.target_duration_min}m, fuel: ${d.fuel_day_type})`),
  ];
  return {
    view: 'week-plan',
    relaySummary: true,
    cardSummary: `this week's plan (${plan.target_hours} h, week of ${plan.week_start})`,
    text: lines.join('\n'),
    structuredContent: { ...(plan as unknown as Record<string, unknown>), today },
  };
}

// 5. set_profile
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
    ...patch
  } = input;

  const existing = await store.getProfile();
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
  const saved = await store.upsertProfile({
    ...defaultPhil,
    ...inferredUnits,
    ...patch,
    ...(Object.keys(availPatch).length > 0 ? { availability: availPatch } : {}),
    ...(shouldComplete ? { onboarding_completed_at: new Date().toISOString() } : {}),
  });

  if (goal_title) {
    await store.upsertGoal({
      title: goal_title,
      measure: 'event',
      measure_params: {},
      baseline: null,
      target: null,
      deadline: goal_deadline ?? null,
      priority: 1,
      why: null,
      status: 'active',
    });
  }

  let out: ToolOutput;
  if (onboarding_step === 'set_1' || onboarding_step === 'set_2' || onboarding_step === 'complete') {
    const goals = await store.listGoals();
    out = buildAllSetOutput(saved, goals);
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
export async function runAddEvent(
  store: PedalCrewStore,
  input: {
    action?: 'add' | 'update' | 'cancel';
    event_id?: string;
    title: string;
    event_date: string;
    start_time_local?: string;
    distance?: number;
    distance_unit?: 'mi' | 'km';
    elevation_gain?: number;
    start_location?: string;
    source_url?: string;
    priority?: 'A' | 'B' | 'C';
    save_home_city?: string;
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('add_event', input.client_id);
  if (cached) return cached;

  let profile = await store.getProfile();
  if (!profile.city && input.save_home_city?.trim()) {
    profile = await store.upsertProfile({ city: input.save_home_city.trim() });
    await store.recordAuditEvent({
      event_type: 'local_rides_city_saved',
      source: 'mcp',
      actor: 'rider',
      tool_name: 'add_event',
      entity_type: 'rider_profiles',
      entity_id: store.userId,
      detail: { city: profile.city, confirmed_via: 'add_event' },
    });
  }
  const action = input.action ?? 'add';

  if (action === 'cancel' && input.event_id) {
    const cancelled = await store.cancelEvent(input.event_id);
    const nextActions: NextAction[] = cancelled?.source_url
      ? [{ type: 'cancel_event_registration', url: cancelled.source_url, event_title: cancelled.title, event_date: cancelled.event_date }]
      : [];
    const out: ToolOutput = {
      view: 'week-plan',
      relaySummary: true,
      cardText: cancelled
        ? `Cancelled “${cancelled.title}”.${cancelled.source_url ? ' If you registered, want help cancelling the registration too?' : ''}`
        : 'I couldn’t find that event. Which event did you mean?',
      text: cancelled
        ? `Cancelled "${cancelled.title}" (${cancelled.event_date}) on your plan.${cancelled.source_url ? ` Registration page: ${cancelled.source_url}` : ''}`
        : 'Event not found.',
      structuredContent: { event: cancelled, cancelled: Boolean(cancelled) },
      next_actions: nextActions,
    };
    await store.saveIdempotent('add_event', input.client_id, out);
    return out;
  }

  const distUnit = input.distance_unit ?? (profile.unit_system === 'metric' ? 'km' : 'mi');
  const distanceM =
    input.distance != null ? Math.round(input.distance * (distUnit === 'mi' ? METERS_PER_MILE : 1000)) : null;

  const saved = await store.upsertEvent({
    id: input.event_id,
    title: input.title,
    event_date: input.event_date,
    start_time_local: input.start_time_local ?? null,
    distance_m: distanceM,
    elevation_gain_m: input.elevation_gain ?? null,
    start_location: input.start_location ?? null,
    source_url: input.source_url ?? null,
    priority: input.priority ?? 'B',
    status: 'planned',
  });

  // Regenerate that week's plan with automatic pre-event taper
  const allEvents = await store.listEvents();
  const weekStart = isoWeekStart(saved.event_date);
  const updatedPlan = await store.saveTrainingPlan(generateWeeklyPlan(profile, weekStart, allEvents));

  const nextActions: NextAction[] = saved.source_url
    ? [{ type: 'register_for_event', url: saved.source_url, event_title: saved.title, event_date: saved.event_date }]
    : [];

  const out: ToolOutput = {
    view: 'week-plan',
    relaySummary: true,
    cardText: `Added “${saved.title}” to your plan.${saved.source_url ? ' Want help registering?' : ' Looks right, or tell me what to change.'}`,
    text: `Added "${saved.title}" on ${saved.event_date} (priority ${saved.priority}). Updated the week of ${weekStart} with a pre-event openers day and scheduled your day-before brief.${saved.source_url ? ` Registration link: ${saved.source_url}` : ''}`,
    structuredContent: { event: saved, plan: updatedPlan },
    next_actions: nextActions,
  };
  await store.recordAuditEvent({
    event_type: 'event_saved',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'add_event',
    entity_type: 'events',
    entity_id: saved.id,
    detail: { title: saved.title, event_date: saved.event_date, priority: saved.priority },
  });
  await store.saveIdempotent('add_event', input.client_id, out);
  return out;
}

// 7. set_goal
export async function runSetGoal(
  store: PedalCrewStore,
  input: {
    goal_id?: string;
    action?: 'upsert' | 'pause' | 'archive';
    title: string;
    measure: string;
    measure_params?: Record<string, unknown>;
    baseline?: number;
    target?: number;
    deadline?: string;
    priority?: number;
    why?: string;
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('set_goal', input.client_id);
  if (cached) return cached;

  const status = input.action === 'pause' ? 'paused' : input.action === 'archive' ? 'archived' : 'active';
  const saved = await store.upsertGoal({
    id: input.goal_id,
    title: input.title,
    measure: input.measure,
    measure_params: input.measure_params ?? {},
    baseline: input.baseline ?? null,
    target: input.target ?? null,
    deadline: input.deadline ?? null,
    priority: input.priority ?? 2,
    why: input.why ?? null,
    status,
  });

  const allGoals = await store.listGoals();
  const conflicts = detectGoalConflicts(allGoals);
  const out: ToolOutput = {
    view: conflicts.length > 0 ? 'goal-conflict' : 'goal-dashboard',
    cardText:
      conflicts.length > 0
        ? 'Goal saved, but it conflicts with another goal (see the card). Want to adjust either one?'
        : 'Goal saved. Looks right, or tell me what to change.',
    text: `Saved goal "${saved.title}" (priority ${saved.priority}, status ${saved.status}).${conflicts.length > 0 ? ` Conflict note: ${conflicts[0].message} ${conflicts[0].recommendation}` : ''}`,
    structuredContent: { goal: saved, goals: allGoals, conflicts },
  };
  await store.recordAuditEvent({
    event_type: 'goal_saved',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'set_goal',
    entity_type: 'goals',
    entity_id: saved.id,
    detail: { title: saved.title, measure: saved.measure, priority: saved.priority, status: saved.status },
  });
  await store.saveIdempotent('set_goal', input.client_id, out);
  return out;
}

// 8. adjust_plan
export async function runAdjustPlan(
  store: PedalCrewStore,
  input: {
    week?: string;
    reason?: PlanAdjustReason;
    changes?: PlanDayOperation[] | string;
    intent?: string;
    note?: string;
    move_day?: { from: string; to: string };
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('adjust_plan', input.client_id);
  if (cached) return cached;

  const [profile, events, goals] = await Promise.all([store.getProfile(), store.listEvents(), store.listGoals()]);
  const today = todayIsoInTz(profile.timezone);
  let targetDate = today;
  if (input.week === 'next') {
    targetDate = addDaysIso(today, 7);
  } else if (input.week && /^\d{4}-\d{2}-\d{2}$/.test(input.week)) {
    targetDate = input.week;
  }
  const weekStart = isoWeekStart(targetDate);
  const plan = (await store.getTrainingPlan(weekStart)) ?? generateWeeklyPlan(profile, weekStart, events);

  let structuredOps: PlanDayOperation[] | undefined = Array.isArray(input.changes) ? input.changes : undefined;
  if (!structuredOps && input.move_day) {
    structuredOps = [{ date: input.move_day.from, action: 'swap', to_date: input.move_day.to }];
  }
  const legacyText = typeof input.changes === 'string' ? input.changes : undefined;
  const intent = input.intent ?? legacyText;
  const note = input.note ?? legacyText;

  const res = applyPlanAdjustment(plan, {
    reason: input.reason,
    changes: structuredOps,
    intent,
    note,
    today,
    goals,
  });

  if (!res.ok) {
    const altText = res.alternatives.length > 0 ? ` Alternative: ${res.alternatives[0]}` : '';
    return {
      view: 'week-plan',
      relaySummary: true,
      cardSummary: `unchanged week plan (${plan.target_hours} h) — ${res.reason}`,
      cardText: `Tell the rider why it wasn't changed (${res.reason})${altText ? ' and mention: ' + res.alternatives[0] : ''}.`,
      text: `Could not adjust week of ${weekStart}: ${res.reason}${altText}`,
      structuredContent: {
        blocked: true,
        error_code: res.error_code,
        blocked_reason: res.reason,
        alternatives: res.alternatives,
        plan: res.plan,
        today,
      },
    };
  }

  const updated = await store.saveTrainingPlan(res.plan);
  const changedDates = res.changed_days.map((c) => c.local_date);
  const lines = [
    `Updated week of ${weekStart}: ${res.change_summary}`,
    ...updated.days.map((d) => `- ${d.local_date}: ${d.workout_title} (${d.target_duration_min}m, fuel: ${d.fuel_day_type})`),
  ];

  const out: ToolOutput = {
    view: 'week-plan',
    relaySummary: true,
    cardSummary: `updated week plan (${res.change_summary})`,
    text: lines.join('\n'),
    structuredContent: {
      plan: updated,
      changed_days: res.changed_days,
      changed_dates: changedDates,
      previous_hours: res.previous_hours,
      new_hours: res.new_hours,
      delta_min: res.delta_min,
      change_summary: res.change_summary,
      warnings: res.warnings,
      today,
    },
  };
  await store.recordAuditEvent({
    event_type: 'plan_adjusted',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'adjust_plan',
    entity_type: 'training_plans',
    entity_id: updated.week_start,
    detail: {
      reason: input.reason ?? 'schedule',
      week_start: updated.week_start,
      previous_hours: res.previous_hours,
      new_hours: res.new_hours,
      delta_min: res.delta_min,
      changed_dates: changedDates,
      change_summary: res.change_summary,
      note: note ?? null,
    },
  });
  await store.saveIdempotent('adjust_plan', input.client_id, out);
  return out;
}

// 9. log_activity (supports single ride or bulk import with deduplication)
export interface SingleActivityInput {
  started_at?: string;
  local_date?: string;
  title?: string;
  sport?: string;
  duration_min: number;
  distance?: number;
  distance_unit?: 'mi' | 'km';
  elevation_gain?: number;
  avg_hr_bpm?: number;
  avg_power_w?: number;
  rpe?: number;
  indoor?: boolean;
  tags?: string[];
  notes?: string;
  source?: string;
  source_record_id?: string;
  raw_payload?: Record<string, unknown>;
  actor?: 'rider' | 'host_assistant' | 'system';
  client_id?: string;
}

function isDuplicateActivity(
  existing: Array<{
    source: string;
    source_record_id?: string | null;
    started_at: string;
    local_date: string;
    duration_s: number;
    distance_m?: number | null;
  }>,
  candidate: {
    source: string;
    source_record_id?: string | null;
    started_at: string;
    local_date: string;
    duration_s: number;
    distance_m?: number | null;
  }
): boolean {
  const candStartMs = Date.parse(candidate.started_at);
  for (const row of existing) {
    if (
      candidate.source_record_id &&
      row.source_record_id &&
      row.source === candidate.source &&
      row.source_record_id === candidate.source_record_id
    ) {
      return true;
    }
    if (row.local_date !== candidate.local_date) continue;
    const rowStartMs = Date.parse(row.started_at);
    const sameStartWindow =
      Number.isFinite(candStartMs) && Number.isFinite(rowStartMs) && Math.abs(candStartMs - rowStartMs) <= 5 * 60 * 1000;
    const sameDuration = Math.abs(row.duration_s - candidate.duration_s) <= 120;
    const sameDistance =
      row.distance_m != null && candidate.distance_m != null
        ? Math.abs(row.distance_m - candidate.distance_m) <= Math.max(250, candidate.distance_m * 0.05)
        : true;
    if (sameStartWindow && sameDuration && sameDistance) {
      return true;
    }
  }
  return false;
}

export async function runLogActivity(
  store: PedalCrewStore,
  input: Partial<SingleActivityInput> & {
    activities?: SingleActivityInput[];
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('log_activity', input.client_id);
  if (cached) return cached;

  const profile = await store.getProfile();
  const batch = Array.isArray(input.activities) && input.activities.length > 0 ? input.activities : null;

  const buildNormalized = (item: SingleActivityInput) => {
    const localDate = item.local_date ?? todayIsoInTz(profile.timezone);
    const startedAt = item.started_at ?? `${localDate}T16:00:00Z`;
    const distUnit = item.distance_unit ?? (profile.unit_system === 'metric' ? 'km' : 'mi');
    const distanceM =
      item.distance != null ? Math.round(item.distance * (distUnit === 'mi' ? METERS_PER_MILE : 1000)) : null;

    const resolvedSource = item.source ?? 'manual';
    const resolvedActor = item.actor ?? (resolvedSource !== 'manual' ? 'host_assistant' : 'rider');
    return normalizeActivityIngest(
      {
        user_id: store.userId,
        source: resolvedSource,
        source_record_id: item.source_record_id ?? item.client_id ?? null,
        started_at: startedAt,
        local_date: localDate,
        sport: item.sport ?? 'cycling',
        indoor: Boolean(item.indoor),
        title: item.title ?? 'Logged Ride',
        tags: item.tags ?? [],
        duration_s: Math.max(60, Math.round(item.duration_min * 60)),
        distance_m: distanceM,
        elevation_gain_m: item.elevation_gain ?? null,
        avg_hr_bpm: item.avg_hr_bpm ?? null,
        avg_power_w: item.avg_power_w ?? null,
        rpe: item.rpe ?? null,
        has_gps: Boolean(distanceM && !item.indoor),
        notes: item.notes ?? null,
        raw_payload: item.raw_payload ?? (item as unknown as Record<string, unknown>),
        ingested_at: new Date().toISOString(),
        actor: resolvedActor,
      },
      profile
    );
  };

  if (batch) {
    const existing = await store.listActivities(500);
    const savedList = [];
    let skippedDuplicates = 0;

    for (const item of batch) {
      const normalized = buildNormalized(item);
      if (isDuplicateActivity(existing, normalized.activity)) {
        skippedDuplicates += 1;
        continue;
      }
      const saved = await store.insertActivity(normalized.activity, normalized.power_curve);
      existing.unshift(saved);
      savedList.push(saved);
    }

    const latest = savedList[0] ?? existing[0] ?? null;
    const summaryText =
      savedList.length > 0
        ? `Imported ${savedList.length} ride${savedList.length === 1 ? '' : 's'}${skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate${skippedDuplicates === 1 ? '' : 's'} skipped)` : ''}.`
        : `All ${skippedDuplicates} ride${skippedDuplicates === 1 ? '' : 's'} were already logged (skipped duplicates).`;

    const out: ToolOutput = {
      view: 'activity-logged',
      cardText: `${summaryText} Looks right, or tell me what to change.`,
      text: summaryText,
      structuredContent: {
        activity: latest,
        activities: savedList,
        imported_count: savedList.length,
        skipped_duplicates: skippedDuplicates,
      },
    };
    await store.recordAuditEvent({
      event_type: 'activity_logged',
      source: batch[0]?.source ?? 'manual',
      actor: batch[0]?.actor ?? (batch[0]?.source && batch[0].source !== 'manual' ? 'host_assistant' : 'rider'),
      tool_name: 'log_activity',
      entity_type: 'activities',
      entity_id: savedList[0]?.id ?? null,
      detail: { batch: true, imported_count: savedList.length, skipped_duplicates: skippedDuplicates },
    });
    await store.saveIdempotent('log_activity', input.client_id, out);
    return out;
  }

  if (typeof input.duration_min !== 'number') {
    throw new Error('duration_min is required when logging a single ride.');
  }
  const normalized = buildNormalized(input as SingleActivityInput);
  const existing = input.source && input.source !== 'manual' ? await store.listActivities(200) : [];
  if (existing.length > 0 && isDuplicateActivity(existing, normalized.activity)) {
    const out: ToolOutput = {
      view: 'activity-logged',
      cardText: 'That ride was already logged (duplicate skipped).',
      text: `Skipped duplicate ride "${normalized.activity.title}" (${normalized.activity.local_date}).`,
      structuredContent: {
        activity: existing[0] ?? null,
        imported_count: 0,
        skipped_duplicates: 1,
      },
    };
    await store.saveIdempotent('log_activity', input.client_id, out);
    return out;
  }

  const saved = await store.insertActivity(normalized.activity, normalized.power_curve);
  await store.recordAuditEvent({
    event_type: 'activity_logged',
    source: saved.source,
    actor: saved.actor ?? 'rider',
    tool_name: 'log_activity',
    entity_type: 'activities',
    entity_id: saved.id,
    detail: { batch: false, title: saved.title, local_date: saved.local_date, has_raw_payload: Boolean(saved.raw_payload) },
  });
  const out: ToolOutput = {
    view: 'activity-logged',
    cardText: 'Ride logged. Looks right, or tell me what to change.',
    text: `Logged "${saved.title}" (${saved.local_date}): ${formatDurationHuman(saved.duration_s)}${saved.distance_m ? `, ${formatDistance(saved.distance_m, profile.unit_system)}` : ''}, load: ${saved.primary_load ?? 'n/a'} (${loadMethodLabel(saved.load_method)}).`,
    structuredContent: { activity: saved, imported_count: 1, skipped_duplicates: 0 },
  };
  await store.saveIdempotent('log_activity', input.client_id, out);
  return out;
}

// 10. log_measurement
export async function runLogMeasurement(
  store: PedalCrewStore,
  input: {
    type_code: string;
    value?: number;
    unit?: string;
    text_value?: string;
    notes?: string;
    local_date?: string;
    source?: string;
    source_record_id?: string;
    raw_payload?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    actor?: 'rider' | 'host_assistant' | 'system';
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('log_measurement', input.client_id);
  if (cached) return cached;

  const profile = await store.getProfile();
  const localDate = input.local_date ?? todayIsoInTz(profile.timezone);
  let value = input.value ?? null;
  let unit = input.unit ?? null;

  if (input.type_code === 'weight_kg' && value != null && (unit === 'lb' || unit === 'lbs')) {
    value = Math.round(value * KG_PER_LB * 100) / 100;
    unit = 'kg';
  }

  const resolvedSource = input.source ?? 'manual';
  const resolvedActor = input.actor ?? (resolvedSource !== 'manual' ? 'host_assistant' : 'rider');

  const saved = await store.insertMeasurement({
    user_id: store.userId,
    local_date: localDate,
    type_code: input.type_code,
    value,
    unit,
    text_value: input.text_value ?? input.notes ?? null,
    source: resolvedSource,
    source_record_id: input.source_record_id ?? input.client_id ?? null,
    raw_payload: input.raw_payload ?? (input as unknown as Record<string, unknown>),
    ingested_at: new Date().toISOString(),
    metadata: input.metadata ?? {},
    actor: resolvedActor,
  });

  if (input.type_code === 'weight_kg' && value != null) {
    await store.upsertProfile({ weight_kg: value });
  }

  await store.recordAuditEvent({
    event_type: 'measurement_logged',
    source: resolvedSource,
    actor: resolvedActor,
    tool_name: 'log_measurement',
    entity_type: 'measurements',
    entity_id: saved.id,
    detail: { type_code: saved.type_code, local_date: saved.local_date, has_raw_payload: Boolean(saved.raw_payload) },
  });

  const out: ToolOutput = {
    view: 'activity-logged',
    cardText: 'Logged. Looks right, or tell me what to change.',
    text: `Logged ${saved.type_code} on ${saved.local_date}${saved.value != null ? `: ${saved.value} ${saved.unit ?? ''}` : ''}${saved.text_value ? ` — ${saved.text_value}` : ''}.`,
    structuredContent: { measurement: saved },
  };
  await store.saveIdempotent('log_measurement', input.client_id, out);
  return out;
}

// 11. set_preferences
export async function runSetPreferences(
  store: PedalCrewStore,
  input: {
    involvement?: 'week_by_week' | 'gentle_pings' | 'weekends_only';
    philosophy?: 'polarized' | 'pyramidal' | 'sweet_spot' | 'time_crunched' | 'co_pilot';
    brief_time_local?: string;
    timezone?: string;
    email_fallback_enabled?: boolean;
    weekly_email_enabled?: boolean;
    weekly_digest_enabled?: boolean;
    paused_until?: string | null;
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('set_preferences', input.client_id);
  if (cached) return cached;

  if (input.involvement || input.philosophy || input.timezone) {
    await store.upsertProfile({
      ...(input.involvement ? { involvement: input.involvement } : {}),
      ...(input.philosophy ? { philosophy: input.philosophy } : {}),
      ...(input.timezone ? { timezone: input.timezone } : {}),
    });
  }

  const prefs = await store.upsertPrefs({
    ...(input.brief_time_local ? { brief_time_local: input.brief_time_local } : {}),
    ...(input.email_fallback_enabled !== undefined ? { email_fallback_enabled: input.email_fallback_enabled } : {}),
    ...(input.weekly_email_enabled !== undefined ? { weekly_email_enabled: input.weekly_email_enabled } : {}),
    ...(input.weekly_digest_enabled !== undefined ? { weekly_digest_enabled: input.weekly_digest_enabled } : {}),
    ...(input.paused_until !== undefined ? { paused_until: input.paused_until } : {}),
  });

  const out: ToolOutput = {
    view: 'preferences-saved',
    cardText: 'Preferences saved. Looks right, or tell me what to change.',
    text: `Preferences updated: brief at ${prefs.brief_time_local}, email fallback ${prefs.email_fallback_enabled ? 'on' : 'off'}, weekly email ${prefs.weekly_email_enabled ? 'on' : 'off'}${prefs.paused_until ? `, paused until ${prefs.paused_until}` : ''}.`,
    structuredContent: { preferences: prefs },
  };
  await store.recordAuditEvent({
    event_type: 'preferences_updated',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'set_preferences',
    entity_type: 'daily_loop_prefs',
    entity_id: store.userId,
    detail: { fields: Object.keys(input).filter((k) => k !== 'client_id') },
  });
  await store.saveIdempotent('set_preferences', input.client_id, out);
  return out;
}

// 12. connect_source (zero passwords, zero API keys — chat-app pull + future OAuth slot)
export async function runConnectSource(
  store: PedalCrewStore,
  input: { provider: 'strava' | 'garmin' | 'intervals_icu' | 'withings' | 'whoop' | 'oura'; action: 'status' | 'start' | 'revoke' }
): Promise<ToolOutput> {
  const providerName =
    input.provider === 'intervals_icu'
      ? 'Intervals.icu'
      : input.provider === 'garmin'
        ? 'Garmin Connect'
        : input.provider === 'strava'
          ? 'Strava'
          : input.provider.charAt(0).toUpperCase() + input.provider.slice(1);

  if (input.action === 'revoke') {
    const row = await store.upsertConnection(input.provider, 'revoked');
    await store.recordAuditEvent({
      event_type: 'source_disconnected',
      source: input.provider,
      actor: 'rider',
      tool_name: 'connect_source',
      entity_type: 'external_connections',
      entity_id: input.provider,
      detail: { provider: input.provider },
    });
    return {
      view: 'sources-status',
      cardText: `Disconnected ${providerName}.`,
      text: `Disconnected ${providerName}.`,
      structuredContent: { connection: row },
    };
  }

  if (input.action === 'start') {
    await store.recordAuditEvent({
      event_type: 'source_connect_started',
      source: input.provider,
      actor: 'rider',
      tool_name: 'connect_source',
      entity_type: 'external_connections',
      entity_id: input.provider,
      detail: { provider: input.provider },
    });
    const summary =
      `Pedal Crew never asks for your passwords or API keys. If your chat app can browse with your own logins, it can sign in to ${providerName} for you (you just approve sign-in there), read your recent rides, and send them into Pedal Crew via log_activity (bulk import with automatic duplicate detection). Otherwise, just tell me about your rides in chat.`;
    return {
      view: 'sources-status',
      cardText: `Your chat app can pull rides from ${providerName} into Pedal Crew (no keys to paste), or you can log rides here in chat.`,
      text: summary,
      structuredContent: {
        provider: input.provider,
        provider_label: providerName,
        summary,
        auth_mode: 'chat_app_pull',
        oauth_background_sync: 'planned',
        requires_api_key: false,
        recommended_routine: buildRecommendedRoutine('America/Los_Angeles', '07:00', providerName),
      },
      next_actions: [
        {
          type: 'chat_app_pull_rides',
          provider: input.provider,
          target_tool: 'log_activity',
          batch_supported: true,
          deduped: true,
          label: `Pull recent rides from ${providerName} and import via log_activity`,
        },
      ],
    };
  }

  const connections = await store.listConnections();
  return {
    view: 'sources-status',
    cardText: 'Here are your ride sources. Ask your chat app to pull rides from Strava, Garmin, or Intervals.icu, or log a ride in chat.',
    text:
      connections.length > 0
        ? connections.map((c) => `${c.provider}: ${c.status}`).join(', ')
        : 'No background syncs connected. Your chat app can pull recent rides from Strava, Garmin Connect, or Intervals.icu directly into Pedal Crew (no passwords or API keys needed), and 30/15 Coach workouts sync automatically.',
    structuredContent: {
      connections,
      built_in_sources: ['thirty_fifteen', 'manual', 'email_reply'],
      auth_mode: 'chat_app_pull',
      oauth_background_sync: 'planned',
    },
  };
}

// 13. export_activity_file (Action Handoff for Strava upload)
export async function runExportActivityFile(
  store: PedalCrewStore,
  input: { activity_id: string; format?: 'fit'; title?: string; description?: string }
): Promise<ToolOutput> {
  const act = await store.getActivityById(input.activity_id);
  if (!act) {
    return {
      view: 'activity-logged',
      cardText: 'I couldn’t find that ride. Which ride should I export?',
      text: `Activity ${input.activity_id} not found.`,
      structuredContent: { found: false },
    };
  }

  const fitBytes = buildFitFile({
    started_at: act.started_at,
    duration_s: act.duration_s,
    distance_m: act.distance_m,
    avg_power_w: act.avg_power_w,
    avg_hr_bpm: act.avg_hr_bpm,
    max_hr_bpm: act.max_hr_bpm,
    avg_cadence_rpm: act.avg_cadence_rpm,
    indoor: act.indoor,
  });

  const fileName = `fit/pedalcrew-${act.local_date}-${act.id.slice(0, 8)}.fit`;
  const fitUrl = await store.uploadExportFile(fileName, fitBytes, 'application/vnd.ant.fit', 3600);
  const title = input.title ?? act.title ?? `${BRAND.name} Ride (${act.local_date})`;
  const description =
    input.description ??
    `${formatDurationHuman(act.duration_s)}${act.avg_power_w ? ` · ${act.avg_power_w} W avg` : ''}${act.avg_hr_bpm ? ` · ${act.avg_hr_bpm} bpm` : ''}`;

  const nextActions: NextAction[] = [
    {
      type: 'upload_to_strava',
      fit_url: fitUrl,
      target_url: 'https://www.strava.com/upload/select',
      title,
      description,
    },
  ];

  return {
    view: 'activity-logged',
    cardText: `Your .fit file is ready (link valid 1 hour): ${fitUrl}. Want help uploading it to Strava?`,
    text: `Generated a valid .fit file (${fitBytes.length} bytes, link valid 1 hour): ${fitUrl}\nTo upload to Strava, open https://www.strava.com/upload/select (or ask your hosted assistant to upload it for you).`,
    structuredContent: {
      activity_id: act.id,
      format: 'fit',
      bytes: fitBytes.length,
      fit_url: fitUrl,
      expires_in_seconds: 3600,
    },
    next_actions: nextActions,
  };
}

// 14. export_my_data
export async function runExportMyData(store: PedalCrewStore): Promise<ToolOutput> {
  await store.recordAuditEvent({
    event_type: 'export_requested',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'export_my_data',
    detail: { tables_included: USER_OWNED_TABLES.length },
  });

  const bundle = await store.exportAllUserData();
  const zipBytes = buildUserExportZip(bundle);

  const fileName = `exports/pedalcrew-export-${new Date().toISOString().slice(0, 10)}.zip`;
  const downloadUrl = await store.uploadExportFile(fileName, zipBytes, 'application/zip', 86400);

  return {
    view: 'export-ready',
    cardText: `Your data archive is ready (JSON + CSV across all ${USER_OWNED_TABLES.length} tables, link valid 24 hours): ${downloadUrl}`,
    text: `Your complete Pedal Crew & 30/15 data archive is ready (${zipBytes.length} bytes, ${USER_OWNED_TABLES.length} tables in data.json + CSVs, valid for 24 hours): ${downloadUrl}`,
    structuredContent: {
      format: 'zip',
      format_version: 2,
      bytes: zipBytes.length,
      download_url: downloadUrl,
      expires_in_seconds: 86400,
      tables_included: [...USER_OWNED_TABLES],
      counts: {
        activities: bundle.activities.length,
        measurements: bundle.measurements.length,
        goals: bundle.goals.length,
        events: bundle.events.length,
        training_plans: bundle.training_plans.length,
        plan_days: bundle.plan_days.length,
        audit_events: bundle.audit_events.length,
      },
    },
  };
}

// 15. delete_my_data (two-step confirmation)
export async function runDeleteMyData(store: PedalCrewStore, input: { confirm: boolean }): Promise<ToolOutput> {
  if (!input.confirm) {
    await store.recordAuditEvent({
      event_type: 'delete_previewed',
      source: 'mcp',
      actor: 'rider',
      tool_name: 'delete_my_data',
    });
    const [activities, goals, events] = await Promise.all([
      store.listActivities(5000),
      store.listGoals(),
      store.listEvents(),
    ]);
    return {
      view: 'delete-warning',
      cardText:
        'This permanently deletes your cloud Pedal Crew and 30/15 account. Export a copy first if you want one. Should I delete it?',
      text: `This will permanently delete your cloud Pedal Crew & 30/15 account (${activities.length} activities, ${goals.length} goals, ${events.length} events, preferences, and auth login). Run export_my_data first if you want a copy, then call delete_my_data with confirm: true. Phone-only 30/15 rides stay on your device unless you erase the phone app.`,
      structuredContent: {
        confirm_required: true,
        will_delete: { activities: activities.length, goals: goals.length, events: events.length },
        export_first_hint: 'Call export_my_data to download a 24-hour ZIP archive before deleting.',
      },
    };
  }

  const res = await store.deleteAccount();
  return {
    view: 'deleted',
    cardText: 'Your cloud Pedal Crew and 30/15 account data is deleted. Rides saved only on your phone stay there until you erase them in the phone app.',
    text: res.phone_note,
    structuredContent: res,
  };
}
