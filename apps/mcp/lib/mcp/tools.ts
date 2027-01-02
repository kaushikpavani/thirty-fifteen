import {
  CURRENT_SETUP_VERSION,
  buildRiderProvenancePatch,
  evolveRiderProfile,
  recordProfileQuestionAnswer,
  recordProfileQuestionSkip,
} from './profileFields';
import {
  BRAND,
  KG_PER_LB,
  METERS_PER_MILE,
  buildFitFile,
  addCalendarDays,
  buildRidePrescription,
  formatRelativeDayLabel,
  riderLocalDate,
  buildPreRideBriefSummaryText,
  type PreRideBrief,
  type PaceGroup,
  type RecentAdherenceRecord,
  type RouteSegment,
  detectGoalConflicts,
  executeQueryData,
  formatDistance,
  formatDurationHuman,
  applyPlanAdjustment,
  generateWeeklyPlan,
  type PlanAdjustReason,
  type PlanDayOperation,
  getDayTypeFuelCue,
  computeActivityMetrics,
  findDuplicateActivity,
  isoWeekStart,
  listBackfilledFields,
  mergeActivityChannels,
  loadMethodLabel,
  resolveMaxHrBpm,
  applyReadinessToPlanDay,
  computeDailyReadiness,
  revertReadinessAdjustment,
  weeklyRampCapPct,
  classifyGoal,
  ONBOARDING_GOAL_LABEL,
  ONBOARDING_GOAL_KIND,
  type OnboardingGoalId,
  type GoalRecord,
  type PlanDay,
  type RiderProfile,
  type UnitSystem,
  type AgeRange,
  type RiderSex,
  type RideOptionKind,
  type RideType,
  type NextAction,
  type QueryDataInput,
} from '@pedalcrew/coach-core';
import { normalizeActivityIngest } from '../ingest/normalize';
import { normalizeObservationsForSource } from '../ingest/adapters';
import {
  decodeBase64ActivityBytes,
  estimateSilentEffortFromGeometry,
  parseActivityFileBytes,
  type ParsedActivityFile,
} from '../ingest/activityFile';
import { buildPostRideNote } from '../ingest/postRideNote';
import { signActivityUploadToken } from '../ingest/uploadToken';
import { isIntervalsOAuthConfigured } from '../ingest/intervalsOAuth';
import { buildUserExportZip } from '../dataRights/exportZip';
import { USER_OWNED_TABLES } from '../dataRights/userTables';
import { appBaseUrl } from './config';
import { buildLivePreRideBrief, type RideDetailPatchInput } from './preRideBriefService';
import {
  buildAccountSetupItems,
  buildDailyBriefNeedsSigninNote,
  resolveWearableBodyCheckSource,
  HOST_ACCOUNT_SETUP_INSTRUCTIONS,
  resolveAutomationPaths,
  type RideAccountCapability,
  type RideAccountServiceStatus,
} from './accountSetup';
import type { PedalCrewStore } from './store';
import { MCP_APP_VIEWS, type McpViewSlug } from './views';
import {
  buildWeekendPreviewRoutine,
  bumpMixPrefs,
  clubMatchesRideType,
  computeMixWeights,
  computeUpcomingWeekendDates,
  extractPastRoutes,
  inferRideTypeFromHistory,
  isClubStale,
  normalizeClubDedupeKey,
  normalizeRideType,
  normalizeSingleRideTypes,
  validateAndFilterWeekendPlans,
  validateAndRankRideOptions,
  type LocalClubRecord,
  type RideOptionInput,
  type SingleRideType,
  type WeekendPlanOptionInput,
} from './rideOptions';
import {
  DISTANCE_CHOICES,
  GOAL_RESPONSES,
  inferUnitSystemFromTimezone,
} from './onboardingState';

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
        defaults_on: sc.defaults_on,
        ...(sc.host_actions_required ? { host_actions_required: sc.host_actions_required } : {}),
        ...(sc.recommended_routine ? { recommended_routine: sc.recommended_routine } : {}),
        ...(sc.evening_ride_check_routine ? { evening_ride_check_routine: sc.evening_ride_check_routine } : {}),
        ...(sc.weekend_preview_routine ? { weekend_preview_routine: sc.weekend_preview_routine } : {}),
        ...(sc.recommended_routines ? { recommended_routines: sc.recommended_routines } : {}),
      };
    case 'account-setup':
      return {
        status: 'shown',
        view: 'account_setup',
        ...(sc.summary ? { summary: sc.summary } : {}),
        ...(sc.email_sent !== undefined ? { email_sent: sc.email_sent } : {}),
        ...(sc.email_sent_confirmation ? { email_sent_confirmation: sc.email_sent_confirmation } : {}),
        ...(sc.automation_paths ? { automation_paths: sc.automation_paths } : {}),
        ...(sc.host_instructions ? { host_instructions: sc.host_instructions } : {}),
        ...(sc.services ? { services: sc.services } : {}),
        ...withActions,
      };
    case 'ride-brief':
      return {
        status: 'shown',
        view: 'ride_brief',
        ...(sc.date ? { date: sc.date } : {}),
        ...(sc.is_key_ride !== undefined ? { is_key_ride: sc.is_key_ride } : {}),
        ...(sc.missing_route_details !== undefined ? { missing_route_details: sc.missing_route_details } : {}),
        ...(sc.morning_update_needed !== undefined ? { morning_update_needed: sc.morning_update_needed } : {}),
        ...(sc.morning_weather_change ? { morning_weather_change: sc.morning_weather_change } : {}),
        ...(sc.gpx_download_url ? { gpx_download_url: sc.gpx_download_url } : {}),
        ...(sc.route_url ? { route_url: sc.route_url } : {}),
        ...(sc.summary ? { summary: sc.summary } : {}),
        ...(sc.email_sent !== undefined ? { email_sent: sc.email_sent } : {}),
        ...(sc.email_sent_confirmation ? { email_sent_confirmation: sc.email_sent_confirmation } : {}),
        ...withActions,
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
          ? {
              imported_count: sc.imported_count,
              updated_count: sc.updated_count ?? 0,
              skipped_duplicates: sc.skipped_duplicates ?? 0,
            }
          : {}),
        ...(sc.post_ride_note ? { post_ride_note: sc.post_ride_note } : {}),
        ...(sc.streams_saved != null ? { streams_saved: sc.streams_saved } : {}),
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
        ...(sc.sync_status ? { sync_status: sc.sync_status } : {}),
        ...(sc.check_from_date ? { check_from_date: sc.check_from_date, check_to_date: sc.check_to_date } : {}),
        ...(sc.activity_upload_url ? { activity_upload_url: sc.activity_upload_url } : {}),
        ...(sc.intervals_icu ? { intervals_icu: sc.intervals_icu } : {}),
        ...(sc.recommended_routine ? { recommended_routine: sc.recommended_routine } : {}),
        ...(sc.recommended_routines ? { recommended_routines: sc.recommended_routines } : {}),
        ...withActions,
      };
    case 'preferences-saved':
      return {
        status: 'saved',
        view: 'preferences_saved',
        ...(sc.preferences ? { preferences: sc.preferences } : {}),
        ...(sc.host_delete_routines ? { host_delete_routines: sc.host_delete_routines } : {}),
      };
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
    case 'ride-options': {
      const state = String(sc.state ?? '');
      if (state === 'needs_ride_type') {
        return {
          status: 'needs_ride_type',
          view: 'ride_options',
          needs_ride_type: true,
        };
      }
      if (state === 'needs_city') {
        return {
          status: 'needs_city',
          view: 'ride_options',
          needs_city: true,
          ...(sc.suggested_city ? { suggested_city: sc.suggested_city } : {}),
        };
      }
      if (state === 'plans' || state === 'results' || state === 'empty') {
        return {
          status: state,
          view: 'ride_options',
          needs_city: false,
          ...(sc.city ? { city: sc.city } : {}),
          ...(sc.strict_ride_type ? { strict_ride_type: sc.strict_ride_type } : {}),
          plan_count: Array.isArray(sc.plans) ? sc.plans.length : 0,
          option_count: Array.isArray(sc.options) ? sc.options.length : 0,
          rejected_ride_type_count: typeof sc.rejected_ride_type_count === 'number' ? sc.rejected_ride_type_count : 0,
          ...(sc.recommended_preview_routine ? { recommended_preview_routine: sc.recommended_preview_routine } : {}),
        };
      }
      return {
        status: 'search_brief',
        view: 'ride_options',
        needs_city: false,
        ...(sc.city ? { city: sc.city } : {}),
        ...(sc.home_city ? { home_city: sc.home_city } : {}),
        ...(sc.scope ? { scope: sc.scope } : {}),
        ...(sc.strict_ride_type ? { strict_ride_type: sc.strict_ride_type } : {}),
        has_weekend_pick: Boolean(sc.has_weekend_pick),
        ...(Array.isArray(sc.target_workouts) ? { target_workouts: sc.target_workouts } : {}),
        ...(Array.isArray(sc.known_clubs) ? { known_clubs: sc.known_clubs } : {}),
        ...(Array.isArray(sc.my_clubs) ? { my_clubs: sc.my_clubs } : {}),
        ...(Array.isArray(sc.past_routes) ? { past_routes: sc.past_routes } : {}),
        ...(sc.mix_preferences ? { mix_preferences: sc.mix_preferences } : {}),
        ...(Array.isArray(sc.host_instructions) ? { host_instructions: sc.host_instructions } : {}),
        next_tool: 'show_ride_options',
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
async function saveOnboardingGoal(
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
async function refreshCurrentWeekPlan(store: PedalCrewStore, profile: RiderProfile): Promise<void> {
  const today = todayIsoInTz(profile.timezone);
  const weekStart = isoWeekStart(today);
  const existing = await store.getTrainingPlan(weekStart);
  if (existing?.locked_by_human_coach) return;
  const [events, goals] = await Promise.all([store.listEvents(), store.listGoals()]);
  const plan = generateWeeklyPlan(profile, weekStart, events, false, { goals });
  await store.saveTrainingPlan(existing?.id ? { ...plan, id: existing.id } : plan);
}

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function weekdayName(iso: string): string {
  return WEEKDAY_NAMES[new Date(`${iso}T12:00:00Z`).getUTCDay()];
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
async function buildFirstRideIdea(store: PedalCrewStore, profile: RiderProfile, goals: GoalRecord[]): Promise<FirstRideIdea | null> {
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

async function buildAllSetOutput(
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
  const areaClubs = await store.listLocalClubs(normalizeCityKey(effectiveCity));
  const riderTypeForLocal = profile.ride_type ?? normalizeRideType(input.ride_type);
  const matchingAreaClubs = areaClubs
    .filter((c) => clubMatchesRideType(c.ride_types, riderTypeForLocal))
    .map((c) => ({
      name: c.name,
      url: c.url,
      calendar_url: c.calendar_url ?? c.url,
      ride_types: c.ride_types,
      stale: isClubStale(c.last_verified_at),
    }));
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

// ── Ride Options (plan-matched organized rides, club rides & solo routes) ──

async function resolveOrInferRideType(
  store: PedalCrewStore,
  explicitRideType?: string | null
): Promise<{
  profile: Awaited<ReturnType<PedalCrewStore['getProfile']>>;
  rideType: RideType | null;
  activities: Awaited<ReturnType<PedalCrewStore['listActivities']>>;
  memberships: Awaited<ReturnType<PedalCrewStore['listClubMemberships']>>;
}> {
  let profile = await store.getProfile();
  const [activities, memberships] = await Promise.all([
    store.listActivities(80),
    store.listClubMemberships(),
  ]);

  const normalizedExplicit = normalizeRideType(explicitRideType);
  if (normalizedExplicit) {
    if (profile.ride_type !== normalizedExplicit || profile.ride_type_source !== 'rider') {
      profile = await store.upsertProfile({
        ride_type: normalizedExplicit,
        ride_type_source: 'rider',
      });
    }
    return { profile, rideType: normalizedExplicit, activities, memberships };
  }

  if (profile.ride_type && profile.ride_type_source === 'rider') {
    return { profile, rideType: profile.ride_type, activities, memberships };
  }

  const inferred = inferRideTypeFromHistory(activities, memberships, profile.gear);
  if (inferred.ride_type) {
    if (profile.ride_type !== inferred.ride_type) {
      profile = await store.upsertProfile({
        ride_type: inferred.ride_type,
        ride_type_source: inferred.source ?? 'inferred_history',
        ride_type_inferred_from: inferred.inferred_from as unknown as Record<string, unknown>,
        field_provenance: {
          ...(profile.field_provenance ?? {}),
          ride_type: {
            source: 'inferred',
            inferred_from: inferred.source === 'inferred_clubs' ? 'club_memberships' : 'ride_history',
            updated_at: new Date().toISOString(),
          },
        },
      });
    }
    return { profile, rideType: inferred.ride_type, activities, memberships };
  }

  return { profile, rideType: profile.ride_type ?? null, activities, memberships };
}

async function loadRecentAdherence(store: PedalCrewStore): Promise<RecentAdherenceRecord[]> {
  const picks = await store.listRideOptionPicks({ limit: 30 });
  return picks
    .filter((p) => p.adherence_status === 'on_target' || p.adherence_status === 'over_cooked' || p.adherence_status === 'under_target')
    .map((p) => ({
      plan_date: p.plan_date,
      status: p.adherence_status!,
      workout_intent: p.workout_intent ?? null,
    }));
}

async function ensurePlanForDateRange(
  store: PedalCrewStore,
  profile: Awaited<ReturnType<PedalCrewStore['getProfile']>>,
  anchorIso: string
) {
  const weekStart = isoWeekStart(anchorIso);
  let plan = await store.getTrainingPlan(weekStart);
  if (!plan || !plan.days || plan.days.length === 0) {
    const [events, recentActivities, recentAdherence, planGoals] = await Promise.all([
      store.listEvents(),
      store.listActivities(40),
      loadRecentAdherence(store),
      store.listGoals(),
    ]);
    plan = await store.saveTrainingPlan(
      generateWeeklyPlan(profile, weekStart, events, false, { recentActivities, recentAdherence, goals: planGoals })
    );
  }
  return plan;
}

export async function runGetRideOptions(
  store: PedalCrewStore,
  input: {
    scope?: 'weekend' | 'week' | 'date';
    date?: string;
    city?: string;
    lat?: number;
    lon?: number;
    location_source?: LocationSource;
    save_as_home?: boolean;
    ride_type?: RideType;
    count?: number;
    include_plans?: boolean;
  }
): Promise<ToolOutput> {
  const { profile: resolvedProfile, rideType: initialRideType, activities, memberships } = await resolveOrInferRideType(
    store,
    input.ride_type
  );
  let profile = resolvedProfile;
  const scope = input.scope ?? 'weekend';
  const today = todayIsoInTz(profile.timezone);
  const weekend = computeUpcomingWeekendDates(today);

  const rideOptEvo = profile.onboarding_completed_at
    ? await evolveRiderProfile(store, {
        surface: 'ride_options',
        riderToday: today,
        includeWhatsNew: false,
        includeQuestion: !initialRideType,
        profile,
        activities,
        memberships,
      })
    : null;
  if (rideOptEvo?.profile) {
    profile = rideOptEvo.profile;
  }
  const effectiveRideType = initialRideType ?? profile.ride_type ?? null;

  // Lazy one-tap ask for ride type ONLY if unknown, not inferred, and not suppressed by skip/1-per-day cap
  if (!effectiveRideType) {
    const canAsk = !profile.onboarding_completed_at || Boolean(rideOptEvo?.profile_question?.field_id === 'ride_type');
    if (canAsk) {
      return {
        view: 'ride-options',
        cardSummary: 'one-tap ride type picker',
        cardText: 'Pick your bike type in the card above so every suggestion strictly matches what you ride.',
        text: 'What kind of riding do you do? Pick Road, Gravel, Mountain, or Mix so Pedal Crew filters every route and club strictly to your bike.',
        structuredContent: {
          state: 'needs_ride_type',
          needs_ride_type: true,
          scope,
          date: input.date ?? null,
          city: input.city ?? profile.city ?? null,
          include_plans: Boolean(input.include_plans ?? scope === 'weekend'),
          why: 'We filter every club, organized ride, and solo route strictly to your bike type.',
          ...(rideOptEvo?.profile_question ? { profile_question: rideOptEvo.profile_question } : {}),
        },
      };
    }
  }
  const rideType: RideType = effectiveRideType ?? 'mixed';

  // Lazy location-first city resolution (same rules as find_local_rides)
  const savedHome = profile.city?.trim() || null;
  const coordLabel =
    input.lat != null && input.lon != null && Number.isFinite(input.lat) && Number.isFinite(input.lon)
      ? `${input.lat.toFixed(3)}, ${input.lon.toFixed(3)}`
      : '';
  const providedCity = input.city?.trim() || coordLabel;

  if (!providedCity && !savedHome) {
    const suggestedCity = suggestCityFromTimezone(profile.timezone);
    return {
      view: 'ride-options',
      cardSummary: 'city picker for ride options',
      cardText:
        'First check if you already know the rider’s location (device location, memory, or conversation) and call get_ride_options again with city and location_source. Only if you truly cannot determine it, let the rider enter their city in the card above.',
      text: 'Where do you ride? Your city lets your assistant check local clubs, organized rides, and popular routes near you.',
      structuredContent: {
        state: 'needs_city',
        needs_city: true,
        scope,
        strict_ride_type: rideType,
        suggested_city: suggestedCity,
        why: 'Your city lets your assistant check local clubs, organized rides, and popular routes near you.',
      },
    };
  }

  const effectiveCity = providedCity || savedHome!;
  const matchesSavedHome = Boolean(savedHome && normalizeCityKey(effectiveCity) === normalizeCityKey(savedHome));
  const shouldSaveHome =
    Boolean(providedCity) &&
    !matchesSavedHome &&
    (input.save_as_home === true || (!savedHome && input.location_source === 'rider' && input.save_as_home !== false));

  if (shouldSaveHome) {
    profile = await store.upsertProfile({ city: effectiveCity });
  }

  // Resolve target workouts from the plan
  const anchorDate =
    scope === 'date' && input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
      ? input.date
      : scope === 'weekend'
        ? weekend.saturday
        : today;

  const plan = await ensurePlanForDateRange(store, profile, anchorDate);
  let targetWorkouts = plan.days.filter((d) => {
    if (scope === 'date' && input.date) return d.local_date === input.date;
    if (scope === 'weekend') return d.local_date === weekend.saturday || d.local_date === weekend.sunday;
    return d.local_date >= today && d.workout_type !== 'rest';
  });
  if (targetWorkouts.length === 0) {
    targetWorkouts = plan.days.filter((d) => d.local_date >= today).slice(0, 3);
  }

  const areaKey = normalizeCityKey(effectiveCity);
  const [allAreaClubs, picks] = await Promise.all([
    store.listLocalClubs(areaKey),
    store.listRideOptionPicks({ fromDate: today, limit: 50 }),
  ]);

  const nowMs = Date.now();
  const knownClubs = allAreaClubs
    .filter((c) => clubMatchesRideType(c.ride_types, rideType))
    .map((c) => ({
      id: c.id,
      name: c.name,
      url: c.url,
      calendar_url: c.calendar_url ?? c.url,
      ride_types: c.ride_types,
      organizer_kind: c.organizer_kind,
      last_verified_at: c.last_verified_at,
      stale: isClubStale(c.last_verified_at, nowMs),
    }));

  const myClubs = memberships
    .filter((m) => m.status === 'active' && (m.ride_types.length === 0 || clubMatchesRideType(m.ride_types, rideType)))
    .map((m) => ({
      name: m.club_name,
      url: m.club_url ?? null,
      calendar_url: m.calendar_url ?? null,
      ride_types: m.ride_types,
    }));

  const pastRoutes = extractPastRoutes(activities, 8);
  const mixPrefs = computeMixWeights(profile.ride_mix_prefs, picks);
  const hasWeekendPick = picks.some((p) => p.plan_date === weekend.saturday || p.plan_date === weekend.sunday);

  const needsDiscovery = knownClubs.length === 0;
  const staleClubs = knownClubs.filter((c) => c.stale);
  const includePlans = Boolean(input.include_plans ?? (scope === 'weekend'));
  const desiredCount = Math.min(Math.max(input.count ?? 3, 1), 6);

  const hostInstructions: string[] = [
    `STRICT FILTER: ${rideType.toUpperCase()} ONLY. Never include ${rideType === 'road' ? 'gravel or mountain bike' : rideType === 'gravel' ? 'road-only or singletrack MTB' : rideType === 'mtb' ? 'road or gravel' : 'off-discipline'} rides or routes.`,
    needsDiscovery
      ? `No ${rideType} clubs are saved for ${effectiveCity} yet. Search the web for real public ${rideType} cycling clubs, regional ride organizers, and bike-shop group ride calendars near ${effectiveCity}, then save them with add_club({ city: "${effectiveCity}", clubs: [...] }).`
      : staleClubs.length > 0
        ? `Re-verify stale clubs (>30 days old): ${staleClubs.map((c) => c.name).join(', ')} and refresh them with add_club.`
        : `Open the saved club calendar URLs for ${effectiveCity} (${knownClubs.map((c) => c.name).join(', ')}) to find dated upcoming rides.`,
    `Match each option to the target plan workouts (${targetWorkouts.map((w) => `${w.local_date}: ${w.workout_title} ${w.target_duration_min}m`).join('; ')}). Check Strava route suggestions (in the rider’s logged-in browser) or Ride with GPS for popular ${rideType} solo routes.`,
    'For organized/club rides, read the real pace levels and speed ranges directly from the event page (e.g. Cascade Easy/Leisurely/Steady/Moderate/Brisk mph ranges — never invent them) and pass them in pace_groups[]. For solo routes, pass notable climbs in segments[] (name, distance_mi, grade_pct) so Pedal Crew can place intervals and give guardrails.',
    includePlans
      ? `Call show_ride_options with ${desiredCount} alternative weekend plans in plans[] (e.g., Organized, Group/Club, Solo) plus individual options[] so the rider gets one-tap Pick buttons.`
      : `Call show_ride_options with ranked options[] mixing organized rides, club group rides, and solo routes.`,
  ];

  const previewRoutine = buildWeekendPreviewRoutine(profile.timezone, effectiveCity);

  const summaryText = [
    `Ride options brief for ${effectiveCity} (${scope}, strict ${rideType}):`,
    `Target workouts: ${targetWorkouts.map((w) => `${w.local_date} ${w.workout_title} (${w.target_duration_min} min)`).join(', ')}.`,
    knownClubs.length > 0
      ? `Known clubs (${knownClubs.length}): ${knownClubs.map((c) => `${c.name}${c.stale ? ' [stale]' : ''}`).join(', ')}.`
      : `No clubs saved yet for ${effectiveCity} — search the web and save them with add_club.`,
    hasWeekendPick ? 'Rider already has a pick on the upcoming weekend.' : 'No weekend ride picked yet.',
  ].join(' ');

  return {
    view: 'ride-options',
    relaySummary: true,
    cardSummary: `ride options brief for ${effectiveCity} (${rideType})`,
    cardText:
      'Use this brief to discover/check club calendars and solo routes strictly for the rider’s ride type, save any new/re-verified clubs via add_club, and then call show_ride_options to render the options card.',
    text: summaryText,
    structuredContent: {
      state: 'search_brief',
      scope,
      city: effectiveCity,
      home_city: profile.city ?? null,
      strict_ride_type: rideType,
      ride_type_source: profile.ride_type_source ?? null,
      today,
      weekend_dates: weekend,
      has_weekend_pick: hasWeekendPick,
      include_plans: includePlans,
      requested_count: desiredCount,
      target_workouts: targetWorkouts.map((w) => ({
        local_date: w.local_date,
        title: w.workout_title,
        workout_type: w.workout_type,
        duration_min: w.target_duration_min,
        notes: w.notes ?? null,
      })),
      known_clubs: knownClubs,
      my_clubs: myClubs,
      past_routes: pastRoutes,
      mix_preferences: mixPrefs,
      host_instructions: hostInstructions,
      recommended_preview_routine: previewRoutine,
    },
  };
}

export async function runShowRideOptions(
  store: PedalCrewStore,
  input: {
    city?: string;
    scope?: 'weekend' | 'week' | 'date';
    ride_type?: RideType;
    window?: string;
    options?: RideOptionInput[];
    plans?: WeekendPlanOptionInput[];
  }
): Promise<ToolOutput> {
  const { profile, rideType, activities, memberships } = await resolveOrInferRideType(store, input.ride_type);
  const today = todayIsoInTz(profile.timezone);
  const city = input.city?.trim() || profile.city?.trim() || 'your area';
  const scope = input.scope ?? 'weekend';
  const weekend = computeUpcomingWeekendDates(today);

  const anchorDate = scope === 'weekend' ? weekend.saturday : today;
  const plan = await ensurePlanForDateRange(store, profile, anchorDate);
  const targetWorkouts = plan.days.filter((d) =>
    scope === 'weekend'
      ? d.local_date === weekend.saturday || d.local_date === weekend.sunday
      : d.local_date >= today
  );

  const picks = await store.listRideOptionPicks({ limit: 50 });
  const pastRoutes = extractPastRoutes(activities, 8);
  const mixWeights = computeMixWeights(profile.ride_mix_prefs, picks);
  const myClubNames = memberships.filter((m) => m.status === 'active').map((m) => m.club_name);

  const ctx = {
    todayIso: today,
    riderRideType: rideType,
    targetWorkouts,
    pastRoutes,
    mixWeights,
    myClubNames,
  };

  const optRes = validateAndRankRideOptions(Array.isArray(input.options) ? input.options : [], ctx);
  const planRes = validateAndFilterWeekendPlans(input.plans, ctx);
  const totalRejectedRideType = optRes.rejected_ride_type_count + planRes.rejected_ride_type_count;
  const recentAdherence = await loadRecentAdherence(store);
  const workoutByDate = new Map(targetWorkouts.map((w) => [w.local_date, w]));
  const attachPrescription = (o: (typeof optRes.accepted)[number]) => {
    const w = (o.workout_date ? workoutByDate.get(o.workout_date) : undefined) ?? targetWorkouts[0];
    const durMin = o.distance_mi && o.distance_mi > 0 ? Math.max(45, Math.round((o.distance_mi / 15) * 60)) : (w?.target_duration_min ?? 90);
    o.prescription = buildRidePrescription({
      profile,
      recentActivities: activities,
      recentAdherence,
      workoutType: w?.workout_type ?? 'long',
      durationMin: durMin,
      optionKind: o.option_kind,
      distanceMi: o.distance_mi,
      elevationFt: o.elevation_ft,
      segments: o.segments,
      paceGroups: o.pace_groups,
    });
  };
  for (const o of optRes.accepted) attachPrescription(o);
  for (const pl of planRes.plans) {
    for (const leg of pl.legs) attachPrescription(leg);
  }

  // Persist dated organized/club options in local_ride_results for reuse
  const persistable = optRes.accepted.filter((o) => o.option_kind !== 'solo' && o.date && o.source_url);
  if (persistable.length > 0) {
    await store.saveLocalRideResults(
      persistable.map((o) => ({
        city,
        location_source: 'rider',
        search_window: input.window?.trim() || scope,
        title: o.title,
        organizer: o.organizer ?? 'Local club',
        ride_date: o.date!,
        start_time: o.start_time ?? 'TBD',
        start_location: o.start_location ?? city,
        distance_mi: o.distance_mi,
        elevation_ft: o.elevation_ft,
        pace: o.pace,
        level: o.level,
        registration_required: o.registration_required,
        registration_url: o.registration_url,
        source_url: o.source_url!,
        notes: o.why_it_fits,
        dedupe_key: o.dedupe_key,
        raw_payload: o as unknown as Record<string, unknown>,
      }))
    );
  }

  await store.recordAuditEvent({
    event_type: 'ride_options_shown',
    source: 'mcp',
    actor: 'system',
    tool_name: 'show_ride_options',
    entity_type: 'ride_options',
    entity_id: store.userId,
    detail: {
      city,
      scope,
      strict_ride_type: rideType,
      plan_count: planRes.plans.length,
      option_count: optRes.accepted.length,
      rejected_ride_type_count: totalRejectedRideType,
    },
  });

  const state = planRes.plans.length > 0 ? 'plans' : optRes.accepted.length > 0 ? 'results' : 'empty';
  const previewRoutine = buildWeekendPreviewRoutine(profile.timezone, city);

  const summaryParts: string[] = [];
  if (planRes.plans.length > 0) {
    summaryParts.push(
      `${planRes.plans.length} ${rideType ?? 'cycling'} weekend ${planRes.plans.length === 1 ? 'plan' : 'plans'} near ${city}:`
    );
    for (const pl of planRes.plans) {
      const legsStr = pl.legs
        .map((l) => `${l.day_label}: ${l.title}${l.distance_mi != null ? ` (${l.distance_mi} mi)` : ''}${l.prescription?.recommended_pace_group ? ` [Join ${l.prescription.recommended_pace_group.name} ${l.prescription.recommended_pace_group.speed_range}]` : ''}${l.prescription ? ` (${l.prescription.headline})` : ''} — ${l.why_it_fits}`)
        .join(' | ');
      summaryParts.push(`• ${pl.label}: ${legsStr}`);
    }
  }
  if (optRes.accepted.length > 0) {
    summaryParts.push(
      `${optRes.accepted.length} ${rideType ?? 'cycling'} ride ${optRes.accepted.length === 1 ? 'option' : 'options'} near ${city}: ` +
        optRes.accepted
          .map((o) => `[${o.option_kind}] ${o.title}${o.distance_mi != null ? ` (${o.distance_mi} mi)` : ''} — ${o.why_it_fits}`)
          .join('; ')
    );
  }
  if (summaryParts.length === 0) {
    summaryParts.push(
      `No matching ${rideType ?? 'cycling'} ride options found near ${city}. You can widen to 30 days, try solo routes, or turn on the Wednesday weekend preview.`
    );
  }

  return {
    view: 'ride-options',
    relaySummary: true,
    cardSummary:
      planRes.plans.length > 0
        ? `${planRes.plans.length} ${rideType ?? ''} weekend plans near ${city}`.trim()
        : optRes.accepted.length > 0
          ? `${optRes.accepted.length} ${rideType ?? ''} ride options near ${city}`.trim()
          : `no ${rideType ?? ''} ride options found near ${city}`.trim(),
    text: summaryParts.join('\n'),
    structuredContent: {
      state,
      city,
      scope,
      strict_ride_type: rideType ?? 'road',
      today,
      plans: planRes.plans,
      options: optRes.accepted,
      target_workouts: targetWorkouts.map((w) => ({
        local_date: w.local_date,
        title: w.workout_title,
        workout_type: w.workout_type,
        duration_min: w.target_duration_min,
      })),
      mix_preferences: mixWeights,
      rejected_ride_type_count: totalRejectedRideType,
      rejected_past_count: optRes.rejected_past_count,
      recommended_preview_routine: previewRoutine,
    },
  };
}

export async function runPickRideOption(
  store: PedalCrewStore,
  input: {
    plan_date?: string;
    option_kind?: RideOptionKind;
    title?: string;
    organizer?: string;
    ride_type?: RideType;
    source_url?: string;
    registration_url?: string;
    route_url?: string;
    distance_mi?: number;
    elevation_ft?: number;
    start_time?: string;
    start_location?: string;
    workout_intent?: string;
    why_it_fits?: string;
    segments?: RouteSegment[];
    pace_groups?: PaceGroup[];
    plan_bundle_label?: string;
    legs?: Array<{
      plan_date: string;
      option_kind: RideOptionKind;
      title: string;
      organizer?: string;
      ride_type?: RideType;
      source_url?: string;
      registration_url?: string;
      route_url?: string;
      distance_mi?: number;
      elevation_ft?: number;
      start_time?: string;
      start_location?: string;
      why_it_fits?: string;
      segments?: RouteSegment[];
      pace_groups?: PaceGroup[];
    }>;
    register_with_host?: boolean;
    save_route_to_device?: boolean;
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('pick_ride_option', input.client_id);
  if (cached) return cached;

  let profile = await store.getProfile();
  const today = todayIsoInTz(profile.timezone);
  const legsToCommit =
    Array.isArray(input.legs) && input.legs.length > 0
      ? input.legs
      : [
          {
            plan_date: input.plan_date || today,
            option_kind: input.option_kind || 'solo',
            title: input.title || 'Planned ride',
            organizer: input.organizer,
            ride_type: input.ride_type,
            source_url: input.source_url,
            registration_url: input.registration_url,
            route_url: input.route_url,
            distance_mi: input.distance_mi,
            elevation_ft: input.elevation_ft,
            start_time: input.start_time,
            start_location: input.start_location,
            why_it_fits: input.why_it_fits,
            segments: input.segments,
            pace_groups: input.pace_groups,
          },
        ];

  const [recentActivities, recentAdherence] = await Promise.all([
    store.listActivities(40),
    loadRecentAdherence(store),
  ]);
  let nextMixPrefs = profile.ride_mix_prefs ?? {};
  const savedPicks = [];
  const nextActions: NextAction[] = [];
  let updatedPlan = null;

  for (const leg of legsToCommit) {
    let eventId: string | null = null;
    if (leg.option_kind === 'organized' || leg.option_kind === 'club') {
      const ev = await store.upsertEvent({
        title: leg.title,
        event_date: leg.plan_date,
        start_time_local: leg.start_time ?? null,
        distance_m: leg.distance_mi != null ? Math.round(leg.distance_mi * METERS_PER_MILE) : null,
        elevation_gain_m: leg.elevation_ft != null ? Math.round(leg.elevation_ft / 3.28084) : null,
        start_location: leg.start_location ?? profile.city ?? null,
        source_url: leg.registration_url ?? leg.source_url ?? null,
        priority: leg.option_kind === 'organized' ? 'B' : 'C',
        status: 'planned',
      });
      eventId = ev.id;
    }

    // Update the matching plan day so the week plan reflects the picked ride
    const plan = await ensurePlanForDateRange(store, profile, leg.plan_date);
    const dayIdx = plan.days.findIndex((d) => d.local_date === leg.plan_date);
    const existingDay = dayIdx >= 0 ? plan.days[dayIdx] : null;
    const estMin =
      leg.distance_mi != null && leg.distance_mi > 0
        ? Math.max(30, Math.round((leg.distance_mi / 15) * 60))
        : (existingDay?.target_duration_min ?? 90);
    const intentType = existingDay && existingDay.workout_type !== 'rest' ? existingDay.workout_type : 'long';
    const prescription = buildRidePrescription({
      profile,
      recentActivities,
      recentAdherence,
      workoutType: intentType,
      durationMin: estMin,
      optionKind: leg.option_kind,
      distanceMi: leg.distance_mi ?? null,
      elevationFt: leg.elevation_ft ?? null,
      segments: leg.segments ?? null,
      paceGroups: leg.pace_groups ?? null,
    });

    if (dayIdx >= 0) {
      const updatedDays = [...plan.days];
      updatedDays[dayIdx] = {
        ...updatedDays[dayIdx],
        workout_title: leg.title,
        workout_type: leg.option_kind === 'organized' ? 'event' : updatedDays[dayIdx].workout_type === 'rest' ? 'long' : updatedDays[dayIdx].workout_type,
        target_duration_min: estMin,
        notes: leg.why_it_fits || updatedDays[dayIdx].notes,
        prescription,
      };
      const totalHrs = Math.round((updatedDays.reduce((s, d) => s + d.target_duration_min, 0) / 60) * 10) / 10;
      updatedPlan = await store.saveTrainingPlan({
        ...plan,
        days: updatedDays,
        target_hours: totalHrs,
      });
    }

    const pick = await store.saveRideOptionPick({
      plan_date: leg.plan_date,
      option_kind: leg.option_kind,
      ride_type: leg.ride_type ?? profile.ride_type ?? null,
      title: leg.title,
      organizer: leg.organizer ?? null,
      source_url: leg.source_url ?? leg.route_url ?? null,
      registration_url: leg.registration_url ?? null,
      distance_mi: leg.distance_mi ?? null,
      elevation_ft: leg.elevation_ft ?? null,
      workout_intent: input.workout_intent ?? intentType,
      why_it_fits: leg.why_it_fits ?? null,
      plan_bundle_label: input.plan_bundle_label ?? null,
      event_id: eventId,
      prescription,
      start_time_local: leg.start_time ?? null,
      start_location: leg.start_location ?? null,
      route_url: leg.route_url ?? null,
      route_data: leg.segments && leg.segments.length > 0 ? { segments: leg.segments } : null,
    });
    savedPicks.push(pick);
    nextMixPrefs = bumpMixPrefs(nextMixPrefs, leg.option_kind);

    if (input.register_with_host && (leg.registration_url || leg.source_url)) {
      nextActions.push({
        type: 'register_for_event',
        url: leg.registration_url ?? leg.source_url!,
        event_title: leg.title,
        event_date: leg.plan_date,
      });
    }
    if (input.save_route_to_device && (leg.route_url || leg.source_url)) {
      nextActions.push({
        type: 'save_route_to_strava_or_garmin',
        url: leg.route_url ?? leg.source_url!,
        route_title: leg.title,
        plan_date: leg.plan_date,
      });
    }
  }

  profile = await store.upsertProfile({ ride_mix_prefs: nextMixPrefs });
  await store.recordAuditEvent({
    event_type: 'ride_option_picked',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'pick_ride_option',
    entity_type: 'ride_option_picks',
    entity_id: savedPicks[0]?.id ?? store.userId,
    detail: {
      count: savedPicks.length,
      bundle: input.plan_bundle_label ?? null,
      mix_prefs: nextMixPrefs,
    },
  });

  const label = input.plan_bundle_label || savedPicks.map((p) => p.title).join(' + ');
  const summaryLines = [
    `Added to your plan: ${label}.`,
    ...savedPicks.map((p) => {
      const pr = p.prescription;
      const groupPart = pr?.recommended_pace_group ? ` · Join ${pr.recommended_pace_group.name} (${pr.recommended_pace_group.speed_range})` : '';
      const targetPart = pr ? ` · How to ride: ${pr.headline}` : '';
      const guardPart = pr?.guardrails?.[0] ? ` · ${pr.guardrails[0]}` : '';
      const fuelPart = pr?.fueling_cue ? ` · Fuel: ${pr.fueling_cue}` : '';
      return `• ${p.plan_date}: ${p.title} (${p.option_kind}${p.distance_mi != null ? `, ${p.distance_mi} mi` : ''})${groupPart}${targetPart}${guardPart}${fuelPart}`;
    }),
  ];

  const out: ToolOutput = {
    view: 'week-plan',
    relaySummary: true,
    cardSummary: `added ${label} to your plan`,
    cardText: `Added ${label} to your plan.`,
    text: summaryLines.join('\n'),
    structuredContent: {
      picked: savedPicks,
      mix_preferences: computeMixWeights(nextMixPrefs, savedPicks),
      plan: updatedPlan ?? (await ensurePlanForDateRange(store, profile, legsToCommit[0].plan_date)),
      today,
    },
    next_actions: nextActions.length > 0 ? nextActions : undefined,
  };
  await store.saveIdempotent('pick_ride_option', input.client_id, out);
  return out;
}

export async function runAddClub(
  store: PedalCrewStore,
  input: {
    name?: string;
    city?: string;
    lat?: number;
    lon?: number;
    url?: string;
    calendar_url?: string;
    ride_types?: string[];
    organizer_kind?: 'club' | 'organizer' | 'shop' | 'community';
    is_member?: boolean;
    source?: string;
    notes?: string;
    clubs?: Array<{
      name: string;
      city?: string;
      lat?: number;
      lon?: number;
      url: string;
      calendar_url?: string;
      ride_types?: string[];
      organizer_kind?: 'club' | 'organizer' | 'shop' | 'community';
      notes?: string;
    }>;
  }
): Promise<ToolOutput> {
  const profile = await store.getProfile();
  const defaultCity = input.city?.trim() || profile.city?.trim() || '';
  const now = new Date().toISOString();

  const batch =
    Array.isArray(input.clubs) && input.clubs.length > 0
      ? input.clubs
      : input.name?.trim()
        ? [
            {
              name: input.name.trim(),
              city: defaultCity,
              lat: input.lat,
              lon: input.lon,
              url: input.url?.trim() || '',
              calendar_url: input.calendar_url?.trim(),
              ride_types: input.ride_types,
              organizer_kind: input.organizer_kind,
              notes: input.notes,
            },
          ]
        : [];

  if (batch.length === 0) {
    return {
      text: 'Tell me the club name (and website if you have it) so I can save it.',
      structuredContent: { saved_clubs: [], memberships: [] },
    };
  }

  const validClubsToUpsert: Array<Omit<LocalClubRecord, 'id'>> = [];
  for (const item of batch) {
    const cName = item.name?.trim();
    const cCity = (item.city?.trim() || defaultCity || 'unknown').trim();
    const areaKey = normalizeCityKey(cCity);
    const cUrl = item.url?.trim() || '';
    const hasHttpUrl = /^https?:\/\//i.test(cUrl);
    const fallbackType: SingleRideType[] =
      profile.ride_type === 'gravel' || profile.ride_type === 'mtb' ? [profile.ride_type] : ['road'];
    const rideTypes = normalizeSingleRideTypes(item.ride_types, fallbackType);

    if (cName && hasHttpUrl && areaKey && areaKey !== 'unknown') {
      validClubsToUpsert.push({
        area_key: areaKey,
        city: cCity,
        lat: item.lat ?? null,
        lon: item.lon ?? null,
        name: cName,
        url: cUrl,
        calendar_url: item.calendar_url && /^https?:\/\//i.test(item.calendar_url) ? item.calendar_url.trim() : null,
        ride_types: rideTypes,
        organizer_kind: item.organizer_kind ?? 'club',
        source: input.source ?? (input.is_member ? 'rider_added' : 'host_search'),
        added_by_kind: input.is_member ? 'rider' : 'host_assistant',
        last_verified_at: now,
        notes: item.notes?.trim() ?? null,
        dedupe_key: normalizeClubDedupeKey(areaKey, cName, cUrl),
      });
    }
  }

  const savedClubs = validClubsToUpsert.length > 0 ? await store.upsertLocalClubs(validClubsToUpsert) : [];
  const savedMemberships = [];

  if (input.is_member) {
    for (const item of batch) {
      const cName = item.name?.trim();
      if (!cName) continue;
      const matchedClub = savedClubs.find((c) => c.name.toLowerCase() === cName.toLowerCase());
      const fallbackType: SingleRideType[] =
        profile.ride_type === 'gravel' || profile.ride_type === 'mtb' ? [profile.ride_type] : ['road'];
      const rideTypes = normalizeSingleRideTypes(item.ride_types, fallbackType);
      const mem = await store.upsertClubMembership({
        club_id: matchedClub?.id ?? null,
        club_name: cName,
        club_url: matchedClub?.url ?? (item.url && /^https?:\/\//i.test(item.url) ? item.url : null),
        calendar_url: matchedClub?.calendar_url ?? (item.calendar_url && /^https?:\/\//i.test(item.calendar_url) ? item.calendar_url : null),
        ride_types: rideTypes,
        source: input.source ?? 'rider',
      });
      savedMemberships.push(mem);
    }

    // Keep rider_profiles.my_clubs in sync for convenience
    const allMems = await store.listClubMemberships();
    const clubNames = allMems.filter((m) => m.status === 'active').map((m) => m.club_name);
    await store.upsertProfile({ my_clubs: clubNames });
  }

  await store.recordAuditEvent({
    event_type: input.is_member ? 'rider_club_membership_saved' : 'local_clubs_verified',
    source: 'mcp',
    actor: input.is_member ? 'rider' : 'host_assistant',
    tool_name: 'add_club',
    entity_type: input.is_member ? 'rider_club_memberships' : 'local_clubs',
    entity_id: store.userId,
    detail: {
      saved_club_count: savedClubs.length,
      membership_count: savedMemberships.length,
      city: defaultCity || null,
    },
  });

  const names = (savedMemberships.length > 0 ? savedMemberships.map((m) => m.club_name) : savedClubs.map((c) => c.name)).join(', ');
  const text = input.is_member
    ? `Saved your club membership: ${names}. I’ll include their rides when suggesting options.`
    : `Saved ${savedClubs.length} local ${savedClubs.length === 1 ? 'club' : 'clubs'} for ${defaultCity || 'your area'}: ${names}.`;

  return {
    text,
    structuredContent: {
      saved_clubs: savedClubs,
      memberships: savedMemberships,
      city: defaultCity || null,
    },
  };
}

export async function runGetTodayBrief(store: PedalCrewStore, input: { date?: string }): Promise<ToolOutput> {
  const [rawProfile, activities, rawGoals, events] = await Promise.all([
    store.getProfile(),
    store.listActivities(30),
    store.listGoals(),
    store.listEvents(),
  ]);
  const riderToday = todayIsoInTz(rawProfile.timezone);
  const requestedDate = input.date ?? riderToday;
  const isRiderToday = requestedDate === riderToday;

  const evolution = rawProfile.onboarding_completed_at
    ? await evolveRiderProfile(store, {
        surface: 'today_brief',
        riderToday,
        includeWhatsNew: isRiderToday,
        includeQuestion: isRiderToday,
        profile: rawProfile,
        goals: rawGoals,
        events,
        activities,
      })
    : null;
  const profile = evolution?.profile ?? rawProfile;
  const goals = evolution?.goals ?? rawGoals;
  const weekStart = isoWeekStart(requestedDate);
  const [existingPlan, picks, primaryObservations, dailyLoad] = await Promise.all([
    store.getTrainingPlan(weekStart),
    store.listRideOptionPicks({ fromDate: requestedDate, limit: 15 }),
    isRiderToday ? store.listObservations({ primaryOnly: true, limit: 350 }) : Promise.resolve([]),
    isRiderToday ? store.listDailyLoad() : Promise.resolve([]),
  ]);

  let plan = existingPlan;
  if (!plan || !plan.days || plan.days.length === 0) {
    const recentAdherence = await loadRecentAdherence(store);
    plan = await store.saveTrainingPlan(
      generateWeeklyPlan(profile, weekStart, events, false, { recentActivities: activities, recentAdherence, goals })
    );
  }
  let todayPlan = plan.days.find((d) => d.local_date === requestedDate) ?? plan.days[0];

  // Daily body check ("readiness") from wearables + subjective feel (only for rider's today, silent if no signals)
  let todayReadiness = isRiderToday
    ? computeDailyReadiness({
        userId: store.userId,
        localDate: requestedDate,
        observations: primaryObservations,
        todayPlan,
        dailyLoad,
      })
    : null;

  if (todayReadiness && todayPlan && isRiderToday) {
    if (todayPlan.readiness_adjustment?.kept_original) {
      todayReadiness = {
        ...todayReadiness,
        adjustment_applied: false,
        rider_kept_original: true,
      };
    } else if (todayPlan.readiness_adjustment?.applied) {
      todayReadiness = {
        ...todayReadiness,
        adjustment_applied: true,
        rider_kept_original: false,
      };
    } else {
      const adjRes = applyReadinessToPlanDay(todayPlan, todayReadiness, profile, activities);
      if (adjRes.adjusted) {
        plan = {
          ...plan,
          days: plan.days.map((d) => (d.local_date === todayPlan!.local_date ? adjRes.day : d)),
        };
        plan = await store.saveTrainingPlan(plan);
        todayPlan = plan.days.find((d) => d.local_date === requestedDate) ?? adjRes.day;
        todayReadiness = {
          ...todayReadiness,
          adjustment_applied: true,
          rider_kept_original: false,
        };
      }
    }
    await store.upsertDailyReadiness(todayReadiness);
  }

  // If the rider asked about tomorrow or a future date that has a key ride, route straight to the Pre-Ride Briefing!
  if (requestedDate > riderToday) {
    const hasPick = picks.some((p) => p.plan_date === requestedDate);
    const hasEvent = events.some((e) => e.status === 'planned' && e.event_date === requestedDate);
    const isKeyDay =
      hasPick ||
      hasEvent ||
      todayPlan?.workout_type === 'long' ||
      todayPlan?.workout_type === 'event' ||
      (todayPlan?.target_duration_min ?? 0) >= 105;
    if (isKeyDay) {
      return runGetRideBrief(store, { date: requestedDate });
    }
  }

  // Only stamp last_brief_viewed_at when viewing TODAY's brief — viewing tomorrow/future dates never suppresses today's or tomorrow's email!
  if (isRiderToday) {
    await store.stampBriefViewed();
  }

  const dayLabels = formatRelativeDayLabel(requestedDate, riderToday);
  const fuelCue = getDayTypeFuelCue(todayPlan?.fuel_day_type ?? 'easy', profile.weight_kg, profile.sex);
  const maxHrInfo = resolveMaxHrBpm(profile);
  const rampCapPct = weeklyRampCapPct(profile.age_range);

  const yesterdayIso = addCalendarDays(requestedDate, -1);
  const yesterdayActivities = activities.filter((a) => a.local_date === yesterdayIso);
  const recentRideHeading = isRiderToday ? 'Yesterday' : `Recent ride (${yesterdayIso})`;
  const activeGoals = goals.filter((g) => g.status === 'active');
  if (!profile.onboarding_completed_at && activeGoals.length === 0 && activities.length === 0) {
    // Brand-new rider: keep showing the Welcome card, but make the result readable when no card is
    // on screen (e.g. a scheduled routine) by including a starter brief from default settings.
    const welcome = await runGetOnboarding(store, { step: 'welcome' });
    const starterPlan = plan.days.find((d) => d.local_date === requestedDate) ?? plan.days[0];
    return {
      ...welcome,
      relaySummary: true,
      text: [
        'Setup isn’t finished yet. Show the Welcome card, or if no card is visible, share this starter brief and invite the rider to finish Quick Setup (get_onboarding step "questions").',
        `${dayLabels.day_label} (${requestedDate}): ${starterPlan?.workout_title ?? 'Easy Ride'} (${starterPlan?.target_duration_min ?? 0} min)`,
        `Fuel & sleep: ${fuelCue.summary} ${fuelCue.sleep_cue}`,
      ].join('\n'),
      structuredContent: {
        ...welcome.structuredContent,
        date: requestedDate,
      rider_today: riderToday,
      day_label: dayLabels.day_label,
      session_heading: dayLabels.session_heading,
      recent_ride_heading: recentRideHeading,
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

  const accountStatuses = await store.listRideAccountStatuses();
  const accountSigninNote = buildDailyBriefNeedsSigninNote(accountStatuses);

  const whatsNew = evolution?.whats_new ?? null;
  const profileQuestion = evolution?.profile_question ?? null;

  const text = [
    ...(whatsNew ? [whatsNew.line] : []),
    ...(todayReadiness ? [`Body check: ${todayReadiness.headline}${todayReadiness.adjustment_applied ? ' (Say "keep the original" anytime to restore your planned session.)' : ''}`] : []),
    `${dayLabels.day_label} (${requestedDate}): ${todayPlan?.workout_title ?? 'Easy Ride'} (${todayPlan?.target_duration_min ?? 0} min)`,
    `Fuel & sleep: ${fuelCue.summary} ${fuelCue.sleep_cue}`,
    `${recentRideHeading}: ${yesterdayText}`,
    activeGoals.length > 0
      ? `Active goals: ${activeGoals.map((g) => `${g.title} (P${g.priority})`).join(', ')}`
      : 'No active goals set yet — use set_goal anytime.',
    ...(accountSigninNote ? [accountSigninNote] : []),
    ...(profileQuestion
      ? [
          `Quick question (${profileQuestion.why}): ${profileQuestion.prompt} Options: ${profileQuestion.options.map((o) => o.label).join(' · ')} (or Skip).`,
        ]
      : []),
  ].join('\n');

  return {
    view: 'today-brief',
    relaySummary: true,
    cardText: 'Here is today’s brief. Tell me if anything changed, like how you feel or your plans.',
    text,
    structuredContent: {
      date: requestedDate,
      rider_today: riderToday,
      day_label: dayLabels.day_label,
      session_heading: dayLabels.session_heading,
      recent_ride_heading: recentRideHeading,
      planned_session: todayPlan ?? null,
      ...(todayReadiness ? { readiness: todayReadiness } : {}),
      fuel_cue: fuelCue,
      max_hr_info: maxHrInfo,
      weekly_ramp_cap_pct: rampCapPct,
      yesterday_activities: yesterdayActivities,
      active_goals: activeGoals,
      brief_viewed_stamped: isRiderToday,
      setup_version: profile.setup_version ?? null,
      ...(whatsNew ? { whats_new: whatsNew } : {}),
      ...(profileQuestion ? { profile_question: profileQuestion } : {}),
      ...(accountSigninNote ? { account_signin_note: accountSigninNote } : {}),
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

  const cutoff = riderLocalDate(profile.timezone, -windowDays);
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
    plan = await store.saveTrainingPlan(generateWeeklyPlan(profile, weekStart, events, false, { goals: await store.listGoals() }));
  }
  const lines = [
    `Week of ${plan.week_start}: ${plan.summary}`,
    ...plan.days.map((d) => `- ${d.local_date}: ${d.workout_title} (${d.target_duration_min}m${d.prescription ? `, how: ${d.prescription.headline}` : ''}, fuel: ${d.fuel_day_type})`),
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
  const updatedPlan = await store.saveTrainingPlan(generateWeeklyPlan(profile, weekStart, allEvents, false, { goals: await store.listGoals() }));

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
    reason?: PlanAdjustReason | 'keep_original';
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
  const plan = (await store.getTrainingPlan(weekStart)) ?? generateWeeklyPlan(profile, weekStart, events, false, { goals });

  let structuredOps: PlanDayOperation[] | undefined = Array.isArray(input.changes) ? input.changes : undefined;
  if (!structuredOps && input.move_day) {
    structuredOps = [{ date: input.move_day.from, action: 'swap', to_date: input.move_day.to }];
  }
  const legacyText = typeof input.changes === 'string' ? input.changes : undefined;
  const intent = input.intent ?? legacyText;
  const note = input.note ?? legacyText;

  // Reversible readiness adjustment: restore exact original workout for targetDate
  const wantsKeepOriginal =
    input.reason === 'keep_original' ||
    (typeof input.intent === 'string' && /\bkeep\s+(the\s+)?original\b/i.test(input.intent));
  if (wantsKeepOriginal) {
    const dayIdx = plan.days.findIndex((d) => d.local_date === targetDate);
    if (dayIdx >= 0 && plan.days[dayIdx].readiness_adjustment?.applied) {
      const { day: restoredDay } = revertReadinessAdjustment(plan.days[dayIdx]);
      const nextPlan = {
        ...plan,
        days: plan.days.map((d, idx) => (idx === dayIdx ? restoredDay : d)),
      };
      const savedPlan = await store.saveTrainingPlan(nextPlan);
      const existingReady = await store.getDailyReadiness(targetDate);
      if (existingReady) {
        await store.upsertDailyReadiness({
          ...existingReady,
          primary_source: existingReady.primary_source ?? 'manual',
          adjustment_applied: false,
          rider_kept_original: true,
        });
      }
      const out: ToolOutput = {
        view: 'week-plan',
        relaySummary: true,
        cardSummary: `restored original workout for ${targetDate}: ${restoredDay.workout_title} (${restoredDay.target_duration_min} min)`,
        cardText: 'Restored your original workout for today.',
        text: `Restored original workout for ${targetDate}: ${restoredDay.workout_title} (${restoredDay.target_duration_min} min, fuel: ${restoredDay.fuel_day_type}).`,
        structuredContent: {
          plan: savedPlan,
          today,
          restored_original: true,
          changed_days: [targetDate],
          change_summary: `Restored ${restoredDay.workout_title} (${restoredDay.target_duration_min} min) on ${targetDate}.`,
        },
      };
      await store.saveIdempotent('adjust_plan', input.client_id, out);
      return out;
    }
  }

  const res = applyPlanAdjustment(plan, {
    reason: input.reason === 'keep_original' ? 'schedule' : input.reason,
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

// 9. log_activity (supports single ride, bulk import, and FIT/GPX/TCX original-file ingest with dedupe & silent backfill)
export interface SingleActivityInput {
  started_at?: string;
  local_date?: string;
  title?: string;
  sport?: string;
  duration_min?: number;
  moving_min?: number;
  distance?: number;
  distance_unit?: 'mi' | 'km';
  elevation_gain?: number;
  elevation_unit?: 'm' | 'ft';
  avg_hr_bpm?: number;
  max_hr_bpm?: number;
  avg_power_w?: number;
  np_w?: number;
  max_power_w?: number;
  avg_cadence_rpm?: number;
  calories?: number;
  rpe?: number;
  indoor?: boolean;
  tags?: string[];
  notes?: string;
  source?: string;
  source_record_id?: string;
  raw_payload?: Record<string, unknown>;
  actor?: 'rider' | 'host_assistant' | 'system';
  client_id?: string;
  /** Preferred path: original .fit / .gpx / .tcx file (raw or gzipped) encoded as base64. */
  file_base64?: string;
  file_format?: 'fit' | 'gpx' | 'tcx';
}

function applySilentEffortFallback(
  activity: Omit<import('@pedalcrew/coach-core').ActivityRecord, 'id'>
): Omit<import('@pedalcrew/coach-core').ActivityRecord, 'id'> {
  if (activity.primary_load != null || activity.has_power || activity.has_hr || activity.has_rpe) {
    return activity;
  }
  const est = estimateSilentEffortFromGeometry({
    duration_s: activity.duration_s,
    distance_m: activity.distance_m,
    elevation_gain_m: activity.elevation_gain_m,
  });
  if (!est) return activity;
  return {
    ...activity,
    session_rpe_load: est.session_rpe_load,
    primary_load: est.session_rpe_load,
    load_method: 'srpe',
  };
}

function recomputeMergedMetrics(
  primary: import('@pedalcrew/coach-core').ActivityRecord,
  incoming: Omit<import('@pedalcrew/coach-core').ActivityRecord, 'id'>,
  profile: import('@pedalcrew/coach-core').RiderProfile,
  parsedFile?: ParsedActivityFile | null
): { merged: import('@pedalcrew/coach-core').ActivityRecord; powerCurve: Array<{ duration_s: number; watts: number }>; backfilled: string[] } {
  const preMerged = mergeActivityChannels(primary, incoming);
  const recomputed = computeActivityMetrics(
    {
      duration_s: preMerged.duration_s,
      moving_s: preMerged.moving_s,
      distance_m: preMerged.distance_m,
      elevation_gain_m: preMerged.elevation_gain_m,
      rpe: preMerged.rpe,
      avg_power_w: preMerged.avg_power_w,
      np_w: preMerged.np_w,
      avg_hr_bpm: preMerged.avg_hr_bpm,
      max_hr_bpm: preMerged.max_hr_bpm,
      avg_cadence_rpm: preMerged.avg_cadence_rpm,
      has_gps: preMerged.has_gps,
      power_stream: parsedFile?.power_stream ?? null,
      hr_stream: parsedFile?.hr_stream ?? null,
      cadence_stream: parsedFile?.cadence_stream ?? null,
    },
    profile
  );

  let merged: import('@pedalcrew/coach-core').ActivityRecord = {
    ...preMerged,
    avg_speed_mps: recomputed.avg_speed_mps ?? preMerged.avg_speed_mps ?? null,
    has_power: recomputed.has_power || preMerged.has_power,
    has_hr: recomputed.has_hr || preMerged.has_hr,
    has_cadence: recomputed.has_cadence || preMerged.has_cadence,
    has_gps: recomputed.has_gps || preMerged.has_gps,
    has_rpe: recomputed.has_rpe || preMerged.has_rpe,
    avg_power_w: recomputed.avg_power_w ?? preMerged.avg_power_w ?? null,
    np_w: recomputed.np_w ?? preMerged.np_w ?? null,
    if_ratio: recomputed.if_ratio ?? preMerged.if_ratio ?? null,
    tss: recomputed.tss ?? preMerged.tss ?? null,
    peak_5s_w: recomputed.peak_5s_w ?? preMerged.peak_5s_w ?? null,
    peak_1m_w: recomputed.peak_1m_w ?? preMerged.peak_1m_w ?? null,
    peak_5m_w: recomputed.peak_5m_w ?? preMerged.peak_5m_w ?? null,
    peak_20m_w: recomputed.peak_20m_w ?? preMerged.peak_20m_w ?? null,
    peak_60m_w: recomputed.peak_60m_w ?? preMerged.peak_60m_w ?? null,
    eftp_w: recomputed.eftp_w ?? preMerged.eftp_w ?? null,
    avg_hr_bpm: recomputed.avg_hr_bpm ?? preMerged.avg_hr_bpm ?? null,
    max_hr_bpm: recomputed.max_hr_bpm ?? preMerged.max_hr_bpm ?? null,
    hr_tss: recomputed.hr_tss ?? preMerged.hr_tss ?? null,
    trimp: recomputed.trimp ?? preMerged.trimp ?? null,
    avg_cadence_rpm: recomputed.avg_cadence_rpm ?? preMerged.avg_cadence_rpm ?? null,
    efficiency_factor: recomputed.efficiency_factor ?? preMerged.efficiency_factor ?? null,
    aerobic_decoupling_pct: recomputed.aerobic_decoupling_pct ?? preMerged.aerobic_decoupling_pct ?? null,
    session_rpe_load: recomputed.session_rpe_load ?? preMerged.session_rpe_load ?? null,
    primary_load: recomputed.primary_load ?? preMerged.primary_load ?? null,
    load_method: recomputed.load_method !== 'none' ? recomputed.load_method : preMerged.load_method,
    power_zone_seconds: recomputed.power_zone_seconds ?? preMerged.power_zone_seconds ?? null,
    hr_zone_seconds: recomputed.hr_zone_seconds ?? preMerged.hr_zone_seconds ?? null,
  };

  if (merged.primary_load == null && !merged.has_power && !merged.has_hr && !merged.has_rpe) {
    const est = estimateSilentEffortFromGeometry({
      duration_s: merged.duration_s,
      distance_m: merged.distance_m,
      elevation_gain_m: merged.elevation_gain_m,
    });
    if (est) {
      merged = { ...merged, session_rpe_load: est.session_rpe_load, primary_load: est.session_rpe_load, load_method: 'srpe' };
    }
  }

  const backfilled = listBackfilledFields(primary, merged);
  return { merged, powerCurve: recomputed.power_curve, backfilled };
}

export async function runLogActivity(
  store: PedalCrewStore,
  input: Partial<SingleActivityInput> & {
    activities?: SingleActivityInput[];
    strava_clubs?: Array<{ name: string; url?: string; ride_types?: string[] }>;
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('log_activity', input.client_id);
  if (cached) return cached;

  const profile = await store.getProfile();
  if (Array.isArray(input.strava_clubs) && input.strava_clubs.length > 0) {
    for (const sc of input.strava_clubs) {
      if (!sc?.name?.trim()) continue;
      await store.upsertClubMembership({
        club_name: sc.name.trim(),
        club_url: sc.url?.trim() || null,
        ride_types: normalizeSingleRideTypes(sc.ride_types, ['road']),
        source: 'strava_club',
      });
    }
  }
  const syncInferredRideType = async () => {
    if (profile.ride_type_source === 'rider') return;
    const [acts, mems] = await Promise.all([
      store.listActivities(80),
      store.listClubMemberships(),
    ]);
    const inferred = inferRideTypeFromHistory(acts, mems, profile.gear);
    if (inferred.ride_type && inferred.ride_type !== profile.ride_type) {
      await store.upsertProfile({
        ride_type: inferred.ride_type,
        ride_type_source: inferred.source ?? 'inferred_history',
        ride_type_inferred_from: inferred.inferred_from as unknown as Record<string, unknown>,
        field_provenance: {
          ...(profile.field_provenance ?? {}),
          ride_type: {
            source: 'inferred',
            inferred_from: inferred.source === 'inferred_clubs' ? 'club_memberships' : 'ride_history',
            updated_at: new Date().toISOString(),
          },
        },
      });
    }
  };
  const batch = Array.isArray(input.activities) && input.activities.length > 0 ? input.activities : null;

  const buildNormalized = (item: SingleActivityInput) => {
    let parsedFile: ParsedActivityFile | null = null;
    if (item.file_base64 && item.file_base64.trim().length > 0) {
      const bytes = decodeBase64ActivityBytes(item.file_base64);
      parsedFile = parseActivityFileBytes(bytes, {
        formatHint: item.file_format,
        timezone: profile.timezone,
      });
    }

    const localDate = item.local_date ?? parsedFile?.local_date ?? todayIsoInTz(profile.timezone);
    const startedAt = item.started_at ?? parsedFile?.started_at ?? `${localDate}T16:00:00Z`;
    const distUnit = item.distance_unit ?? (profile.unit_system === 'metric' ? 'km' : 'mi');
    const distanceM =
      item.distance != null
        ? Math.round(item.distance * (distUnit === 'mi' ? METERS_PER_MILE : 1000))
        : (parsedFile?.distance_m ?? null);

    const elevUnit = item.elevation_unit ?? 'm';
    const elevGainM =
      item.elevation_gain != null
        ? Math.round(item.elevation_gain * (elevUnit === 'ft' ? 0.3048 : 1) * 10) / 10
        : (parsedFile?.elevation_gain_m ?? null);

    const durationS =
      typeof item.duration_min === 'number' && item.duration_min > 0
        ? Math.max(60, Math.round(item.duration_min * 60))
        : (parsedFile?.duration_s ?? 0);
    if (durationS <= 0) {
      throw new Error('Either duration_min or a valid file_base64 (.fit/.gpx/.tcx) is required to log a ride.');
    }
    const movingS =
      typeof item.moving_min === 'number' && item.moving_min > 0
        ? Math.max(60, Math.round(item.moving_min * 60))
        : (parsedFile?.moving_s ?? durationS);

    const resolvedSource = item.source ?? (parsedFile ? 'strava' : 'manual');
    const resolvedActor = item.actor ?? (resolvedSource !== 'manual' ? 'host_assistant' : 'rider');

    const normalized = normalizeActivityIngest(
      {
        user_id: store.userId,
        source: resolvedSource,
        source_record_id: item.source_record_id ?? item.client_id ?? null,
        started_at: startedAt,
        local_date: localDate,
        sport: item.sport ?? parsedFile?.sport ?? 'cycling',
        indoor: item.indoor ?? parsedFile?.indoor ?? false,
        title: item.title ?? parsedFile?.title ?? 'Logged Ride',
        tags: item.tags ?? [],
        duration_s: durationS,
        moving_s: movingS,
        distance_m: distanceM,
        elevation_gain_m: elevGainM,
        avg_hr_bpm: item.avg_hr_bpm ?? parsedFile?.avg_hr_bpm ?? null,
        max_hr_bpm: item.max_hr_bpm ?? parsedFile?.max_hr_bpm ?? null,
        avg_power_w: item.avg_power_w ?? parsedFile?.avg_power_w ?? null,
        np_w: item.np_w ?? parsedFile?.np_w ?? null,
        max_power_w: item.max_power_w ?? parsedFile?.max_power_w ?? null,
        avg_cadence_rpm: item.avg_cadence_rpm ?? parsedFile?.avg_cadence_rpm ?? null,
        calories: item.calories ?? parsedFile?.calories ?? null,
        rpe: item.rpe ?? null,
        has_gps: parsedFile?.has_gps ?? Boolean(distanceM && !item.indoor),
        power_stream: parsedFile?.power_stream ?? null,
        hr_stream: parsedFile?.hr_stream ?? null,
        cadence_stream: parsedFile?.cadence_stream ?? null,
        notes: item.notes ?? null,
        raw_payload: item.raw_payload ?? (parsedFile ? { format: parsedFile.format, sample_count: parsedFile.sample_count } : (item as unknown as Record<string, unknown>)),
        ingested_at: new Date().toISOString(),
        actor: resolvedActor,
      },
      profile
    );

    normalized.activity = applySilentEffortFallback(normalized.activity);
    return { normalized, parsedFile };
  };

  const upsertOne = async (
    item: SingleActivityInput,
    existing: import('@pedalcrew/coach-core').ActivityRecord[]
  ): Promise<{
    kind: 'inserted' | 'updated' | 'skipped';
    activity: import('@pedalcrew/coach-core').ActivityRecord;
    streamsSaved: boolean;
    backfilledFields: string[];
  }> => {
    const { normalized, parsedFile } = buildNormalized(item);
    const dup = findDuplicateActivity(
      {
        started_at: normalized.activity.started_at,
        duration_s: normalized.activity.duration_s,
        source: normalized.activity.source,
        source_record_id: normalized.activity.source_record_id,
        local_date: normalized.activity.local_date,
        distance_m: normalized.activity.distance_m,
      },
      existing
    );

    if (dup) {
      const { merged, powerCurve, backfilled } = recomputeMergedMetrics(dup, normalized.activity, profile, parsedFile);
      if (backfilled.length > 0 || parsedFile) {
        const updated = await store.updateActivity(dup.id, merged, powerCurve);
        let streamsSaved = false;
        if (parsedFile) {
          await store.saveActivityStream({
            activity_id: updated.id,
            file_format: parsedFile.format,
            rawBytes: parsedFile.rawBytes,
            sample_count: parsedFile.sample_count,
            streams: parsedFile.streams as Record<string, unknown>,
          });
          streamsSaved = true;
        }
        const idx = existing.findIndex((a) => a.id === dup.id);
        if (idx >= 0) existing[idx] = updated;
        return { kind: 'updated', activity: updated, streamsSaved, backfilledFields: backfilled };
      }
      return { kind: 'skipped', activity: dup, streamsSaved: false, backfilledFields: [] };
    }

    const saved = await store.insertActivity(normalized.activity, normalized.power_curve);
    let streamsSaved = false;
    if (parsedFile) {
      await store.saveActivityStream({
        activity_id: saved.id,
        file_format: parsedFile.format,
        rawBytes: parsedFile.rawBytes,
        sample_count: parsedFile.sample_count,
        streams: parsedFile.streams as Record<string, unknown>,
      });
      streamsSaved = true;
    }
    existing.unshift(saved);
    return { kind: 'inserted', activity: saved, streamsSaved, backfilledFields: [] };
  };

  const buildNoteFor = async (act: import('@pedalcrew/coach-core').ActivityRecord | null) => {
    if (!act) return null;
    const [goals, plan, picks] = await Promise.all([
      store.listGoals(),
      store.getTrainingPlan(isoWeekStart(act.local_date)),
      store.listRideOptionPicks({ limit: 30 }),
    ]);
    const tomorrow = addDaysIso(act.local_date, 1);
    const nextDay = plan?.days.find((d) => d.local_date === tomorrow) ?? null;
    const matchedPick = picks.find((p) => p.plan_date === act.local_date && p.prescription) ?? null;
    const planDayPresc = plan?.days.find((d) => d.local_date === act.local_date)?.prescription ?? null;
    const activePresc = matchedPick?.prescription ?? planDayPresc ?? null;
    const note = buildPostRideNote(act, profile, goals, nextDay, activePresc);
    if (matchedPick && note.adherence_status && note.adherence_line) {
      await store.updateRideOptionPickAdherence(matchedPick.id, {
        adherence_status: note.adherence_status,
        adherence_summary: note.adherence_line,
        adherence_detail: note.adherence_detail ?? {},
        matched_activity_id: act.id,
      });
    }
    return note;
  };

  if (batch) {
    const existing = await store.listActivities(500);
    const savedList: import('@pedalcrew/coach-core').ActivityRecord[] = [];
    const updatedList: import('@pedalcrew/coach-core').ActivityRecord[] = [];
    let skippedDuplicates = 0;
    let streamsSavedCount = 0;

    for (const item of batch) {
      const res = await upsertOne(item, existing);
      if (res.kind === 'inserted') savedList.push(res.activity);
      else if (res.kind === 'updated') updatedList.push(res.activity);
      else skippedDuplicates += 1;
      if (res.streamsSaved) streamsSavedCount += 1;
    }

    const batchSource = batch[0]?.source ?? 'strava';
    if (batchSource !== 'manual') {
      await store.recordRideSync(batchSource);
    }

    const latest = savedList[0] ?? updatedList[0] ?? existing[0] ?? null;
    const postRideNote = savedList.length > 0 || updatedList.length > 0 ? await buildNoteFor(latest) : null;

    const parts: string[] = [];
    if (savedList.length > 0) parts.push(`Imported ${savedList.length} ride${savedList.length === 1 ? '' : 's'}`);
    if (updatedList.length > 0) parts.push(`updated ${updatedList.length} existing ride${updatedList.length === 1 ? '' : 's'} with full data`);
    if (skippedDuplicates > 0) parts.push(`${skippedDuplicates} already logged`);
    const summaryLine = parts.length > 0 ? `${parts.join(', ')}.` : 'No new rides to import.';
    const text = postRideNote ? `${summaryLine}\n\n${postRideNote.plain_text}` : summaryLine;

    const out: ToolOutput = {
      view: 'activity-logged',
      cardText: `${summaryLine} Looks right, or tell me what to change.`,
      text,
      structuredContent: {
        activity: latest,
        activities: [...savedList, ...updatedList],
        imported_count: savedList.length,
        updated_count: updatedList.length,
        skipped_duplicates: skippedDuplicates,
        streams_saved: streamsSavedCount > 0,
        unit_system: profile.unit_system,
        ...(postRideNote ? { post_ride_note: postRideNote } : {}),
      },
    };
    await store.recordAuditEvent({
      event_type: 'activity_logged',
      source: batchSource,
      actor: batch[0]?.actor ?? (batchSource !== 'manual' ? 'host_assistant' : 'rider'),
      tool_name: 'log_activity',
      entity_type: 'activities',
      entity_id: latest?.id ?? null,
      detail: {
        batch: true,
        imported_count: savedList.length,
        updated_count: updatedList.length,
        skipped_duplicates: skippedDuplicates,
        streams_saved: streamsSavedCount,
      },
    });
    await store.saveIdempotent('log_activity', input.client_id, out);
    return out;
  }

  const existing = await store.listActivities(200);
  const res = await upsertOne(input as SingleActivityInput, existing);
  if (res.activity.source !== 'manual') {
    await store.recordRideSync(res.activity.source);
  }
  const postRideNote = await buildNoteFor(res.activity);

  if (res.kind === 'skipped') {
    const out: ToolOutput = {
      view: 'activity-logged',
      cardText: 'That ride was already logged.',
      text: `Ride "${res.activity.title}" (${res.activity.local_date}) was already logged with all current fields.`,
      structuredContent: {
        activity: res.activity,
        imported_count: 0,
        updated_count: 0,
        skipped_duplicates: 1,
        streams_saved: false,
        unit_system: profile.unit_system,
        ...(postRideNote ? { post_ride_note: postRideNote } : {}),
      },
    };
    await syncInferredRideType();
    await store.saveIdempotent('log_activity', input.client_id, out);
    return out;
  }

  await syncInferredRideType();

  const headline =
    res.kind === 'updated'
      ? `Updated "${res.activity.title}" (${res.activity.local_date}) with full ride data.`
      : `Logged "${res.activity.title}" (${res.activity.local_date}).`;
  const text = postRideNote ? `${headline}\n\n${postRideNote.plain_text}` : headline;

  await store.recordAuditEvent({
    event_type: res.kind === 'updated' ? 'activity_updated' : 'activity_logged',
    source: res.activity.source,
    actor: res.activity.actor ?? 'rider',
    tool_name: 'log_activity',
    entity_type: 'activities',
    entity_id: res.activity.id,
    detail: {
      batch: false,
      title: res.activity.title,
      local_date: res.activity.local_date,
      streams_saved: res.streamsSaved,
      backfilled_fields: res.backfilledFields,
    },
  });

  const out: ToolOutput = {
    view: 'activity-logged',
    cardText: res.kind === 'updated' ? 'Ride updated with full details. Looks right, or tell me what to change.' : 'Ride logged. Looks right, or tell me what to change.',
    text,
    structuredContent: {
      activity: res.activity,
      imported_count: res.kind === 'inserted' ? 1 : 0,
      updated_count: res.kind === 'updated' ? 1 : 0,
      skipped_duplicates: 0,
      streams_saved: res.streamsSaved,
      unit_system: profile.unit_system,
      ...(postRideNote ? { post_ride_note: postRideNote } : {}),
    },
  };
  await store.saveIdempotent('log_activity', input.client_id, out);
  return out;
}

// 10. log_measurement (unified observation ingest — supports single readings, source payloads, and batch observations[])
export async function runLogMeasurement(
  store: PedalCrewStore,
  input: {
    type_code?: string;
    value?: number;
    unit?: string;
    text_value?: string;
    notes?: string;
    components?: Record<string, unknown>;
    value_json?: Record<string, unknown>;
    value_bool?: boolean;
    start_at?: string;
    end_at?: string;
    local_date?: string;
    source?: string;
    source_record_id?: string;
    device?: string;
    confidence?: number | 'clinical' | 'measured' | 'estimated' | 'self_reported';
    raw_payload?: Record<string, unknown>;
    raw_file_path?: string;
    payload?: Record<string, unknown>;
    observations?: Array<Record<string, unknown>>;
    metadata?: Record<string, unknown>;
    actor?: 'rider' | 'host_assistant' | 'system';
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('log_measurement', input.client_id);
  if (cached) return cached;

  const profile = await store.getProfile();
  const localDate = input.local_date ?? todayIsoInTz(profile.timezone);
  const resolvedSource = input.source ?? 'manual';
  const resolvedActor = input.actor ?? (resolvedSource !== 'manual' ? 'host_assistant' : 'rider');

  const adapterPayload: Record<string, unknown> = input.payload
    ? {
        ...input.payload,
        ...(input.local_date ? { local_date: input.local_date } : {}),
        ...(input.source_record_id ? { source_record_id: input.source_record_id } : {}),
        ...(input.device ? { device: input.device } : {}),
        ...(input.raw_file_path ? { raw_file_path: input.raw_file_path } : {}),
      }
    : (input as unknown as Record<string, unknown>);

  const canonicalItems = normalizeObservationsForSource(resolvedSource, adapterPayload, {
    defaultLocalDate: localDate,
    defaultStartAt: input.start_at ?? new Date().toISOString(),
    actor: resolvedActor,
    device: input.device ?? null,
    rawFilePath: input.raw_file_path ?? null,
  });

  if (canonicalItems.length === 0) {
    throw new Error('No valid observations could be normalized from input. Provide type_code, observations[], or a source payload.');
  }

  // Preserve explicit raw_payload when provided on top-level single calls
  if (input.raw_payload) {
    for (const item of canonicalItems) {
      item.raw_payload = input.raw_payload;
    }
  }

  const { saved, deduped, primaryChanged } = await store.upsertObservations(canonicalItems);
  const first = saved[0];

  // Update rider profile weight when a primary weight observation is logged
  const weightObs = saved.find(
    (o) => (o.type_code === 'weight_kg' || o.type_code === 'weight') && o.is_primary && o.value_num != null
  );
  if (weightObs && weightObs.value_num != null) {
    const curProf = await store.getProfile();
    await store.upsertProfile({
      weight_kg: weightObs.value_num,
      field_provenance: {
        ...(curProf.field_provenance ?? {}),
        weight_kg: {
          source: resolvedSource === 'manual' ? 'rider' : 'inferred',
          inferred_from: `observation:${resolvedSource}`,
          updated_at: new Date().toISOString(),
        },
      },
    });
  }

  await store.recordAuditEvent({
    event_type: 'measurement_logged',
    source: resolvedSource,
    actor: resolvedActor,
    tool_name: 'log_measurement',
    entity_type: 'observations',
    entity_id: first.id,
    detail: {
      count: saved.length,
      type_codes: saved.map((o) => o.type_code),
      local_date: first.local_date,
      deduped,
      primary_changed: primaryChanged,
      has_raw_payload: Boolean(first.raw_payload),
    },
  });

  // Legacy-shaped alias for existing callers expecting structuredContent.measurement
  const compatMeasurement = {
    id: first.id,
    user_id: first.user_id,
    local_date: first.local_date,
    recorded_at: first.start_at,
    type_code: first.type_code,
    value: first.value_num ?? null,
    unit: first.unit ?? null,
    text_value: first.value_text ?? null,
    source: first.source,
    source_record_id: first.source_record_id ?? null,
    raw_payload: first.raw_payload ?? null,
    ingested_at: first.ingested_at,
    metadata: first.metadata,
    actor: first.actor,
  };

  const summaryText =
    saved.length === 1
      ? `Logged ${first.type_code} on ${first.local_date}${first.value_num != null ? `: ${first.value_num} ${first.unit ?? ''}` : ''}${first.value_text ? ` — ${first.value_text}` : ''}.`
      : `Logged ${saved.length} observations (${saved.map((o) => o.type_code).join(', ')}) from ${resolvedSource} on ${first.local_date}.`;

  const out: ToolOutput = {
    view: 'activity-logged',
    cardText: 'Logged. Looks right, or tell me what to change.',
    text: summaryText,
    structuredContent: {
      measurement: compatMeasurement,
      observations: saved,
      deduped,
      primary_changed: primaryChanged,
    },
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
    fallback_delay_min?: number;
    timezone?: string;
    email_fallback_enabled?: boolean;
    weekly_email_enabled?: boolean;
    weekly_digest_enabled?: boolean;
    pre_ride_email_enabled?: boolean;
    morning_brief_routine_enabled?: boolean;
    evening_ride_check_routine_enabled?: boolean;
    weekend_preview_routine_enabled?: boolean;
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
    ...(input.fallback_delay_min !== undefined ? { fallback_delay_min: input.fallback_delay_min } : {}),
    ...(input.email_fallback_enabled !== undefined ? { email_fallback_enabled: input.email_fallback_enabled } : {}),
    ...(input.weekly_email_enabled !== undefined ? { weekly_email_enabled: input.weekly_email_enabled } : {}),
    ...(input.weekly_digest_enabled !== undefined ? { weekly_digest_enabled: input.weekly_digest_enabled } : {}),
    ...(input.pre_ride_email_enabled !== undefined ? { pre_ride_email_enabled: input.pre_ride_email_enabled } : {}),
    ...(input.morning_brief_routine_enabled !== undefined ? { morning_brief_routine_enabled: input.morning_brief_routine_enabled } : {}),
    ...(input.evening_ride_check_routine_enabled !== undefined ? { evening_ride_check_routine_enabled: input.evening_ride_check_routine_enabled } : {}),
    ...(input.weekend_preview_routine_enabled !== undefined ? { weekend_preview_routine_enabled: input.weekend_preview_routine_enabled } : {}),
    ...(input.paused_until !== undefined ? { paused_until: input.paused_until } : {}),
  });

  const disabledRoutines: string[] = [];
  if (input.morning_brief_routine_enabled === false) disabledRoutines.push('morning_brief');
  if (input.evening_ride_check_routine_enabled === false) disabledRoutines.push('evening_ride_check');
  if (input.weekend_preview_routine_enabled === false) disabledRoutines.push('weekend_preview');
  const hostActionNote =
    disabledRoutines.length > 0
      ? ` Host action: delete/disable these scheduled routine(s) in your scheduler now: ${disabledRoutines.join(', ')}.`
      : '';

  const out: ToolOutput = {
    view: 'preferences-saved',
    cardText: `Preferences saved.${hostActionNote}`,
    text: `Preferences updated: brief at ${prefs.brief_time_local}, morning email fallback ${prefs.email_fallback_enabled ? 'on' : 'off'}, pre-ride emails ${prefs.pre_ride_email_enabled !== false ? 'on' : 'off'}, weekly email ${prefs.weekly_email_enabled ? 'on' : 'off'}, morning routine ${prefs.morning_brief_routine_enabled !== false ? 'on' : 'off'}, evening ride check ${prefs.evening_ride_check_routine_enabled !== false ? 'on' : 'off'}, weekend preview ${prefs.weekend_preview_routine_enabled !== false ? 'on' : 'off'}${prefs.paused_until ? `, paused until ${prefs.paused_until}` : ''}.${hostActionNote}`,
    structuredContent: {
      preferences: prefs,
      ...(disabledRoutines.length > 0 ? { host_delete_routines: disabledRoutines } : {}),
    },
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

// 12a. get_sync_status (tells scheduled routines & the host what's new + signed file upload URL)
export async function runGetSyncStatus(
  store: PedalCrewStore,
  input: { mark_checked?: boolean; source?: string } = {}
): Promise<ToolOutput> {
  const [profile, prefs, activities, connections] = await Promise.all([
    store.getProfile(),
    store.getPrefs(),
    store.listActivities(15),
    store.listConnections(),
  ]);

  let lastSyncAt = prefs.last_ride_sync_at ?? null;
  let lastSyncSource = prefs.last_ride_sync_source ?? null;

  if (input.mark_checked) {
    lastSyncSource = input.source ?? 'strava';
    lastSyncAt = await store.recordRideSync(lastSyncSource);
  }

  const todayIso = todayIsoInTz(profile.timezone);
  const latestAct = activities[0] ?? null;
  const sevenDaysAgo = addDaysIso(todayIso, -7);
  // Start from the latest activity's date (so same-day rides or summary-only rides can be quietly upgraded with a file), capped to 7 days back
  const checkFromDate =
    latestAct?.local_date && latestAct.local_date > sevenDaysAgo ? latestAct.local_date : sevenDaysAgo;

  const uploadToken = signActivityUploadToken(store.userId, 3600);
  const activityUploadUrl = `${appBaseUrl()}/api/activities/upload?token=${encodeURIComponent(uploadToken)}`;

  const intervalsConn = connections.find((c) => c.provider === 'intervals_icu');
  const intervalsConnected = intervalsConn?.status === 'connected';
  const intervalsConfigured = isIntervalsOAuthConfigured();
  const intervalsConnectUrl = `${appBaseUrl()}/connect/intervals`;

  const accountStatuses = await store.listRideAccountStatuses();
  const automationPaths = resolveAutomationPaths(accountStatuses);
  const autoProviderLabel =
    automationPaths.ride_pull_path === 'strava'
      ? 'Strava (ready; Garmin Connect fallback)'
      : automationPaths.ride_pull_path === 'garmin_connect'
        ? 'Garmin Connect (ready)'
        : 'Strava (or Garmin Connect as fallback)';
  const routines = buildRecommendedRoutines(profile.timezone, prefs.brief_time_local || '07:00', autoProviderLabel, profile.city);

  const syncStatus = {
    last_activity_at: latestAct?.started_at ?? null,
    last_activity_date: latestAct?.local_date ?? null,
    last_activity_title: latestAct?.title ?? null,
    last_sync_at: lastSyncAt,
    last_sync_source: lastSyncSource,
    check_from_date: checkFromDate,
    check_to_date: todayIso,
  };

  const text = [
    `Check rides from ${checkFromDate} through ${todayIso}.`,
    latestAct ? `Last logged ride: "${latestAct.title || 'Ride'}" on ${latestAct.local_date}.` : 'No rides logged yet.',
    lastSyncAt ? `Last sync check: ${lastSyncAt} (${lastSyncSource || 'strava'}).` : 'No sync check recorded yet.',
    `Preferred upload URL (1h): POST original .fit/.gpx/.tcx binary to ${activityUploadUrl} (or pass file_base64 to log_activity).`,
    intervalsConnected
      ? `Intervals.icu instant push: connected (${intervalsConn?.external_athlete_name || intervalsConn?.external_athlete_id || 'active'}).`
      : intervalsConfigured
        ? `Intervals.icu instant push: available at ${intervalsConnectUrl}.`
        : 'Default sync: daily Strava ride check via your chat app.',
  ].join('\n');

  return {
    view: 'sources-status',
    cardText: `Sync window: ${checkFromDate} to ${todayIso}. Use the evening ride check to pull new rides automatically.`,
    text,
    structuredContent: {
      sync_status: syncStatus,
      check_from_date: checkFromDate,
      check_to_date: todayIso,
      activity_upload_url: activityUploadUrl,
      recent_activities: activities.slice(0, 5).map((a) => ({
        id: a.id,
        local_date: a.local_date,
        started_at: a.started_at,
        title: a.title,
        duration_s: a.duration_s,
        source: a.source,
      })),
      connections,
      intervals_icu: {
        connected: intervalsConnected,
        athlete_name: intervalsConn?.external_athlete_name ?? null,
        last_synced_at: intervalsConn?.last_synced_at ?? null,
        oauth_configured: intervalsConfigured,
        connect_url: intervalsConnectUrl,
      },
      intervals_oauth_configured: intervalsConfigured,
      intervals_connect_url: intervalsConnectUrl,
      recommended_routine: routines[1],
      recommended_routines: routines,
    },
  };
}

// 12. connect_source (daily Strava/Garmin chat-app pull + optional one-tap Intervals.icu OAuth)
export async function runConnectSource(
  store: PedalCrewStore,
  input: { provider: 'strava' | 'garmin' | 'intervals_icu' | 'withings' | 'whoop' | 'oura'; action: 'status' | 'start' | 'revoke' }
): Promise<ToolOutput> {
  const [profile, prefs] = await Promise.all([store.getProfile(), store.getPrefs()]);
  const providerName =
    input.provider === 'intervals_icu'
      ? 'Intervals.icu'
      : input.provider === 'garmin'
        ? 'Garmin Connect'
        : input.provider === 'strava'
          ? 'Strava'
          : input.provider.charAt(0).toUpperCase() + input.provider.slice(1);

  const intervalsConfigured = isIntervalsOAuthConfigured();
  const intervalsConnectUrl = `${appBaseUrl()}/connect/intervals`;

  if (input.action === 'revoke') {
    if (input.provider === 'intervals_icu') {
      await store.revokeIntervalsOAuth();
    } else {
      await store.upsertConnection(input.provider, 'revoked');
      await store.recordAuditEvent({
        event_type: 'source_disconnected',
        source: input.provider,
        actor: 'rider',
        tool_name: 'connect_source',
        entity_type: 'external_connections',
        entity_id: input.provider,
        detail: { provider: input.provider },
      });
    }
    const connections = await store.listConnections();
    return {
      view: 'sources-status',
      cardText: `Disconnected ${providerName}.`,
      text: `Disconnected ${providerName}.`,
      structuredContent: {
        provider: input.provider,
        connections,
        intervals_oauth_configured: intervalsConfigured,
        intervals_connect_url: intervalsConnectUrl,
      },
    };
  }

  const routines = buildRecommendedRoutines(profile.timezone, prefs.brief_time_local || '07:00');
  const uploadToken = signActivityUploadToken(store.userId, 3600);
  const activityUploadUrl = `${appBaseUrl()}/api/activities/upload?token=${encodeURIComponent(uploadToken)}`;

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

    if (input.provider === 'intervals_icu' && intervalsConfigured) {
      const summary = `Connect Intervals.icu in one tap at ${intervalsConnectUrl} for instant ride pickup and automatic post-ride notes (Pedal Crew stores only a revocable OAuth token, never your password).`;
      return {
        view: 'sources-status',
        cardText: 'Open the Intervals.icu connect link to turn on instant ride pickup.',
        text: summary,
        structuredContent: {
          provider: 'intervals_icu',
          provider_label: 'Intervals.icu',
          summary,
          auth_mode: 'oauth',
          intervals_oauth_configured: true,
          intervals_connect_url: intervalsConnectUrl,
          requires_api_key: false,
          recommended_routines: routines,
        },
      };
    }

    const summary =
      `Pedal Crew never asks for your passwords or API keys. Set up the daily evening ride check in your chat app so it opens ${providerName} in your logged-in browser, downloads the original .fit file (or reads full ride stats), and logs new rides automatically.`;
    return {
      view: 'sources-status',
      cardText: `Ready to set up your daily ${providerName} ride check.`,
      text: summary,
      structuredContent: {
        provider: input.provider,
        provider_label: providerName,
        summary,
        auth_mode: 'chat_app_pull',
        intervals_oauth_configured: intervalsConfigured,
        intervals_connect_url: intervalsConnectUrl,
        requires_api_key: false,
        activity_upload_url: activityUploadUrl,
        recommended_routine: routines[1],
        recommended_routines: routines,
      },
      next_actions: [
        {
          type: 'chat_app_pull_rides',
          provider: input.provider,
          target_tool: 'log_activity',
          batch_supported: true,
          deduped: true,
          label: `Set up daily evening ride check from ${providerName}`,
        },
      ],
    };
  }

  const connections = await store.listConnections();
  return {
    view: 'sources-status',
    cardText: 'Here are your ride sources and automatic sync options.',
    text:
      connections.length > 0
        ? connections.map((c) => `${c.provider}: ${c.status}`).join(', ')
        : 'Default sync: daily evening Strava ride check through your chat app (zero passwords held). 30/15 Coach workouts & chat logs work out of the box.',
    structuredContent: {
      connections,
      built_in_sources: ['thirty_fifteen', 'manual', 'email_reply'],
      auth_mode: 'chat_app_pull',
      intervals_oauth_configured: intervalsConfigured,
      intervals_connect_url: intervalsConnectUrl,
      recommended_routine: routines[1],
      recommended_routines: routines,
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

  const fileName = `exports/pedalcrew-export-${riderLocalDate()}.zip`;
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
        observations: bundle.observations.length,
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

// 20. get_ride_brief
export async function runGetRideBrief(
  store: PedalCrewStore,
  input: RideDetailPatchInput & { send_email?: boolean } = {}
): Promise<ToolOutput> {
  const [{ brief, pickId, eventId }, accountStatuses] = await Promise.all([
    buildLivePreRideBrief(store, input),
    store.listRideAccountStatuses(),
  ]);

  let emailSentConfirmation: string | null = null;
  let emailSent = false;
  if (input.send_email) {
    const emailRes = await store.sendPreRideBriefEmailNow(brief);
    if (emailRes.sent && emailRes.to) {
      emailSent = true;
      emailSentConfirmation = `Sent to ${emailRes.to} — the card below has the same briefing.`;
      const sentIso = new Date().toISOString();
      if (pickId) {
        await store.updateRideOptionPickDetails(pickId, { day_before_brief_sent_at: sentIso });
      }
      if (eventId) {
        await store.upsertEvent({ id: eventId, title: brief.ride.title, event_date: brief.date, day_before_brief_sent_at: sentIso });
      }
    } else if (emailRes.alreadySent && emailRes.to) {
      emailSent = true;
      emailSentConfirmation = `Already sent to ${emailRes.to} a moment ago — the card below has the same briefing.`;
    } else {
      emailSentConfirmation = `Couldn’t send the email right now (${emailRes.skippedReason || 'no email on account'}) — the full briefing is in the card below.`;
    }
  }
  const automationPaths = resolveAutomationPaths(accountStatuses);
  const summary = buildPreRideBriefSummaryText(brief);
  const chosenGarminPathNote =
    automationPaths.garmin_route_path === 'rwgps_send_to_garmin'
      ? ' [Auto-selected path: Ride with GPS is ready & linked to Garmin — open route_url on ridewithgps.com and click Send to Garmin.]'
      : automationPaths.garmin_route_path === 'garmin_connect_gpx_import'
        ? ' [Auto-selected path: Garmin Connect is ready — import Pedal Crew’s signed GPX into Garmin Connect → Courses.]'
        : ' [No Garmin route account is marked ready yet — you can call get_account_setup or sign in once via your secure login flow.]';

  const missingNote = brief.route.missing_route_details
    ? ' [Action needed before briefing: distance/route is missing — fetch distance, climbing, and RideWithGPS/Strava route link from the event page and call update_ride_details.]'
    : '';

  const morningNeeded = Boolean(brief.morning_weather_change?.changed);
  const text = input.check_morning_update
    ? morningNeeded
      ? `If the Pedal Crew card rendered above, don't restate it. If no card is visible (e.g. scheduled task), summarize this for the rider: ${brief.morning_weather_change!.summary} | Updated kit: ${brief.kit_advice.join(' ')}`
      : `No morning weather update needed for ${brief.ride.title} (${brief.date}) — forecast is steady since last night. Stay quiet.`
    : `${emailSentConfirmation ? emailSentConfirmation + ' ' : ''}If the Pedal Crew card rendered above, don't restate it. If no card is visible (e.g. scheduled task), summarize this for the rider: ${summary}${missingNote}${chosenGarminPathNote}${brief.route.gpx_download_url || brief.ride.route_url ? ' [Garmin route push rule: ' + "Do this yourself in your own browser — NEVER hand the click back to the rider. Order of attempts: (1) If signed in to ridewithgps.com (ask the rider once for a one-time secure sign-in and remember it), open route_url and click its \"Send to Garmin\" button (uses RWGPS linked to Garmin). (2) Otherwise, get the route GPX (RWGPS export, or Pedal Crew’s signed gpx_download_url if already supplied) and import it into Garmin Connect → Courses (connect.garmin.com/modern/courses). Once saved, confirm: \"Saved — it’ll appear on your device at next sync.\"" + ']' : ''}`;

  const nextActions: NextAction[] = [];
  if (brief.route.gpx_download_url || brief.ride.route_url) {
    nextActions.push({
      type: 'send_route_to_garmin',
      gpx_url: brief.route.gpx_download_url ?? null,
      route_url: brief.ride.route_url ?? null,
      route_title: brief.ride.title,
      plan_date: brief.date,
      label: 'Send route to my Garmin',
    });
  }

  return {
    view: 'ride-brief',
    text,
    cardText: text,
    structuredContent: {
      date: brief.date,
      is_key_ride: brief.is_key_ride,
      missing_route_details: brief.route.missing_route_details,
      morning_update_needed: morningNeeded,
      morning_weather_change: brief.morning_weather_change ?? null,
      gpx_download_url: brief.route.gpx_download_url ?? null,
      route_url: brief.ride.route_url ?? null,
      summary,
      ...(emailSentConfirmation ? { email_sent: emailSent, email_sent_confirmation: emailSentConfirmation } : {}),
      brief,
      automation_paths: automationPaths,
      next_actions: nextActions,
    },
    next_actions: nextActions,
  };
}

// 21. update_ride_details
export async function runUpdateRideDetails(
  store: PedalCrewStore,
  input: RideDetailPatchInput & { date: string }
): Promise<ToolOutput> {
  return runGetRideBrief(store, { ...input, persist_details: true });
}

// 22. get_account_setup
export async function runGetAccountSetup(
  store: PedalCrewStore,
  input: { services?: string[]; context?: string } = {}
): Promise<ToolOutput> {
  const [profile, activities, memberships, savedStatuses, picks] = await Promise.all([
    store.getProfile(),
    store.listActivities(40),
    store.listClubMemberships(),
    store.listRideAccountStatuses(),
    store.listRideOptionPicks({ limit: 30 }),
  ]);
  const areaKey = profile.city ? normalizeCityKey(profile.city) : '';
  const localClubs = areaKey ? await store.listLocalClubs(areaKey) : [];

  const items = buildAccountSetupItems({ profile, activities, memberships, savedStatuses, picks, localClubs });
  const filtered =
    input.services && input.services.length > 0
      ? items.map((item) => ({
          ...item,
          default_selected: input.services!.some((s) => s.toLowerCase() === item.service),
        }))
      : items;

  const automationPaths = resolveAutomationPaths(savedStatuses);
  const statusLine = filtered
    .map((i) => `${i.label}: ${i.status.replace(/_/g, ' ')}${i.linked_to.length ? ` (linked to ${i.linked_to.join(', ')})` : ''}`)
    .join(' · ');

  const summary = `Ride account automation (${filtered.length} services): ${statusLine}. Auto paths: ride pulls → ${automationPaths.ride_pull_path}; Garmin routes → ${automationPaths.garmin_route_path}.`;

  return {
    view: 'account-setup',
    text: `If the Pedal Crew card rendered above, don't restate it. If no card is visible (e.g. scheduled task), summarize this for the rider: ${summary} | Host setup instructions: ${HOST_ACCOUNT_SETUP_INSTRUCTIONS}`,
    cardText: 'Pick which accounts you want your chat app to handle, or tell me what to change.',
    structuredContent: {
      context: input.context ?? null,
      services: filtered,
      automation_paths: automationPaths,
      host_instructions: HOST_ACCOUNT_SETUP_INSTRUCTIONS,
      summary,
    },
  };
}

// 23. report_account_status
export async function runReportAccountStatus(
  store: PedalCrewStore,
  input: {
    service: string;
    status: RideAccountServiceStatus;
    linked_to?: string[];
    service_label?: string;
    service_url?: string;
    capabilities?: RideAccountCapability[];
    checked_at?: string;
  }
): Promise<ToolOutput> {
  const svcKey = input.service.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
  const defaults: Record<string, { label: string; url: string; caps: RideAccountCapability[] }> = {
    strava: { label: 'Strava', url: 'https://www.strava.com', caps: ['ride_pulls'] },
    garmin_connect: { label: 'Garmin Connect', url: 'https://connect.garmin.com', caps: ['ride_pulls', 'routes_to_garmin'] },
    ride_with_gps: { label: 'Ride with GPS', url: 'https://ridewithgps.com', caps: ['routes_to_garmin'] },
    cascade_bicycle_club: { label: 'Cascade Bicycle Club', url: 'https://cascade.org', caps: ['event_signups'] },
  };
  const def = defaults[svcKey];
  const saved = await store.upsertRideAccountStatus({
    service: svcKey,
    service_label: input.service_label?.trim() || def?.label || input.service.trim(),
    service_url: input.service_url ?? def?.url ?? null,
    capabilities: input.capabilities ?? def?.caps ?? ['event_signups'],
    status: input.status,
    linked_to: (input.linked_to ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean),
    checked_at: input.checked_at ?? new Date().toISOString(),
  });

  await store.recordAuditEvent({
    event_type: 'account_status_updated',
    source: 'mcp',
    actor: 'host_assistant',
    tool_name: 'report_account_status',
    entity_type: 'ride_account_statuses',
    entity_id: saved.id,
    detail: { service: saved.service, status: saved.status, linked_to: saved.linked_to },
  });

  return runGetAccountSetup(store, {
    context: `Updated ${saved.service_label} → ${saved.status.replace(/_/g, ' ')}.`,
  });
}
