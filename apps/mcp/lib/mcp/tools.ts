import {
  BRAND,
  KG_PER_LB,
  METERS_PER_MILE,
  buildFitFile,
  detectGoalConflicts,
  executeQueryData,
  formatDistance,
  formatDurationHuman,
  generateWeeklyPlan,
  getDayTypeFuelCue,
  isoWeekStart,
  loadMethodLabel,
  type NextAction,
  type QueryDataInput,
} from '@pedalcrew/coach-core';
import { normalizeActivityIngest } from '../ingest/normalize';
import { buildUserExportZip } from '../dataRights/exportZip';
import { appBaseUrl } from './config';
import type { PedalCrewStore } from './store';
import { MCP_APP_VIEWS, type McpViewSlug } from './views';

export interface ToolOutput<T = Record<string, unknown>> {
  text: string;
  structuredContent: T;
  view?: McpViewSlug;
  next_actions?: NextAction[];
  /**
   * One short next-step line returned as the text content when this result carries a view/card.
   * `text` stays the full plain-text answer and is used when there is no view.
   */
  cardText?: string;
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

/** Default next-step line for a card when a tool does not set its own `cardText`. */
export const DEFAULT_CARD_TEXT = 'Shown on the card above. Looks right, or tell me what to change.';

/**
 * Shapes a tool result for MCP.
 *
 * When the result carries a view, the text content is only a short next-step line, so hosts that
 * render the card (and models that echo tool text) do not show the same data twice. The full
 * plain-text answer is kept in structuredContent.fallback_text, and the data itself stays in
 * structuredContent, so text-only hosts and the model can still use it.
 *
 * Note on UI detection: MCP Apps support is advertised by the host in the `initialize` request
 * (capabilities.extensions["io.modelcontextprotocol/ui"]). This server runs on mcp-handler's
 * stateless Streamable HTTP transport, which builds a new server per POST, so a tools/call never
 * sees the initialize capabilities. The short line is therefore always sent with card results.
 */
export function formatToolResult(out: ToolOutput) {
  const viewDef = out.view ? MCP_APP_VIEWS[out.view] : undefined;
  const payload = {
    ...out.structuredContent,
    ...(out.next_actions && out.next_actions.length > 0 ? { next_actions: out.next_actions } : {}),
    ...(viewDef ? { fallback_text: out.text } : {}),
  };
  return {
    content: [{ type: 'text' as const, text: viewDef ? (out.cardText ?? DEFAULT_CARD_TEXT) : out.text }],
    structuredContent: payload,
    ...(viewDef ? { _meta: { ui: { resourceUri: viewDef.uri } } } : {}),
  };
}


function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function buildOnboardingSet1(todayIso: string) {
  const defaultDeadline = addDaysIso(todayIso, 84);
  return {
    step_number: 1,
    total_steps: 2,
    kicker: 'Quick setup · Set 1 of 2',
    title: 'Your goal & weekly time',
    subtitle: 'Every question is optional. Tap “Looks right” to keep these defaults, or tell me what to change.',
    accept_message: 'Set 1 defaults look right — save them and show me Set 2.',
    skip_message: 'Skip Set 1 for now and show me Set 2.',
    questions: [
      {
        id: 'goal',
        label: 'Main goal',
        optional: true,
        chip: 'Default',
        default_value: 'Ride my first 60-mile ride',
        default_display: 'Ride my first 60-mile ride',
        why: 'Shapes your weekly workouts and tracks real progress toward something you care about.',
      },
      {
        id: 'target_date',
        label: 'Target date',
        optional: true,
        chip: 'Default',
        default_value: defaultDeadline,
        default_display: `${defaultDeadline} (~12 weeks out)`,
        why: 'Paces the build and taper so you arrive ready without burning out.',
      },
      {
        id: 'weekly_hours_target',
        label: 'Weekly riding time',
        optional: true,
        chip: 'Default',
        default_value: 5,
        default_display: '5 hours / week',
        why: 'Fits every workout into the hours you actually have.',
      },
    ],
  };
}

export function buildOnboardingSet2(profile: {
  segment?: string;
  philosophy?: string;
  unit_system?: string;
}) {
  const seg = profile.segment ?? 'enthusiast';
  const phil = profile.philosophy ?? 'pyramidal';
  const units = profile.unit_system ?? 'imperial';
  const segLabel = seg.charAt(0).toUpperCase() + seg.slice(1);
  const philLabel = phil === 'pyramidal' ? 'Balanced (Pyramidal)' : phil.replace(/_/g, ' ');
  const unitLabel = units === 'metric' ? 'Metric (km)' : 'Imperial (mi)';
  return {
    step_number: 2,
    total_steps: 2,
    kicker: 'Quick setup · Set 2 of 2',
    title: 'Your riding style & data',
    subtitle: 'All optional. Tap “Looks right” to finish, or tell me what to adjust.',
    accept_message: 'Set 2 defaults look right — save them and finish setup.',
    skip_message: 'Skip Set 2 and finish setup.',
    questions: [
      {
        id: 'experience_style',
        label: 'Experience & style',
        optional: true,
        chip: 'Default',
        default_value: { segment: seg, philosophy: phil, unit_system: units },
        default_display: `${segLabel} · ${philLabel} · ${unitLabel}`,
        why: 'Sets workout difficulty, coaching tone, and distance units from day one.',
      },
      {
        id: 'data_sources',
        label: 'Where your rides live',
        optional: true,
        chip: 'Default',
        default_value: 'chat',
        default_display: 'Log in chat for now (add Strava, Garmin, or Intervals.icu anytime)',
        why: 'Lets me pull your ride history and stats — Pedal Crew never holds your passwords.',
      },
    ],
  };
}

function buildAllSetOutput(
  profile: {
    display_name?: string | null;
    unit_system: string;
    segment: string;
    philosophy: string;
    weekly_hours_target?: number | null;
    city?: string | null;
  },
  goals: Array<{ title: string; deadline?: string | null; status: string }>
): ToolOutput {
  const activeGoal = goals.find((g) => g.status === 'active');
  const chips = [
    activeGoal ? `Goal: ${activeGoal.title}` : 'Goal: Ready when you are',
    `${profile.weekly_hours_target ?? 5} hrs/wk`,
    profile.philosophy === 'pyramidal' ? 'Balanced plan' : profile.philosophy.replace(/_/g, ' '),
    profile.unit_system === 'metric' ? 'Metric (km)' : 'Imperial (mi)',
    ...(profile.city ? [profile.city] : []),
  ];
  const text = [
    'You’re all set and configured on Pedal Crew.',
    `Summary: ${chips.join(' · ')}.`,
    'Ask me anything about your riding, or connect Strava, Garmin, or Intervals.icu through your chat app whenever you’re ready.',
  ].join('\n');
  return {
    view: 'onboarding-done',
    cardText: 'You’re all set. Ask me anything, or connect Strava, Garmin, or Intervals.icu whenever you’re ready.',
    text,
    structuredContent: {
      title: 'You’re all set',
      subtitle:
        'Your coaching profile is ready. Ask me anything about your riding, or connect Strava, Garmin, or Intervals.icu through your chat app whenever you like.',
      summary_chips: chips,
      onboarding_completed: true,
    },
  };
}

// 0. get_onboarding
export async function runGetOnboarding(
  store: PedalCrewStore,
  input: { step?: 'auto' | 'welcome' | 'questions_1' | 'questions_2' | 'done' }
): Promise<ToolOutput> {
  const [profile, goals] = await Promise.all([store.getProfile(), store.listGoals()]);
  const today = todayIsoInTz(profile.timezone);
  const step = input.step ?? 'auto';
  const resolved = step === 'auto' ? (profile.onboarding_completed_at ? 'done' : 'welcome') : step;

  if (resolved === 'welcome') {
    const text = [
      'Welcome to Pedal Crew — your cycling coach inside chat.',
      'I can help you reach goals like raising FTP from 180 to 200 W or riding your first 60- or 100-mile ride, answer plain-English questions about your riding, find local group rides, and pull stats from Strava, Garmin, or Intervals.icu (without ever holding your passwords).',
      'Ready for a 30-second optional setup with sensible defaults?',
    ].join('\n');
    return {
      view: 'welcome',
      cardText: 'Welcome to Pedal Crew! Tap “Get started” for a 30-second setup, or ask me anything.',
      text,
      structuredContent: {
        display_name: profile.display_name ?? null,
        onboarding_completed: Boolean(profile.onboarding_completed_at),
      },
    };
  }

  if (resolved === 'questions_1') {
    const set1 = buildOnboardingSet1(today);
    const text = [
      'Quick setup (Set 1 of 2 — all optional):',
      ...set1.questions.map((q) => `- ${q.label}: ${q.default_display} (Why: ${q.why})`),
      'Say “Looks right” to keep these defaults, or tell me what to change.',
    ].join('\n');
    return {
      view: 'onboarding-questions',
      cardText: 'Set 1 of 2 (all optional). Tap “Looks right” to keep these defaults, or tell me what to change.',
      text,
      structuredContent: set1,
    };
  }

  if (resolved === 'questions_2') {
    const set2 = buildOnboardingSet2(profile);
    const text = [
      'Quick setup (Set 2 of 2 — all optional):',
      ...set2.questions.map((q) => `- ${q.label}: ${q.default_display} (Why: ${q.why})`),
      'Say “Looks right” to finish setup, or tell me what to change.',
    ].join('\n');
    return {
      view: 'onboarding-questions',
      cardText: 'Set 2 of 2 (all optional). Tap “Looks right” to finish, or tell me what to change.',
      text,
      structuredContent: set2,
    };
  }

  const savedProfile = profile.onboarding_completed_at
    ? profile
    : await store.upsertProfile({ onboarding_completed_at: new Date().toISOString() });
  return buildAllSetOutput(savedProfile, goals);
}

// 16. find_local_rides (lazy-ask for city)
export async function runFindLocalRides(
  store: PedalCrewStore,
  input: { city?: string; ride_type?: string }
): Promise<ToolOutput> {
  let profile = await store.getProfile();
  const providedCity = input.city?.trim();
  if (providedCity && providedCity !== profile.city) {
    profile = await store.upsertProfile({ city: providedCity });
  }

  if (!profile.city) {
    const why = 'Your city helps me find local group rides near you. I only ask when you want local rides, and you can change it anytime.';
    return {
      view: 'local-rides',
      cardText: 'Where do you live? Your city helps me find local group rides near you.',
      text: `Where do you live? ${why}`,
      structuredContent: {
        needs_city: true,
        why,
      },
    };
  }

  const events = await store.listEvents();
  const today = todayIsoInTz(profile.timezone);
  const upcoming = events.filter((e) => e.status === 'planned' && e.event_date >= today);
  const rideType = input.ride_type?.trim() || 'group road bike rides';
  const searchQueries = [
    `${rideType} near ${profile.city}`,
    `cycling club rides ${profile.city} this weekend`,
  ];
  return {
    view: 'local-rides',
    cardText: `City set to ${profile.city}. Pick any ride you find and I’ll put it on your plan.`,
    text: `Local rides context for ${profile.city}. Search queries: ${searchQueries.join('; ')}. Upcoming planned events: ${upcoming.length}.`,
    structuredContent: {
      needs_city: false,
      city: profile.city,
      my_clubs: profile.my_clubs ?? [],
      upcoming_events: upcoming,
      search_queries: searchQueries,
      hint: `I’ve saved ${profile.city}. Use web search to pick a ride and I’ll add it to your plan with a day-before brief.`,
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
  const plan = (await store.getTrainingPlan(weekStart)) ?? generateWeeklyPlan(profile, weekStart, events);
  const todayPlan = plan.days.find((d) => d.local_date === today) ?? plan.days[0];
  const fuelCue = getDayTypeFuelCue(todayPlan?.fuel_day_type ?? 'easy', profile.weight_kg);

  const yesterdayDate = new Date(`${today}T00:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
  const yesterdayIso = yesterdayDate.toISOString().slice(0, 10);
  const yesterdayActivities = activities.filter((a) => a.local_date === yesterdayIso);
  const activeGoals = goals.filter((g) => g.status === 'active');
  if (!profile.onboarding_completed_at && activeGoals.length === 0 && activities.length === 0) {
    return runGetOnboarding(store, { step: 'welcome' });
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
    cardText: 'Here is today’s brief. Tell me if anything changed, like how you feel or your plans.',
    text,
    structuredContent: {
      date: today,
      planned_session: todayPlan ?? null,
      fuel_cue: fuelCue,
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
  if (!plan) {
    plan = await store.saveTrainingPlan(generateWeeklyPlan(profile, weekStart, events));
  }
  const lines = [
    `Week of ${plan.week_start}: ${plan.summary}`,
    ...plan.days.map((d) => `- ${d.local_date}: ${d.workout_title} (${d.target_duration_min}m, fuel: ${d.fuel_day_type})`),
  ];
  return {
    view: 'week-plan',
    cardText: 'Here is your week. Want to move a day or change a workout?',
    text: lines.join('\n'),
    structuredContent: plan as unknown as Record<string, unknown>,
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
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('set_profile', input.client_id);
  if (cached) return cached;

  const { client_id, onboarding_step, goal_title, goal_deadline, ...patch } = input;
  const shouldComplete = onboarding_step !== 'set_1';
  const saved = await store.upsertProfile({
    ...patch,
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
  if (onboarding_step === 'set_1') {
    const set2 = buildOnboardingSet2(saved);
    const text = [
      'Saved Set 1. Quick setup (Set 2 of 2 — all optional):',
      ...set2.questions.map((q) => `- ${q.label}: ${q.default_display} (Why: ${q.why})`),
      'Say “Looks right” to finish setup, or tell me what to change.',
    ].join('\n');
    out = {
      view: 'onboarding-questions',
      cardText: 'Saved. Here is Set 2 of 2 (optional) — tap “Looks right” to finish, or tell me what to change.',
      text,
      structuredContent: set2,
    };
  } else if (onboarding_step === 'set_2' || onboarding_step === 'complete') {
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
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('add_event', input.client_id);
  if (cached) return cached;

  const profile = await store.getProfile();
  const action = input.action ?? 'add';

  if (action === 'cancel' && input.event_id) {
    const cancelled = await store.cancelEvent(input.event_id);
    const nextActions: NextAction[] = cancelled?.source_url
      ? [{ type: 'cancel_event_registration', url: cancelled.source_url, event_title: cancelled.title, event_date: cancelled.event_date }]
      : [];
    const out: ToolOutput = {
      view: 'week-plan',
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
    cardText: `Added “${saved.title}” to your plan.${saved.source_url ? ' Want help registering?' : ' Looks right, or tell me what to change.'}`,
    text: `Added "${saved.title}" on ${saved.event_date} (priority ${saved.priority}). Updated the week of ${weekStart} with a pre-event openers day and scheduled your day-before brief.${saved.source_url ? ` Registration link: ${saved.source_url}` : ''}`,
    structuredContent: { event: saved, plan: updatedPlan },
    next_actions: nextActions,
  };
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
  await store.saveIdempotent('set_goal', input.client_id, out);
  return out;
}

// 8. adjust_plan
export async function runAdjustPlan(
  store: PedalCrewStore,
  input: {
    week?: string;
    reason: 'travel' | 'weather' | 'fatigue' | 'illness' | 'schedule';
    changes: string;
    move_day?: { from: string; to: string };
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('adjust_plan', input.client_id);
  if (cached) return cached;

  const [profile, events] = await Promise.all([store.getProfile(), store.listEvents()]);
  const weekStart = isoWeekStart(input.week ?? todayIsoInTz(profile.timezone));
  const plan = (await store.getTrainingPlan(weekStart)) ?? generateWeeklyPlan(profile, weekStart, events);

  if (plan.locked_by_human_coach) {
    return {
      view: 'week-plan',
      cardText: 'This week is locked by your human coach, so I didn’t change it.',
      text: 'This week is locked by your human coach in Co-Pilot mode, so I did not modify the workouts. Share this note with your coach or unlock the week in settings.',
      structuredContent: { blocked: true, reason: 'locked_by_human_coach', plan },
    };
  }

  const days = plan.days.map((d) => ({ ...d }));
  if (input.move_day) {
    const fromIdx = days.findIndex((d) => d.local_date === input.move_day!.from);
    const toIdx = days.findIndex((d) => d.local_date === input.move_day!.to);
    if (fromIdx >= 0 && toIdx >= 0) {
      const fromWork = { ...days[fromIdx], local_date: days[toIdx].local_date };
      const toWork = { ...days[toIdx], local_date: days[fromIdx].local_date };
      days[toIdx] = fromWork;
      days[fromIdx] = toWork;
    }
  } else if (input.reason === 'fatigue' || input.reason === 'illness') {
    for (const d of days) {
      if (d.workout_type === 'hard') {
        d.workout_title = 'Easy Recovery Spin (adjusted)';
        d.workout_type = 'easy';
        d.target_duration_min = Math.min(45, d.target_duration_min);
        d.fuel_day_type = 'easy';
      }
    }
  }

  const updated = await store.saveTrainingPlan({
    ...plan,
    summary: `${plan.summary} Adjusted (${input.reason}): ${input.changes}`,
    days,
  });

  const out: ToolOutput = {
    view: 'week-plan',
    cardText: 'Week updated. Looks right, or tell me what to change.',
    text: `Adjusted week of ${weekStart} for ${input.reason}: ${input.changes}`,
    structuredContent: { plan: updated },
  };
  await store.saveIdempotent('adjust_plan', input.client_id, out);
  return out;
}

// 9. log_activity
export async function runLogActivity(
  store: PedalCrewStore,
  input: {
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
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('log_activity', input.client_id);
  if (cached) return cached;

  const profile = await store.getProfile();
  const localDate = input.local_date ?? todayIsoInTz(profile.timezone);
  const startedAt = input.started_at ?? `${localDate}T16:00:00Z`;
  const distUnit = input.distance_unit ?? (profile.unit_system === 'metric' ? 'km' : 'mi');
  const distanceM =
    input.distance != null ? Math.round(input.distance * (distUnit === 'mi' ? METERS_PER_MILE : 1000)) : null;

  const normalized = normalizeActivityIngest(
    {
      user_id: store.userId,
      source: 'manual',
      source_record_id: input.client_id ?? null,
      started_at: startedAt,
      local_date: localDate,
      sport: input.sport ?? 'cycling',
      indoor: Boolean(input.indoor),
      title: input.title ?? 'Logged Ride',
      tags: input.tags ?? [],
      duration_s: Math.max(60, Math.round(input.duration_min * 60)),
      distance_m: distanceM,
      elevation_gain_m: input.elevation_gain ?? null,
      avg_hr_bpm: input.avg_hr_bpm ?? null,
      avg_power_w: input.avg_power_w ?? null,
      rpe: input.rpe ?? null,
      has_gps: Boolean(distanceM && !input.indoor),
      notes: input.notes ?? null,
    },
    profile
  );

  const saved = await store.insertActivity(normalized.activity, normalized.power_curve);
  const out: ToolOutput = {
    view: 'activity-logged',
    cardText: 'Ride logged. Looks right, or tell me what to change.',
    text: `Logged "${saved.title}" (${saved.local_date}): ${formatDurationHuman(saved.duration_s)}${saved.distance_m ? `, ${formatDistance(saved.distance_m, profile.unit_system)}` : ''}, load: ${saved.primary_load ?? 'n/a'} (${loadMethodLabel(saved.load_method)}).`,
    structuredContent: { activity: saved },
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
    local_date?: string;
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

  const saved = await store.insertMeasurement({
    user_id: store.userId,
    local_date: localDate,
    type_code: input.type_code,
    value,
    unit,
    text_value: input.text_value ?? null,
    source: 'manual',
  });

  if (input.type_code === 'weight_kg' && value != null) {
    await store.upsertProfile({ weight_kg: value });
  }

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
  await store.saveIdempotent('set_preferences', input.client_id, out);
  return out;
}

// 12. connect_source (No Strava — Intervals.icu v1, Garmin/Withings/WHOOP/Oura future)
export async function runConnectSource(
  store: PedalCrewStore,
  input: { provider: 'intervals_icu' | 'garmin' | 'withings' | 'whoop' | 'oura'; action: 'status' | 'start' | 'revoke' }
): Promise<ToolOutput> {
  const base = appBaseUrl();
  if (input.action === 'revoke') {
    const row = await store.upsertConnection(input.provider, 'revoked');
    return {
      view: 'sources-status',
      cardText: `Disconnected ${input.provider}.`,
      text: `Disconnected ${input.provider}.`,
      structuredContent: { connection: row },
    };
  }
  if (input.action === 'start') {
    const setupUrl = `${base}/settings?connect=${encodeURIComponent(input.provider)}`;
    const note =
      input.provider === 'intervals_icu'
        ? 'Open Settings to enter your Intervals.icu Athlete ID and API key (encrypted at rest; read-only sync).'
        : `${input.provider} direct sync is on the roadmap (Garmin partner review in progress). Meanwhile, sync through Intervals.icu or log rides directly in chat.`;
    return {
      view: 'sources-status',
      cardText:
        input.provider === 'intervals_icu'
          ? `Open Settings to connect Intervals.icu: ${setupUrl}`
          : `${input.provider} direct sync isn’t available yet. You can sync through Intervals.icu or log rides here in chat.`,
      text: `${note} Setup link: ${setupUrl}`,
      structuredContent: { provider: input.provider, setup_url: setupUrl, available_now: input.provider === 'intervals_icu' },
      next_actions: [{ type: 'open_settings', url: setupUrl, label: `Connect ${input.provider} in Settings` }],
    };
  }

  const connections = await store.listConnections();
  return {
    view: 'sources-status',
    cardText: 'Here are your connected sources. Want to connect or disconnect one?',
    text:
      connections.length > 0
        ? connections.map((c) => `${c.provider}: ${c.status}`).join(', ')
        : 'No external sources connected yet. Intervals.icu is ready to connect in Settings; 30/15 Coach workouts sync automatically.',
    structuredContent: { connections, built_in_sources: ['thirty_fifteen', 'manual', 'email_reply'] },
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
  const [profile, activities, powerCurve, measurements, goals, events] = await Promise.all([
    store.getProfile(),
    store.listActivities(5000),
    store.listPowerCurve(),
    store.listMeasurements(5000),
    store.listGoals(),
    store.listEvents(),
  ]);

  const zipBytes = buildUserExportZip({
    profile: profile as unknown as Record<string, unknown>,
    activities: activities as unknown as Record<string, unknown>[],
    power_curve: powerCurve as unknown as Record<string, unknown>[],
    measurements: measurements as unknown as Record<string, unknown>[],
    goals: goals as unknown as Record<string, unknown>[],
    events: events as unknown as Record<string, unknown>[],
    training_plans: [],
    plan_days: [],
  });

  const fileName = `exports/pedalcrew-export-${new Date().toISOString().slice(0, 10)}.zip`;
  const downloadUrl = await store.uploadExportFile(fileName, zipBytes, 'application/zip', 86400);

  return {
    view: 'export-ready',
    cardText: `Your data archive is ready (link valid 24 hours): ${downloadUrl}`,
    text: `Your Pedal Crew data archive is ready (${zipBytes.length} bytes, valid for 24 hours): ${downloadUrl}`,
    structuredContent: {
      format: 'zip',
      bytes: zipBytes.length,
      download_url: downloadUrl,
      expires_in_seconds: 86400,
      counts: {
        activities: activities.length,
        measurements: measurements.length,
        goals: goals.length,
        events: events.length,
      },
    },
  };
}

// 15. delete_my_data (two-step confirmation)
export async function runDeleteMyData(store: PedalCrewStore, input: { confirm: boolean }): Promise<ToolOutput> {
  if (!input.confirm) {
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
