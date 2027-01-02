import { BRAND } from '@pedalcrew/coach-core';

export const MCP_VIEW_SLUGS = [
  'welcome',
  'onboarding-questions',
  'onboarding-done',
  'today-brief',
  'onboarding-defaults',
  'week-plan',
  'goal-dashboard',
  'metric-trends',
  'activity-logged',
  'goal-conflict',
  'sources-status',
  'preferences-saved',
  'local-rides',
  'ride-options',
  'ride-brief',
  'account-setup',
  'export-ready',
  'delete-warning',
  'deleted',
] as const;

export type McpViewSlug = (typeof MCP_VIEW_SLUGS)[number];

export interface McpViewDefinition {
  slug: McpViewSlug;
  uri: string;
  title: string;
  description: string;
}

export const MCP_APP_VIEWS: Record<McpViewSlug, McpViewDefinition> = {
  welcome: {
    slug: 'welcome',
    uri: `${BRAND.uiScheme}/welcome`,
    title: 'Welcome to Pedal Crew',
    description: 'Warm welcome card showing how Pedal Crew helps you reach your cycling goals.',
  },
  'onboarding-questions': {
    slug: 'onboarding-questions',
    uri: `${BRAND.uiScheme}/onboarding-questions`,
    title: 'Quick Setup',
    description: 'Optional starter questions with sensible defaults and one-line reasons.',
  },
  'onboarding-done': {
    slug: 'onboarding-done',
    uri: `${BRAND.uiScheme}/onboarding-done`,
    title: 'You’re All Set',
    description: 'Setup complete confirmation with quick-start actions.',
  },
  'today-brief': {
    slug: 'today-brief',
    uri: `${BRAND.uiScheme}/today-brief`,
    title: 'Today’s Cycling Brief',
    description: 'Planned session, day-type fueling & sleep cue, yesterday summary, and active goal snapshot.',
  },
  'onboarding-defaults': {
    slug: 'onboarding-defaults',
    uri: `${BRAND.uiScheme}/onboarding-defaults`,
    title: 'Rider Profile & Coaching Defaults',
    description: 'Saved rider settings, philosophy, units, and weekly targets.',
  },
  'week-plan': {
    slug: 'week-plan',
    uri: `${BRAND.uiScheme}/week-plan`,
    title: '7-Day Training Plan',
    description: 'Weekly schedule adapted to philosophy, involvement, events, and daily fueling.',
  },
  'goal-dashboard': {
    slug: 'goal-dashboard',
    uri: `${BRAND.uiScheme}/goal-dashboard`,
    title: 'Goal Progress & Readiness',
    description: 'Multi-goal progress bars, training load method, and coverage indicator.',
  },
  'metric-trends': {
    slug: 'metric-trends',
    uri: `${BRAND.uiScheme}/metric-trends`,
    title: 'Metric Trends & Analytics',
    description: 'Time-series chart with coverage pill and no-power graceful fallback.',
  },
  'activity-logged': {
    slug: 'activity-logged',
    uri: `${BRAND.uiScheme}/activity-logged`,
    title: 'Ride & Check-in',
    description: 'Confirmation card for logged ride, measurement, or FIT export handoff.',
  },
  'goal-conflict': {
    slug: 'goal-conflict',
    uri: `${BRAND.uiScheme}/goal-conflict`,
    title: 'Goal Conflict Guidance',
    description: 'Highlights competing goals and recommends fueling and priority resolution.',
  },
  'sources-status': {
    slug: 'sources-status',
    uri: `${BRAND.uiScheme}/sources-status`,
    title: 'Connected Sources',
    description: 'Status for Intervals.icu and chat-app ride accounts.',
  },
  'preferences-saved': {
    slug: 'preferences-saved',
    uri: `${BRAND.uiScheme}/preferences-saved`,
    title: 'Preferences Saved',
    description: 'Updated coaching cadence, email schedule, and pause settings.',
  },
  'local-rides': {
    slug: 'local-rides',
    uri: `${BRAND.uiScheme}/local-rides`,
    title: 'Local Group Rides',
    description: 'City context and upcoming local rides near you.',
  },
  'ride-options': {
    slug: 'ride-options',
    uri: `${BRAND.uiScheme}/ride-options`,
    title: 'Ride Options',
    description: 'Plan-matched organized rides, club group rides, and solo routes strictly filtered to your bike type.',
  },
  'ride-brief': {
    slug: 'ride-brief',
    uri: `${BRAND.uiScheme}/ride-brief`,
    title: 'Pre-Ride Brief',
    description: 'Distance, where the route goes, static map, Garmin GPX action, start/mid/finish weather, prescription, kit, bike check, and fueling.',
  },
  'account-setup': {
    slug: 'account-setup',
    uri: `${BRAND.uiScheme}/account-setup`,
    title: 'Ride Account Automation',
    description: 'Pick which ride accounts your chat app handles (Strava, Garmin Connect, Ride with GPS, clubs) — status flags only, never passwords.',
  },
  'export-ready': {
    slug: 'export-ready',
    uri: `${BRAND.uiScheme}/export-ready`,
    title: 'Data Export Ready',
    description: 'Owner-only 24-hour signed ZIP archive link.',
  },
  'delete-warning': {
    slug: 'delete-warning',
    uri: `${BRAND.uiScheme}/delete-warning`,
    title: 'Confirm Account Deletion',
    description: 'Step 1 warning showing what will be erased and offering an export first.',
  },
  deleted: {
    slug: 'deleted',
    uri: `${BRAND.uiScheme}/deleted`,
    title: 'Account Deleted',
    description: 'Confirmation that all cloud data has been permanently removed.',
  },
};

