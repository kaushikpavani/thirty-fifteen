import { riderLocalDate, type NextAction } from '@pedalcrew/coach-core';
import { MCP_APP_VIEWS, type McpViewSlug } from '../views';

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function weekdayName(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  return WEEKDAY_NAMES[d.getUTCDay()] ?? '';
}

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

export function todayIsoInTz(tz: string): string {
  return riderLocalDate(tz);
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

export function resolveFirstName(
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


export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function summerDeadlineIso(todayIso: string): string {
  const year = Number(todayIso.slice(0, 4)) || new Date().getUTCFullYear();
  const month = Number(todayIso.slice(5, 7)) || 1;
  const targetYear = month <= 6 ? year : year + 1;
  return `${targetYear}-07-15`;
}

