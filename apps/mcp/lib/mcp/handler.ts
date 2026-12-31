import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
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
  runDeleteMyData,
  runExportActivityFile,
  runExportMyData,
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
import { MCP_APP_VIEWS, MCP_VIEW_SLUGS, renderMcpViewHtml } from './views';

/**
 * Registers all 15 Pedal Crew MCP tools and all ui://pedalcrew/* MCP App resources on an McpServer instance.
 * Shared between the live Streamable HTTP handler and our local end-to-end MCP test harness.
 */
export function registerPedalCrewMcpServer(server: McpServer, getStore: () => PedalCrewStore) {
  // Register all 11+ ui://pedalcrew/* MCP Apps resources
  for (const slug of MCP_VIEW_SLUGS) {
    const def = MCP_APP_VIEWS[slug];
    server.resource(def.title, def.uri, { description: def.description, mimeType: 'text/html' }, async () => ({
      contents: [{ uri: def.uri, mimeType: 'text/html', text: renderMcpViewHtml(slug) }],
    }));
  }

  // 1. get_today_brief
  server.tool(
    'get_today_brief',
    'Get today’s planned cycling session, day-type fueling & sleep cue, yesterday’s summary, and active goals. Stamps last_brief_viewed_at to suppress morning email fallback.',
    { date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() },
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runGetTodayBrief(getStore(), args))
  );

  // 2. get_progress
  server.tool(
    'get_progress',
    'Get active goal progress, training load & readiness summary (always reporting load_method and sensor coverage), goal conflicts, or latest activity detail.',
    {
      scope: z.enum(['goals', 'readiness', 'conflicts', 'latest_activity']).optional(),
      window_days: z.number().int().min(7).max(365).optional(),
    },
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runGetProgress(getStore(), args))
  );

  // 3. query_data
  server.tool(
    'query_data',
    'Run any structured analytic query over activities, power curves, measurements, goals, events, or daily training load with coverage reporting, empty-bucket zero-filling, period comparisons, and graceful no-power fallbacks.',
    QueryDataInputSchema.shape,
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runQueryData(getStore(), args))
  );

  // 4. get_plan
  server.tool(
    'get_plan',
    'Get the 7-day cycling training plan adapted to the rider’s philosophy, involvement, and scheduled events, with daily fueling types.',
    { week: z.string().optional() },
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runGetPlan(getStore(), args))
  );

  // 5. set_profile
  server.tool(
    'set_profile',
    'Save or update the rider’s profile (city, timezone, units, segment, training philosophy, involvement, FTP/HR thresholds, weight, weekly hours, gear, clubs).',
    {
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
      weekly_hours_target: z.number().min(0.5).max(40).optional(),
      availability: z.record(z.unknown()).optional(),
      gear: z.record(z.unknown()).optional(),
      my_clubs: z.array(z.string()).optional(),
      client_id: z.string().max(120).optional(),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runSetProfile(getStore(), args))
  );

  // 6. add_event
  server.tool(
    'add_event',
    'Add, update, or cancel a planned ride/event (club ride, century, race). Automatically adjusts lead-in days, schedules a day-before brief, and returns next_actions for registration handoff.',
    {
      action: z.enum(['add', 'update', 'cancel']).optional(),
      event_id: z.string().optional(),
      title: z.string().min(1).max(160),
      event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      start_time_local: z.string().max(16).optional(),
      distance: z.number().positive().optional(),
      distance_unit: z.enum(['mi', 'km']).optional(),
      elevation_gain: z.number().nonnegative().optional(),
      start_location: z.string().max(160).optional(),
      source_url: z.string().url().optional(),
      priority: z.enum(['A', 'B', 'C']).optional(),
      client_id: z.string().max(120).optional(),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runAddEvent(getStore(), args))
  );

  // 7. set_goal
  server.tool(
    'set_goal',
    'Create, update, pause, or archive a cycling or health goal (event, FTP, weight, strength, weekly hours, long rides) and check for multi-goal conflicts.',
    {
      goal_id: z.string().optional(),
      action: z.enum(['upsert', 'pause', 'archive']).optional(),
      title: z.string().min(1).max(160),
      measure: z.string().min(1).max(64),
      measure_params: z.record(z.unknown()).optional(),
      baseline: z.number().optional(),
      target: z.number().optional(),
      deadline: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      priority: z.number().int().min(1).max(5).optional(),
      why: z.string().max(400).optional(),
      client_id: z.string().max(120).optional(),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runSetGoal(getStore(), args))
  );

  // 8. adjust_plan
  server.tool(
    'adjust_plan',
    'Adjust a training week for travel, weather, fatigue, illness, or schedule changes. Respects human-coach lock in Co-Pilot mode.',
    {
      week: z.string().optional(),
      reason: z.enum(['travel', 'weather', 'fatigue', 'illness', 'schedule']),
      changes: z.string().min(1).max(400),
      move_day: z
        .object({
          from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        })
        .optional(),
      client_id: z.string().max(120).optional(),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runAdjustPlan(getStore(), args))
  );

  // 9. log_activity
  server.tool(
    'log_activity',
    'Log a ride in plain language with or without sensors. Computes channel flags and fallback load (TSS, hrTSS, TRIMP, or session RPE) without fabricating missing power.',
    {
      started_at: z.string().optional(),
      local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      title: z.string().max(160).optional(),
      sport: z.string().max(40).optional(),
      duration_min: z.number().positive().max(1440),
      distance: z.number().nonnegative().optional(),
      distance_unit: z.enum(['mi', 'km']).optional(),
      elevation_gain: z.number().nonnegative().optional(),
      avg_hr_bpm: z.number().int().min(40).max(230).optional(),
      avg_power_w: z.number().positive().max(2000).optional(),
      rpe: z.number().int().min(1).max(10).optional(),
      indoor: z.boolean().optional(),
      tags: z.array(z.string()).optional(),
      notes: z.string().max(1000).optional(),
      client_id: z.string().max(120).optional(),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runLogActivity(getStore(), args))
  );

  // 10. log_measurement
  server.tool(
    'log_measurement',
    'Log weight, sleep hours, resting HR, HRV, soreness, or a free-text catch-up note.',
    {
      type_code: z.string().min(1).max(64),
      value: z.number().optional(),
      unit: z.string().max(16).optional(),
      text_value: z.string().max(1000).optional(),
      local_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      client_id: z.string().max(120).optional(),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runLogMeasurement(getStore(), args))
  );

  // 11. set_preferences
  server.tool(
    'set_preferences',
    'Update coaching involvement, philosophy, daily brief time, timezone, email fallback/weekly settings, or pause emails until a date.',
    {
      involvement: z.enum(['week_by_week', 'gentle_pings', 'weekends_only']).optional(),
      philosophy: z.enum(['polarized', 'pyramidal', 'sweet_spot', 'time_crunched', 'co_pilot']).optional(),
      brief_time_local: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      timezone: z.string().max(64).optional(),
      email_fallback_enabled: z.boolean().optional(),
      weekly_email_enabled: z.boolean().optional(),
      weekly_digest_enabled: z.boolean().optional(),
      paused_until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      client_id: z.string().max(120).optional(),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runSetPreferences(getStore(), args))
  );

  // 12. connect_source
  server.tool(
    'connect_source',
    'Check status, start setup, or disconnect an automatic data source (Intervals.icu in v1; Garmin/Withings/WHOOP/Oura roadmap). Strava API is not used; use export_activity_file for Strava handoff.',
    {
      provider: z.enum(['intervals_icu', 'garmin', 'withings', 'whoop', 'oura']),
      action: z.enum(['status', 'start', 'revoke']),
    },
    { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runConnectSource(getStore(), args))
  );

  // 13. export_activity_file
  server.tool(
    'export_activity_file',
    'Generate a valid binary .fit file for an activity, returning a 1-hour signed download URL and next_actions for uploading to Strava.',
    {
      activity_id: z.string().min(1),
      format: z.enum(['fit']).optional(),
      title: z.string().max(160).optional(),
      description: z.string().max(500).optional(),
    },
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async (args) => formatToolResult(await runExportActivityFile(getStore(), args))
  );

  // 14. export_my_data
  server.tool(
    'export_my_data',
    'Generate an owner-only 24-hour signed ZIP archive containing JSON and CSV exports of all your Pedal Crew data.',
    { format: z.enum(['zip']).optional() },
    { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    async () => formatToolResult(await runExportMyData(getStore()))
  );

  // 15. delete_my_data
  server.tool(
    'delete_my_data',
    'Two-step account deletion. Call with confirm: false first to preview what will be deleted and offer export_my_data; confirm: true permanently deletes cloud data and auth login.',
    { confirm: z.boolean() },
    { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
    async (args) => formatToolResult(await runDeleteMyData(getStore(), args))
  );
}

const rawMcpHandler = createMcpHandler(
  (server) => {
    registerPedalCrewMcpServer(server, () => {
      throw new Error('Per-request store must be bound via authenticated handler');
    });
  },
  {
    serverInfo: { name: BRAND.mcpServerName, version: BRAND.mcpServerVersion },
    instructions:
      'Pedal Crew is a chat-native cycling coach. Never fabricate power/FTP for riders without a power meter; always honor coverage and no_data hints from query_data. Use next_actions for outside-site handoffs like Strava uploads or club ride registration.',
  },
  {
    basePath: '/api',
    maxDuration: 30,
  }
);

export const pedalCrewMcpHandler = withMcpAuth(
  async (request) => {
    // Per-request authenticated MCP handler using RLS-scoped Supabase client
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
    const store = createSupabaseStore(rlsClient, user.userId, user.email, () => createServiceSupabaseClient());

    const perRequestHandler = createMcpHandler(
      (server) => {
        registerPedalCrewMcpServer(server, () => store);
      },
      {
        serverInfo: { name: BRAND.mcpServerName, version: BRAND.mcpServerVersion },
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
      extra: { userId: user.userId, email: user.email },
    };
  },
  {
    required: true,
    resourceMetadataPath: '/.well-known/oauth-protected-resource',
  }
);

export { rawMcpHandler };
