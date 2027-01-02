import { BRAND } from '@pedalcrew/coach-core';
import { signViewTelemetryToken } from '../security/secrets';
import { PEDAL_CREW_LOGO_DATA_URI } from './logoDataUri';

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
    title: 'Activity & Check-in',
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
    description: 'Status for Intervals.icu, 30/15 Coach, and chat-app ride accounts.',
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
    title: 'Pre-Ride Briefing',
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


function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SHARED_CSS = `
  :root {
    --bg: #070a0f;
    --card-bg: linear-gradient(160deg, rgba(19, 28, 40, 0.96) 0%, rgba(11, 16, 24, 0.98) 100%);
    --tile-bg: rgba(255, 255, 255, 0.038);
    --tile-hover: rgba(255, 255, 255, 0.065);
    --border: rgba(255, 255, 255, 0.095);
    --border-strong: rgba(255, 255, 255, 0.17);
    --fg: #f8fafc;
    --fg-2: #cbd5e1;
    --muted: #94a3b8;
    --accent: #00f19f;
    --accent-ink: #04120c;
    --accent-soft: rgba(0, 241, 159, 0.12);
    --accent-border: rgba(0, 241, 159, 0.30);
    --gold: #f5c451;
    --gold-soft: rgba(245, 196, 81, 0.13);
    --gold-border: rgba(245, 196, 81, 0.32);
    --blue: #60a5fa;
    --blue-soft: rgba(96, 165, 250, 0.13);
    --danger: #f87171;
    --danger-soft: rgba(248, 113, 113, 0.13);
    --danger-border: rgba(248, 113, 113, 0.34);
    --shadow: 0 10px 30px rgba(0, 0, 0, 0.36);
    --inset: inset 0 1px 0 rgba(255, 255, 255, 0.06);
  }
  @media (prefers-color-scheme: light) {
    :root:not([data-theme="dark"]) {
      --bg: #f4f7f9;
      --card-bg: #ffffff;
      --tile-bg: #f8fafc;
      --tile-hover: #f1f5f9;
      --border: rgba(15, 23, 42, 0.10);
      --border-strong: rgba(15, 23, 42, 0.18);
      --fg: #0f172a;
      --fg-2: #334155;
      --muted: #64748b;
      --accent: #059669;
      --accent-ink: #ffffff;
      --accent-soft: #ecfdf5;
      --accent-border: rgba(5, 150, 105, 0.30);
      --gold: #b45309;
      --gold-soft: #fef3c7;
      --gold-border: rgba(180, 83, 9, 0.28);
      --blue: #2563eb;
      --blue-soft: #eff6ff;
      --danger: #dc2626;
      --danger-soft: #fef2f2;
      --danger-border: rgba(220, 38, 38, 0.28);
      --shadow: 0 4px 18px rgba(15, 23, 42, 0.07);
      --inset: inset 0 1px 0 rgba(255, 255, 255, 0.8);
    }
  }
  :root[data-theme="light"] {
    --bg: #f4f7f9;
    --card-bg: #ffffff;
    --tile-bg: #f8fafc;
    --tile-hover: #f1f5f9;
    --border: rgba(15, 23, 42, 0.10);
    --border-strong: rgba(15, 23, 42, 0.18);
    --fg: #0f172a;
    --fg-2: #334155;
    --muted: #64748b;
    --accent: #059669;
    --accent-ink: #ffffff;
    --accent-soft: #ecfdf5;
    --accent-border: rgba(5, 150, 105, 0.30);
    --gold: #b45309;
    --gold-soft: #fef3c7;
    --gold-border: rgba(180, 83, 9, 0.28);
    --blue: #2563eb;
    --blue-soft: #eff6ff;
    --danger: #dc2626;
    --danger-soft: #fef2f2;
    --danger-border: rgba(220, 38, 38, 0.28);
    --shadow: 0 4px 18px rgba(15, 23, 42, 0.07);
    --inset: inset 0 1px 0 rgba(255, 255, 255, 0.8);
  }
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--bg);
    color: var(--fg);
    font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  body { padding: 12px; }
  .shell {
    max-width: 680px;
    margin: 0 auto;
    background: var(--card-bg);
    border: 1px solid var(--border);
    border-radius: 18px;
    padding: 18px;
    box-shadow: var(--shadow), var(--inset);
  }
  .hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 14px;
  }
  .brand-lockup {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }
  .brand-logo {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    object-fit: contain;
    flex-shrink: 0;
  }
  .brand-name {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: var(--fg);
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.02em;
    padding: 3px 10px;
    border-radius: 999px;
    background: var(--tile-bg);
    color: var(--muted);
    border: 1px solid var(--border);
    white-space: nowrap;
  }
  .pill.accent {
    background: var(--accent-soft);
    color: var(--accent);
    border-color: var(--accent-border);
  }
  .pill.gold {
    background: var(--gold-soft);
    color: var(--gold);
    border-color: var(--gold-border);
  }
  .pill.danger {
    background: var(--danger-soft);
    color: var(--danger);
    border-color: var(--danger-border);
  }
  .kicker {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.10em;
    text-transform: uppercase;
    color: var(--accent);
    margin: 0 0 4px;
  }
  h1 {
    margin: 0 0 6px;
    font-size: 20px;
    line-height: 1.24;
    letter-spacing: -0.02em;
    font-weight: 700;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 14px;
    line-height: 1.3;
    font-weight: 700;
    color: var(--fg);
  }
  p { margin: 0; }
  .lead {
    color: var(--fg-2);
    font-size: 13.5px;
    line-height: 1.5;
    margin-bottom: 14px;
  }
  .muted { color: var(--muted); font-size: 12.5px; line-height: 1.45; }
  .stack { display: grid; gap: 12px; min-width: 0; }
  .stack > *, .day-list > * { min-width: 0; }
  .grid-2 { display: grid; gap: 10px; grid-template-columns: 1fr; }
  .stats-grid { display: grid; gap: 8px; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @media (min-width: 520px) {
    .grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .stats-grid.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .stats-grid.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  .tile {
    background: var(--tile-bg);
    border: 1px solid var(--border);
    border-radius: 13px;
    padding: 12px 13px;
  }
  .tile.accent {
    background: var(--accent-soft);
    border-color: var(--accent-border);
  }
  .tile.gold {
    background: var(--gold-soft);
    border-color: var(--gold-border);
  }
  .tile.danger {
    background: var(--danger-soft);
    border-color: var(--danger-border);
  }
  .stat-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
    margin-bottom: 3px;
  }
  .stat-val {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--fg);
  }
  .stat-sub {
    font-size: 11.5px;
    color: var(--muted);
    margin-top: 2px;
  }
  .cap-tile {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    background: var(--tile-bg);
    border: 1px solid var(--border);
    border-radius: 13px;
    padding: 11px 12px;
  }
  .cap-icon {
    width: 30px;
    height: 30px;
    border-radius: 9px;
    background: var(--accent-soft);
    color: var(--accent);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .cap-title {
    font-size: 13px;
    font-weight: 700;
    color: var(--fg);
    margin-bottom: 2px;
  }
  .cap-desc {
    font-size: 12px;
    color: var(--muted);
    line-height: 1.4;
  }
  .q-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 9px;
  }
  .q-row {
    background: var(--tile-bg);
    border: 1px solid var(--border);
    border-radius: 13px;
    padding: 11px 13px;
    display: grid;
    gap: 4px;
  }
  .q-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .q-label {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
  }
  .q-val {
    font-size: 14.5px;
    font-weight: 700;
    color: var(--fg);
  }
  .q-why {
    font-size: 12px;
    color: var(--muted);
    line-height: 1.4;
  }
  .opt-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 6px;
  }
  .opt-chip {
    appearance: none;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    color: var(--fg-2);
    border-radius: 999px;
    padding: 5px 11px;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    transition: background .12s ease, border-color .12s ease, color .12s ease;
    text-align: left;
    line-height: 1.3;
  }
  .opt-chip:hover {
    border-color: var(--accent);
    color: var(--fg);
  }
  .opt-chip.selected {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
    font-weight: 600;
  }
  .note-box {
    background: var(--surface-2);
    border: 1px dashed var(--border-strong);
    border-radius: var(--radius-sm);
    padding: 10px 12px;
    font-size: 12.5px;
    color: var(--fg-2);
    line-height: 1.45;
  }
  .note-box strong {
    color: var(--fg);
    font-weight: 600;
  }
  .prev-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 11px;
    border-radius: var(--radius-sm);
    background: var(--tile-bg);
    border: 1px solid var(--border);
    font-size: 12.5px;
    color: var(--fg-2);
  }
  .prev-summary-text {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .prev-summary-check {
    color: var(--accent);
    font-weight: 700;
    flex-shrink: 0;
  }
  .btn-edit {
    appearance: none;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    color: var(--fg-2);
    border-radius: 999px;
    padding: 3px 10px;
    font: 600 11.5px/1.3 inherit;
    cursor: pointer;
    flex-shrink: 0;
    transition: border-color .12s ease, color .12s ease, background .12s ease;
  }
  .btn-edit:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }
  .inline-input {
    width: 100%;
    box-sizing: border-box;
    margin-top: 7px;
    padding: 7px 10px;
    border-radius: 8px;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    color: var(--fg);
    font: 400 12.5px/1.35 inherit;
    outline: none;
    transition: border-color .12s ease, box-shadow .12s ease;
  }
  .inline-input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px var(--accent-soft);
  }
  .inline-input::placeholder {
    color: var(--muted);
  }
  .goal-response {
    display: none;
    margin-top: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--accent);
    line-height: 1.4;
  }
  .goal-response.visible { display: block; }
  .first-ride {
    border: 1px solid var(--accent-border);
    background: var(--accent-soft);
    border-radius: var(--radius-sm);
    padding: 12px 14px;
  }
  .first-ride h2 { margin: 2px 0 4px; font-size: 16px; }
  .saving-bar {
    display: none;
    flex-direction: column;
    gap: 6px;
    padding: 9px 12px;
    border-radius: var(--radius-sm);
    background: var(--accent-soft);
    border: 1px solid var(--accent-border);
    color: var(--fg);
    font-size: 12.5px;
    font-weight: 600;
  }
  .saving-bar.visible {
    display: flex;
  }
  .saving-bar-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .saving-bar-hint {
    font-size: 11.5px;
    font-weight: 500;
    color: var(--muted);
  }
  .saving-track {
    height: 3px;
    border-radius: 999px;
    background: var(--border);
    overflow: hidden;
  }
  .saving-fill {
    height: 100%;
    width: 0%;
    border-radius: 999px;
    background: var(--accent);
  }
  .saving-fill.running {
    animation: saveBeat 600ms linear forwards;
  }
  @keyframes saveBeat {
    from { width: 0%; }
    to { width: 100%; }
  }
  .step-bar {
    display: flex;
    gap: 6px;
    margin-bottom: 12px;
  }
  .step-seg {
    height: 4px;
    flex: 1;
    border-radius: 999px;
    background: var(--border);
  }
  .step-seg.active { background: var(--accent); }
  .progress-track {
    height: 7px;
    border-radius: 999px;
    background: var(--border);
    overflow: hidden;
    margin-top: 7px;
  }
  .progress-fill {
    height: 100%;
    border-radius: 999px;
    background: var(--accent);
  }
  .day-list {
    display: grid;
    gap: 7px;
  }
  .day-row {
    min-width: 0;
    max-width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 12px;
    background: var(--tile-bg);
    border: 1px solid var(--border);
  }
  .day-row.today {
    border-color: var(--accent-border);
    background: var(--accent-soft);
  }
  .day-row.changed {
    border-color: var(--accent);
    background: var(--accent-soft);
    box-shadow: inset 3px 0 0 var(--accent);
  }
  .day-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .day-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--muted);
  }
  .day-dot.hard, .day-dot.event { background: var(--gold); }
  .day-dot.long, .day-dot.moderate { background: var(--accent); }
  .day-dot.easy, .day-dot.strength { background: var(--blue); }
  .day-date {
    font-size: 11.5px;
    font-weight: 700;
    color: var(--muted);
    width: 50px;
    flex-shrink: 0;
  }
  @media (max-width: 440px) {
    .day-fuel { display: none; }
  }
  .day-title {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--fg);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .day-meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 14px;
  }
  .btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 38px;
    padding: 8px 16px;
    border-radius: 999px;
    font: 600 13px/1.2 inherit;
    cursor: pointer;
    border: 1px solid var(--border-strong);
    background: var(--tile-bg);
    color: var(--fg);
    text-decoration: none;
    transition: transform 0.14s ease, background 0.14s ease, opacity 0.14s ease;
  }
  .btn:hover:not(:disabled) {
    background: var(--tile-hover);
    transform: translateY(-1px);
  }
  .btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .btn:disabled { opacity: 0.55; cursor: default; transform: none; }
  .btn.primary {
    background: var(--accent);
    color: var(--accent-ink);
    border-color: transparent;
    font-weight: 700;
  }
  .btn.primary:hover:not(:disabled) { filter: brightness(1.06); }
  .btn.danger {
    background: var(--danger);
    color: #ffffff;
    border-color: transparent;
  }
  .btn.ghost {
    border-color: transparent;
    background: transparent;
    color: var(--muted);
    padding: 8px 10px;
  }
  .btn.ghost:hover:not(:disabled) { color: var(--fg); background: var(--tile-bg); }
  .kv-grid {
    display: grid;
    gap: 8px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .kv-item {
    background: var(--tile-bg);
    border: 1px solid var(--border);
    border-radius: 11px;
    padding: 9px 11px;
  }
  .kv-k { font-size: 11px; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; }
  .kv-v { font-size: 13.5px; color: var(--fg); font-weight: 600; margin-top: 2px; word-break: break-word; }
  .chart-wrap {
    background: var(--tile-bg);
    border: 1px solid var(--border);
    border-radius: 13px;
    padding: 12px 10px 8px;
  }
  .chart-svg { width: 100%; height: auto; display: block; overflow: visible; }
  .trust-foot {
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
    font-size: 11.5px;
    color: var(--muted);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .empty-state {
    padding: 18px 14px;
    text-align: center;
    border-radius: 13px;
    background: var(--tile-bg);
    border: 1px dashed var(--border-strong);
    color: var(--muted);
    font-size: 13px;
  }
  .whats-on {
    border-radius: 14px;
    padding: 12px 14px;
    background: var(--tile-bg);
    border: 1px solid var(--border);
    display: grid;
    gap: 7px;
  }
  .whats-on-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    font-size: 12.5px;
    line-height: 1.35;
  }
  .whats-on-k {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    color: var(--fg);
    font-weight: 600;
  }
  .whats-on-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent);
    flex: 0 0 auto;
  }
  .whats-on-v {
    color: var(--fg-2);
    text-align: right;
    font-size: 12px;
  }
  .whats-on-note {
    margin-top: 2px;
    padding-top: 7px;
    border-top: 1px solid var(--border);
    font-size: 11.5px;
    color: var(--muted);
    line-height: 1.4;
  }
  .card-feedback {
    margin-top: 8px;
    padding: 9px 11px;
    border-radius: 10px;
    font-size: 12px;
    line-height: 1.4;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    background: var(--tile-bg);
    border: 1px solid var(--border);
    color: var(--fg-2);
  }
  .card-feedback.error {
    border-color: color-mix(in srgb, var(--danger) 45%, var(--border));
    background: color-mix(in srgb, var(--danger) 10%, var(--tile-bg));
    color: var(--fg);
  }
  .card-feedback .btn {
    padding: 5px 10px;
    font-size: 11.5px;
  }
  .city-form {
    display: flex;
    gap: 8px;
    align-items: stretch;
  }
  .city-input {
    flex: 1 1 auto;
    min-width: 0;
    height: 40px;
    padding: 0 12px;
    border-radius: 10px;
    border: 1px solid var(--border-strong);
    background: var(--bg);
    color: var(--fg);
    font: inherit;
    font-size: 14px;
    outline: none;
  }
  .city-input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent);
  }
  .confirm-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding: 7px 10px;
    border-radius: 10px;
    background: var(--tile-bg);
    border: 1px solid var(--border);
    font-size: 12px;
    color: var(--fg-2);
  }
  .confirm-bar-actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .link-btn {
    border: none;
    background: transparent;
    color: var(--accent);
    font: inherit;
    font-size: 12px;
    font-weight: 600;
    padding: 2px 0;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .link-btn:hover { opacity: 0.85; }
  .searching-box {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 13px 14px;
    border-radius: 13px;
    background: var(--tile-bg);
    border: 1px solid var(--border);
  }
  .pulse-dot {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    background: var(--accent);
    margin-top: 5px;
    flex: 0 0 auto;
    animation: pc-pulse 1.4s ease-in-out infinite;
  }
  @keyframes pc-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.35; transform: scale(0.82); }
  }
  .ride-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .ride-card {
    background: var(--tile-bg);
    border: 1px solid var(--border);
    border-radius: 13px;
    padding: 12px 13px;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .ride-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .ride-when {
    font-size: 12px;
    font-weight: 700;
    color: var(--accent);
    letter-spacing: 0.01em;
  }
  .ride-source {
    font-size: 11.5px;
    color: var(--muted);
    text-decoration: none;
    font-weight: 600;
  }
  .ride-source:hover { color: var(--fg); text-decoration: underline; }
  .ride-title {
    font-size: 15px;
    font-weight: 700;
    color: var(--fg);
    line-height: 1.25;
  }
  .ride-org {
    font-size: 12px;
    color: var(--muted);
    margin-top: 1px;
  }
  .ride-start {
    font-size: 12.5px;
    color: var(--fg-2);
    line-height: 1.35;
  }
  .ride-notes {
    font-size: 12px;
    color: var(--muted);
    line-height: 1.35;
  }
  .ride-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-top: 2px;
  }
  .ride-actions .btn {
    padding: 7px 12px;
    font-size: 12.5px;
  }
`;

/**
 * Shared client-side SEP-1865 MCP Apps bridge + view renderers.
 * Keeps every ui://pedalcrew/* resource self-contained, CSP-safe, and zero-dependency.
 */
