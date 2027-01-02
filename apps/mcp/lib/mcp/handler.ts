import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { createMcpHandler, withMcpAuth } from 'mcp-handler';
import { z } from 'zod';
import { BRAND, QueryDataInputSchema } from '@pedalcrew/coach-core';
import { appBaseUrl } from './config';
import { createServiceSupabaseClient, createUserSupabaseClient, verifyMcpBearerToken } from './jwt';
import { createSupabaseStore, type PedalCrewStore } from './store';
import {
  formatToolResult,
  runAddEvent,
  runAdjustPlan,
  runConnectSource,
  runGetSyncStatus,
  runDeleteMyData,
  runExportActivityFile,
  runExportMyData,
  runFindLocalRides,
  runShowLocalRides,
  runGetRideOptions,
  runShowRideOptions,
  runPickRideOption,
  runGetRideBrief,
  runUpdateRideDetails,
  runGetAccountSetup,
  runManageRideAccounts,
  runReportAccountStatus,
  runAddClub,
  runGetOnboarding,
  runGetPlan,
  runGetProgress,
  runGetTodayBrief,
  runLogActivity,
  runLogMeasurement,
  runQueryData,
  runSetGoal,
  runSetPreferences,
  runSetProfile,
} from './tools';
import {
  MCP_APP_MIME,
  MCP_APP_RESOURCE_META,
  MCP_APP_VIEWS,
  MCP_TOOL_VIEWS,
  MCP_VIEW_SLUGS,
  renderMcpViewHtml,
  type McpAppToolName,
} from './views';