export const MCP_APP_MIME = 'text/html;profile=mcp-app' as const;

/** Sandboxed views are self-contained. No outbound network is required. */
export const MCP_APP_RESOURCE_META = {
  ui: {
    prefersBorder: false,
    csp: {
      connectDomains: ['https://heypedalcrew.com'] as string[],
      resourceDomains: ['https://heypedalcrew.com'] as string[],
    },
  },
};

/** Primary ui://pedalcrew/* resource URI declared on each tool in tools/list. */
export const MCP_TOOL_VIEWS = {
  get_onboarding: MCP_APP_VIEWS.welcome.uri,
  find_local_rides: MCP_APP_VIEWS['local-rides'].uri,
  show_local_rides: MCP_APP_VIEWS['local-rides'].uri,
  get_ride_options: MCP_APP_VIEWS['ride-options'].uri,
  show_ride_options: MCP_APP_VIEWS['ride-options'].uri,
  pick_ride_option: MCP_APP_VIEWS['week-plan'].uri,
  add_club: MCP_APP_VIEWS['ride-options'].uri,
  get_ride_brief: MCP_APP_VIEWS['ride-brief'].uri,
  update_ride_details: MCP_APP_VIEWS['ride-brief'].uri,
  manage_ride_accounts: MCP_APP_VIEWS['account-setup'].uri,
  get_account_setup: MCP_APP_VIEWS['account-setup'].uri,
  report_account_status: MCP_APP_VIEWS['account-setup'].uri,
  get_today_brief: MCP_APP_VIEWS['today-brief'].uri,
  get_progress: MCP_APP_VIEWS['goal-dashboard'].uri,
  query_data: MCP_APP_VIEWS['metric-trends'].uri,
  get_plan: MCP_APP_VIEWS['week-plan'].uri,
  set_profile: MCP_APP_VIEWS['onboarding-defaults'].uri,
  add_event: MCP_APP_VIEWS['week-plan'].uri,
  set_goal: MCP_APP_VIEWS['goal-dashboard'].uri,
  adjust_plan: MCP_APP_VIEWS['week-plan'].uri,
  log_activity: MCP_APP_VIEWS['activity-logged'].uri,
  log_measurement: MCP_APP_VIEWS['activity-logged'].uri,
  set_preferences: MCP_APP_VIEWS['preferences-saved'].uri,
  connect_source: MCP_APP_VIEWS['sources-status'].uri,
  get_sync_status: MCP_APP_VIEWS['sources-status'].uri,
  export_activity_file: MCP_APP_VIEWS['activity-logged'].uri,
  export_my_data: MCP_APP_VIEWS['export-ready'].uri,
  delete_my_data: MCP_APP_VIEWS['delete-warning'].uri,
} as const;

export type McpAppToolName = keyof typeof MCP_TOOL_VIEWS;