const CLIENT_SCRIPT = `
(function () {
  const SLUG = document.body.dataset.view;
  const TELEMETRY_TOKEN = document.body.dataset.telemetryToken || '';
  const contentEl = document.getElementById('content');
  const pillEl = document.getElementById('status-pill');

  const TELEMETRY_URL = 'https://heypedalcrew.com/api/mcp/view-telemetry';
  let rpcId = 1;
  let initialized = false;
  let hostSupportsServerTools = true;
  let toolCallTimeoutMs = 12000;
  let hostInfo = { name: null, version: null };
  let hostCapabilities = null;
  let hostLocale = null;
  function currentHostLocale() {
    if (hostLocale) return hostLocale;
    if (hostContext && typeof hostContext.locale === 'string') return hostContext.locale;
    return null;
  }

  function inferUnitsFromLocale(locale) {
    if (!locale || typeof locale !== 'string') return null;
    const parts = locale.trim().replace(/_/g, '-').split('-');
    const region = parts.length >= 2 ? parts[parts.length - 1].toUpperCase() : '';
    if (!region || region.length !== 2) return null;
    return (region === 'US' || region === 'LR' || region === 'MM') ? 'imperial' : 'metric';
  }
  let hostContext = {};
  let initResolvers = [];
  let activeCleanup = null;
  const pendingRpc = new Map();

  function hasParentHost() {
    return Boolean(window.parent && window.parent !== window);
  }

  function sendTelemetry(event, extra) {
    if (!hasParentHost() || typeof fetch !== 'function') return;
    try {
      const params = new URLSearchParams();
      params.set('event', String(event));
      params.set('view_slug', String(SLUG || ''));
      if (TELEMETRY_TOKEN) params.set('telemetry_token', TELEMETRY_TOKEN);
      if (hostInfo.name) params.set('host_name', hostInfo.name);
      if (hostInfo.version) params.set('host_version', hostInfo.version);
      if (hostCapabilities) {
        const capKeys = Object.keys(hostCapabilities).filter((k) => hostCapabilities[k] !== false);
        params.set('host_capabilities', capKeys.join(','));
      }
      if (extra) {
        for (const [k, val] of Object.entries(extra)) {
          if (val != null) params.set(k, String(val));
        }
      }
      fetch(TELEMETRY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        keepalive: true,
      }).catch(() => {});
    } catch (_) {
      // Ignore telemetry failures in restricted sandboxes
    }
  }

  function waitForInit(maxMs) {
    if (initialized || !hasParentHost()) return Promise.resolve();
    return new Promise((resolve) => {
      const t = setTimeout(resolve, maxMs || 1500);
      initResolvers.push(() => { clearTimeout(t); resolve(); });
    });
  }

  function postToHost(msg) {
    if (hasParentHost()) {
      window.parent.postMessage(msg, '*');
    }
  }

  function applyTheme(theme) {
    if (theme === 'light' || theme === 'dark') {
      document.documentElement.dataset.theme = theme;
    }
  }

  function notifySize() {
    const h = Math.ceil(document.documentElement.scrollHeight);
    const w = Math.ceil(document.documentElement.scrollWidth);
    postToHost({
      jsonrpc: '2.0',
      method: 'ui/notifications/size-changed',
      params: { width: w, height: h },
    });
  }

  function showCardFeedback(anchorEl, opts) {
    const parent = (anchorEl && anchorEl.closest && anchorEl.closest('.actions, .ride-actions')) || (anchorEl && anchorEl.parentElement) || root;
    const hostContainer = (parent && parent.parentElement) || root;
    let bar = hostContainer.querySelector('.card-feedback');
    if (!bar) {
      bar = document.createElement('div');
      if (parent && parent.parentElement === hostContainer && parent.nextSibling) {
        hostContainer.insertBefore(bar, parent.nextSibling);
      } else {
        hostContainer.appendChild(bar);
      }
    }
    bar.className = 'card-feedback' + (opts && opts.kind === 'error' ? ' error' : '');
    bar.innerHTML = '';
    const msgSpan = document.createElement('span');
    msgSpan.textContent = (opts && opts.text) || '';
    bar.appendChild(msgSpan);
    if (opts && typeof opts.onRetry === 'function') {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'btn';
      retryBtn.textContent = 'Retry';
      retryBtn.addEventListener('click', () => {
        bar.remove();
        opts.onRetry();
      });
      bar.appendChild(retryBtn);
    }
    notifySize();
  }

  function sendUserMessage(text, btn, hintSay) {
    window.__LAST_SENT_MESSAGE__ = text;
    sendTelemetry('ui_message_sent', { used_fallback: true });
    const phrase = hintSay || String(text).slice(0, 60);
    if (btn) {
      const orig = btn.dataset.origLabel || btn.textContent;
      btn.dataset.origLabel = orig;
      btn.disabled = true;
      btn.textContent = 'Asked your chat app…';
      setTimeout(() => {
        btn.disabled = false;
        btn.textContent = orig;
      }, 2400);
    }
    showCardFeedback(btn || root, {
      kind: 'info',
      text: 'Asked your chat app… Nothing yet? Say “' + phrase + '”.',
    });
    postToHost({
      jsonrpc: '2.0',
      id: ++rpcId,
      method: 'ui/message',
      params: {
        role: 'user',
        content: [{ type: 'text', text: String(text) }],
      },
    });
  }

  async function callServerTool(toolName, toolArgs, fallbackMessage, opts) {
    const onFallback = opts && opts.onFallback;
    const btn = opts && opts.btn;
    const hintSay = (opts && opts.hintSay) || fallbackMessage;
    window.__LAST_TOOL_CALL__ = { name: toolName, arguments: toolArgs };
    if (hasParentHost() && !initialized) {
      await waitForInit(1500);
    }
    if (!hasParentHost() || !hostSupportsServerTools) {
      sendTelemetry('tools_call_skipped', { tool_name: toolName, used_fallback: true });
      sendUserMessage(fallbackMessage, btn, hintSay);
      if (onFallback) onFallback();
      return false;
    }
    const startedAt = Date.now();
    const handleFailure = (reasonText) => {
      if (btn) {
        btn.disabled = false;
        if (btn.dataset.origLabel) btn.textContent = btn.dataset.origLabel;
      }
      showCardFeedback(btn || root, {
        kind: 'error',
        text: reasonText + (hintSay ? ' Or say “' + hintSay + '”.' : ''),
        onRetry: () => {
          if (btn) {
            btn.disabled = true;
            btn.textContent = (opts && opts.loadingLabel) || 'Loading…';
          }
          callServerTool(toolName, toolArgs, fallbackMessage, opts);
        },
      });
      if (onFallback) onFallback();
    };
    return new Promise((resolve) => {
      const id = ++rpcId;
      const timer = setTimeout(() => {
        if (!pendingRpc.has(id)) return;
        pendingRpc.delete(id);
        sendTelemetry('tools_call_timeout', {
          tool_name: toolName,
          duration_ms: Date.now() - startedAt,
          error_code: 'TIMEOUT',
          error_message: 'No tools/call response within ' + toolCallTimeoutMs + 'ms',
          used_fallback: true,
        });
        handleFailure('Timed out loading from Pedal Crew.');
        resolve(false);
      }, toolCallTimeoutMs);
      pendingRpc.set(id, {
        resolve: (res) => {
          clearTimeout(timer);
          const duration_ms = Date.now() - startedAt;
          if (res && !res.isError) {
            const viewData = res._meta && res._meta['pedalcrew/view'];
            const payload = (viewData && typeof viewData === 'object') ? viewData : (res.structuredContent || res);
            const metaSlug = res._meta && res._meta.view_slug;
            if (payload && typeof payload === 'object' && (viewData || res.structuredContent || metaSlug)) {
              sendTelemetry('tools_call_ok', { tool_name: toolName, duration_ms, used_fallback: false });
              renderPayload(metaSlug ? Object.assign({ view_slug: metaSlug }, payload) : payload);
              resolve(true);
              return;
            }
          }
          sendTelemetry('tools_call_bad_result', {
            tool_name: toolName,
            duration_ms,
            error_code: res && res.isError ? 'TOOL_IS_ERROR' : 'UNEXPECTED_RESULT',
            used_fallback: true,
          });
          handleFailure('Couldn’t load that right now.');
          resolve(false);
        },
        reject: (err) => {
          clearTimeout(timer);
          sendTelemetry('tools_call_error', {
            tool_name: toolName,
            duration_ms: Date.now() - startedAt,
            error_code: err && err.code != null ? String(err.code) : 'RPC_ERROR',
            error_message: err && err.message ? String(err.message) : 'Unknown RPC error',
            used_fallback: true,
          });
          handleFailure('Couldn’t reach Pedal Crew.');
          resolve(false);
        },
      });
      postToHost({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: {
          name: toolName,
          arguments: toolArgs || {},
        },
      });
    });
  }

  // Inline tools/call helper: returns { ok, payload, error } without replacing the entire card
  function callServerToolInline(toolName, toolArgs) {
    const startedAt = Date.now();
    return new Promise((resolve) => {
      const id = ++rpcId;
      const timer = setTimeout(() => {
        if (!pendingRpc.has(id)) return;
        pendingRpc.delete(id);
        sendTelemetry('tools_call_timeout', {
          tool_name: toolName,
          duration_ms: Date.now() - startedAt,
          error_code: 'TIMEOUT',
          used_fallback: false,
        });
        resolve({ ok: false, error: 'Timed out saving to Pedal Crew.' });
      }, toolCallTimeoutMs);
      pendingRpc.set(id, {
        resolve: (res) => {
          clearTimeout(timer);
          const duration_ms = Date.now() - startedAt;
          if (res && !res.isError) {
            const viewData = res._meta && res._meta['pedalcrew/view'];
            const payload = (viewData && typeof viewData === 'object') ? viewData : (res.structuredContent || res);
            sendTelemetry('tools_call_ok', { tool_name: toolName, duration_ms, used_fallback: false });
            resolve({ ok: true, payload });
            return;
          }
          sendTelemetry('tools_call_bad_result', {
            tool_name: toolName,
            duration_ms,
            error_code: res && res.isError ? 'TOOL_IS_ERROR' : 'UNEXPECTED_RESULT',
            used_fallback: false,
          });
          resolve({ ok: false, error: 'Couldn’t save right now.' });
        },
        reject: (err) => {
          clearTimeout(timer);
          sendTelemetry('tools_call_error', {
            tool_name: toolName,
            duration_ms: Date.now() - startedAt,
            error_code: err && err.code != null ? String(err.code) : 'RPC_ERROR',
            used_fallback: false,
          });
          resolve({ ok: false, error: 'Couldn’t reach Pedal Crew.' });
        },
      });
      postToHost({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: {
          name: toolName,
          arguments: toolArgs || {},
        },
      });
    });
  }

  // DOM helpers
  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'onClick') el.addEventListener('click', v);
        else if (k === 'html') el.innerHTML = v;
        else el.setAttribute(k, String(v));
      }
    }
    if (children != null) {
      const list = Array.isArray(children) ? children : [children];
      for (const c of list) {
        if (c == null || c === false) continue;
        el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      }
    }
    return el;
  }

  function toolBtn(label, toolName, toolArgs, fallbackMessage, opts) {
    const variant = opts && opts.variant;
    const loadingLabel = (opts && opts.loadingLabel) || 'Loading…';
    const hintSay = (opts && opts.hintSay) || label.toLowerCase();
    const cls = variant ? 'btn ' + variant : 'btn';
    const b = h('button', {
      type: 'button',
      class: cls,
      onClick: (ev) => {
        const el = ev.currentTarget;
        el.dataset.origLabel = label;
        el.disabled = true;
        el.textContent = loadingLabel;
        callServerTool(toolName, toolArgs, fallbackMessage, {
          btn: el,
          loadingLabel,
          hintSay,
        });
      },
    }, label);
    return b;
  }

  function actionBtn(label, message, variant, hintSay) {
    const cls = variant ? 'btn ' + variant : 'btn';
    const b = h('button', {
      type: 'button',
      class: cls,
      onClick: (ev) => sendUserMessage(message, ev.currentTarget, hintSay || label.toLowerCase()),
    }, label);
    return b;
  }

  function setPill(text, tone) {
    if (!pillEl) return;
    pillEl.textContent = text;
    pillEl.className = 'pill' + (tone ? ' ' + tone : '');
  }

  function fmtDuration(sec) {
    if (sec == null || isNaN(sec)) return '—';
    const mins = Math.round(sec / 60);
    if (mins < 60) return mins + ' min';
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem ? hrs + 'h ' + rem + 'm' : hrs + 'h';
  }

  function fmtDistance(meters, unit) {
    if (meters == null || isNaN(meters)) return '—';
    if (unit === 'metric') return (meters / 1000).toFixed(1) + ' km';
    return (meters / 1609.344).toFixed(1) + ' mi';
  }

  function fmtDateShort(iso) {
    if (!iso || typeof iso !== 'string') return '';
    const d = new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function fmtLabel(str) {
    if (!str) return '—';
    return String(str).replace(/_/g, ' ').replace(/\\b\\w/g, (c) => c.toUpperCase());
  }

  function fmtMetricTitle(key) {
    const k = String(key || '').toLowerCase();
    if (k.startsWith('duration_s')) return k.endsWith('_avg') ? 'Average Ride Time' : 'Riding Time';
    if (k.startsWith('distance_m')) return k.endsWith('_avg') ? 'Average Distance' : 'Total Distance';
    if (k.startsWith('avg_power_w') || k.startsWith('np_w')) return 'Power Trend';
    if (k.startsWith('avg_hr_bpm')) return 'Heart Rate Trend';
    if (k.startsWith('tss') || k.startsWith('primary_load')) return 'Training Load';
    if (k.startsWith('elevation_gain')) return 'Elevation Gain';
    return fmtLabel(k.replace(/_(sum|avg|min|max|count)$/, ''));
  }

  function fmtMetricValue(key, val) {
    if (val == null) return '—';
    if (typeof val !== 'number') return String(val);
    const k = String(key).toLowerCase();
    if (k.includes('duration_s')) return fmtDuration(val);
    if (k.includes('distance_m')) return (val / 1609.344).toFixed(1) + ' mi';
    if (k.includes('power') || k.includes('ftp') || k.includes('watts')) return Math.round(val) + ' W';
    if (k.includes('hr') || k.includes('bpm')) return Math.round(val) + ' bpm';
    if (k.includes('pct')) return Math.round(val) + '%';
    if (k.includes('tss') || k.includes('load')) return Math.round(val) + ' load';
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
  }

  // Inline SVG icons (16x16, stroke-based)
  const ICONS = {
    target: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>',
    chat: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
    pin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
    activity: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  };

  // --- VIEW RENDERERS ---

  function renderWelcome(p) {
    setPill('Free for good', 'accent');
    const name = p.display_name ? ', ' + p.display_name : '';
    const capabilities = p.capabilities || [
      {
        icon: 'target',
        title: 'Reach your goals',
        desc: 'Raise FTP from 180 to 200 W, finish your first 60- or 100-mile ride, or peak for an event.',
      },
      {
        icon: 'chat',
        title: 'Plain-English answers',
        desc: 'Ask anything about your rides, weekly volume, fueling, or how your training is trending.',
      },
      {
        icon: 'pin',
        title: 'Find local group rides',
        desc: 'Discover rides near you, put them on your plan, and get a day-before brief.',
      },
      {
        icon: 'activity',
        title: 'Your stats, your accounts',
        desc: 'Pull stats from Strava, Garmin, or Intervals.icu via your chat app — zero passwords held.',
      },
    ];

    function makeWelcomeBtn(label, step, fallbackMsg, variant) {
      return h('button', {
        type: 'button',
        class: variant ? 'btn ' + variant : 'btn',
        onClick: (ev) => {
          const btn = ev.currentTarget;
          btn.dataset.origLabel = btn.textContent;
          btn.disabled = true;
          btn.textContent = 'Opening…';
          callServerTool('get_onboarding', { step }, fallbackMsg, {
            btn,
            loadingLabel: 'Opening…',
            hintSay: step === 'done' ? 'skip setup' : 'get started with Pedal Crew',
          });
        },
      }, label);
    }

    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, 'Your cycling coach inside chat'),
        h('h1', null, 'Welcome to Pedal Crew' + name),
        h('p', { class: 'lead' }, p.subtitle || 'I build adaptable weekly plans, answer questions about your riding, and help you hit your goals — right inside this chat.'),
      ]),
      h('div', { class: 'grid-2' }, capabilities.map((c) =>
        h('div', { class: 'cap-tile' }, [
          h('div', { class: 'cap-icon', html: ICONS[c.icon] || ICONS.target }),
          h('div', null, [
            h('div', { class: 'cap-title' }, c.title),
            h('div', { class: 'cap-desc' }, c.desc),
          ]),
        ])
      )),
      h('div', { class: 'actions' }, [
        makeWelcomeBtn('Get started (30 sec)', 'questions', 'Pedal Crew setup: start onboarding (call get_onboarding with step="questions").', 'primary'),
        makeWelcomeBtn('Skip setup for now', 'done', 'Pedal Crew setup: skip onboarding and mark me all set (call get_onboarding with step="done").', 'ghost'),
      ]),
      h('div', { class: 'trust-foot' }, [
        h('span', null, 'Every setup question is optional with sensible defaults.'),
        h('span', null, 'Pedal Crew never holds your passwords.'),
      ]),
    ]);
  }

  function renderOnboardingQuestions(p) {
    setPill('Quick setup', 'accent');
    const questions = Array.isArray(p.questions) ? p.questions : [];
    const skipMsg = p.skip_message || 'Pedal Crew setup: skip onboarding and mark me all set (call get_onboarding with step="done").';

    const COMMIT_MAP = {
      '3d_4h': { days_per_week: '3 days', weekly_hours_target: 4, involvement: 'week_by_week' },
      '3_4d_5h': { days_per_week: '3–4 days', weekly_hours_target: 5, involvement: 'week_by_week' },
      '4_5d_7h': { days_per_week: '4–5 days', weekly_hours_target: 7, involvement: 'week_by_week' },
      '5_plus_10h': { days_per_week: '5+ days', weekly_hours_target: 10, involvement: 'week_by_week' },
      weekends_4h: { days_per_week: 'Weekends only', weekly_hours_target: 4, involvement: 'weekends_only' },
    };

    function hasEventDate(text) {
      if (!text || typeof text !== 'string') return false;
      const s = text.trim();
      if (!s) return false;
      if (/\\b\\d{4}-\\d{2}-\\d{2}\\b/.test(s)) return true;
      if (/\\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?\\s+\\d{1,2}\\b/i.test(s)) return true;
      if (/\\b\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?\\b/.test(s)) return true;
      return false;
    }

    const choiceQuestionIds = [];
    const hiddenQuestionIds = new Set();
    const values = {};
    const labels = {};
    const touched = new Set();
    const freeText = {
      custom_goal: typeof p.initial_custom_goal === 'string' ? p.initial_custom_goal : '',
    };
    let freeTextFocused = false;
    let submitted = false;
    let autoTimer = null;

    for (const q of questions) {
      const opts = Array.isArray(q.options) ? q.options : [];
      if (opts.length > 0) {
        choiceQuestionIds.push(q.id);
        const norm = opts.map((o) => typeof o === 'string' ? { label: o, value: o } : o);
        const def =
          norm.find((o) => o.is_default) ||
          (q.has_default !== false && q.default_value != null
            ? norm.find((o) => o.value === q.default_value || o.label === q.default_display)
            : null);
        if (def) {
          values[q.id] = def.value !== undefined ? def.value : def.label;
          labels[q.id] = def.short_label || def.label;
        }
      }
    }

    function goalIdOf(v) {
      if (v === undefined || v === null || v === '') return null;
      const s = String(v).trim().toLowerCase();
      if (s === 'ride_farther' || s === 'get_faster' || s === 'train_event' || s === 'fitter_healthier' || s === 'ride_enjoy') return s;
      if (s.indexOf('ride farther') === 0 || s === 'ride my first 60-mile ride' || s === 'finish a 100-mile century') return 'ride_farther';
      if (s.indexOf('get faster') === 0 || s === 'raise my ftp / get faster') return 'get_faster';
      if (s.indexOf('get fitter') === 0) return 'fitter_healthier';
      if (s.indexOf('ride more') === 0) return 'ride_enjoy';
      return 'train_event';
    }

    function recomputeHidden() {
      const gid = goalIdOf(values.goal);
      if (choiceQuestionIds.includes('goal_distance')) {
        if (gid === 'ride_farther') hiddenQuestionIds.delete('goal_distance');
        else hiddenQuestionIds.add('goal_distance');
      }
      if (choiceQuestionIds.includes('target_date')) {
        const eventDate = gid === 'train_event' && hasEventDate(freeText.custom_goal);
        if (gid === 'ride_enjoy' || p.skip_target_date || eventDate) hiddenQuestionIds.add('target_date');
        else hiddenQuestionIds.delete('target_date');
      }
    }
    recomputeHidden();

    const unitsNow = inferUnitsFromLocale(currentHostLocale()) || p.unit_system || 'imperial';

    const savingLabelEl = h('span', null, 'Finishing setup…');
    const savingHintEl = h('span', { class: 'saving-bar-hint' }, 'Tap any chip to change');
    const savingFillEl = h('div', { class: 'saving-fill' });
    const savingBarEl = h('div', { class: 'saving-bar', role: 'status', 'aria-live': 'polite' }, [
      h('div', { class: 'saving-bar-row' }, [savingLabelEl, savingHintEl]),
      h('div', { class: 'saving-track' }, [savingFillEl]),
    ]);

    let primaryBtn;
    let skipBtn;
    let customGoalWrap = null;
    let goalResponseEl = null;
    function updateGoalResponse(optValue) {
      if (!goalResponseEl) return;
      const gq = questions.find((x) => x.id === 'goal');
      const gopts = gq && Array.isArray(gq.options) ? gq.options.map((o) => typeof o === 'string' ? { label: o, value: o } : o) : [];
      const hit = gopts.find((o) => (o.value !== undefined ? o.value : o.label) === optValue);
      goalResponseEl.textContent = hit && hit.response ? hit.response : '';
      goalResponseEl.classList.toggle('visible', Boolean(hit && hit.response));
    }
    let eventDateHintEl = null;
    const rowById = {};

    function cancelAutoAdvance() {
      if (autoTimer) {
        clearTimeout(autoTimer);
        autoTimer = null;
      }
      savingBarEl.classList.remove('visible');
      savingFillEl.classList.remove('running');
    }

    activeCleanup = cancelAutoAdvance;

    function syncTargetDateVisibility() {
      recomputeHidden();
      for (const id of ['target_date', 'goal_distance']) {
        if (rowById[id]) rowById[id].style.display = hiddenQuestionIds.has(id) ? 'none' : '';
      }
      if (customGoalWrap) {
        customGoalWrap.style.display = goalIdOf(values.goal) === 'train_event' ? 'block' : 'none';
      }
      if (eventDateHintEl) {
        const gid = goalIdOf(values.goal);
        eventDateHintEl.style.display = gid === 'train_event' && hiddenQuestionIds.has('target_date') && hasEventDate(freeText.custom_goal) ? 'block' : 'none';
      }
      requestAnimationFrame(notifySize);
    }

    function buildArgs() {
      const customGoal = (freeText.custom_goal || '').trim();
      const gid = goalIdOf(values.goal);
      let rawGoal = null;
      if (gid === 'train_event') rawGoal = customGoal || (labels.goal && values.goal !== 'train_event' && values.goal !== 'Train for a specific event' ? String(values.goal) : 'Train for an event');
      else if (gid === 'ride_farther') {
        const legacy = String(values.goal || '');
        if (/^ride my first 60-mile ride$/i.test(legacy) || /^finish a 100-mile century$/i.test(legacy)) rawGoal = legacy;
        else rawGoal = labels.goal_distance ? 'Ride farther · ' + labels.goal_distance : 'Ride farther';
      } else if (gid === 'get_faster') rawGoal = 'Get faster';
      else if (gid === 'fitter_healthier') rawGoal = 'Get fitter & healthier';
      else if (gid === 'ride_enjoy') rawGoal = 'Ride more & enjoy it';
      else if (customGoal) rawGoal = customGoal;
      const skipTarget = hiddenQuestionIds.has('target_date');
      const rawDeadline = skipTarget ? '' : String(values.target_date || '');
      const commitKey = String(values.weekly_commitment || '3_4d_5h');
      const commit = COMMIT_MAP[commitKey] || COMMIT_MAP['3_4d_5h'];
      const inferredUnits = inferUnitsFromLocale(currentHostLocale());

      const args = {
        onboarding_step: 'complete',
        weekly_hours_target: commit.weekly_hours_target,
        days_per_week: commit.days_per_week,
        involvement: commit.involvement,
      };
      if (rawGoal) {
        args.goal_title = rawGoal.slice(0, 120);
        if (gid) args.goal_kind = gid;
      }
      if (/^\\d{4}-\\d{2}-\\d{2}$/.test(rawDeadline)) {
        args.goal_deadline = rawDeadline;
      }
      if (typeof values.age_range === 'string' && values.age_range) {
        args.age_range = values.age_range;
      }
      if (typeof values.sex === 'string' && values.sex) {
        args.sex = values.sex;
      }
      if (inferredUnits) {
        args.unit_system = inferredUnits;
      }
      return args;
    }

    function buildCompactFallback() {
      const customGoal = (freeText.custom_goal || '').trim();
      const fgid = goalIdOf(values.goal);
      let goalLabel = 'not set yet';
      if (fgid === 'train_event') goalLabel = customGoal || 'Train for an event';
      else if (fgid === 'ride_farther') goalLabel = labels.goal_distance ? 'Ride farther · ' + labels.goal_distance : (labels.goal || 'Ride farther');
      else if (fgid) goalLabel = labels.goal || fgid;
      else if (customGoal) goalLabel = customGoal;
      const skipTarget = hiddenQuestionIds.has('target_date');
      const targetLabel = skipTarget ? 'from event' : (labels.target_date || String(values.target_date || 'No fixed date'));
      const weeklyLabel = labels.weekly_commitment || '3–4 days · 5 h';
      const parts = ['goal=' + goalLabel, 'target=' + targetLabel, 'weekly=' + weeklyLabel];
      if (labels.age_range) parts.push('age=' + labels.age_range);
      if (labels.sex) parts.push('sex=' + labels.sex);
      const inferredUnits = inferUnitsFromLocale(currentHostLocale());
      if (inferredUnits) parts.push('units=' + inferredUnits);
      return 'Pedal Crew setup: save my setup answers (' + parts.join(', ') + ') and finish setup.';
    }

    function submitAnswers() {
      if (submitted) return;
      submitted = true;
      cancelAutoAdvance();
      savingLabelEl.textContent = 'Finishing setup…';
      savingHintEl.textContent = '';
      savingFillEl.style.width = '100%';
      savingBarEl.classList.add('visible');
      if (primaryBtn) {
        primaryBtn.disabled = true;
        primaryBtn.textContent = 'Saving…';
      }
      if (skipBtn) skipBtn.disabled = true;
      requestAnimationFrame(notifySize);

      const args = buildArgs();
      const fallbackMsg = buildCompactFallback();
      if (primaryBtn) primaryBtn.dataset.origLabel = 'Looks right — finish setup';
      callServerTool('set_profile', args, fallbackMsg, {
        btn: primaryBtn,
        loadingLabel: 'Finishing…',
        hintSay: 'save my setup answers',
        onFallback: () => {
          savingLabelEl.textContent = '';
        },
      });
    }

    function maybeScheduleAutoAdvance() {
      cancelAutoAdvance();
      if (submitted || freeTextFocused || touched.size === 0) return;
      const visible = choiceQuestionIds.filter((id) => !hiddenQuestionIds.has(id));
      if (visible.length === 0) return;
      const allHaveValue = visible.every((id) => values[id] !== undefined && values[id] !== null);
      if (!allHaveValue) return;
      savingLabelEl.textContent = 'Finishing setup…';
      savingHintEl.textContent = 'Tap any chip to change';
      savingFillEl.style.width = '';
      savingBarEl.classList.add('visible');
      void savingFillEl.offsetWidth;
      savingFillEl.classList.add('running');
      requestAnimationFrame(notifySize);
      autoTimer = setTimeout(() => {
        autoTimer = null;
        submitAnswers();
      }, 600);
    }

    const qItems = questions.map((q) => {
      let opts = Array.isArray(q.options) ? q.options : [];
      if (q.id === 'goal_distance' && q.options_by_unit && Array.isArray(q.options_by_unit[unitsNow])) {
        opts = q.options_by_unit[unitsNow];
      }
      const hasDef = values[q.id] !== undefined && values[q.id] !== null;
      const statusPill = h('span', { class: 'pill' }, q.chip || (hasDef ? 'Default' : 'Optional'));
      const chipBtns = [];

      const chipGroup = opts.length > 0
        ? h('div', { class: 'opt-chips', role: 'group', 'aria-label': q.label }, opts.map((opt) => {
            const o = typeof opt === 'string' ? { label: opt, value: opt } : opt;
            const optValue = o.value !== undefined ? o.value : o.label;
            const optShort = o.short_label || o.label;
            const isSelected = values[q.id] === optValue;
            const btn = h('button', {
              type: 'button',
              class: 'opt-chip' + (isSelected ? ' selected' : ''),
              'aria-pressed': isSelected ? 'true' : 'false',
              'data-question': q.id,
              'data-value': String(optValue),
              onClick: () => {
                if (submitted) return;
                cancelAutoAdvance();
                values[q.id] = optValue;
                labels[q.id] = optShort;
                touched.add(q.id);
                for (const b of chipBtns) {
                  const active = b === btn;
                  b.classList.toggle('selected', active);
                  b.setAttribute('aria-pressed', active ? 'true' : 'false');
                }
                statusPill.textContent = 'Selected ✓';
                statusPill.className = 'pill accent';
                if (primaryBtn && touched.size > 0) {
                  primaryBtn.textContent = 'Finish setup';
                }
                if (q.id === 'goal') {
                  syncTargetDateVisibility();
                  updateGoalResponse(optValue);
                }
                maybeScheduleAutoAdvance();
              },
            }, o.is_default ? o.label + ' (default)' : o.label);
            chipBtns.push(btn);
            return btn;
          }))
        : h('div', { class: 'q-val' }, q.default_display || '—');

      let extraInput = null;
      if (q.id === 'goal') {
        const inputEl = h('input', {
          type: 'text',
          class: 'inline-input',
          value: freeText.custom_goal,
          placeholder: 'Optional: event name & date (e.g. STP 2027, Jul 10)',
          'aria-label': 'Optional custom event goal',
        });
        eventDateHintEl = h('div', {
          class: 'q-why',
          style: 'display:' + (hiddenQuestionIds.has('target_date') ? 'block' : 'none') + ';color:var(--accent);margin-top:4px;',
        }, 'Event date detected — target date skipped.');
        inputEl.addEventListener('input', (ev) => {
          freeText.custom_goal = ev.target.value;
          syncTargetDateVisibility();
        });
        inputEl.addEventListener('focus', () => {
          freeTextFocused = true;
          cancelAutoAdvance();
        });
        inputEl.addEventListener('blur', () => {
          freeTextFocused = false;
          maybeScheduleAutoAdvance();
        });
        inputEl.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            submitAnswers();
          }
        });
        customGoalWrap = h('div', {
          style: goalIdOf(values.goal) === 'train_event' ? 'display:block;' : 'display:none;',
        }, [inputEl, eventDateHintEl]);
        const savedGoalOpt = opts.map((o) => typeof o === 'string' ? { label: o, value: o } : o).find((o) => o.value === values.goal);
        goalResponseEl = h('div', {
          class: 'goal-response' + (savedGoalOpt && savedGoalOpt.response ? ' visible' : ''),
          role: 'status',
          'aria-live': 'polite',
        }, savedGoalOpt && savedGoalOpt.response ? savedGoalOpt.response : '');
        extraInput = h('div', null, [goalResponseEl, customGoalWrap]);
      }

      const row = h('li', {
        class: 'q-row',
        style: hiddenQuestionIds.has(q.id) ? 'display:none;' : '',
      }, [
        h('div', { class: 'q-top' }, [
          h('span', { class: 'q-label' }, q.label + (q.optional !== false ? ' · Optional' : '')),
          statusPill,
        ]),
        chipGroup,
        extraInput,
        q.why ? h('div', { class: 'q-why' }, 'Why we ask: ' + q.why) : null,
      ]);
      rowById[q.id] = row;
      return row;
    });

    primaryBtn = h('button', {
      type: 'button',
      class: 'btn primary',
      onClick: () => submitAnswers(),
    }, 'Looks right — finish setup');

    skipBtn = h('button', {
      type: 'button',
      class: 'btn ghost',
      onClick: () => {
        if (submitted) return;
        submitted = true;
        cancelAutoAdvance();
        primaryBtn.disabled = true;
        skipBtn.disabled = true;
        skipBtn.textContent = 'Skipping…';
        skipBtn.dataset.origLabel = 'Skip for now';
        callServerTool('get_onboarding', { step: 'done' }, skipMsg, {
          btn: skipBtn,
          loadingLabel: 'Skipping…',
          hintSay: 'skip setup for now',
        });
      },
    }, 'Skip for now');

    return h('div', { class: 'stack' }, [
      h('div', { class: 'step-bar', 'aria-label': 'Quick setup' }, [h('div', { class: 'step-seg active' })]),
      h('div', null, [
        h('p', { class: 'kicker' }, p.kicker || 'Quick setup · 30 sec'),
        h('h1', null, p.title || 'Quick setup'),
        h('p', { class: 'lead' }, p.subtitle || 'Tap your answers and I’ll finish automatically.'),
      ]),
      h('ul', { class: 'q-list' }, qItems),
      savingBarEl,
      h('div', { class: 'actions' }, [primaryBtn, skipBtn]),
    ]);
  }

  function renderOnboardingDone(p) {
    setPill('All set', 'accent');
    const chips = Array.isArray(p.summary_chips) ? p.summary_chips : [];
    const editBtn = h('button', {
      type: 'button',
      class: 'btn-edit',
      onClick: (ev) => {
        const b = ev.currentTarget;
        b.dataset.origLabel = 'Edit answers';
        b.disabled = true;
        b.textContent = 'Opening…';
        callServerTool('get_onboarding', { step: 'questions' }, 'Edit my setup answers.', {
          btn: b,
          loadingLabel: 'Opening…',
          hintSay: 'edit my setup answers',
        });
      },
    }, 'Edit answers');

    const d = p.defaults_on || {};
    const whatsOnRows = [
      ['Ride accounts', d.ride_accounts || 'Handled by your chat app'],
      ['Morning brief', d.morning_brief || '7:00 AM daily'],
      ['Evening ride check + pre-ride brief', d.evening_ride_check || '6:00 PM daily'],
      ['Weekend preview', d.weekend_preview || 'Wed 6:00 PM'],
      ['Emails', d.emails || 'Morning fallback, pre-ride & weekly'],
    ];

    return h('div', { class: 'stack' }, [
      h('div', { class: 'tile accent', style: 'display:flex;align-items:flex-start;gap:12px;' }, [
        h('div', { class: 'cap-icon', style: 'background:var(--accent);color:var(--accent-ink);', html: ICONS.check }),
        h('div', null, [
          h('h1', { style: 'margin-bottom:4px;font-size:19px;' }, p.title || 'You’re all set'),
          h('p', { class: 'muted', style: 'color:var(--fg-2);' }, p.subtitle || 'Everything below is turned on by default. Pedal Crew never holds your passwords or API keys.'),
        ]),
      ]),
      chips.length > 0
        ? h('div', { class: 'chip-row', style: 'align-items:center;' }, [...chips.map((c) => h('span', { class: 'pill' }, c)), editBtn])
        : h('div', { class: 'chip-row' }, [editBtn]),
      p.first_ride_idea && p.first_ride_idea.headline
        ? h('div', { class: 'first-ride' }, [
            h('p', { class: 'kicker' }, 'Your first ride this week'),
            h('h2', null, p.first_ride_idea.headline),
            p.first_ride_idea.detail ? h('p', { class: 'muted', style: 'color:var(--fg-2);font-size:13px;' }, p.first_ride_idea.detail) : null,
          ])
        : null,
      h('div', { class: 'whats-on' }, [
        h('div', { class: 'stat-label', style: 'margin-bottom:2px;' }, 'What’s on'),
        ...whatsOnRows.map(([k, v]) =>
          h('div', { class: 'whats-on-row' }, [
            h('span', { class: 'whats-on-k' }, [h('span', { class: 'whats-on-dot' }), k]),
            h('span', { class: 'whats-on-v' }, v),
          ])
        ),
        h('p', { class: 'whats-on-note' }, d.opt_out_hint || 'Say “stop morning briefs” or similar anytime to change this.'),
      ]),
      h('div', { class: 'actions' }, [
        toolBtn('This week’s plan', 'get_plan', {}, 'Show me this week’s training plan.', { hintSay: 'show this week’s plan' }),
      ]),
    ]);
  }


  function renderPrescriptionBlock(pr, compact) {
    if (!pr) return null;
    const pills = [];
    if (pr.recommended_pace_group && pr.recommended_pace_group.name) {
      pills.push(h('span', { class: 'rx-pill group' }, 'Join ' + pr.recommended_pace_group.name + (pr.recommended_pace_group.speed_range ? ' (' + pr.recommended_pace_group.speed_range + ')' : '')));
    }
    if (pr.headline) {
      pills.push(h('span', { class: 'rx-pill' }, pr.headline));
    }
    const lines = [];
    if (!compact && Array.isArray(pr.blocks)) {
      for (const b of pr.blocks.slice(0, 3)) {
        lines.push(h('div', { class: 'rx-line' }, [h('strong', { style: 'color:var(--text);' }, b.label + ': '), b.detail]));
      }
    }
    if (Array.isArray(pr.guardrails) && pr.guardrails.length > 0) {
      const gList = compact ? pr.guardrails.slice(0, 1) : pr.guardrails.slice(0, 2);
      for (const g of gList) {
        lines.push(h('div', { class: 'rx-line' }, '• ' + g));
      }
    }
    if (!compact && pr.fueling_cue) {
      lines.push(h('div', { class: 'rx-line' }, [h('strong', { style: 'color:var(--text);' }, 'Fuel: '), pr.fueling_cue]));
    }
    if (pr.adherence_nudge) {
      lines.push(h('div', { class: 'rx-line', style: 'color:#fcd34d;' }, 'Note: ' + pr.adherence_nudge));
    }
    return h('div', { class: 'rx-box' }, [
      h('div', { class: 'rx-head' }, pills),
      ...lines,
    ]);
  }

  function renderWhatsNewLine(wn) {
    if (!wn || !wn.line) return null;
    const cleanText = String(wn.line).replace(/^New:\\s*/i, '');
    return h('div', { class: 'whats-new-line' }, [
      h('span', { class: 'whats-new-badge' }, 'What’s new'),
      h('span', null, cleanText),
    ]);
  }

  function renderProfileQuestionTile(q) {
    if (!q || !q.prompt || !Array.isArray(q.options) || q.options.length === 0) return null;
    const tile = h('div', { class: 'quick-q-tile', 'data-field-id': q.field_id || '' }, []);
    const statusEl = h('p', { class: 'muted', style: 'display:none;margin:0;font-size:12px;' }, '');
    const allButtons = [];

    const setBusy = (busy, label) => {
      for (const b of allButtons) b.disabled = busy;
      if (busy) {
        statusEl.style.display = 'block';
        statusEl.className = 'muted';
        statusEl.textContent = label || 'Saving…';
      }
    };

    const runAction = async (toolArgs, busyLabel, defaultConfirm) => {
      setBusy(true, busyLabel);
      const res = await callServerToolInline(q.save_tool || 'set_profile', toolArgs);
      if (res.ok) {
        const msg = (res.payload && res.payload.confirmation) || defaultConfirm;
        tile.innerHTML = '';
        tile.appendChild(h('p', { class: 'quick-q-confirmed' }, '✓ ' + msg));
        return;
      }
      for (const b of allButtons) b.disabled = false;
      statusEl.style.display = 'block';
      statusEl.className = 'muted';
      statusEl.textContent = (res.error || 'Couldn’t save right now.') + ' ';
      const retryBtn = h('button', { class: 'quick-q-skip', type: 'button' }, 'Retry');
      retryBtn.addEventListener('click', () => runAction(toolArgs, busyLabel, defaultConfirm));
      statusEl.appendChild(retryBtn);
    };

    const row = h('div', { class: 'quick-q-row' }, q.options.map((opt) => {
      const btn = h('button', { class: 'btn quick-q-chip', type: 'button' }, opt.label);
      allButtons.push(btn);
      btn.addEventListener('click', () => {
        runAction(opt.tool_args || {}, 'Saving…', 'Saved — ' + opt.label + '.');
      });
      return btn;
    }));

    if (q.skip_tool_args) {
      const skipBtn = h('button', { class: 'quick-q-skip', type: 'button' }, 'Skip');
      allButtons.push(skipBtn);
      skipBtn.addEventListener('click', () => {
        runAction(q.skip_tool_args, 'Skipping…', 'Got it — we won’t ask again for a month.');
      });
      row.appendChild(skipBtn);
    }

    tile.appendChild(h('div', { class: 'quick-q-head' }, [
      h('p', { class: 'quick-q-prompt' }, q.prompt),
      h('span', { class: 'pill', style: 'font-size:10px;' }, '1 quick tap'),
    ]));
    if (q.why) tile.appendChild(h('p', { class: 'quick-q-why' }, q.why));
    tile.appendChild(row);
    tile.appendChild(statusEl);
    return tile;
  }


  function renderBodyCheckBanner(r, dateIso, showKeepBtn) {
    if (!r || !r.headline) return null;
    const toneColor = r.status === 'red' ? '#ef4444' : r.status === 'yellow' ? '#f59e0b' : '#34d399';
    const bgTint = r.status === 'red'
      ? 'rgba(239,68,68,0.10)'
      : r.status === 'yellow'
        ? 'rgba(245,158,11,0.10)'
        : 'rgba(52,211,153,0.10)';
    const borderTint = r.status === 'red'
      ? 'rgba(239,68,68,0.35)'
      : r.status === 'yellow'
        ? 'rgba(245,158,11,0.35)'
        : 'rgba(52,211,153,0.32)';
    return h('div', {
      class: 'tile',
      style: 'padding:10px 12px;background:' + bgTint + ';border-color:' + borderTint + ';display:grid;gap:8px;',
    }, [
      h('div', { style: 'display:flex;align-items:flex-start;gap:8px;' }, [
        h('span', {
          style: 'width:8px;height:8px;border-radius:999px;background:' + toneColor + ';flex:0 0 auto;margin-top:5px;',
        }),
        h('p', { style: 'font-size:13px;line-height:1.4;color:var(--fg);margin:0;' }, [
          h('strong', { style: 'color:var(--fg);' }, 'Body check · '),
          r.headline,
        ]),
      ]),
      showKeepBtn && r.adjustment_applied
        ? h('div', { style: 'display:flex;align-items:center;gap:8px;' }, [
            toolBtn(
              'Keep original plan',
              'adjust_plan',
              { reason: 'keep_original', week: dateIso, intent: 'Keep the original workout for today' },
              'Keep my original workout for today.',
              { hintSay: 'keep my original workout for today' }
            ),
          ])
        : null,
    ]);
  }

  function renderTodayBrief(p) {
    const pillText = p.day_label && p.day_label !== 'Today' ? p.day_label + ' · ' + (fmtDateShort(p.date) || p.date) : (fmtDateShort(p.date) || 'Today');
    setPill(pillText, 'accent');
    const session = p.planned_session;
    const fuel = p.fuel_cue || {};
    const yday = Array.isArray(p.yesterday_activities) ? p.yesterday_activities : [];
    const goals = Array.isArray(p.active_goals) ? p.active_goals : [];

    return h('div', { class: 'stack' }, [
      p.whats_new ? renderWhatsNewLine(p.whats_new) : null,
      p.readiness ? renderBodyCheckBanner(p.readiness, p.date, true) : null,
      h('div', { class: 'tile accent' }, [
        h('p', { class: 'kicker' }, p.session_heading || 'Today’s session'),
        h('h1', { style: 'margin-bottom:4px;' }, session ? session.workout_title : 'Easy Ride or Rest'),
        h('div', { class: 'chip-row', style: 'margin-top:8px;' }, [
          session ? h('span', { class: 'pill accent' }, (session.target_duration_min || 0) + ' min') : null,
          session && session.workout_type ? h('span', { class: 'pill' }, fmtLabel(session.workout_type)) : null,
          fuel.day_type ? h('span', { class: 'pill gold' }, 'Fuel: ' + fmtLabel(fuel.day_type)) : null,
        ]),
        session && session.description ? h('p', { class: 'muted', style: 'margin-top:8px;color:var(--fg-2);' }, session.description) : null,
        session && session.prescription ? renderPrescriptionBlock(session.prescription, false) : null,
      ]),
      h('div', { class: 'grid-2' }, [
        h('div', { class: 'tile' }, [
          h('div', { class: 'stat-label' }, 'Fuel & sleep cue'),
          h('p', { style: 'font-size:13px;color:var(--fg);margin-top:4px;' }, fuel.summary || 'Hydrate well and fuel to the work.'),
          fuel.sleep_cue ? h('p', { class: 'muted', style: 'margin-top:4px;' }, fuel.sleep_cue) : null,
        ]),
        h('div', { class: 'tile' }, [
          h('div', { class: 'stat-label' }, p.recent_ride_heading || 'Yesterday'),
          yday.length > 0
            ? h('div', { style: 'margin-top:4px;display:grid;gap:4px;' }, yday.map((a) =>
                h('p', { style: 'font-size:13px;color:var(--fg);' },
                  (a.title || 'Ride') + ' · ' + fmtDuration(a.duration_s) + (a.avg_power_w ? ' · ' + a.avg_power_w + ' W' : '')
                )
              ))
            : h('p', { class: 'muted', style: 'margin-top:4px;' }, 'Rest day — no ride logged yesterday.'),
        ]),
      ]),
      goals.length > 0 ? h('div', { class: 'tile' }, [
        h('div', { class: 'stat-label' }, 'Active goals'),
        h('div', { class: 'chip-row', style: 'margin-top:6px;' }, goals.map((g) =>
          h('span', { class: 'pill' }, 'P' + (g.priority || 2) + ' · ' + g.title + (g.deadline ? ' (' + g.deadline + ')' : ''))
        )),
      ]) : null,
      p.profile_question ? renderProfileQuestionTile(p.profile_question) : null,
      h('div', { class: 'actions' }, [
        toolBtn('View 7-day plan', 'get_plan', {}, 'Show me my 7-day training plan.', { variant: 'primary', hintSay: 'show my 7-day plan' }),
        toolBtn('Make today lighter', 'adjust_plan', { reason: 'fatigue', intent: 'Make today’s workout lighter' }, 'Make today’s workout lighter.', { hintSay: 'make today’s workout lighter' }),
        actionBtn('Log a ride', 'I want to log a ride.', undefined, 'log a ride'),
      ]),
    ]);
  }

  function renderWeekPlan(p) {
    const plan = p.plan || p;
    const days = Array.isArray(plan.days) ? plan.days : [];
    const localNow = new Date();
    const localTodayFallback = localNow.getFullYear() + '-' + String(localNow.getMonth() + 1).padStart(2, '0') + '-' + String(localNow.getDate()).padStart(2, '0');
    const todayIso = p.today || plan.today || localTodayFallback;
    const changedDates = new Set(
      Array.isArray(p.changed_dates)
        ? p.changed_dates
        : Array.isArray(p.changed_days)
          ? p.changed_days.map((c) => c.local_date)
          : []
    );
    const totalHours = typeof plan.target_hours === 'number' ? plan.target_hours : null;
    const pillText = plan.week_start
      ? 'Week of ' + plan.week_start + (totalHours != null ? ' · ' + totalHours + 'h' : '')
      : '7-day plan';
    setPill(pillText, p.blocked ? 'gold' : 'accent');

    return h('div', { class: 'stack' }, [
      p.blocked ? h('div', { class: 'tile gold' }, [
        h('div', { class: 'stat-label' }, p.error_code === 'locked_by_human_coach' ? 'Locked by human coach' : 'Plan not changed'),
        h('p', { style: 'font-size:13px;color:var(--fg);' }, p.blocked_reason || 'Workouts were not modified.'),
        Array.isArray(p.alternatives) && p.alternatives.length > 0
          ? h('p', { class: 'muted', style: 'margin-top:5px;' }, 'Try: ' + p.alternatives[0])
          : null,
      ]) : null,
      !p.blocked && p.change_summary ? h('div', { class: 'tile accent' }, [
        h('div', { class: 'stat-label' }, 'Plan updated'),
        h('p', { style: 'font-size:13px;font-weight:600;color:var(--fg);' }, p.change_summary),
      ]) : null,
      p.event ? h('div', { class: 'tile accent' }, [
        h('div', { class: 'stat-label' }, p.cancelled ? 'Event cancelled' : 'Event on your plan'),
        h('p', { style: 'font-size:13.5px;font-weight:700;color:var(--fg);' }, p.event.title + ' · ' + p.event.event_date + ' (Priority ' + (p.event.priority || 'B') + ')'),
      ]) : null,
      h('div', null, [
        h('h1', null, '7-Day Training Plan'),
        plan.summary ? h('p', { class: 'lead', style: 'margin-bottom:0;' }, plan.summary) : null,
      ]),
      Array.isArray(p.picked) && p.picked.length > 0 ? h('div', { class: 'stack', style: 'gap:8px;' }, p.picked.map((pk) =>
        h('div', { class: 'plan-card' }, [
          h('div', { class: 'plan-head' }, [
            h('h2', { class: 'plan-title' }, pk.plan_date + ' · ' + pk.title),
            h('span', { class: 'kind-badge ' + (pk.option_kind || 'solo') }, pk.option_kind || 'ride'),
          ]),
          pk.prescription ? renderPrescriptionBlock(pk.prescription, false) : null,
        ])
      )) : null,
      days.length > 0 ? h('div', { class: 'day-list' }, days.map((d) => {
        const isChanged = changedDates.has(d.local_date);
        const cls = 'day-row' + (isChanged ? ' changed' : d.local_date === todayIso ? ' today' : '');
        return h('div', { class: cls }, [
          h('div', { class: 'day-left' }, [
            h('span', { class: 'day-dot ' + (d.workout_type || 'easy') }),
            h('span', { class: 'day-date' }, fmtDateShort(d.local_date).replace(/,.*/, '') + ' ' + (d.local_date || '').slice(8)),
            h('span', { class: 'day-title' }, d.workout_title || 'Easy Ride'),
          ]),
          h('div', { class: 'day-meta' }, [
            isChanged ? h('span', { class: 'pill accent' }, 'Updated') : null,
            h('span', { class: 'pill' }, (d.target_duration_min || 0) + 'm'),
            d.fuel_day_type ? h('span', { class: 'pill day-fuel' }, fmtLabel(d.fuel_day_type)) : null,
          ]),
        ]);
      })) : h('div', { class: 'empty-state' }, 'No workouts scheduled for this week yet.'),
      h('div', { class: 'actions' }, [
        toolBtn('Make this week lighter', 'adjust_plan', { reason: 'fatigue', intent: 'Make this week lighter due to fatigue' }, 'Adjust this week’s plan to be lighter due to fatigue.', { hintSay: 'make this week lighter' }),
        actionBtn('Move a day', 'Help me move a workout to another day this week.', undefined, 'move Tuesday’s ride to Wednesday'),
      ]),
    ]);
  }

  function renderGoalDashboard(p) {
    const cov = p.coverage;
    if (cov && typeof cov.coverage_pct === 'number') {
      setPill(cov.records_with_metric + '/' + cov.matched_records + ' rides (' + cov.coverage_pct + '%)', 'accent');
    } else {
      setPill('Goals', 'accent');
    }
    const goals = Array.isArray(p.goals) ? p.goals : (p.goal ? [p.goal] : []);
    const conflicts = Array.isArray(p.conflicts) ? p.conflicts : [];
    const hasStats = typeof p.ride_count === 'number';

    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, p.window_days ? 'Last ' + p.window_days + ' days' : 'Goal progress'),
        h('h1', null, p.goal ? 'Goal Saved' : 'Progress & Goals'),
      ]),
      hasStats ? h('div', { class: 'stats-grid four' }, [
        h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Rides'), h('div', { class: 'stat-val' }, String(p.ride_count))]),
        h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Time'), h('div', { class: 'stat-val' }, fmtDuration(p.total_duration_s))]),
        h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Distance'), h('div', { class: 'stat-val' }, fmtDistance(p.total_distance_m, 'imperial'))]),
        h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Load'), h('div', { class: 'stat-val', style: 'font-size:15px;' }, fmtLabel(p.load_method || 'none'))]),
      ]) : null,
      conflicts.length > 0 ? h('div', { class: 'tile gold' }, [
        h('div', { class: 'stat-label' }, 'Goal conflict note'),
        h('p', { style: 'font-size:13px;color:var(--fg);' }, conflicts[0].message),
      ]) : null,
      goals.length > 0 ? h('div', { class: 'stack' }, goals.map((g) => {
        let pct = 35;
        if (typeof g.baseline === 'number' && typeof g.target === 'number' && g.target !== g.baseline) {
          pct = Math.max(8, Math.min(100, Math.round(((g.current != null ? g.current : g.baseline) - g.baseline) / (g.target - g.baseline) * 100)));
        }
        return h('div', { class: 'tile' }, [
          h('div', { class: 'q-top' }, [
            h('span', { style: 'font-weight:700;font-size:14.5px;color:var(--fg);' }, g.title),
            h('span', { class: 'pill accent' }, 'P' + (g.priority || 2) + ' · ' + fmtLabel(g.status || 'active')),
          ]),
          h('div', { class: 'muted', style: 'margin-top:4px;' }, [
            g.baseline != null && g.target != null ? (fmtMetricValue(g.measure, g.baseline) + ' → ' + fmtMetricValue(g.measure, g.target)) : (g.target != null ? 'Target: ' + fmtMetricValue(g.measure, g.target) : fmtLabel(g.measure)),
            g.deadline ? ' · Target date ' + g.deadline : '',
          ].join('')),
          h('div', { class: 'progress-track' }, [h('div', { class: 'progress-fill', style: 'width:' + pct + '%' })]),
        ]);
      })) : h('div', { class: 'empty-state' }, 'No active goals yet. Set a target like your first 60-mile ride or an FTP goal.'),
      h('div', { class: 'actions' }, [
        toolBtn('Show weekly trend', 'query_data', { entity: 'activities', metrics: [{ field: 'duration_s', agg: 'sum' }], filters: { date_range: { preset: 'last_30d' } }, group_by: 'week', fill_empty_buckets: true }, 'Show my weekly riding hours trend over the last 5 weeks.', { variant: 'primary', hintSay: 'show my weekly riding hours' }),
        actionBtn('Add or update a goal', 'Help me set or update a cycling goal.', undefined, 'add a cycling goal'),
      ]),
    ]);
  }

  function renderGoalConflict(p) {
    const conflicts = Array.isArray(p.conflicts) ? p.conflicts : [];
    setPill(conflicts.length > 0 ? conflicts.length + ' conflict' + (conflicts.length > 1 ? 's' : '') : 'Aligned', conflicts.length > 0 ? 'gold' : 'accent');
    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, 'Multi-goal check'),
        h('h1', null, conflicts.length > 0 ? 'Competing Goals Detected' : 'Your Goals Are Aligned'),
      ]),
      conflicts.length > 0
        ? h('div', { class: 'stack' }, conflicts.map((c) =>
            h('div', { class: 'tile gold' }, [
              h('div', { class: 'q-top' }, [
                h('span', { class: 'stat-label', style: 'color:var(--gold);margin:0;' }, fmtLabel(c.severity || 'warning')),
              ]),
              h('p', { style: 'font-size:13.5px;font-weight:600;color:var(--fg);margin-top:4px;' }, c.message),
              c.recommendation ? h('p', { class: 'muted', style: 'margin-top:6px;color:var(--fg-2);' }, 'Coach tip: ' + c.recommendation) : null,
            ])
          ))
        : h('div', { class: 'tile accent' }, [
            h('p', { style: 'font-size:13.5px;color:var(--fg);' }, 'No conflicts across your active goals. Keep building steadily.'),
          ]),
      h('div', { class: 'actions' }, [
        actionBtn('Adjust goal priority', 'Help me adjust priority on my active goals.', 'primary', 'adjust my goal priority'),
      ]),
    ]);
  }

  function renderMetricTrends(p) {
    const cov = p.coverage;
    if (cov && typeof cov.coverage_pct === 'number') {
      setPill(cov.records_with_metric + '/' + cov.matched_records + ' rides (' + cov.coverage_pct + '%)', cov.coverage_pct >= 80 ? 'accent' : 'gold');
    } else {
      setPill('Trends', 'accent');
    }

    if (p.status === 'no_data') {
      return h('div', { class: 'stack' }, [
        h('div', null, [
          h('p', { class: 'kicker' }, 'Metric trends'),
          h('h1', null, p.no_data_reason === 'no_power_data' ? 'No Power Data Yet' : 'No Matching Data Yet'),
        ]),
        h('div', { class: 'tile gold' }, [
          h('p', { style: 'font-size:13.5px;color:var(--fg);' }, p.coach_hint || 'No rides matched this metric yet. We never estimate or invent watts without sensor data.'),
        ]),
        h('div', { class: 'actions' }, [
          toolBtn('Show riding time instead', 'query_data', { entity: 'activities', metrics: [{ field: 'duration_s', agg: 'sum' }], filters: { date_range: { preset: 'last_30d' } }, group_by: 'week', fill_empty_buckets: true }, 'Show my weekly riding duration over the last 5 weeks instead.', { variant: 'primary', hintSay: 'show my weekly riding time' }),
        ]),
      ]);
    }

    const series = Array.isArray(p.series) ? p.series : [];
    const metricKeys = series.length > 0 ? Object.keys(series[0].values || {}) : Object.keys(p.summary || {});
    const primaryKey = metricKeys[0] || 'value';
    const rangeLabel = p.date_range_resolved ? (p.date_range_resolved.from + ' → ' + p.date_range_resolved.to) : 'Selected range';
    const points = series.map((pt) => ({
      bucket: pt.bucket,
      val: typeof pt.values?.[primaryKey] === 'number' ? pt.values[primaryKey] : 0,
      hasVal: pt.values?.[primaryKey] != null,
    }));
    const maxVal = Math.max(1, ...points.map((x) => x.val));

    // Build crisp responsive SVG bar+line chart
    const W = 580, H = 180, padL = 12, padR = 16, padT = 18, padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const n = Math.max(1, points.length);
    const step = plotW / n;
    const barW = Math.max(8, Math.min(34, step * 0.56));

    const svgParts = [
      '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Trend chart for ' + fmtLabel(primaryKey) + '">',
      '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (W - padR) + '" y2="' + (padT + plotH) + '" stroke="currentColor" stroke-opacity="0.18" />',
      '<line x1="' + padL + '" y1="' + (padT + plotH / 2) + '" x2="' + (W - padR) + '" y2="' + (padT + plotH / 2) + '" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="3 4" />',
    ];

    points.forEach((pt, i) => {
      const cx = padL + step * i + step / 2;
      const bh = pt.hasVal ? Math.max(3, (pt.val / maxVal) * plotH) : 2;
      const y = padT + plotH - bh;
      const fill = pt.hasVal ? 'var(--accent)' : 'var(--border)';
      svgParts.push('<rect x="' + (cx - barW / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="5" fill="' + fill + '" fill-opacity="' + (pt.hasVal ? '0.88' : '0.45') + '" />');
      if (pt.hasVal && points.length <= 10) {
        svgParts.push('<text x="' + cx.toFixed(1) + '" y="' + (y - 5).toFixed(1) + '" text-anchor="middle" font-size="10" fill="var(--muted)" font-weight="600">' + fmtMetricValue(primaryKey, pt.val) + '</text>');
      }
      // Show first, last, and evenly spaced labels so last x-axis date stays fully visible
      const showLabel = points.length <= 7 || i === 0 || i === points.length - 1 || i % Math.ceil(points.length / 5) === 0;
      if (showLabel) {
        const anchor = i === points.length - 1 ? 'end' : (i === 0 ? 'start' : 'middle');
        const lx = i === points.length - 1 ? Math.min(W - padR, cx + barW / 2) : (i === 0 ? Math.max(padL, cx - barW / 2) : cx);
        const lbl = String(pt.bucket).length === 10 ? String(pt.bucket).slice(5) : String(pt.bucket);
        svgParts.push('<text x="' + lx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + anchor + '" font-size="10.5" fill="var(--muted)">' + lbl + '</text>');
      }
    });
    svgParts.push('</svg>');

    const stats = p.bucket_stats;
    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, rangeLabel),
        h('h1', null, fmtMetricTitle(primaryKey)),
      ]),
      h('div', { class: 'stats-grid three' }, [
        h('div', { class: 'tile' }, [
          h('div', { class: 'stat-label' }, 'Total / Summary'),
          h('div', { class: 'stat-val' }, fmtMetricValue(primaryKey, p.summary?.[primaryKey])),
        ]),
        stats ? h('div', { class: 'tile' }, [
          h('div', { class: 'stat-label' }, 'Avg per bucket'),
          h('div', { class: 'stat-val' }, fmtMetricValue(primaryKey, stats.avg_per_bucket)),
        ]) : null,
        stats ? h('div', { class: 'tile' }, [
          h('div', { class: 'stat-label' }, 'Trend'),
          h('div', { class: 'stat-val' }, fmtLabel(stats.trend)),
        ]) : null,
      ]),
      points.length > 0 ? h('div', { class: 'chart-wrap', html: svgParts.join('') }) : h('div', { class: 'empty-state' }, 'No buckets to chart yet.'),
      p.coach_hint ? h('p', { class: 'muted' }, p.coach_hint) : null,
      h('div', { class: 'actions' }, [
        toolBtn('Last 12 weeks', 'query_data', { entity: 'activities', metrics: [{ field: 'duration_s', agg: 'sum' }], filters: { date_range: { preset: 'last_90d' } }, group_by: 'week', fill_empty_buckets: true }, 'Show this same trend over the last 12 weeks.', { hintSay: 'show this trend over the last 12 weeks' }),
        toolBtn('Compare to prior period', 'query_data', { entity: 'activities', metrics: [{ field: 'duration_s', agg: 'sum' }], filters: { date_range: { preset: 'last_30d' } }, compare_to: { preset: 'prior_30d' }, group_by: 'week', fill_empty_buckets: true }, 'Compare this metric to the previous period.', { hintSay: 'compare to the prior period' }),
      ]),
    ]);
  }

  function renderActivityLogged(p) {
    if (p.fit_url) {
      setPill('FIT ready · 1h', 'accent');
      return h('div', { class: 'stack' }, [
        h('div', null, [
          h('p', { class: 'kicker' }, 'Activity export'),
          h('h1', null, 'Your .FIT File Is Ready'),
          h('p', { class: 'lead' }, 'Valid for 1 hour (' + Math.round((p.bytes || 0) / 1024 * 10) / 10 + ' KB). Upload directly to Strava or ask your chat app to upload it.'),
        ]),
        h('div', { class: 'actions' }, [
          h('a', { class: 'btn primary', href: p.fit_url, target: '_blank', rel: 'noopener noreferrer' }, 'Download .FIT file'),
          actionBtn('Help upload to Strava', 'Help me upload this .FIT file to Strava.', undefined, 'upload this FIT file to Strava'),
        ]),
      ]);
    }
    if (p.measurement) {
      const m = p.measurement;
      setPill(m.local_date || 'Logged', 'accent');
      return h('div', { class: 'stack' }, [
        h('div', null, [
          h('p', { class: 'kicker' }, 'Check-in saved'),
          h('h1', null, fmtLabel(m.type_code)),
        ]),
        h('div', { class: 'tile accent' }, [
          h('div', { class: 'stat-val' }, m.value != null ? (m.value + ' ' + (m.unit || '')) : (m.text_value || 'Saved')),
          m.text_value && m.value != null ? h('p', { class: 'muted', style: 'margin-top:4px;' }, m.text_value) : null,
        ]),
        h('div', { class: 'actions' }, [
          toolBtn('Today’s brief', 'get_today_brief', {}, 'Show me today’s cycling brief.', { hintSay: 'show today’s brief' }),
        ]),
      ]);
    }
    const a = p.activity || p.latest_activity;
    if (!a) {
      setPill('No rides yet', 'gold');
      return h('div', { class: 'stack' }, [
        h('div', { class: 'empty-state' }, 'No rides logged yet. Tell me about a recent ride and I’ll log it for you.'),
        h('div', { class: 'actions' }, [
          actionBtn('Log a ride', 'Log a 45 minute easy ride today.', 'primary'),
        ]),
      ]);
    }
    setPill(p.streams_saved ? (a.local_date || 'Logged') + ' · Full data' : (a.local_date || 'Logged'), 'accent');
    const unitSys = p.unit_system || 'imperial';
    const statTiles = [
      h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Duration'), h('div', { class: 'stat-val' }, fmtDuration(a.duration_s))]),
    ];
    if (a.distance_m != null && a.distance_m > 0) {
      statTiles.push(h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Distance'), h('div', { class: 'stat-val' }, fmtDistance(a.distance_m, unitSys))]));
    }
    if (a.elevation_gain_m != null && a.elevation_gain_m > 0) {
      const elevText = unitSys === 'metric' ? (Math.round(a.elevation_gain_m) + ' m') : (Math.round(a.elevation_gain_m * 3.28084) + ' ft');
      statTiles.push(h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Elevation'), h('div', { class: 'stat-val' }, elevText)]));
    }
    if (a.avg_power_w != null && a.avg_power_w > 0) {
      const pwrSub = a.np_w ? ('NP ' + Math.round(a.np_w) + ' W') : null;
      statTiles.push(h('div', { class: 'tile' }, [
        h('div', { class: 'stat-label' }, 'Avg Power'),
        h('div', { class: 'stat-val' }, Math.round(a.avg_power_w) + ' W'),
        pwrSub ? h('div', { class: 'muted', style: 'font-size:11px;margin-top:2px;' }, pwrSub) : null,
      ]));
    }
    if (a.avg_hr_bpm != null && a.avg_hr_bpm > 0) {
      const hrSub = a.max_hr_bpm ? ('Max ' + Math.round(a.max_hr_bpm) + ' bpm') : null;
      statTiles.push(h('div', { class: 'tile' }, [
        h('div', { class: 'stat-label' }, 'Avg HR'),
        h('div', { class: 'stat-val' }, Math.round(a.avg_hr_bpm) + ' bpm'),
        hrSub ? h('div', { class: 'muted', style: 'font-size:11px;margin-top:2px;' }, hrSub) : null,
      ]));
    }
    if (a.primary_load != null && a.primary_load > 0) {
      const loadLbl = a.load_method === 'tss' ? 'TSS' : (a.load_method === 'hrtss' ? 'hrTSS' : (a.load_method === 'trimp' ? 'TRIMP' : 'Load'));
      statTiles.push(h('div', { class: 'tile' }, [
        h('div', { class: 'stat-label' }, loadLbl),
        h('div', { class: 'stat-val' }, String(Math.round(a.primary_load))),
      ]));
    }
    const gridClass = statTiles.length >= 4 ? 'stats-grid four' : (statTiles.length === 3 ? 'stats-grid three' : 'stats-grid');
    const note = p.post_ride_note || null;
    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, p.updated_count > 0 ? 'Ride updated' : (p.latest_activity ? 'Latest ride' : 'Ride logged')),
        h('h1', null, a.title || 'Logged Ride'),
      ]),
      h('div', { class: gridClass }, statTiles),
      note && note.goal_impact ? h('div', { class: 'tile accent' }, [
        h('div', { class: 'stat-label' }, 'Post-ride note'),
        p.post_ride_note.adherence_line ? h('div', { class: 'adherence-pill ' + (p.post_ride_note.adherence_status || 'on_target') }, p.post_ride_note.adherence_line) : null,
        h('p', { style: 'font-size:13px;color:var(--fg);margin-top:4px;line-height:1.45;' }, note.goal_impact),
        note.fuel_recovery ? h('p', { class: 'muted', style: 'font-size:12.5px;margin-top:6px;line-height:1.4;' }, 'Fuel & recovery: ' + note.fuel_recovery) : null,
      ]) : null,
      a.notes ? h('p', { class: 'muted' }, a.notes) : null,
      h('div', { class: 'actions' }, [
        a.id
          ? toolBtn('Export .FIT', 'export_activity_file', { activity_id: a.id, format: 'fit' }, 'Export a .FIT file for this ride.', { hintSay: 'export a FIT file for this ride' })
          : null,
        toolBtn('View 7-day plan', 'get_plan', {}, 'Show me my 7-day training plan.', { hintSay: 'show my 7-day plan' }),
      ]),
    ]);
  }

  function renderProfileDefaults(p) {
    const prof = p.profile || p;
    setPill('Profile saved', 'accent');
    const items = [
      ['City', prof.city || 'Not set (asked only for local rides)'],
      ['Units', fmtLabel(prof.unit_system || 'imperial')],
      ['Experience', fmtLabel(prof.segment || 'enthusiast')],
      ['Philosophy', fmtLabel(prof.philosophy || 'pyramidal')],
      ['Weekly target', (prof.weekly_hours_target || 5) + ' hrs / week'],
      ['Coaching cadence', fmtLabel(prof.involvement || 'week_by_week')],
      prof.ftp_w ? ['FTP', prof.ftp_w + ' W'] : null,
      prof.timezone ? ['Timezone', prof.timezone] : null,
    ].filter(Boolean);

    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, 'Rider profile'),
        h('h1', null, prof.display_name ? prof.display_name + '’s Profile' : 'Profile Saved'),
      ]),
      h('div', { class: 'kv-grid' }, items.map(([k, v]) =>
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, k), h('div', { class: 'kv-v' }, String(v))])
      )),
      h('div', { class: 'actions' }, [
        toolBtn('View 7-day plan', 'get_plan', {}, 'Show me my 7-day training plan.', { variant: 'primary', hintSay: 'show my 7-day plan' }),
      ]),
    ]);
  }

  function renderSourcesStatus(p) {
    const conns = Array.isArray(p.connections) ? p.connections : [];
    const ivConn = conns.find((c) => c.provider === 'intervals_icu' && c.status === 'connected');
    const ivInfo = p.intervals_icu || {};
    const ivConnected = Boolean(ivConn || ivInfo.connected);
    const ivConfigured = Boolean(p.intervals_oauth_configured || ivInfo.oauth_configured);
    const ivUrl = p.intervals_connect_url || ivInfo.connect_url || 'https://heypedalcrew.com/connect/intervals';
    const sync = p.sync_status || null;
    setPill(ivConnected ? 'Instant push on' : 'Daily ride check', 'accent');

    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, 'Automatic ride sync'),
        h('h1', null, p.provider ? 'Sync Rides from ' + fmtLabel(p.provider) : 'Your Ride Sync'),
        h('p', { class: 'lead' }, p.summary || 'Your chat app can check Strava every evening for new rides and upload the original ride files automatically — zero passwords held by Pedal Crew.'),
      ]),
      sync ? h('div', { class: 'kv-grid' }, [
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, 'Last logged ride'), h('div', { class: 'kv-v' }, sync.last_activity_date ? (sync.last_activity_date + (sync.last_activity_title ? ' · ' + sync.last_activity_title : '')) : 'None yet')]),
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, 'Check window'), h('div', { class: 'kv-v' }, (sync.check_from_date || '—') + ' → ' + (sync.check_to_date || 'Today'))]),
      ]) : null,
      h('div', { class: 'tile accent' }, [
        h('div', { class: 'stat-label' }, 'On by default · Daily Strava check (6 PM)'),
        h('p', { style: 'font-size:13px;color:var(--fg);margin-top:4px;line-height:1.45;' },
          'Your chat app checks Strava (Garmin Connect fallback) each evening at 6 PM, downloads the original ride file so full power/HR/GPS streams are saved, and sends a short post-ride note. Skips quietly on rest days.'
        ),
        h('div', { class: 'actions', style: 'margin-top:10px;' }, [
          toolBtn('Manage ride accounts', 'get_account_setup', {}, 'Show my ride account setup.', { variant: 'primary', hintSay: 'show my ride accounts' }),
          actionBtn('Pull from Strava now', 'Check Strava now for any new rides, download the original .fit file, and upload it to Pedal Crew.', undefined, 'pull my rides from Strava'),
          actionBtn('Pull from Garmin now', 'Check Garmin Connect now for any new rides, download the original .fit file, and upload it to Pedal Crew.', undefined, 'pull my rides from Garmin'),
        ]),
      ]),
      ivConfigured ? h('div', { class: 'tile' }, [
        h('div', { class: 'stat-label' }, 'Optional · Instant pickup via Intervals.icu'),
        h('p', { style: 'font-size:13px;color:var(--fg-2);margin-top:4px;line-height:1.45;' },
          ivConnected
            ? 'Connected! New rides from Garmin sync to Pedal Crew within minutes and trigger an automatic post-ride note.'
            : 'Free one-tap connection. Garmin sends rides to Intervals.icu and Pedal Crew picks them up within minutes (revocable OAuth token, never a password).'
        ),
        h('div', { class: 'actions', style: 'margin-top:10px;' }, [
          ivConnected
            ? h('button', {
                type: 'button',
                class: 'btn ghost',
                onClick: (ev) => {
                  const b = ev.currentTarget;
                  b.disabled = true;
                  b.textContent = 'Disconnecting…';
                  b.dataset.origLabel = 'Disconnect Intervals.icu';
                  callServerTool('connect_source', { provider: 'intervals_icu', action: 'revoke' }, 'Disconnect my Intervals.icu connection.', {
                    btn: b,
                    loadingLabel: 'Disconnecting…',
                    hintSay: 'disconnect Intervals.icu',
                  });
                },
              }, 'Disconnect Intervals.icu')
            : h('a', { class: 'btn', href: ivUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Connect Intervals.icu'),
        ]),
      ]) : null,
      h('div', { class: 'trust-foot' }, [
        h('span', null, 'Original .FIT/.GPX/.TCX files saved privately per rider.'),
        h('span', null, '30/15 Coach workouts & chat logs work out of the box.'),
      ]),
    ]);
  }

  function renderPreferencesSaved(p) {
    const prefs = p.preferences || p;
    setPill('Saved', 'accent');
    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, 'Coaching preferences'),
        h('h1', null, 'Preferences Updated'),
      ]),
      h('div', { class: 'kv-grid' }, [
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, 'Daily brief time'), h('div', { class: 'kv-v' }, prefs.brief_time_local || '07:00')]),
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, 'Morning brief routine'), h('div', { class: 'kv-v' }, prefs.morning_brief_routine_enabled !== false ? 'On' : 'Off')]),
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, 'Evening ride check'), h('div', { class: 'kv-v' }, prefs.evening_ride_check_routine_enabled !== false ? 'On' : 'Off')]),
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, 'Weekend preview'), h('div', { class: 'kv-v' }, prefs.weekend_preview_routine_enabled !== false ? 'On' : 'Off')]),
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, 'Morning email fallback'), h('div', { class: 'kv-v' }, prefs.email_fallback_enabled ? 'On' : 'Off')]),
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, 'Pre-ride emails'), h('div', { class: 'kv-v' }, prefs.pre_ride_email_enabled !== false ? 'On' : 'Off')]),
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, 'Weekly email'), h('div', { class: 'kv-v' }, prefs.weekly_email_enabled ? 'On' : 'Off')]),
        h('div', { class: 'kv-item' }, [h('div', { class: 'kv-k' }, 'Paused until'), h('div', { class: 'kv-v' }, prefs.paused_until || 'Active')]),
      ]),
      h('div', { class: 'actions' }, [
        toolBtn('See today’s brief', 'get_today_brief', {}, 'Show me today’s cycling brief.', { hintSay: 'show today’s brief' }),
      ]),
    ]);
  }

  function formatRideDateShort(isoDate) {
    if (!isoDate || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(isoDate)) return isoDate || '';
    const d = new Date(isoDate + 'T12:00:00Z');
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return days[d.getUTCDay()] + ', ' + months[d.getUTCMonth()] + ' ' + d.getUTCDate();
  }

  function inferSuggestedCity(p) {
    if (hostContext && typeof hostContext === 'object') {
      const loc = hostContext.location || hostContext.userLocation || null;
      if (loc && typeof loc === 'object') {
        const city = loc.city || loc.locality || '';
        const region = loc.region || loc.state || '';
        if (city) return region ? (city + ', ' + region) : String(city);
      }
      if (typeof hostContext.city === 'string' && hostContext.city.trim()) {
        return hostContext.city.trim();
      }
      if (typeof hostContext.timeZone === 'string') {
        const tzMap = {
          'America/Los_Angeles': 'Seattle, WA',
          'America/New_York': 'New York, NY',
          'America/Chicago': 'Chicago, IL',
          'America/Denver': 'Denver, CO',
          'Europe/London': 'London, UK',
        };
        if (tzMap[hostContext.timeZone]) return tzMap[hostContext.timeZone];
      }
    }
    return p.suggested_city || null;
  }

  function buildInlineCityEditor(opts) {
    const input = h('input', {
      class: 'city-input',
      type: 'text',
      placeholder: 'e.g. Redmond, WA or Austin, TX',
      value: opts.initialValue || '',
      'aria-label': 'City',
    });
    const saveBtn = h('button', { class: 'btn primary', type: 'button' }, opts.buttonLabel || 'Save');
    function submitCity(rawVal) {
      const val = String(rawVal != null ? rawVal : input.value).trim();
      if (!val) {
        input.focus();
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = 'Searching…';
      callServerTool(
        'find_local_rides',
        {
          city: val,
          location_source: 'rider',
          save_as_home: opts.saveAsHome !== false,
          ...(opts.when ? { when: opts.when } : {}),
        },
        'Pedal Crew: my city is ' + val + ', find local rides',
        {
          btn: saveBtn,
          loadingLabel: 'Searching…',
          hintSay: 'find local rides near ' + val,
        }
      );
    }
    saveBtn.addEventListener('click', () => submitCity());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitCity();
      }
    });
    const formRow = h('div', { class: 'city-form' }, [input, saveBtn]);
    const nodes = [formRow];
    if (opts.suggestedCity) {
      const chip = h('button', { class: 'btn', type: 'button', style: 'padding:6px 12px;font-size:12.5px;' }, 'Use ' + opts.suggestedCity);
      chip.addEventListener('click', () => {
        input.value = opts.suggestedCity;
        submitCity(opts.suggestedCity);
      });
      nodes.push(h('div', { class: 'chip-row' }, [chip]));
    }
    return h('div', { class: 'stack', style: 'gap:8px;' }, nodes);
  }

  function buildConfirmBar(p) {
    if (!p.show_confirm_line) return null;
    const editorHost = h('div', { style: 'display:none;margin-top:8px;' });
    let editorOpen = false;
    const changeBtn = h('button', { class: 'link-btn', type: 'button' }, 'Change');
    changeBtn.addEventListener('click', () => {
      editorOpen = !editorOpen;
      if (editorOpen) {
        editorHost.innerHTML = '';
        editorHost.appendChild(
          buildInlineCityEditor({
            initialValue: p.city || '',
            saveAsHome: !p.home_city,
            when: p.window,
            buttonLabel: 'Search',
          })
        );
        editorHost.style.display = 'block';
        changeBtn.textContent = 'Cancel';
      } else {
        editorHost.style.display = 'none';
        changeBtn.textContent = 'Change';
      }
      notifySize();
    });

    const rightActions = [];
    if (p.is_traveling && p.home_city) {
      const homeBtn = h('button', { class: 'link-btn', type: 'button' }, 'Use home instead');
      homeBtn.addEventListener('click', () => {
        homeBtn.disabled = true;
        homeBtn.textContent = 'Switching…';
        callServerTool(
          'find_local_rides',
          { city: p.home_city, location_source: 'rider', ...(p.window ? { when: p.window } : {}) },
          'Pedal Crew: find local rides near ' + p.home_city
        );
      });
      rightActions.push(homeBtn);
    }
    rightActions.push(changeBtn);

    const prefix = p.is_traveling
      ? 'Near ' + (p.city || 'your location')
      : (p.confirm_prefix || 'Based on your location:') + ' ' + (p.city || 'your location');

    const bar = h('div', { class: 'confirm-bar' }, [
      h('span', null, prefix),
      h('div', { class: 'confirm-bar-actions' }, rightActions),
    ]);
    return h('div', null, [bar, editorHost]);
  }

  function renderLocalRides(p) {
    const state = p.state || (p.needs_city ? 'needs_city' : (Array.isArray(p.rides) ? (p.rides.length > 0 ? 'results' : 'empty') : 'searching'));

    // 1. City input (last-resort fallback when host couldn't determine location)
    if (state === 'needs_city' || p.needs_city) {
      setPill('Set city', 'gold');
      const suggested = inferSuggestedCity(p);
      return h('div', { class: 'stack' }, [
        h('div', null, [
          h('p', { class: 'kicker' }, 'Local group rides'),
          h('h1', null, 'Where do you ride?'),
          h('p', { class: 'lead' }, p.why || 'Your city lets your assistant check local cycling club and bike shop ride calendars near you.'),
        ]),
        buildInlineCityEditor({
          suggestedCity: suggested,
          saveAsHome: true,
          when: p.when,
          buttonLabel: 'Save',
        }),
      ]);
    }

    // 2. Searching state
    if (state === 'searching') {
      setPill(p.city || 'Searching', 'accent');
      const confirmNode = buildConfirmBar(p);
      const winLabel = p.window_label || 'the next 2 weeks';
      return h('div', { class: 'stack' }, [
        confirmNode,
        h('div', { class: 'searching-box' }, [
          h('span', { class: 'pulse-dot', 'aria-hidden': 'true' }),
          h('div', null, [
            h('div', { style: 'font-size:14px;font-weight:700;color:var(--fg);' }, 'Searching rides near ' + (p.city || 'you') + ' for ' + winLabel + '…'),
            h('div', { class: 'muted', style: 'margin-top:3px;font-size:12.5px;' }, 'Opening local club and bike shop ride calendars for dated upcoming rides.'),
          ]),
        ]),
      ]);
    }

    // 3. Results state
    const rides = Array.isArray(p.rides) ? p.rides : [];
    const confirmNode = buildConfirmBar(p);
    const winLabel = p.window_label || 'the next 2 weeks';

    if (state === 'results' && rides.length > 0) {
      setPill(rides.length + ' upcoming', 'accent');
      const shouldSaveHomeOnPick = !p.home_city && p.show_confirm_line && !p.is_traveling;
      return h('div', { class: 'stack' }, [
        confirmNode,
        h('div', null, [
          h('p', { class: 'kicker' }, 'Local group rides'),
          h('h1', null, 'Rides Near ' + (p.city || 'You')),
          h('p', { class: 'lead' }, winLabel.charAt(0).toUpperCase() + winLabel.slice(1) + ' · ' + rides.length + ' dated ' + (rides.length === 1 ? 'ride' : 'rides')),
        ]),
        h('div', { class: 'ride-list' }, rides.map((r) => {
          const chips = [];
          if (r.distance_mi != null) chips.push(h('span', { class: 'pill accent' }, r.distance_mi + ' mi'));
          if (r.elevation_ft != null) chips.push(h('span', { class: 'pill' }, Math.round(r.elevation_ft).toLocaleString() + ' ft'));
          if (r.pace) chips.push(h('span', { class: 'pill' }, r.pace));
          if (r.level) chips.push(h('span', { class: 'pill' }, r.level));
          if (r.registration_required) chips.push(h('span', { class: 'pill gold' }, 'Reg. required'));

          const addBtn = h('button', { class: 'btn primary', type: 'button' }, 'Add to my plan');
          addBtn.addEventListener('click', () => {
            addBtn.disabled = true;
            addBtn.textContent = 'Adding…';
            const args = {
              title: r.title,
              event_date: r.date,
              start_time_local: r.start_time,
              start_location: r.start_location,
              source_url: r.registration_url || r.source_url,
              priority: 'B',
            };
            if (r.distance_mi != null) {
              args.distance = r.distance_mi;
              args.distance_unit = 'mi';
            }
            if (r.elevation_ft != null) {
              args.elevation_gain = Math.round(r.elevation_ft * 0.3048);
            }
            if (shouldSaveHomeOnPick && p.city) {
              args.save_home_city = p.city;
            }
            callServerTool(
              'add_event',
              args,
              'Add "' + r.title + '" on ' + r.date + ' at ' + r.start_time + ' (' + r.start_location + ') to my training plan.',
              {
                btn: addBtn,
                loadingLabel: 'Adding…',
                hintSay: 'add ' + r.title + ' to my plan',
              }
            );
          });

          const regBtn = h('button', { class: 'btn', type: 'button' }, 'Register me');
          regBtn.addEventListener('click', () => {
            const targetUrl = r.registration_url || r.source_url;
            sendUserMessage(
              'Register me for ' + r.title + ' on ' + r.date + ' at ' + r.start_time + ' at ' + targetUrl + ' using my account',
              regBtn,
              'register me for ' + r.title
            );
          });

          return h('div', { class: 'ride-card' }, [
            h('div', { class: 'ride-top' }, [
              h('span', { class: 'ride-when' }, formatRideDateShort(r.date) + ' · ' + r.start_time),
              r.source_url
                ? h('a', { class: 'ride-source', href: r.source_url, target: '_blank', rel: 'noopener noreferrer' }, 'Source ↗')
                : null,
            ]),
            h('div', null, [
              h('div', { class: 'ride-title' }, r.title),
              r.organizer ? h('div', { class: 'ride-org' }, r.organizer) : null,
            ]),
            r.start_location ? h('div', { class: 'ride-start' }, 'Start: ' + r.start_location) : null,
            chips.length > 0 ? h('div', { class: 'chip-row' }, chips) : null,
            r.notes ? h('div', { class: 'ride-notes' }, r.notes) : null,
            h('div', { class: 'ride-actions' }, [addBtn, regBtn]),
          ]);
        })),
      ]);
    }

    // 4. Empty state
    setPill('No rides found', 'gold');
    const widenBtn = h('button', { class: 'btn primary', type: 'button' }, 'Widen to 30 days');
    widenBtn.addEventListener('click', () => {
      widenBtn.disabled = true;
      widenBtn.textContent = 'Widening…';
      callServerTool(
        'find_local_rides',
        {
          city: p.city,
          location_source: p.location_source || 'rider',
          when: 'next_30_days',
        },
        'Pedal Crew: widen local rides search near ' + (p.city || 'me') + ' to the next 30 days',
        {
          btn: widenBtn,
          loadingLabel: 'Widening…',
          hintSay: 'widen local rides to 30 days',
        }
      );
    });

    const watchRoutine = p.recommended_watch_routine || {};
    const watchBtn = h('button', { class: 'btn', type: 'button' }, 'Watch for new rides');
    watchBtn.addEventListener('click', () => {
      const msg = watchRoutine.prompt
        ? 'Please create a weekly recurring routine (' + (watchRoutine.schedule || 'Every Thursday at 18:00') + ') with this exact prompt: ' + watchRoutine.prompt
        : 'Please set up a weekly Thursday evening routine to check local cycling club calendars near ' + (p.city || 'me') + ' and show upcoming rides in Pedal Crew.';
      sendUserMessage(msg, watchBtn, 'watch for new local rides');
    });

    return h('div', { class: 'stack' }, [
      confirmNode,
      h('div', null, [
        h('p', { class: 'kicker' }, 'Local group rides'),
        h('h1', null, 'No dated rides found in ' + winLabel),
        h('p', { class: 'lead' }, 'Local club and shop calendars near ' + (p.city || 'you') + ' didn’t list dated upcoming rides in this window.'),
      ]),
      h('div', { class: 'actions' }, [widenBtn, watchBtn]),
    ]);
  }




  function renderAccountSetup(p) {
    const services = Array.isArray(p.services) ? p.services : [];
    const readyCount = services.filter((s) => s.status === 'ready').length;
    setPill(readyCount > 0 ? readyCount + ' ready' : 'Automation setup', readyCount > 0 ? 'accent' : 'muted');

    const selected = new Set(services.filter((s) => s.default_selected || s.status === 'ready' || s.status === 'needs_signin').map((s) => s.service));
    const statusLabel = (st) => {
      if (st === 'ready') return 'Ready';
      if (st === 'needs_signin') return 'Needs sign-in again';
      if (st === 'not_used') return 'Not used';
      return 'Not set up';
    };

    const rows = services.map((s) => {
      const cb = h('input', { type: 'checkbox', checked: selected.has(s.service) ? 'checked' : undefined });
      const row = h('label', { class: 'acct-row' + (selected.has(s.service) ? ' checked' : '') }, [
        cb,
        h('div', { style: 'flex:1;min-width:0;' }, [
          h('div', { class: 'acct-head' }, [
            h('span', { class: 'acct-name' }, s.label),
            h('span', { class: 'acct-status ' + (s.status || 'not_set_up') }, statusLabel(s.status)),
          ]),
          h('div', { class: 'acct-meta' }, (s.capability_labels || []).join(' · ')),
          s.linked_to && s.linked_to.length > 0
            ? h('div', { class: 'acct-link' }, 'Linked to ' + s.linked_to.map((x) => x.replace(/_/g, ' ')).join(', '))
            : null,
        ]),
      ]);
      cb.addEventListener('change', () => {
        if (cb.checked) { selected.add(s.service); row.classList.add('checked'); }
        else { selected.delete(s.service); row.classList.remove('checked'); }
      });
      return row;
    });

    const setupBtn = h('button', { class: 'btn primary', type: 'button' }, 'Set up selected accounts');
    setupBtn.addEventListener('click', () => {
      const chosen = services.filter((s) => selected.has(s.service));
      const names = chosen.map((s) => s.label).join(', ') || 'my ride accounts';
      sendUserMessage(
        'Please set up these ride accounts for me in your own browser using your secure login flow (never ask for my passwords in chat): ' +
          names +
          '. Link Ride with GPS to Garmin Connect if selected, verify each service with a quick read-only check, and call Pedal Crew report_account_status for each.',
        setupBtn,
        'set up my ' + names
      );
    });

    const skipBtn = h('button', { class: 'btn', type: 'button' }, 'Not right now');
    skipBtn.addEventListener('click', () => {
      skipBtn.disabled = true;
      skipBtn.textContent = 'Skipped';
      showCardFeedback(skipBtn, {
        kind: 'info',
        text: 'Skipped for now. Say “set up my ride accounts” anytime you want to connect them.',
      });
    });

    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, 'Hands-free automation'),
        h('h1', null, 'Let your chat app handle your ride accounts'),
        h('p', { class: 'lead' }, p.context || 'Sign in once through your chat app’s secure login flow so it can pull rides, send routes to Garmin, and handle club sign-ups automatically.'),
      ]),
      h('div', { class: 'acct-list' }, rows),
      h('p', { class: 'muted', style: 'font-size:11.5px;line-height:1.4;' }, 'Pedal Crew never sees your passwords, usernames, or tokens — only whether each account is ready.'),
      h('div', { class: 'actions' }, [setupBtn, skipBtn]),
    ]);
  }

  function renderRideBrief(p) {
    const b = p.brief || p;
    const ride = b.ride || {};
    const route = b.route || {};
    const u = b.unit_system || 'imperial';
    setPill(b.date || 'Pre-ride brief', 'accent');

    const fmtT = (c) => u === 'metric' ? Math.round(c) + '°C' : Math.round((c * 9) / 5 + 32) + '°F';
    const fmtW = (kmh) => u === 'metric' ? Math.round(kmh) + ' km/h' : Math.round(kmh / 1.609344) + ' mph';
    const distLbl = route.distance_m
      ? (u === 'metric' ? (route.distance_m / 1000).toFixed(1) + ' km' : (route.distance_m / 1609.344).toFixed(1) + ' mi')
      : null;
    const elevLbl = route.elevation_gain_m
      ? (u === 'metric' ? '+' + Math.round(route.elevation_gain_m) + ' m' : '+' + Math.round(route.elevation_gain_m * 3.28084) + ' ft')
      : null;
    const durMin = route.expected_duration_min || 90;
    const durLbl = Math.floor(durMin / 60) > 0 ? Math.floor(durMin / 60) + 'h ' + (durMin % 60) + 'm' : durMin + 'm';

    const metaBits = [b.date, ride.start_time_local ? 'Rollout ' + ride.start_time_local : null, ride.start_location].filter(Boolean);

    // Top-of-card Route & Where It Goes + Map + Send to Garmin
    const routeActions = [];
    if (route.gpx_download_url || ride.route_url) {
      const garminBtn = h('button', { class: 'btn primary', type: 'button' }, 'Send route to my Garmin');
      garminBtn.addEventListener('click', () => {
        const src = ride.route_url
          ? '(1) Open ' + ride.route_url + ' on ridewithgps.com and click Send to Garmin (ask me once for a one-time secure sign-in if needed); (2) otherwise download the GPX' + (route.gpx_download_url ? ' (' + route.gpx_download_url + ')' : '') + ' and import it into Garmin Connect -> Courses (connect.garmin.com/modern/courses)'
          : 'Download this signed GPX (' + route.gpx_download_url + ') and import it into Garmin Connect -> Courses (connect.garmin.com/modern/courses)';
        sendUserMessage(
          'Send "' + (ride.title || 'my ride') + '" to my Garmin yourself in your own browser (do not ask me to tap it myself). ' + src + '. If you need a one-time sign-in, ask me through your secure login flow and remember it. Confirm once saved ("It\u2019ll appear on your device at next sync").',
          garminBtn,
          'send this route to my Garmin'
        );
      });
      routeActions.push(garminBtn);
    }
    if (route.gpx_download_url) {
      routeActions.push(h('a', { class: 'btn', href: route.gpx_download_url, target: '_blank', rel: 'noopener noreferrer' }, 'Download GPX'));
    }
    if (!p.email_sent_confirmation && b.date) {
      routeActions.push(toolBtn('Email me this brief', 'get_ride_brief', { date: b.date, send_email: true }, 'Email me this pre-ride brief.', { loadingLabel: 'Sending…', hintSay: 'email me this pre-ride brief' }));
    }

    const wx = b.weather;
    const wxNode = wx ? h('div', { class: 'tile' }, [
      h('div', { class: 'stat-label' }, 'Weather · ' + (wx.location_label || '') + (wx.sunrise_local ? ' · ☀ ' + wx.sunrise_local + '–' + (wx.sunset_local || '') : '')),
      h('div', { class: 'wx-strip' }, [wx.start, wx.midpoint, wx.finish].filter(Boolean).map((pt) =>
        h('div', { class: 'wx-cell' }, [
          h('div', { class: 'wx-lbl' }, pt.label + ' · ' + pt.time_local),
          h('div', { class: 'wx-temp' }, fmtT(pt.temp_c)),
          h('div', { class: 'wx-sub' }, 'Feels ' + fmtT(pt.feels_like_c)),
          h('div', { class: 'wx-sub' }, fmtW(pt.wind_speed_kmh) + ' ' + pt.wind_cardinal + ' · ' + pt.precip_prob_pct + '% rain'),
        ])
      )),
      wx.headwind_note ? h('p', { style: 'font-size:12.5px;color:#38bdf8;margin-top:8px;line-height:1.4;' }, wx.headwind_note) : null,
    ]) : null;

    const nb = b.night_before || {};
    const morn = b.morning || {};
    const fuel = b.on_bike_fueling || {};

    return h('div', { class: 'stack' }, [
      p.email_sent_confirmation ? h('div', { class: 'adherence-pill on_target' }, p.email_sent_confirmation) : null,
      b.readiness ? renderBodyCheckBanner(b.readiness, b.date, false) : null,
      b.morning_weather_change && b.morning_weather_change.changed
        ? h('div', { class: 'wx-alert' }, b.morning_weather_change.summary)
        : null,
      h('div', null, [
        h('p', { class: 'kicker' }, ride.organizer ? 'Pre-ride brief · ' + ride.organizer : 'Pre-ride brief'),
        h('h1', null, ride.title || 'Upcoming Ride'),
        metaBits.length > 0 ? h('p', { class: 'muted', style: 'margin-top:3px;font-size:12.5px;' }, metaBits.join(' · ')) : null,
      ]),
      // TOP BLOCK: Distance, climbing, duration + Where it goes + Map + Send to Garmin
      h('div', { class: 'tile accent' }, [
        h('div', { class: 'stat-label' }, 'Route & where it goes'),
        h('div', { style: 'font-size:15px;font-weight:700;color:var(--fg);margin-top:4px;' }, [distLbl, elevLbl, 'Est. ' + durLbl].filter(Boolean).join(' · ')),
        route.where_it_goes ? h('p', { style: 'font-size:13px;color:var(--fg);margin-top:6px;line-height:1.4;' }, route.where_it_goes) : null,
        route.key_climbs && route.key_climbs.length > 0
          ? h('p', { class: 'muted', style: 'font-size:12px;margin-top:5px;' }, 'Climbs: ' + route.key_climbs.map((c) => [c.name, c.marker_label, c.grade_label].filter(Boolean).join(' ')).join(' · '))
          : null,
        route.refill_stops && route.refill_stops.length > 0
          ? h('p', { class: 'muted', style: 'font-size:12px;margin-top:3px;' }, 'Regroup / refill: ' + route.refill_stops.map((r) => [r.name, r.marker_label].filter(Boolean).join(' ')).join(' · '))
          : null,
        route.route_map_url ? h('img', { class: 'route-map-img', src: route.route_map_url, alt: 'Route map' }) : null,
        routeActions.length > 0 ? h('div', { class: 'actions', style: 'margin-top:10px;' }, routeActions) : null,
      ]),
      b.prescription ? renderPrescriptionBlock(b.prescription) : null,
      wxNode,
      b.kit_advice && b.kit_advice.length > 0 ? h('div', { class: 'tile' }, [
        h('div', { class: 'stat-label' }, 'What to wear'),
        h('ul', { class: 'brief-list' }, b.kit_advice.map((k) => h('li', null, '• ' + k))),
      ]) : null,
      h('div', { class: 'tile' }, [
        h('div', { class: 'stat-label' }, 'Tonight & bike check'),
        h('ul', { class: 'brief-list' }, [
          nb.dinner_carbs_cue ? h('li', null, '• Dinner: ' + nb.dinner_carbs_cue) : null,
          nb.hydration_cue ? h('li', null, '• Hydration: ' + nb.hydration_cue) : null,
          nb.sleep_target_local ? h('li', null, '• Sleep by: ' + nb.sleep_target_local) : null,
          ...(b.bike_check || []).map((item) => h('li', null, '☐ ' + item)),
        ]),
      ]),
      h('div', { class: 'tile' }, [
        h('div', { class: 'stat-label' }, 'Morning, warm-up & fueling'),
        h('ul', { class: 'brief-list' }, [
          h('li', null, '• Wake ' + (morn.wake_time_local || '—') + ' · Breakfast ' + (morn.breakfast_time_local || '—') + (morn.leave_time_local ? ' · Leave ' + morn.leave_time_local : '')),
          morn.breakfast_examples ? h('li', null, '• Breakfast: ' + morn.breakfast_examples) : null,
          b.warm_up ? h('li', null, '• Warm-up: ' + b.warm_up) : null,
          fuel.carbs_g_hr ? h('li', null, '• On the bike: ~' + fuel.carbs_g_hr + ' g carbs/hr · ~' + fuel.fluid_ml_hr + ' ml/hr fluid' + (fuel.sodium_mg_hr ? ' · ~' + fuel.sodium_mg_hr + ' mg sodium/hr' : '') + '. ' + (fuel.timing_cues || '')) : null,
        ]),
      ]),
    ]);
  }

  function renderRideOptions(p) {
    const state = p.state || 'search_brief';
    const rideTypeLabel = (rt) => {
      if (rt === 'road') return 'Road only';
      if (rt === 'gravel') return 'Gravel only';
      if (rt === 'mtb') return 'Mountain only';
      return 'Mixed bikes';
    };
    const kindLabel = (k) => (k === 'organized' ? 'Organized' : k === 'club' ? 'Club' : 'Solo');
    const previewRoutine = p.recommended_preview_routine || {};

    const makePreviewBtn = (label) => {
      const btn = h('button', { class: 'btn', type: 'button' }, label || 'Turn on Wed preview');
      btn.addEventListener('click', () => {
        const msg = previewRoutine.prompt
          ? 'Please create a weekly recurring routine (' + (previewRoutine.schedule || 'Every Wednesday at 18:00') + ') with this exact prompt: ' + previewRoutine.prompt
          : 'Please set up a Wednesday 6 PM routine to preview weekend ride options in Pedal Crew (plus a quiet Friday noon nudge only if nothing is picked).';
        sendUserMessage(msg, btn, 'turn on Wednesday weekend preview');
      });
      return btn;
    };

    // 1. Lazy 1-tap ride type picker
    if (state === 'needs_ride_type' || p.needs_ride_type) {
      setPill('Bike type', 'accent');
      const choices = [
        { id: 'road', title: 'Road', sub: 'Paved roads & trails' },
        { id: 'gravel', title: 'Gravel', sub: 'Unpaved & mixed' },
        { id: 'mtb', title: 'Mountain', sub: 'Singletrack & trails' },
        { id: 'mixed', title: 'Mix', sub: 'More than one bike' },
      ];
      return h('div', { class: 'stack' }, [
        h('div', null, [
          h('p', { class: 'kicker' }, 'Ride options'),
          h('h1', null, 'What do you ride?'),
          h('p', { class: 'lead' }, p.why || 'We filter every club, organized ride, and solo route strictly to your bike type.'),
        ]),
        h('div', { class: 'type-grid' }, choices.map((c) => {
          const btn = h('button', { class: 'btn', type: 'button', style: 'display:flex;flex-direction:column;align-items:flex-start;padding:12px;gap:2px;text-align:left;' }, [
            h('span', { style: 'font-weight:700;font-size:14px;' }, c.title),
            h('span', { style: 'font-size:11px;opacity:0.75;' }, c.sub),
          ]);
          btn.addEventListener('click', () => {
            btn.disabled = true;
            callServerTool(
              'get_ride_options',
              {
                ride_type: c.id,
                scope: p.scope || 'weekend',
                ...(p.date ? { date: p.date } : {}),
                ...(p.city ? { city: p.city } : {}),
                include_plans: p.include_plans !== false,
              },
              'Pedal Crew: I ride ' + c.title.toLowerCase() + ' — show my ride options'
            );
          });
          return btn;
        })),
        p.profile_question && p.profile_question.skip_tool_args
          ? (() => {
              const skipWrap = h('div', { style: 'display:flex;justify-content:flex-end;' }, []);
              const skipBtn = h('button', { class: 'quick-q-skip', type: 'button' }, 'Skip for now');
              skipBtn.addEventListener('click', async () => {
                skipBtn.disabled = true;
                skipBtn.textContent = 'Skipping…';
                const res = await callServerToolInline('set_profile', p.profile_question.skip_tool_args);
                if (res.ok) {
                  skipWrap.innerHTML = '';
                  skipWrap.appendChild(
                    h('p', { class: 'quick-q-confirmed' }, '✓ ' + ((res.payload && res.payload.confirmation) || 'Got it — we won’t ask again for a month.'))
                  );
                } else {
                  skipBtn.disabled = false;
                  skipBtn.textContent = 'Retry skip';
                }
              });
              skipWrap.appendChild(skipBtn);
              return skipWrap;
            })()
          : null,
      ]);
    }

    // 2. Lazy city picker
    if (state === 'needs_city' || p.needs_city) {
      setPill(rideTypeLabel(p.strict_ride_type), 'accent');
      const input = h('input', {
        class: 'text-input',
        type: 'text',
        placeholder: p.suggested_city ? 'e.g. ' + p.suggested_city : 'City, State (e.g. Redmond, WA)',
        value: '',
      });
      const goBtn = h('button', { class: 'btn primary', type: 'button' }, 'Find ride options');
      const submit = () => {
        const val = (input.value || '').trim();
        if (!val) { input.focus(); return; }
        goBtn.disabled = true;
        goBtn.textContent = 'Checking…';
        callServerTool(
          'get_ride_options',
          {
            city: val,
            location_source: 'rider',
            save_as_home: true,
            scope: p.scope || 'weekend',
            ride_type: p.strict_ride_type || undefined,
          },
          'Pedal Crew: my home city is ' + val + ' — find ride options near me'
        );
      };
      goBtn.addEventListener('click', submit);
      input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') submit(); });
      return h('div', { class: 'stack' }, [
        h('div', null, [
          h('p', { class: 'kicker' }, 'Ride options'),
          h('h1', null, 'Where do you ride?'),
          h('p', { class: 'lead' }, p.why || 'Your city lets your assistant check local clubs, organized rides, and popular routes near you.'),
        ]),
        h('div', { class: 'row', style: 'gap:8px;' }, [input, goBtn]),
      ]);
    }

    // 3. Search brief state
    if (state === 'search_brief') {
      setPill(rideTypeLabel(p.strict_ride_type), 'accent');
      const workouts = Array.isArray(p.target_workouts) ? p.target_workouts : [];
      const clubs = Array.isArray(p.known_clubs) ? p.known_clubs : [];
      return h('div', { class: 'stack' }, [
        h('div', null, [
          h('p', { class: 'kicker' }, 'Ride options · ' + (p.city || 'Local')),
          h('h1', null, 'Checking clubs & routes…'),
          h('p', { class: 'lead' }, 'Matching ' + (workouts.length || 1) + ' upcoming workout' + (workouts.length === 1 ? '' : 's') + ' strictly to ' + (p.strict_ride_type || 'your') + ' rides.'),
        ]),
        workouts.length > 0
          ? h('div', { class: 'stack', style: 'gap:6px;' }, workouts.map((w) =>
              h('div', { class: 'plan-card', style: 'padding:9px 12px;gap:2px;' }, [
                h('div', { class: 'plan-leg-top' }, [
                  h('span', { class: 'plan-leg-title' }, w.local_date + ' · ' + w.title),
                  h('span', { class: 'plan-leg-meta' }, w.duration_min + ' min'),
                ]),
              ])
            ))
          : null,
        clubs.length > 0
          ? h('div', { class: 'meta-row' }, clubs.slice(0, 6).map((c) =>
              h('span', { class: 'kind-badge club' }, c.name + (c.stale ? ' (refresh)' : ''))
            ))
          : h('p', { class: 'why-line' }, 'Discovering public clubs and calendars near ' + (p.city || 'you') + ' for the first time.'),
      ]);
    }

    // 4. Weekend Plans and/or Options Results
    const plans = Array.isArray(p.plans) ? p.plans : [];
    const options = Array.isArray(p.options) ? p.options : [];

    if (plans.length > 0 || options.length > 0) {
      setPill(rideTypeLabel(p.strict_ride_type), 'good');
      const nodes = [
        h('div', null, [
          h('p', { class: 'kicker' }, (p.city || 'Local') + ' · ' + rideTypeLabel(p.strict_ride_type)),
          h('h1', null, plans.length > 0 ? plans.length + ' weekend plans' : options.length + ' ride ' + (options.length === 1 ? 'option' : 'options')),
          h('p', { class: 'lead' }, plans.length > 0
            ? 'Matched to your weekend workouts. Pick one to add it to your plan.'
            : 'Matched to your upcoming workouts and riding history.'),
        ]),
      ];

      if (plans.length > 0) {
        nodes.push(
          h('div', { class: 'stack', style: 'gap:10px;' }, plans.map((pl) => {
            const pickPlanBtn = h('button', { class: 'btn primary', type: 'button' }, 'Pick this plan');
            pickPlanBtn.addEventListener('click', () => {
              pickPlanBtn.disabled = true;
              pickPlanBtn.textContent = 'Adding…';
              const legsPayload = (pl.legs || []).map((l) => ({
                plan_date: l.workout_date || l.date || p.today,
                option_kind: l.option_kind,
                title: l.title,
                organizer: l.organizer || undefined,
                ride_type: l.ride_type || p.strict_ride_type || undefined,
                source_url: l.source_url || undefined,
                registration_url: l.registration_url || undefined,
                route_url: l.route_url || undefined,
                distance_mi: l.distance_mi != null ? l.distance_mi : undefined,
                elevation_ft: l.elevation_ft != null ? l.elevation_ft : undefined,
                start_time: l.start_time || undefined,
                start_location: l.start_location || undefined,
                why_it_fits: l.why_it_fits || undefined,
                segments: l.segments || undefined,
                pace_groups: l.pace_groups || undefined,
              }));
              callServerTool(
                'pick_ride_option',
                { plan_bundle_label: pl.label, legs: legsPayload },
                'Pedal Crew: pick the "' + pl.label + '" weekend plan and add it to my training plan',
                {
                  onFallback: () => {
                    pickPlanBtn.disabled = false;
                    pickPlanBtn.textContent = 'Picked ✓';
                  },
                }
              );
            });

            const regLeg = (pl.legs || []).find((l) => l.registration_url || l.registration_required);
            const regBtn = regLeg && (regLeg.registration_url || regLeg.source_url)
              ? h('button', { class: 'btn', type: 'button' }, 'Register me')
              : null;
            if (regBtn && regLeg) {
              regBtn.addEventListener('click', () => {
                sendUserMessage(
                  'Please open ' + (regLeg.registration_url || regLeg.source_url) + ' and register me for "' + regLeg.title + '" on ' + (regLeg.date || regLeg.workout_date || 'this weekend') + '.',
                  regBtn,
                  'register me for ' + regLeg.title
                );
              });
            }

            return h('div', { class: 'plan-card' }, [
              h('div', { class: 'plan-head' }, [
                h('h2', { class: 'plan-title' }, pl.label),
                h('span', { class: 'kind-badge ' + (pl.style || 'solo') }, kindLabel(pl.style || 'solo')),
              ]),
              ...(pl.legs || []).map((l) => {
                const stats = [
                  l.distance_mi != null ? l.distance_mi + ' mi' : null,
                  l.elevation_ft != null ? '+' + l.elevation_ft.toLocaleString() + ' ft' : null,
                  l.start_time || null,
                ].filter(Boolean).join(' · ');
                return h('div', { class: 'plan-leg' }, [
                  h('div', { class: 'plan-leg-top' }, [
                    h('div', null, [
                      h('span', { class: 'plan-leg-day' }, l.day_label || 'Ride'),
                      h('span', { class: 'plan-leg-title' }, l.title),
                    ]),
                    h('span', { class: 'kind-badge ' + l.option_kind }, kindLabel(l.option_kind)),
                  ]),
                  stats ? h('div', { class: 'plan-leg-meta' }, stats + (l.organizer ? ' · ' + l.organizer : '')) : null,
                  l.why_it_fits ? h('div', { class: 'why-line' }, l.why_it_fits) : null,
                  l.prescription ? renderPrescriptionBlock(l.prescription, true) : null,
                ]);
              }),
              h('div', { class: 'ride-actions' }, [pickPlanBtn, regBtn]),
            ]);
          }))
        );
      }

      if (options.length > 0) {
        nodes.push(
          h('div', { class: 'stack', style: 'gap:8px;' }, options.map((o) => {
            const pickBtn = h('button', { class: 'btn primary', type: 'button' }, 'Pick for plan');
            pickBtn.addEventListener('click', () => {
              pickBtn.disabled = true;
              pickBtn.textContent = 'Adding…';
              callServerTool(
                'pick_ride_option',
                {
                  plan_date: o.workout_date || o.date || p.today,
                  option_kind: o.option_kind,
                  title: o.title,
                  organizer: o.organizer || undefined,
                  ride_type: o.ride_type || p.strict_ride_type || undefined,
                  source_url: o.source_url || undefined,
                  registration_url: o.registration_url || undefined,
                  route_url: o.route_url || undefined,
                  distance_mi: o.distance_mi != null ? o.distance_mi : undefined,
                  elevation_ft: o.elevation_ft != null ? o.elevation_ft : undefined,
                  start_time: o.start_time || undefined,
                  start_location: o.start_location || undefined,
                  why_it_fits: o.why_it_fits || undefined,
                  segments: o.segments || undefined,
                  pace_groups: o.pace_groups || undefined,
                },
                'Pedal Crew: add "' + o.title + '" to my plan on ' + (o.workout_date || o.date || 'this weekend'),
                {
                  onFallback: () => {
                    pickBtn.disabled = false;
                    pickBtn.textContent = 'Added ✓';
                  },
                }
              );
            });

            let secondBtn = null;
            if (o.registration_url || (o.option_kind === 'organized' && o.source_url)) {
              secondBtn = h('button', { class: 'btn', type: 'button' }, 'Register me');
              secondBtn.addEventListener('click', () => {
                sendUserMessage(
                  'Please open ' + (o.registration_url || o.source_url) + ' and register me for "' + o.title + '".',
                  secondBtn,
                  'register me for ' + o.title
                );
              });
            } else if (o.option_kind === 'solo' && (o.route_url || o.source_url)) {
              secondBtn = h('button', { class: 'btn', type: 'button' }, 'Save to Strava / Garmin');
              secondBtn.addEventListener('click', () => {
                sendUserMessage(
                  'Please save this route to my Strava or Garmin Connect so it syncs to my bike computer: ' + (o.route_url || o.source_url) + ' ("' + o.title + '").',
                  secondBtn,
                  'save ' + o.title + ' to my Garmin'
                );
              });
            }

            const stats = [
              o.workout_date || o.date || null,
              o.distance_mi != null ? o.distance_mi + ' mi' : null,
              o.elevation_ft != null ? '+' + o.elevation_ft.toLocaleString() + ' ft' : null,
              o.start_time || null,
            ].filter(Boolean).join(' · ');

            return h('div', { class: 'plan-card' }, [
              h('div', { class: 'plan-head' }, [
                h('h2', { class: 'plan-title' }, o.title),
                h('span', { class: 'kind-badge ' + o.option_kind }, kindLabel(o.option_kind)),
              ]),
              stats ? h('div', { class: 'plan-leg-meta' }, stats + (o.organizer ? ' · ' + o.organizer : '')) : null,
              o.why_it_fits ? h('div', { class: 'why-line' }, o.why_it_fits) : null,
              o.prescription ? renderPrescriptionBlock(o.prescription, true) : null,
              h('div', { class: 'ride-actions' }, [pickBtn, secondBtn]),
            ]);
          }))
        );
      }

      nodes.push(h('div', { class: 'actions' }, [makePreviewBtn('Turn on Wed preview')]));
      return h('div', { class: 'stack' }, nodes);
    }

    // 5. Empty state
    setPill('No matches', 'gold');
    const widenBtn = toolBtn(
      'Check full week options',
      'get_ride_options',
      {
        scope: 'week',
        ...(p.city ? { city: p.city } : {}),
        ...(p.strict_ride_type ? { ride_type: p.strict_ride_type } : {}),
        include_plans: true,
      },
      'Pedal Crew: widen ' + (p.strict_ride_type || '') + ' ride options near ' + (p.city || 'me') + ' to the next 30 days and include solo routes.',
      { variant: 'primary', loadingLabel: 'Checking…', hintSay: 'find ride options for this week' }
    );
    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, (p.city || 'Local') + ' · ' + rideTypeLabel(p.strict_ride_type)),
        h('h1', null, 'No matching rides found'),
        h('p', { class: 'lead' }, 'No dated ' + (p.strict_ride_type || '') + ' rides matched this window near ' + (p.city || 'you') + '.'),
      ]),
      h('div', { class: 'actions' }, [widenBtn, makePreviewBtn('Turn on Wed preview')]),
    ]);
  }

  function renderExportReady(p) {
    setPill('Valid 24 hours', 'accent');
    const c = p.counts || {};
    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, 'Your data'),
        h('h1', null, 'Data Archive Ready'),
        h('p', { class: 'lead' }, 'Your personal ZIP export is ready (' + Math.round((p.bytes || 0) / 1024 * 10) / 10 + ' KB).'),
      ]),
      h('div', { class: 'stats-grid four' }, [
        h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Rides'), h('div', { class: 'stat-val' }, String(c.activities ?? 0))]),
        h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Logs'), h('div', { class: 'stat-val' }, String(c.measurements ?? 0))]),
        h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Goals'), h('div', { class: 'stat-val' }, String(c.goals ?? 0))]),
        h('div', { class: 'tile' }, [h('div', { class: 'stat-label' }, 'Events'), h('div', { class: 'stat-val' }, String(c.events ?? 0))]),
      ]),
      p.download_url ? h('div', { class: 'actions' }, [
        h('a', { class: 'btn primary', href: p.download_url, target: '_blank', rel: 'noopener noreferrer' }, 'Download ZIP archive'),
      ]) : null,
    ]);
  }

  function renderDeleteWarning(p) {
    setPill('Step 1 of 2', 'danger');
    const w = p.will_delete || {};
    return h('div', { class: 'stack' }, [
      h('div', { class: 'tile danger' }, [
        h('p', { class: 'kicker', style: 'color:var(--danger);' }, 'Permanent action'),
        h('h1', null, 'Delete Cloud Account?'),
        h('p', { class: 'muted', style: 'color:var(--fg-2);margin-top:4px;' }, 'This permanently erases your Pedal Crew & 30/15 cloud data (' + (w.activities ?? 0) + ' rides, ' + (w.goals ?? 0) + ' goals, ' + (w.events ?? 0) + ' events, preferences, and login). Phone-only 30/15 rides stay on your device.'),
      ]),
      h('div', { class: 'actions' }, [
        toolBtn('Export my data first', 'export_my_data', {}, 'Export my data first before deleting.', { variant: 'primary', loadingLabel: 'Exporting…', hintSay: 'export my data' }),
        toolBtn('Yes, permanently delete', 'delete_my_data', { confirm: true }, 'Yes, permanently delete my cloud account now.', { variant: 'danger', loadingLabel: 'Deleting…', hintSay: 'permanently delete my account' }),
      ]),
    ]);
  }

  function renderDeleted(p) {
    setPill('Deleted', 'danger');
    return h('div', { class: 'stack' }, [
      h('div', null, [
        h('p', { class: 'kicker' }, 'Account removed'),
        h('h1', null, 'Cloud Data Deleted'),
        h('p', { class: 'lead' }, p.phone_note || 'All Pedal Crew and 30/15 cloud records have been permanently deleted. Phone-only rides stay on your device unless erased in the phone app.'),
      ]),
    ]);
  }

  const RENDERERS = {
    welcome: renderWelcome,
    'onboarding-questions': renderOnboardingQuestions,
    'onboarding-done': renderOnboardingDone,
    'today-brief': renderTodayBrief,
    'week-plan': renderWeekPlan,
    'goal-dashboard': renderGoalDashboard,
    'goal-conflict': renderGoalConflict,
    'metric-trends': renderMetricTrends,
    'activity-logged': renderActivityLogged,
    'onboarding-defaults': renderProfileDefaults,
    'sources-status': renderSourcesStatus,
    'preferences-saved': renderPreferencesSaved,
    'local-rides': renderLocalRides,
    'ride-options': renderRideOptions,
    'ride-brief': renderRideBrief,
    'account-setup': renderAccountSetup,
    'export-ready': renderExportReady,
    'delete-warning': renderDeleteWarning,
    deleted: renderDeleted,
  };

  function renderPayload(raw) {
    if (!raw || typeof raw !== 'object') return;
    if (activeCleanup) {
      activeCleanup();
      activeCleanup = null;
    }
    const payload = Object.assign({}, raw);
    const activeSlug = (typeof payload.view_slug === 'string' && RENDERERS[payload.view_slug]) ? payload.view_slug : SLUG;
    delete payload.fallback_text;
    delete payload.view_slug;
    const fn = RENDERERS[activeSlug];
    contentEl.innerHTML = '';
    if (fn) {
      contentEl.appendChild(fn(payload));
    } else {
      contentEl.appendChild(h('div', { class: 'empty-state' }, 'View ready.'));
    }
    requestAnimationFrame(notifySize);
  }

  window.addEventListener('message', (ev) => {
    const data = ev.data;
    if (!data || typeof data !== 'object') return;
    // SEP-1865 initialize response
    if (data.id === 1 && data.result && !initialized) {
      initialized = true;
      if (data.result.hostInfo && typeof data.result.hostInfo === 'object') {
        hostInfo = {
          name: data.result.hostInfo.name ? String(data.result.hostInfo.name) : null,
          version: data.result.hostInfo.version ? String(data.result.hostInfo.version) : null,
        };
      }
      if (data.result.hostCapabilities && typeof data.result.hostCapabilities === 'object') {
        hostCapabilities = data.result.hostCapabilities;
        if (hostCapabilities.serverTools === false) {
          hostSupportsServerTools = false;
        } else if (hostCapabilities.serverTools) {
          hostSupportsServerTools = true;
          toolCallTimeoutMs = 12000;
        } else {
          // Host omitted serverTools: probe once with shorter timeout so unsupported hosts fall back fast
          hostSupportsServerTools = true;
          toolCallTimeoutMs = 4000;
        }
      }
      if (data.result.hostContext && typeof data.result.hostContext === 'object') {
        hostContext = Object.assign({}, hostContext, data.result.hostContext);
        if (data.result.hostContext.theme) applyTheme(data.result.hostContext.theme);
      }
      const resolvers = initResolvers;
      initResolvers = [];
      for (const fn of resolvers) fn();
      postToHost({ jsonrpc: '2.0', method: 'ui/notifications/initialized', params: {} });
      notifySize();
      sendTelemetry('ui_initialized', {});
      return;
    }
    // View-initiated JSON-RPC responses (e.g. tools/call)
    if (data.id != null && pendingRpc.has(data.id)) {
      const pending = pendingRpc.get(data.id);
      pendingRpc.delete(data.id);
      if (data.error) pending.reject(data.error);
      else pending.resolve(data.result);
      return;
    }
    if (data.method === 'ui/notifications/host-context-changed' && data.params) {
      hostContext = Object.assign({}, hostContext, data.params);
      if (data.params.theme) applyTheme(data.params.theme);
      return;
    }
    if (data.method === 'ui/resource-teardown' && data.id != null) {
      postToHost({ jsonrpc: '2.0', id: data.id, result: {} });
      return;
    }
    const metaObj = data.params?._meta || data._meta || null;
    const viewFromMeta = metaObj && metaObj['pedalcrew/view'];
    const payload =
      (viewFromMeta && typeof viewFromMeta === 'object' ? viewFromMeta : null) ||
      (data.method === 'ui/notifications/tool-result' && (data.params?.structuredContent || data.params)) ||
      data.params?.structuredContent ||
      data.structuredContent ||
      (data.jsonrpc ? null : data);
    const metaSlug = metaObj?.view_slug;
    if (payload && typeof payload === 'object') {
      renderPayload(metaSlug ? Object.assign({ view_slug: metaSlug }, payload) : payload);
    }
  });

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(notifySize).observe(document.documentElement);
  }

  // Standalone / Playwright preview fixture hook
  if (window.__PEDALCREW_PAYLOAD__) {
    renderPayload(window.__PEDALCREW_PAYLOAD__);
  } else {
    postToHost({
      jsonrpc: '2.0',
      id: 1,
      method: 'ui/initialize',
      params: {
        appInfo: { name: 'Pedal Crew', version: '0.1.0' },
        appCapabilities: {},
        protocolVersion: '2026-01-26',
      },
    });
  }
})();
`;