interface ToolAnnotations {
  title?: string;
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

/**
 * Registers a Pedal Crew MCP App tool with both nested (`_meta.ui.resourceUri`)
 * and legacy flat (`_meta['ui/resourceUri']`) metadata — matching @modelcontextprotocol/ext-apps
 * so Grok Bot, Claude, and ChatGPT all discover and render the inline MCP App card.
 */
function registerPedalCrewTool<InputShape extends z.ZodRawShape>(
  server: McpServer,
  name: McpAppToolName,
  config: {
    title: string;
    description: string;
    inputSchema: InputShape;
    annotations: ToolAnnotations;
  },
  callback: (args: z.infer<z.ZodObject<InputShape>>) => Promise<ReturnType<typeof formatToolResult>>
) {
  const resourceUri = MCP_TOOL_VIEWS[name];
  server.registerTool(
    name,
    {
      title: config.title,
      description: config.description,
      inputSchema: config.inputSchema,
      annotations: { title: config.title, ...config.annotations },
      _meta: {
        ui: { resourceUri, visibility: ['model', 'app'] as Array<'model' | 'app'> },
        'ui/resourceUri': resourceUri,
      },
    },
    callback as never
  );
}

const CARD_TOOL_RULE =
  'When a card is shown, the card IS the answer: reply with at most one short sentence that adds something new (e.g. a coaching tip), never list or restate what is on the card, and never add extra option chips or suggested replies because the card holds the actions.';


const RouteSegmentSchema = z.object({
  name: z.string(),
  distance_mi: z.number().optional(),
  distance_km: z.number().optional(),
  elevation_ft: z.number().optional(),
  elevation_m: z.number().optional(),
  grade_pct: z.number().optional(),
});

const PaceGroupSchema = z.object({
  name: z.string(),
  min_mph: z.number().optional(),
  max_mph: z.number().optional(),
  min_kph: z.number().optional(),
  max_kph: z.number().optional(),
  description: z.string().optional(),
});

const PlanDayWorkoutPatchSchema = z.object({
  title: z.string().max(120).optional(),
  type: z.enum(['rest', 'easy', 'moderate', 'hard', 'long', 'event', 'strength']).optional(),
  duration_min: z.number().int().min(0).max(360).optional(),
  intensity: z.enum(['easy', 'moderate', 'hard', 'long', 'race']).optional(),
  description: z.string().max(300).optional(),
});

const PlanDayOperationSchema = z.object({
  date: z.string().max(30).optional().describe('Target day: ISO date YYYY-MM-DD, weekday (mon..sun), today, or tomorrow'),
  weekday: z.string().max(20).optional().describe('Target weekday (mon..sun or monday..sunday)'),
  action: z.enum(['rest', 'swap', 'move', 'set_workout', 'shorten', 'lengthen']),
  to_date: z.string().max(30).optional().describe('Destination day for swap or move (ISO date or weekday)'),
  to_weekday: z.string().max(20).optional().describe('Destination weekday for swap or move'),
  delta_min: z.number().int().min(5).max(240).optional().describe('Minutes to subtract (shorten) or add (lengthen)'),
  duration_min: z.number().int().min(0).max(360).optional().describe('Absolute target duration in minutes'),
  percent: z.number().int().min(5).max(90).optional().describe('Percentage change for shorten or lengthen'),
  workout: PlanDayWorkoutPatchSchema.optional().describe('Workout fields for set_workout'),
});

const LocalRideItemSchema = z.object({
  title: z.string().min(1).max(160),
  organizer: z.string().max(120).optional().describe('Club, bike shop, or organizer name'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Ride date YYYY-MM-DD (must be today or later)'),
  start_time: z.string().min(1).max(40).describe('Local start time, e.g. "10:00 AM" or "08:30"'),
  start_location: z.string().min(1).max(160).describe('Meetup spot, park, or shop address'),
  distance_mi: z.number().nonnegative().max(400).optional(),
  elevation_ft: z.number().nonnegative().max(30000).optional(),
  pace: z.string().max(60).optional().describe('e.g. "14–16 mph (Moderate)" or "Social / No-drop"'),
  level: z.string().max(60).optional().describe('e.g. "Beginner", "Intermediate", "Brisk"'),
  registration_required: z.boolean().optional(),
  registration_url: z.string().url().max(500).optional(),
  source_url: z.string().url().max(500).describe('Direct URL to the club calendar or ride listing page'),
  notes: z.string().max(280).optional(),
});

const SingleActivitySchema = z.object({
  started_at: z.string().optional().describe('ISO-8601 start timestamp of the ride'),
  local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Local calendar date YYYY-MM-DD'),
  title: z.string().max(140).optional(),
  sport: z.string().max(40).optional(),
  duration_min: z.number().positive().max(2880).optional().describe('Elapsed or total duration in minutes (optional when file_base64 is supplied)'),
  moving_min: z.number().positive().max(2880).optional().describe('Moving time in minutes'),
  distance: z.number().nonnegative().max(2000).optional(),
  distance_unit: z.enum(['mi', 'km']).optional(),
  elevation_gain: z.number().nonnegative().max(30000).optional().describe('Total elevation gain (meters by default, or feet when elevation_unit="ft")'),
  elevation_unit: z.enum(['m', 'ft']).optional(),
  avg_hr_bpm: z.number().int().min(40).max(230).optional().describe('Average heart rate in bpm (recorded device data — include whenever shown on Strava Overview or Analysis)'),
  max_hr_bpm: z.number().int().min(40).max(240).optional().describe('Max heart rate in bpm'),
  avg_power_w: z.number().int().min(10).max(2000).optional().describe('Average power in watts (recorded power-meter data — include whenever shown on Strava Overview or Analysis)'),
  np_w: z.number().int().min(10).max(2000).optional().describe('Weighted Average Power / Normalized Power in watts (shown on Strava Analysis tab)'),
  max_power_w: z.number().int().min(10).max(3000).optional().describe('Max power in watts'),
  avg_cadence_rpm: z.number().int().min(10).max(220).optional().describe('Average cadence in rpm'),
  calories: z.number().int().min(1).max(25000).optional().describe('Calories burned'),
  rpe: z.number().int().min(1).max(10).optional(),
  indoor: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  notes: z.string().max(1000).optional(),
  source: z.string().regex(/^[a-z0-9_]{2,40}$/).optional(),
  source_record_id: z.string().max(120).optional(),
  raw_payload: z.record(z.unknown()).optional(),
  actor: z.enum(['rider', 'host_assistant', 'system']).optional(),
  file_base64: z.string().max(8_000_000).optional().describe('Preferred path: original .fit, .gpx, or .tcx file (raw or gzipped) encoded as base64. Saves raw file + full per-second streams and computes NP, IF, TSS, power curve, and HR zones automatically.'),
  file_format: z.enum(['fit', 'gpx', 'tcx']).optional(),
});

/**
 * Registers all 17 Pedal Crew MCP tools and all 16 ui://pedalcrew/* MCP App resources on an McpServer instance.
 * Shared between the live Streamable HTTP handler and our local end-to-end MCP test harness.
 */
export function registerPedalCrewMcpServer(server: McpServer, getStore: () => PedalCrewStore) {
  // Register all 16 ui://pedalcrew/* MCP Apps resources with SEP-1865 mimeType and _meta.ui
  for (const slug of MCP_VIEW_SLUGS) {
    const def = MCP_APP_VIEWS[slug];
    server.registerResource(
      def.title,
      def.uri,
      {
        title: def.title,
        description: def.description,
        mimeType: MCP_APP_MIME,
        _meta: MCP_APP_RESOURCE_META,
      },
      async () => ({
        contents: [
          {
            uri: def.uri,
            mimeType: MCP_APP_MIME,
            text: renderMcpViewHtml(slug),
            _meta: MCP_APP_RESOURCE_META,
          },
        ],
      })
    );
  }

  // 0. get_onboarding
  registerPedalCrewTool(
    server,
    'get_onboarding',
    {
      title: 'Onboarding & Welcome',
      description:
        'Show the personalized Pedal Crew welcome card, optional plain-English starter question sets (1 of 2, 2 of 2), or the “All set” card. step="auto" is resume-aware (returns welcome -> questions_2 if Set 1 is saved -> done). If the rider sends Set 1 or Set 2 setup answers, call set_profile with onboarding_step="set_1" (or "complete") — or pass answers here — and NEVER restart onboarding from Welcome. ' + CARD_TOOL_RULE,
      inputSchema: {
        step: z.enum(['auto', 'welcome', 'questions', 'questions_1', 'questions_2', 'done']).optional(),
        answers: z
          .object({
            goal_title: z.string().max(120).optional(),
            goal_deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
            weekly_hours_target: z.number().min(0.5).max(40).optional(),
            segment: z.enum(['beginner', 'enthusiast', 'racer', 'pro', 'co_pilot']).optional(),
            involvement: z.enum(['week_by_week', 'gentle_pings', 'weekends_only']).optional(),
            days_per_week: z.union([z.string().max(40), z.number().int().min(1).max(7)]).optional(),
            unit_system: z.enum(['imperial', 'metric']).optional(),
            age_range: z.enum(['under_30', '30_39', '40_49', '50_59', '60_plus']).optional(),
            sex: z.enum(['female', 'male', 'prefer_not_to_say']).optional(),
            ride_source_preference: z.string().max(80).optional(),
            weekly_notes: z.string().max(500).optional(),
          })
          .optional()
          .describe('Optional Set 1 or Set 2 answers to save while advancing to the next step'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runGetOnboarding(getStore(), args))
  );

  // 16. find_local_rides
  registerPedalCrewTool(
    server,
    'find_local_rides',
    {
      title: 'Find Local Rides',
      description:
        'Start a local group-ride search for the rider. Pass city (or lat/lon + city label) and location_source ("device" | "memory" | "ip_guess" | "rider") from what you already know about the rider’s current location or home area without asking them first; only omit city if you truly do not know where they are. Once a home city is saved, future calls use it automatically unless you pass a different city while traveling (save_as_home defaults to false when traveling or guessing). After calling find_local_rides, open real local cycling club and bike shop ride calendar pages in your browser (not stale search snippets), filter strictly to dated rides in the returned window, discard past/undated pages, and ALWAYS pass the structured rides to show_local_rides instead of listing rides in chat text. ' +
        CARD_TOOL_RULE,
      inputSchema: {
        city: z.string().max(100).optional().describe('City/area label, e.g. "Redmond, WA". Pass from device location, memory, or conversation if known.'),
        lat: z.number().min(-90).max(90).optional().describe('Optional latitude from device location'),
        lon: z.number().min(-180).max(180).optional().describe('Optional longitude from device location'),
        location_source: z.enum(['device', 'memory', 'ip_guess', 'rider']).optional().describe('Where this location came from so the card can label guesses accurately'),
        save_as_home: z.boolean().optional().describe('Set true only when explicitly saving this city as the rider’s home city'),
        when: z.enum(['this_week', 'next_14_days', 'next_30_days', 'date']).optional().describe('Search window (default next_14_days)'),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Specific YYYY-MM-DD date when when="date"'),
        max_distance_mi: z.number().positive().max(300).optional(),
        pace: z.string().max(60).optional(),
        ride_type: z.string().max(80).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runFindLocalRides(getStore(), args))
  );

  // 18. show_local_rides
  registerPedalCrewTool(
    server,
    'show_local_rides',
    {
      title: 'Show Local Rides',
      description:
        'Render the interactive local group rides card after searching local club/shop ride calendars in your browser. Validates, rejects past dates, deduplicates, persists results, and shows each ride with Add to my plan and Register me buttons (or Widen / Watch actions if rides is empty). ALWAYS call this with your search results instead of writing rides in chat text. ' +
        CARD_TOOL_RULE,
      inputSchema: {
        city: z.string().min(1).max(100),
        location_source: z.enum(['device', 'memory', 'ip_guess', 'rider']).optional(),
        window: z.string().max(40).optional().describe('Window key from find_local_rides, e.g. "next_14_days", "this_week", "next_30_days", or "date:YYYY-MM-DD"'),
        rides: z.array(LocalRideItemSchema).max(40).describe('Dated upcoming rides found on real club/shop calendars (pass [] if none found)'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runShowLocalRides(getStore(), args))
  );

  // 1. get_today_brief
  registerPedalCrewTool(
    server,
    'get_today_brief',
    {
      title: 'Today’s Cycling Brief',
      description:
        'Get today’s planned cycling session, day-type fueling & sleep cue, yesterday’s summary, and active goals. Stamps last_brief_viewed_at to suppress morning email fallback. ' + CARD_TOOL_RULE,
      inputSchema: { date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runGetTodayBrief(getStore(), args))
  );

  // 2. get_progress
  registerPedalCrewTool(
    server,
    'get_progress',
    {
      title: 'Goal Progress & Readiness',
      description:
        'Get active goal progress, training load & readiness summary (always reporting load_method and sensor coverage), goal conflicts, or latest activity detail. ' + CARD_TOOL_RULE,
      inputSchema: {
        scope: z.enum(['goals', 'readiness', 'conflicts', 'latest_activity']).optional(),
        window_days: z.number().int().min(7).max(365).optional(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runGetProgress(getStore(), args))
  );

  // 3. query_data
  registerPedalCrewTool(
    server,
    'query_data',
    {
      title: 'Query Riding Data',
      description:
        'Run any structured analytic query over activities, power curves, measurements, goals, events, or daily training load with coverage reporting, empty-bucket zero-filling, period comparisons, and graceful no-power fallbacks. ' + CARD_TOOL_RULE,
      inputSchema: QueryDataInputSchema.shape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runQueryData(getStore(), args))
  );

  // 4. get_plan
  registerPedalCrewTool(
    server,
    'get_plan',
    {
      title: '7-Day Training Plan',
      description:
        'Get the 7-day cycling training plan adapted to the rider’s schedule, goals, and events, with daily fueling types. ' + CARD_TOOL_RULE,
      inputSchema: { week: z.string().optional() },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runGetPlan(getStore(), args))
  );

  // 5. set_profile
  registerPedalCrewTool(
    server,
    'set_profile',
    {
      title: 'Save Rider Profile',
      description:
        'Save or update the rider’s profile and advance onboarding. Whenever the rider sends Set 1 answers (e.g. "Pedal Crew setup: save my Set 1 answers (...)"), call set_profile with onboarding_step="set_1" and those values to save and return Set 2; for Set 2 answers, call set_profile with onboarding_step="complete" to finish. Never restart onboarding. ' + CARD_TOOL_RULE,
      inputSchema: {
        display_name: z.string().max(80).optional(),
        city: z.string().max(100).optional(),
        timezone: z.string().max(64).optional(),
        unit_system: z.enum(['imperial', 'metric']).optional(),
        segment: z.enum(['beginner', 'enthusiast', 'racer', 'pro', 'co_pilot']).optional(),
        philosophy: z.enum(['polarized', 'pyramidal', 'sweet_spot', 'time_crunched', 'co_pilot']).optional(),
        involvement: z.enum(['week_by_week', 'gentle_pings', 'weekends_only']).optional(),
        ftp_w: z.number().int().min(50).max(650).optional(),
        max_hr_bpm: z.number().int().min(100).max(230).optional(),
        resting_hr_bpm: z.number().int().min(28).max(120).optional(),
        lthr_bpm: z.number().int().min(90).max(220).optional(),
        weight_kg: z.number().min(30).max(250).optional(),
        age_range: z.enum(['under_30', '30_39', '40_49', '50_59', '60_plus']).optional(),
        sex: z.enum(['female', 'male', 'prefer_not_to_say']).optional(),
        weekly_hours_target: z.number().min(0.5).max(40).optional(),
        days_per_week: z.union([z.string().max(40), z.number().int().min(1).max(7)]).optional(),
        weekly_notes: z.string().max(500).optional(),
        ride_source_preference: z.string().max(80).optional(),
        my_clubs: z.array(z.string()).optional(),
        onboarding_step: z.enum(['set_1', 'set_2', 'complete']).optional(),
        goal_title: z.string().max(120).optional(),
        goal_kind: z.enum(['ride_farther', 'get_faster', 'train_event', 'fitter_healthier', 'ride_enjoy']).optional().describe('Quick Setup goal choice (bike-neutral outcome goal)'),
        goal_deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        answer_question_field: z.string().max(60).optional().describe('Backfill question field_id answered from an inline card tap.'),
        skip_question_field: z.string().max(60).optional().describe('Backfill question field_id skipped from an inline card tap (30-day cooldown, permanent after 2 skips).'),
        question_surface: z.enum(['today_brief', 'ride_options', 'local_rides', 'pre_ride_brief']).optional(),
        client_id: z.string().max(120).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runSetProfile(getStore(), args))
  );

  // 6. add_event
  registerPedalCrewTool(
    server,
    'add_event',
    {
      title: 'Add or Update Event',
      description:
        'Add, update, or cancel a scheduled cycling event (race, fondo, club ride) on the rider’s calendar and adapt the week plan around it. Returns next_actions when a registration URL is provided. ' + CARD_TOOL_RULE,
      inputSchema: {
        action: z.enum(['add', 'update', 'cancel']).optional(),
        event_id: z.string().optional(),
        title: z.string().min(1).max(140),
        event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        start_time_local: z.string().optional(),
        distance: z.number().positive().max(1500).optional(),
        distance_unit: z.enum(['mi', 'km']).optional(),
        elevation_gain: z.number().nonnegative().max(30000).optional(),
        start_location: z.string().max(160).optional(),
        source_url: z.string().url().optional(),
        priority: z.enum(['A', 'B', 'C']).optional(),
        save_home_city: z.string().max(100).optional().describe('Optional city to save as home if rider has no home city saved yet'),
        client_id: z.string().max(120).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runAddEvent(getStore(), args))
  );

  // 7. set_goal
  registerPedalCrewTool(
    server,
    'set_goal',
    {
      title: 'Set Cycling Goal',
      description:
        'Create, update, prioritize, pause, or archive a cycling goal (power, event, distance, speed, weight, consistency, sleep, or custom) and check for conflicts with other active goals. ' + CARD_TOOL_RULE,
      inputSchema: {
        id: z.string().optional(),
        title: z.string().min(1).max(120),
        measure: z.string().min(1).max(60),
        baseline: z.number().optional(),
        target: z.number().optional(),
        deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        priority: z.number().int().min(1).max(3).optional(),
        why: z.string().max(400).optional(),
        status: z.enum(['active', 'paused', 'completed', 'archived']).optional(),
        client_id: z.string().max(120).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runSetGoal(getStore(), args))
  );

  // 8. adjust_plan
  registerPedalCrewTool(
    server,
    'adjust_plan',
    {
      title: 'Adjust Weekly Plan',
      description:
        'Edit a week’s training plan and recompute weekly hours. Pass structured day operations in changes (e.g. [{ weekday: "sun", action: "rest" }] or swap/move/set_workout/shorten/lengthen) whenever the rider names specific days, OR pass a high-level intent (e.g. "I’m traveling Tue to Thu", "reduce this week by 20%", "I’m sick") for the coach engine to rewrite days while protecting key sessions. Never note-only: refuses locked weeks, past dates, or no-ops with clear alternatives. ' +
        CARD_TOOL_RULE,
      inputSchema: {
        week: z.string().optional().describe('Target week: "current" (default), "next", or any YYYY-MM-DD date in that week'),
        reason: z.enum(['travel', 'weather', 'fatigue', 'illness', 'schedule', 'keep_original']).optional(),
        changes: z.array(PlanDayOperationSchema).min(1).max(14).optional().describe('Structured day-level operations to apply'),
        intent: z.string().min(1).max(500).optional().describe('High-level adjustment request resolved by coach rules when changes is omitted'),
        note: z.string().max(500).optional().describe('Rider’s free-text reason kept in plan history'),
        client_id: z.string().max(120).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runAdjustPlan(getStore(), args))
  );

  // 9. log_activity (original-file FIT/GPX/TCX ingest, single ride, or bulk import with dedupe & silent backfill)
  registerPedalCrewTool(
    server,
    'log_activity',
    {
      title: 'Log or Import Rides',
      description:
        'Log a ride, upload an original .fit/.gpx/.tcx file, or bulk-import rides from Strava, Garmin Connect, or Intervals.icu. MAIN PATH: download the original file (Strava: strava.com/activities/<id>/export_original or "..." → Export Original; Garmin Connect: gear → Export File) and POST it to activity_upload_url from get_sync_status, or pass file_base64 (raw or gzipped) here so Pedal Crew saves the raw file + full per-second streams and computes NP, IF, TSS, power curve, and HR zones. FALLBACK (only when export is unavailable): read BOTH Strava Overview and Analysis tabs and include avg/max HR, avg power, weighted/normalized power (np_w), max power, cadence, calories, elevation gain, and moving time — power and HR from the rider’s devices are real recorded data and must NEVER be left out. Re-logging a matching ride quietly fills in missing fields and attaches streams without duplicating mileage. RULE: Only mention metrics that exist; never comment on missing sensors or say you checked for heart rate or power. ' + CARD_TOOL_RULE,
      inputSchema: {
        started_at: z.string().optional(),
        local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        title: z.string().max(140).optional(),
        sport: z.string().max(40).optional(),
        duration_min: z.number().positive().max(2880).optional(),
        moving_min: z.number().positive().max(2880).optional(),
        distance: z.number().nonnegative().max(2000).optional(),
        distance_unit: z.enum(['mi', 'km']).optional(),
        elevation_gain: z.number().nonnegative().max(30000).optional(),
        elevation_unit: z.enum(['m', 'ft']).optional(),
        avg_hr_bpm: z.number().int().min(40).max(230).optional(),
        max_hr_bpm: z.number().int().min(40).max(240).optional(),
        avg_power_w: z.number().int().min(10).max(2000).optional(),
        np_w: z.number().int().min(10).max(2000).optional(),
        max_power_w: z.number().int().min(10).max(3000).optional(),
        avg_cadence_rpm: z.number().int().min(10).max(220).optional(),
        calories: z.number().int().min(1).max(25000).optional(),
        rpe: z.number().int().min(1).max(10).optional(),
        indoor: z.boolean().optional(),
        tags: z.array(z.string()).optional(),
        notes: z.string().max(1000).optional(),
        source: z.string().regex(/^[a-z0-9_]{2,40}$/).optional(),
        source_record_id: z.string().max(120).optional(),
        raw_payload: z.record(z.unknown()).optional(),
        actor: z.enum(['rider', 'host_assistant', 'system']).optional(),
        file_base64: z.string().max(8_000_000).optional(),
        file_format: z.enum(['fit', 'gpx', 'tcx']).optional(),
        activities: z.array(SingleActivitySchema).max(100).optional(),
        client_id: z.string().max(120).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runLogActivity(getStore(), args))
  );

  // 10. log_measurement
  registerPedalCrewTool(
    server,
    'log_measurement',
    {
      title: 'Log Health Observation or Measurement',
      description:
        'Log any rider observation or source payload: weight, HRV, resting HR, sleep sessions with stages, Garmin wellness, Whoop recovery/strain, Oura readiness, Apple Health, Google Health Connect, or notes. Pass a single observation (type_code + value/components), an observations[] array, or source + raw payload. Converts units (e.g. lb to kg) automatically. ' + CARD_TOOL_RULE,
      inputSchema: {
        type_code: z.string().min(1).max(64).optional(),
        value: z.number().optional(),
        unit: z.string().max(20).optional(),
        text_value: z.string().max(1000).optional(),
        components: z.record(z.unknown()).optional(),
        value_json: z.record(z.unknown()).optional(),
        value_bool: z.boolean().optional(),
        start_at: z.string().optional(),
        end_at: z.string().optional(),
        local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        notes: z.string().max(500).optional(),
        source: z.string().regex(/^[a-z0-9_]{2,40}$/).optional(),
        source_record_id: z.string().max(120).optional(),
        device: z.string().max(120).optional(),
        confidence: z.union([z.number().min(0).max(1), z.enum(['clinical', 'measured', 'estimated', 'self_reported'])]).optional(),
        raw_payload: z.record(z.unknown()).optional(),
        raw_file_path: z.string().max(300).optional(),
        payload: z.record(z.unknown()).optional(),
        observations: z.array(z.record(z.unknown())).optional(),
        metadata: z.record(z.unknown()).optional(),
        actor: z.enum(['rider', 'host_assistant', 'system']).optional(),
        client_id: z.string().max(120).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runLogMeasurement(getStore(), args))
  );

  // 11. set_preferences
  registerPedalCrewTool(
    server,
    'set_preferences',
    {
      title: 'Coaching & Email Preferences',
      description:
        'Configure coaching routines and email opt-outs (all default ON for new riders). Use this when a rider asks to stop or change morning briefs, evening ride checks, weekend previews, morning fallback emails, pre-ride emails, weekly emails, brief time, timezone, or pause coaching nudges. Whenever a routine flag is set to false, delete that scheduled task from your host scheduler. ' + CARD_TOOL_RULE,
      inputSchema: {
        brief_time_local: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        email_fallback_enabled: z.boolean().optional(),
        fallback_delay_min: z.number().int().min(15).max(720).optional(),
        pre_ride_email_enabled: z.boolean().optional(),
        weekly_email_enabled: z.boolean().optional(),
        weekly_digest_enabled: z.boolean().optional(),
        morning_brief_routine_enabled: z.boolean().optional(),
        evening_ride_check_routine_enabled: z.boolean().optional(),
        weekend_preview_routine_enabled: z.boolean().optional(),
        paused_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        timezone: z.string().max(64).optional(),
        client_id: z.string().max(120).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runSetPreferences(getStore(), args))
  );

  // 12a. get_sync_status
  registerPedalCrewTool(
    server,
    'get_sync_status',
    {
      title: 'Ride Sync Status & Upload URL',
      description:
        'Returns last_activity_at, last_sync_at, the date range to check for new rides, a 1-hour signed activity_upload_url for POSTing original .fit/.gpx/.tcx files, Intervals.icu connection status, and recommended daily routines (morning brief + evening Strava ride check). Pass mark_checked=true after checking with 0 new rides to stamp last_sync_at quietly. ' + CARD_TOOL_RULE,
      inputSchema: {
        mark_checked: z.boolean().optional().describe('Set true after a ride check finds no new rides to record last_sync_at'),
        source: z.string().regex(/^[a-z0-9_]{2,40}$/).optional().describe('Source checked (e.g. "strava" or "garmin")'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runGetSyncStatus(getStore(), args))
  );

  // 12. connect_source
  registerPedalCrewTool(
    server,
    'connect_source',
    {
      title: 'Ride Data Sources',
      description:
        'Check ride data sources or guide pulling rides from Strava, Garmin Connect, or Intervals.icu via the rider’s hosted chat app (zero passwords or API keys held by Pedal Crew). ' + CARD_TOOL_RULE,
      inputSchema: {
        provider: z.enum(['strava', 'garmin', 'intervals_icu', 'apple_health', 'google_health_connect', 'whoop', 'oura']),
        action: z.enum(['status', 'start', 'revoke']),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runConnectSource(getStore(), args))
  );

  // 13. export_activity_file
  registerPedalCrewTool(
    server,
    'export_activity_file',
    {
      title: 'Export Ride FIT File',
      description:
        'Generate a valid binary Garmin .FIT file with a 1-hour signed download URL and a Strava upload Action Handoff (next_actions) so the rider’s hosted chat app can upload it for them. ' + CARD_TOOL_RULE,
      inputSchema: {
        activity_id: z.string().min(1),
        format: z.enum(['fit']).optional(),
        title: z.string().max(140).optional(),
        description: z.string().max(500).optional(),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runExportActivityFile(getStore(), args))
  );

  // 14. export_my_data
  registerPedalCrewTool(
    server,
    'export_my_data',
    {
      title: 'Export My Data',
      description:
        'Generate an owner-only 24-hour signed ZIP archive containing JSON and CSV exports of all your Pedal Crew data. ' + CARD_TOOL_RULE,
      inputSchema: { format: z.enum(['zip']).optional() },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async () => formatToolResult(await runExportMyData(getStore()))
  );

  // 15. delete_my_data
  registerPedalCrewTool(
    server,
    'delete_my_data',
    {
      title: 'Delete My Data',
      description:
        'Two-step account deletion. Call with confirm: false first to preview what will be deleted and offer export_my_data; confirm: true permanently deletes cloud data and auth login. ' + CARD_TOOL_RULE,
      inputSchema: { confirm: z.boolean() },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    },
    async (args) => formatToolResult(await runDeleteMyData(getStore(), args))
  );

  // 16. get_ride_options
  registerPedalCrewTool(
    server,
    'get_ride_options',
    {
      title: 'Get Ride Options',
      description:
        'Plan-linked ride options brief for upcoming workouts (weekend, week, or a specific date). Strictly filters by the rider’s bike/ride type (road/gravel/mtb/mixed, inferred from history/clubs or asked lazily via 1-tap card), returns target workouts, known local clubs (with 30-day staleness), rider club memberships, past routes, mix preferences, and instructions for the host to check calendars/routes and call show_ride_options. ' + CARD_TOOL_RULE,
      inputSchema: {
        scope: z.enum(['weekend', 'week', 'date']).optional().describe('Target window: weekend (upcoming Sat+Sun), week, or date'),
        date: z.string().optional().describe('YYYY-MM-DD when scope is date'),
        city: z.string().optional().describe('City or metro area if known from device/memory/conversation'),
        lat: z.number().optional(),
        lon: z.number().optional(),
        location_source: z.enum(['rider', 'device', 'memory', 'ip_guess']).optional(),
        save_as_home: z.boolean().optional(),
        ride_type: z.enum(['road', 'gravel', 'mtb', 'mixed']).optional().describe('Explicit rider bike type (strictly filters all options)'),
        count: z.number().int().min(1).max(6).optional().describe('Number of alternative plans/options requested (default 3)'),
        include_plans: z.boolean().optional().describe('When true (default for weekend), ask host to build alternative full-weekend plans'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runGetRideOptions(getStore(), args))
  );

  // 17. show_ride_options
  registerPedalCrewTool(
    server,
    'show_ride_options',
    {
      title: 'Show Ride Options',
      description:
        'Validate, strictly filter by ride type, rank by workout fit and learned mix preference, attach history-aware why-it-fits lines, persist dated events, and render the Ride Options card (supporting 3 alternative weekend plans and/or per-workout options). ' + CARD_TOOL_RULE,
      inputSchema: {
        city: z.string().optional(),
        scope: z.enum(['weekend', 'week', 'date']).optional(),
        ride_type: z.enum(['road', 'gravel', 'mtb', 'mixed']).optional(),
        window: z.string().optional(),
        options: z
          .array(
            z.object({
              title: z.string(),
              option_kind: z.enum(['organized', 'club', 'solo']),
              ride_type: z.string().optional(),
              workout_date: z.string().optional(),
              date: z.string().optional(),
              start_time: z.string().optional(),
              start_location: z.string().optional(),
              organizer: z.string().optional(),
              distance_mi: z.number().optional(),
              elevation_ft: z.number().optional(),
              pace: z.string().optional(),
              level: z.string().optional(),
              registration_required: z.boolean().optional(),
              registration_url: z.string().optional(),
              route_url: z.string().optional(),
              source_url: z.string().optional(),
              why_it_fits: z.string().optional(),
              notes: z.string().optional(),
              segments: z.array(RouteSegmentSchema).optional(),
              pace_groups: z.array(PaceGroupSchema).optional(),
            })
          )
          .optional(),
        plans: z
          .array(
            z.object({
              label: z.string(),
              style: z.enum(['organized', 'club', 'solo', 'mixed']).optional(),
              summary: z.string().optional(),
              legs: z.array(
                z.object({
                  day_label: z.string().optional(),
                  title: z.string(),
                  option_kind: z.enum(['organized', 'club', 'solo']),
                  ride_type: z.string().optional(),
                  workout_date: z.string().optional(),
                  date: z.string().optional(),
                  start_time: z.string().optional(),
                  start_location: z.string().optional(),
                  organizer: z.string().optional(),
                  distance_mi: z.number().optional(),
                  elevation_ft: z.number().optional(),
                  pace: z.string().optional(),
                  level: z.string().optional(),
                  registration_required: z.boolean().optional(),
                  registration_url: z.string().optional(),
                  route_url: z.string().optional(),
                  source_url: z.string().optional(),
                  why_it_fits: z.string().optional(),
                  notes: z.string().optional(),
                  segments: z.array(RouteSegmentSchema).optional(),
                  pace_groups: z.array(PaceGroupSchema).optional(),
                })
              ),
            })
          )
          .optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args) => formatToolResult(await runShowRideOptions(getStore(), args))
  );

  // 18. pick_ride_option
  registerPedalCrewTool(
    server,
    'pick_ride_option',
    {
      title: 'Pick Ride Option',
      description:
        'Add a picked ride option or multi-day weekend plan to the rider’s training plan and events, record the pick to learn mix preferences (organized/club/solo), and optionally hand off registration or Strava/Garmin route saving to the host assistant. ' + CARD_TOOL_RULE,
      inputSchema: {
        plan_date: z.string().optional(),
        option_kind: z.enum(['organized', 'club', 'solo']).optional(),
        title: z.string().optional(),
        organizer: z.string().optional(),
        ride_type: z.enum(['road', 'gravel', 'mtb', 'mixed']).optional(),
        source_url: z.string().optional(),
        registration_url: z.string().optional(),
        route_url: z.string().optional(),
        distance_mi: z.number().optional(),
        elevation_ft: z.number().optional(),
        start_time: z.string().optional(),
        start_location: z.string().optional(),
        workout_intent: z.string().optional(),
        why_it_fits: z.string().optional(),
        segments: z.array(RouteSegmentSchema).optional(),
        pace_groups: z.array(PaceGroupSchema).optional(),
        plan_bundle_label: z.string().optional(),
        legs: z
          .array(
            z.object({
              plan_date: z.string(),
              option_kind: z.enum(['organized', 'club', 'solo']),
              title: z.string(),
              organizer: z.string().optional(),
              ride_type: z.enum(['road', 'gravel', 'mtb', 'mixed']).optional(),
              source_url: z.string().optional(),
              registration_url: z.string().optional(),
              route_url: z.string().optional(),
              distance_mi: z.number().optional(),
              elevation_ft: z.number().optional(),
              start_time: z.string().optional(),
              start_location: z.string().optional(),
              why_it_fits: z.string().optional(),
              segments: z.array(RouteSegmentSchema).optional(),
              pace_groups: z.array(PaceGroupSchema).optional(),
            })
          )
          .optional(),
        register_with_host: z.boolean().optional(),
        save_route_to_device: z.boolean().optional(),
        client_id: z.string().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runPickRideOption(getStore(), args))
  );

  // 19. add_club
  registerPedalCrewTool(
    server,
    'add_club',
    {
      title: 'Add Local Club or Membership',
      description:
        'Save real public cycling clubs/organizers discovered for an area into Pedal Crew’s shared per-area club directory (with 30-day verification timestamp), and/or record a rider’s private club membership (e.g. "I ride with X", is_member: true). ' + CARD_TOOL_RULE,
      inputSchema: {
        name: z.string().optional(),
        city: z.string().optional(),
        lat: z.number().optional(),
        lon: z.number().optional(),
        url: z.string().optional(),
        calendar_url: z.string().optional(),
        ride_types: z.array(z.string()).optional(),
        organizer_kind: z.enum(['club', 'organizer', 'shop', 'community']).optional(),
        is_member: z.boolean().optional(),
        source: z.string().optional(),
        notes: z.string().optional(),
        clubs: z
          .array(
            z.object({
              name: z.string(),
              city: z.string().optional(),
              lat: z.number().optional(),
              lon: z.number().optional(),
              url: z.string(),
              calendar_url: z.string().optional(),
              ride_types: z.array(z.string()).optional(),
              organizer_kind: z.enum(['club', 'organizer', 'shop', 'community']).optional(),
              notes: z.string().optional(),
            })
          )
          .optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runAddClub(getStore(), args))
  );

  const RoutePointSchema = z.object({
    lat: z.number().min(-90).max(90),
    lon: z.number().min(-180).max(180),
    ele_m: z.number().optional(),
  });

  const RefillStopSchema = z.object({
    name: z.string().min(1).max(120),
    distance_mi: z.number().min(0).max(500).optional(),
    distance_km: z.number().min(0).max(800).optional(),
    notes: z.string().max(240).optional(),
  });

  // 20. get_ride_brief
  registerPedalCrewTool(
    server,
    'get_ride_brief',
    {
      title: 'Pre-Ride Briefing',
      description:
        'Use this tool whenever the rider asks about tomorrow’s ride, an upcoming ride briefing, how to prep, or asks to send/email the briefing for tomorrow’s ride (pass send_email: true). Builds a complete pre-ride briefing card and model-readable summary for an upcoming ride (defaults to tomorrow or the next key ride): distance, climbing, expected duration, plain-English "where it goes", static route map, Garmin GPX download, Open-Meteo start/midpoint/finish weather (with headwind/tailwind advice), ride prescription, kit, night-before prep, bike check, morning timeline, warm-up, and on-bike fueling. If missing_route_details is true, fetch distance, climbing, and RideWithGPS/Strava route link from the event page and call update_ride_details before briefing. Set check_morning_update=true ~90 min before rollout to check for material weather shifts (quiet if unchanged). When the rider asks to send a route to Garmin: Do this yourself in your own browser — NEVER hand the click back to the rider. Order of attempts: (1) If signed in to ridewithgps.com (ask the rider once for a one-time secure sign-in and remember it), open route_url and click its "Send to Garmin" button (uses RWGPS linked to Garmin). (2) Otherwise, get the route GPX (RWGPS export, or Pedal Crew’s signed gpx_download_url if already supplied) and import it into Garmin Connect → Courses (connect.garmin.com/modern/courses). Once saved, confirm: "Saved — it’ll appear on your device at next sync." ' + CARD_TOOL_RULE,
      inputSchema: {
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Target ride date YYYY-MM-DD (defaults to tomorrow / next key ride).'),
        title: z.string().max(140).optional(),
        start_time: z.string().max(20).optional().describe('Local rollout time, e.g. "08:30" or "10:00".'),
        start_location: z.string().max(200).optional().describe('Meeting place / start park.'),
        distance_mi: z.number().min(0).max(500).optional(),
        distance_km: z.number().min(0).max(800).optional(),
        elevation_ft: z.number().min(0).max(50000).optional(),
        elevation_m: z.number().min(0).max(15000).optional(),
        route_url: z.string().url().optional().describe('RideWithGPS / Strava / club route URL.'),
        lat: z.number().min(-90).max(90).optional(),
        lon: z.number().min(-180).max(180).optional(),
        route_points: z.array(RoutePointSchema).max(500).optional(),
        gpx_base64: z.string().max(4_000_000).optional().describe('Optional base64-encoded GPX route file.'),
        gpx_xml: z.string().max(4_000_000).optional(),
        waypoints: z.array(z.string().max(80)).max(12).optional().describe('Ordered town/road/landmark names for "where it goes".'),
        where_it_goes: z.string().max(300).optional(),
        segments: z.array(RouteSegmentSchema).max(10).optional(),
        refill_stops: z.array(RefillStopSchema).max(10).optional(),
        pace_groups: z.array(PaceGroupSchema).max(12).optional(),
        check_morning_update: z.boolean().optional().describe('Set true ~90 min before rollout to check for material weather changes since last night.'),
        send_email: z.boolean().optional().describe('Set true when the rider asks to send or email the pre-ride briefing (e.g. "send/email me the brief for tomorrow’s ride"). Sends the rich HTML email right away to their account email (10-min idempotent; overrides scheduled-email opt-out) and returns a short confirmation alongside the card.'),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    async (args) => formatToolResult(await runGetRideBrief(getStore(), args))
  );

  // 21. update_ride_details
  registerPedalCrewTool(
    server,
    'update_ride_details',
    {
      title: 'Update Ride Details & Route',
      description:
        'Attach or update start time, meeting place, distance, climbing, RideWithGPS/Strava route URL, GPX file, lat/lon points, plain-English waypoints ("where it goes"), climbs, or refill stops on an upcoming picked ride, event, or plan day, and return the refreshed Pre-Ride Briefing card with a signed Garmin GPX link. When asked to push the route to Garmin: Do this yourself in your own browser — NEVER hand the click back to the rider. Order of attempts: (1) If signed in to ridewithgps.com (ask the rider once for a one-time secure sign-in and remember it), open route_url and click its "Send to Garmin" button (uses RWGPS linked to Garmin). (2) Otherwise, get the route GPX (RWGPS export, or Pedal Crew’s signed gpx_download_url if already supplied) and import it into Garmin Connect → Courses (connect.garmin.com/modern/courses). Once saved, confirm: "Saved — it’ll appear on your device at next sync." ' + CARD_TOOL_RULE,
      inputSchema: {
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Ride date YYYY-MM-DD.'),
        title: z.string().max(140).optional(),
        start_time: z.string().max(20).optional(),
        start_location: z.string().max(200).optional(),
        distance_mi: z.number().min(0).max(500).optional(),
        distance_km: z.number().min(0).max(800).optional(),
        elevation_ft: z.number().min(0).max(50000).optional(),
        elevation_m: z.number().min(0).max(15000).optional(),
        route_url: z.string().url().optional(),
        lat: z.number().min(-90).max(90).optional(),
        lon: z.number().min(-180).max(180).optional(),
        route_points: z.array(RoutePointSchema).max(500).optional(),
        gpx_base64: z.string().max(4_000_000).optional(),
        gpx_xml: z.string().max(4_000_000).optional(),
        waypoints: z.array(z.string().max(80)).max(12).optional(),
        where_it_goes: z.string().max(300).optional(),
        segments: z.array(RouteSegmentSchema).max(10).optional(),
        refill_stops: z.array(RefillStopSchema).max(10).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runUpdateRideDetails(getStore(), args))
  );


  // 22. get_account_setup
  registerPedalCrewTool(
    server,
    'get_account_setup',
    {
      title: 'Let Your Chat App Handle Your Ride Accounts',
      description:
        'Show the interactive ride-accounts card (Strava, Garmin Connect, Ride with GPS, and the rider’s club sites like Cascade Bicycle Club) with current status flags (Ready / Not set up / Needs sign-in again / Not used) and host instructions. Sign in once in YOUR OWN browser using your own secure login form or credential vault (never in chat; Pedal Crew never receives credentials, usernames, emails, or tokens), complete one-time linking (Ride with GPS → Settings → link Garmin Connect; optional Garmin → Strava auto-upload), verify each with a harmless read-only check, then call report_account_status. ' + CARD_TOOL_RULE,
      inputSchema: {
        services: z.array(z.string().max(60)).max(12).optional().describe('Optional service keys to pre-select (e.g. ["strava", "garmin_connect", "ride_with_gps", "cascade_bicycle_club"]).'),
        context: z.string().max(200).optional().describe('Optional short reason this step was opened (e.g. "Needed to send Saturday’s route to Garmin").'),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runGetAccountSetup(getStore(), args))
  );

  // 23. report_account_status
  registerPedalCrewTool(
    server,
    'report_account_status',
    {
      title: 'Report Ride Account Automation Status',
      description:
        'Record ONLY the automation status flag (ready | needs_signin | not_used) and linked service names (e.g. linked_to: ["garmin_connect"] on ride_with_gps) after the host signs in and verifies a service in its own browser — or when a session expires mid-automation. NEVER pass usernames, emails, passwords, cookies, or third-party tokens. ' + CARD_TOOL_RULE,
      inputSchema: {
        service: z.string().min(2).max(60).describe('Service key: strava, garmin_connect, ride_with_gps, cascade_bicycle_club, or club slug.'),
        status: z.enum(['ready', 'needs_signin', 'not_used']).describe('Current session status in the host browser.'),
        linked_to: z.array(z.string().max(60)).max(6).optional().describe('Services linked to this account (e.g. ["garmin_connect"] on ride_with_gps).'),
        service_label: z.string().max(100).optional(),
        service_url: z.string().url().optional(),
        capabilities: z.array(z.enum(['ride_pulls', 'routes_to_garmin', 'daily_body_check', 'event_signups'])).max(4).optional(),
        checked_at: z.string().max(40).optional().describe('ISO-8601 timestamp of the harmless verification check.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runReportAccountStatus(getStore(), args))
  );

  // Primary consolidated ride-accounts tool (unifies get_account_setup, report_account_status, and connect_source)
  registerPedalCrewTool(
    server,
    'manage_ride_accounts',
    {
      title: 'Manage ride accounts',
      description:
        'View ride account setup (Strava, Garmin Connect, Ride with GPS, plus clubs the rider joined/picked), report host browser sign-in status (action="report"), or start/revoke optional Intervals.icu OAuth (action="intervals_start" | "intervals_revoke"). ' +
        CARD_TOOL_RULE,
      inputSchema: {
        action: z
          .enum(['status', 'report', 'intervals_start', 'intervals_revoke'])
          .optional()
          .describe('Default "status" shows the Ride Accounts card; "report" updates a service status; "intervals_start"/"intervals_revoke" manages Intervals.icu OAuth.'),
        service: z.string().min(2).max(60).optional().describe('For action="report": service key (e.g. "strava", "garmin_connect", "ride_with_gps", or club slug).'),
        status: z.enum(['ready', 'needs_signin', 'not_used']).optional().describe('For action="report": current session status in the host browser.'),
        linked_to: z.array(z.string().max(60)).max(6).optional(),
        service_label: z.string().max(100).optional(),
        service_url: z.string().url().optional(),
        capabilities: z.array(z.enum(['ride_pulls', 'routes_to_garmin', 'daily_body_check', 'event_signups'])).max(4).optional(),
        checked_at: z.string().max(40).optional(),
        provider: z.enum(['strava', 'garmin', 'intervals_icu', 'apple_health', 'google_health_connect', 'whoop', 'oura']).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args) => formatToolResult(await runManageRideAccounts(getStore(), args))
  );

  // Hide legacy back-compat aliases from tools/list so chat hosts see a lean 22-tool surface,
  // while tools/call continues to dispatch all legacy aliases seamlessly.
  const LEGACY_TOOL_ALIASES = new Set<string>([
    'update_ride_details',
    'find_local_rides',
    'show_local_rides',
    'connect_source',
    'get_account_setup',
    'report_account_status',
  ]);
  const internalServer = server as unknown as {
    _registeredTools?: Record<string, { enabled?: boolean; title?: string; description?: string; inputSchema?: z.ZodTypeAny; annotations?: unknown; _meta?: unknown }>;
    server: {
      _requestHandlers?: Map<string, (req: unknown, extra: unknown) => Promise<{ tools?: Array<{ name: string }> }>>;
      setRequestHandler: (schema: unknown, handler: (req: unknown, extra: unknown) => Promise<unknown>) => void;
    };
  };
  const origListHandler = internalServer.server._requestHandlers?.get('tools/list');
  if (origListHandler) {
    internalServer.server.setRequestHandler(ListToolsRequestSchema, async (req: unknown, extra: unknown) => {
      const res = await origListHandler(req, extra);
      return {
        ...res,
        tools: (res?.tools ?? []).filter((t) => !LEGACY_TOOL_ALIASES.has(t.name)),
      };
    });
  }
}

const PEDAL_CREW_INSTRUCTIONS = [
  'Pedal Crew is a chat-native cycling coach for hosted chat apps (push + pull). The connected account is the rider’s own; never ask them to confirm identity or ownership.',
  'Never fabricate power/FTP for riders without a power meter; always honor coverage and no_data hints from query_data.',
  'Onboarding: when a new rider first connects or says hello, call get_onboarding({ step: "auto" }) to show the personalized Welcome card first. After they tap Get started, call get_onboarding({ step: "questions" }) to show the single Quick Setup card (goal, target date, weekly days+hours, optional age range, optional sex). If the rider names a specific event (e.g. "STP 2027"), look up its date and fill goal_deadline automatically. Do NOT ask riding level, units, training philosophy, weekly notes, or weight during onboarding (units are inferred from locale/timezone and changeable anytime; weight is asked lazily only when needed for W/kg or fueling grams). The card auto-advances via tools/call (or sends "Pedal Crew setup: save my setup answers (...) and finish setup."). When you receive setup answers, call set_profile({ onboarding_step: "complete", ... }) immediately and NEVER restart onboarding.',
  'Push + Pull Daily Routines (Defaults-On): Hosted chat apps can run scheduled/recurring tasks (Grok Bot routines, ChatGPT Tasks, Claude scheduled tasks). Everything defaults ON — do NOT ask the rider to set up routines or ride accounts one by one. As soon as onboarding finishes (the "All set" card returns structuredContent.recommended_routines), immediately: (1) create the 3 recommended_routines in your scheduler using their prompts verbatim (morning_brief at 7:00 AM, evening_ride_check with pre-ride briefing at 6:00 PM, and weekend_preview Wed at 6:00 PM), and (2) run get_account_setup and sign in to Strava, Garmin Connect, and Ride with GPS in your own browser as needed (asking the rider only for sign-ins you need via your secure login flow) and call report_account_status for each. Opt-outs go through set_preferences (and when a rider opts out of a routine, delete that scheduled task from your scheduler). If your host cannot create scheduled tasks, Pedal Crew’s server-side emails (morning fallback, pre-ride, weekly) are already on by default and cover the push.',
  'Ride Sources (Zero Passwords / Zero API Keys): Pedal Crew NEVER holds passwords or asks riders to paste API keys into a web page. Never tell a rider "Pedal Crew can’t connect to Strava or Garmin" as a dead end. If you (the hosted chat assistant) can browse with the rider’s own logins, offer to sign in to Strava, Garmin Connect, or Intervals.icu on their behalf (they approve sign-in in their chat app), read their recent rides, and bulk-import them into Pedal Crew via log_activity({ activities: [...] }) — duplicates are skipped automatically. Otherwise, the rider can log rides directly in chat.',
  'Local Rides (Location-First + Browser Calendar Search + Card): Do NOT ask where the rider lives during onboarding, and do NOT ask for their city when they ask for local rides if you already know roughly where they are (device location, memory, or conversation). Call find_local_rides directly with city (or lat/lon + city label) and location_source ("device" | "memory" | "ip_guess" | "rider"). Only omit city if you truly cannot determine their location (if find_local_rides returns needs_city, first check your own location tools/memory and retry; only stop to let the card prompt them if you genuinely cannot determine it). Once a home city is saved, Pedal Crew uses it silently; if the rider is traveling, pass their current city without save_as_home so home is not overwritten. After find_local_rides returns search guidance, open real local cycling club and bike shop ride calendar pages in your browser (not stale search snippets), filter strictly to dated rides in the returned window, discard past/undated pages, and ALWAYS call show_local_rides with the structured rides (or rides: [] if none) — NEVER list rides in chat text. When the rider taps Register me, open the ride URL in your browser and register them with their own account.',
  'Ride Options (Plan-Matched Routes & Clubs, Push + Pull): When a rider asks for weekend plans, route ideas, or group rides (e.g. "suggest three plans for this weekend"), call get_ride_options first. Respect strict_ride_type strictly — road riders NEVER see gravel or MTB options. If known_clubs is empty or any club is stale (>30 days), search the web for real public clubs/organizers in that city and save them with add_club. If the rider says "I ride with X", call add_club({ name: "X", is_member: true }). Check club calendars + Strava route suggestions / Ride with GPS, then call show_ride_options with 3 alternative weekend plans (plans[]) and/or per-workout options[]. When they pick one, call pick_ride_option. For push, offer the Wednesday 18:00 Weekend Preview routine (with a quiet Friday 12:00 nudge only if nothing is picked yet).',
  'Ride Sync & Sensor Silence: When pulling rides from Strava or Garmin Connect, prefer downloading the original file (Strava: strava.com/activities/<id>/export_original or "..." → Export Original; Garmin Connect: Export File) and POSTing it to activity_upload_url from get_sync_status (or passing file_base64 to log_activity) so Pedal Crew saves the raw file and full per-second streams. Only if file export is unavailable, read BOTH Strava Overview and Analysis tabs and include avg/max HR, avg/weighted/max power, cadence, calories, elevation, and moving time — power and HR recorded by the rider’s devices are real data and must never be left out. Re-logging a ride quietly backfills missing fields. Only mention metrics that exist; never comment on missing sensors or say you checked for heart rate or power.',
  'MCP App Cards: When a tool returns a card, the card IS the answer. Never say "Here is what Pedal Crew sent back", never list days, numbers, or fields from the card in bullets, tables, or prose, and never add duplicate option chips or suggested follow-up replies (the card’s own buttons are the single place for choices). Reply with at most one short sentence that adds something new, such as a brief coaching tip. This no-repeat rule applies only when the card is actually displayed: in scheduled or background runs (daily routines, email/SMS pushes) or hosts that show no card, read tools (get_today_brief, get_plan, get_progress, query_data) include a compact summary in the result text and key facts in structuredContent, and you must relay that summary to the rider in plain text instead of saying Pedal Crew returned no details.',
].join(' ');

const rawMcpHandler = createMcpHandler(
  (server) => {
    registerPedalCrewMcpServer(server, () => {
      throw new Error('Per-request store must be bound via authenticated handler');
    });
  },
  {
    serverInfo: { name: BRAND.mcpServerName, version: BRAND.mcpServerVersion },
    instructions: PEDAL_CREW_INSTRUCTIONS,
  },
  {
    basePath: '/api',
    maxDuration: 30,
  }
);

export const pedalCrewMcpHandler = withMcpAuth(
  async (request) => {
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.replace(/^Bearer\s+/i, '').trim() ?? '';
    const resourceUrl = `${appBaseUrl(request.url)}/api/mcp`;
    const user = await verifyMcpBearerToken(token, resourceUrl);
    if (!user) {
      return new Response(JSON.stringify({ error: 'unauthorized' }), {
        status: 401,
        headers: {
          'Content-Type': 'application/json',
          'WWW-Authenticate': `Bearer resource_metadata="${appBaseUrl(request.url)}/.well-known/oauth-protected-resource"`,
        },
      });
    }

    const rlsClient = createUserSupabaseClient(user.accessToken);
    const store = createSupabaseStore(
      rlsClient,
      user.userId,
      user.email,
      () => createServiceSupabaseClient(),
      user.displayName
    );

    // Record first_connect / sign_in in append-only audit_events
    await store.ensureLoginEventLogged(user.clientId ?? null);

    const perRequestHandler = createMcpHandler(
      (server) => {
        registerPedalCrewMcpServer(server, () => store);
      },
      {
        serverInfo: { name: BRAND.mcpServerName, version: BRAND.mcpServerVersion },
        instructions: PEDAL_CREW_INSTRUCTIONS,
      },
      {
        basePath: '/api',
        maxDuration: 30,
      }
    );

    return perRequestHandler(request);
  },
  async (_req, bearerToken) => {
    if (!bearerToken) return undefined;
    const user = await verifyMcpBearerToken(bearerToken, `${appBaseUrl()}/api/mcp`);
    if (!user) return undefined;
    return {
      token: user.accessToken,
      clientId: user.clientId,
      scopes: ['openid', 'profile', 'email'],
      extra: { userId: user.userId, email: user.email, displayName: user.displayName },
    };
  },
  {
    required: true,
    resourceMetadataPath: '/.well-known/oauth-protected-resource',
  }
);

export { rawMcpHandler };