/**
 * Renders a self-contained, responsive, light+dark MCP App HTML resource for any Pedal Crew view.
 * Hosts that ignore ui:// metadata get the tool result's text plus structuredContent.fallback_text,
 * which holds the full plain-text answer (card results keep their text content to one short next-step line).
 */
export function renderMcpViewHtml(slug: McpViewSlug): string {
  const def = MCP_APP_VIEWS[slug];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(def.title)} — ${escapeHtml(BRAND.name)}</title>
<style>${SHARED_CSS}
  .plan-card {
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--surface-2);
    padding: 13px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .plan-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .plan-title {
    font-size: 15px;
    font-weight: 700;
    color: var(--text);
    margin: 0;
  }
  .plan-leg {
    border-top: 1px solid var(--border);
    padding-top: 8px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .plan-leg-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    font-size: 13px;
  }
  .plan-leg-day {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--accent);
    margin-right: 6px;
  }
  .plan-leg-title {
    font-weight: 600;
    color: var(--text);
  }
  .plan-leg-meta {
    font-size: 12px;
    color: var(--muted);
  }
  .why-line {
    font-size: 12px;
    color: var(--text-soft, var(--muted));
    line-height: 1.4;
  }
  .kind-badge {
    display: inline-flex;
    align-items: center;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 2px 7px;
    border-radius: 999px;
    border: 1px solid var(--border);
    color: var(--muted);
    background: var(--surface);
    white-space: nowrap;
  }
  .kind-badge.organized { color: #f59e0b; border-color: rgba(245, 158, 11, 0.35); }
  .kind-badge.club { color: #38bdf8; border-color: rgba(56, 189, 248, 0.35); }
  .kind-badge.solo { color: #34d399; border-color: rgba(52, 211, 153, 0.35); }
  .type-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }


  .rx-box {
    border: 1px solid rgba(52, 211, 153, 0.28);
    background: rgba(52, 211, 153, 0.06);
    border-radius: 10px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 4px;
  }
  .rx-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 700;
    color: var(--text);
  }
  .rx-pill {
    display: inline-flex;
    align-items: center;
    font-size: 10.5px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 999px;
    background: rgba(52, 211, 153, 0.16);
    color: #34d399;
    border: 1px solid rgba(52, 211, 153, 0.35);
  }
  .rx-pill.group {
    background: rgba(245, 158, 11, 0.16);
    color: #fbbf24;
    border-color: rgba(245, 158, 11, 0.35);
  }
  .rx-line {
    font-size: 11.5px;
    color: var(--muted);
    line-height: 1.4;
  }


  .acct-list { display: flex; flex-direction: column; gap: 8px; }
  .acct-row { display: flex; align-items: flex-start; gap: 10px; padding: 12px; border-radius: 12px; background: var(--tile-bg); border: 1px solid var(--border); cursor: pointer; }
  .acct-row.checked { border-color: rgba(34,197,94,0.45); background: rgba(34,197,94,0.05); }
  .acct-row input[type=checkbox] { margin-top: 3px; accent-color: #22c55e; width: 16px; height: 16px; flex-shrink: 0; }
  .acct-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; width: 100%; }
  .acct-name { font-size: 14px; font-weight: 700; color: var(--fg); }
  .acct-status { font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; white-space: nowrap; }
  .acct-status.ready { background: rgba(34,197,94,0.16); color: #4ade80; border: 1px solid rgba(34,197,94,0.35); }
  .acct-status.needs_signin { background: rgba(245,158,11,0.16); color: #fbbf24; border: 1px solid rgba(245,158,11,0.35); }
  .acct-status.not_set_up, .acct-status.not_used { background: rgba(148,163,184,0.12); color: var(--muted); border: 1px solid var(--border); }
  .acct-meta { font-size: 12px; color: var(--muted); margin-top: 3px; line-height: 1.35; }
  .acct-link { font-size: 11.5px; color: #38bdf8; margin-top: 3px; }

  .wx-strip { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-top: 8px; }
  .wx-cell { background: rgba(255,255,255,0.035); border: 1px solid var(--border); border-radius: 10px; padding: 10px 8px; }
  .wx-lbl { font-size: 10px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .wx-temp { font-size: 18px; font-weight: 700; color: var(--fg); margin-top: 3px; }
  .wx-sub { font-size: 11px; color: var(--muted); margin-top: 2px; line-height: 1.3; }
  .route-map-img { width: 100%; height: auto; border-radius: 10px; border: 1px solid var(--border); margin-top: 10px; display: block; }
  .brief-list { margin: 6px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 5px; }
  .brief-list li { font-size: 12.5px; color: var(--fg-2); line-height: 1.4; }
  .wx-alert { padding: 10px 12px; border-radius: 10px; background: rgba(56,189,248,0.12); border: 1px solid rgba(56,189,248,0.35); color: #e0f2fe; font-size: 12.5px; line-height: 1.4; }

  .adherence-pill {
    margin-top: 6px;
    padding: 7px 10px;
    border-radius: 9px;
    font-size: 12px;
    font-weight: 600;
    border: 1px solid rgba(52, 211, 153, 0.35);
    background: rgba(52, 211, 153, 0.10);
    color: #6ee7b7;
  }
  .adherence-pill.over_cooked {
    border-color: rgba(245, 158, 11, 0.45);
    background: rgba(245, 158, 11, 0.12);
    color: #fcd34d;
  }

  .whats-new-line { display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; border-radius: 10px; background: color-mix(in srgb, var(--accent) 10%, var(--card)); border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent); font-size: 12.5px; line-height: 1.4; color: var(--fg); }
  .whats-new-badge { flex-shrink: 0; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; padding: 2px 6px; border-radius: 999px; background: color-mix(in srgb, var(--accent) 22%, transparent); color: var(--accent); margin-top: 1px; }
  .quick-q-tile { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 12px; display: grid; gap: 8px; }
  .quick-q-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .quick-q-prompt { font-size: 13.5px; font-weight: 600; color: var(--fg); margin: 0; }
  .quick-q-why { font-size: 12px; color: var(--fg-2); margin: 0; }
  .quick-q-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .quick-q-chip { padding: 6px 11px; font-size: 12.5px; border-radius: 999px; }
  .quick-q-skip { background: transparent; border: none; color: var(--fg-2); font-size: 12px; padding: 6px 8px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
  .quick-q-skip:hover { color: var(--fg); }
  .quick-q-confirmed { font-size: 12.5px; color: var(--ok, #34d399); font-weight: 500; margin: 0; }
</style>
</head>
<body data-view="${escapeHtml(slug)}" data-telemetry-token="${escapeHtml(signViewTelemetryToken(slug))}">
  <main class="shell" aria-label="${escapeHtml(def.title)}">
    <header class="hdr">
      <div class="brand-lockup">
        <img class="brand-logo" src="${PEDAL_CREW_LOGO_DATA_URI}" alt="${escapeHtml(BRAND.name)} logo" width="28" height="28" />
        <span class="brand-name">${escapeHtml(BRAND.name)}</span>
      </div>
      <span class="pill" id="status-pill">${escapeHtml(def.title)}</span>
    </header>
    <div id="content">
      <div class="empty-state">Loading ${escapeHtml(def.title)}…</div>
    </div>
  </main>
  <script>${CLIENT_SCRIPT}</script>
</body>
</html>`;
}
