import { BRAND } from '@pedalcrew/coach-core';

export const MCP_VIEW_SLUGS = [
  'today-brief',
  'onboarding-defaults',
  'week-plan',
  'goal-dashboard',
  'metric-trends',
  'activity-logged',
  'goal-conflict',
  'sources-status',
  'preferences-saved',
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
    title: 'Activity / Check-in Logged',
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
    description: 'Status for Intervals.icu, 30/15 Coach, and upcoming device integrations.',
  },
  'preferences-saved': {
    slug: 'preferences-saved',
    uri: `${BRAND.uiScheme}/preferences-saved`,
    title: 'Preferences Saved',
    description: 'Updated coaching cadence, email schedule, and pause settings.',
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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders a lightweight, self-contained HTML/SVG MCP App resource for any of the 11+ Pedal Crew views.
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
<style>
  :root { --bg:#0b1117; --card:#131c26; --fg:#f0f4f8; --muted:#94a3b8; --accent:#22c55e; --warn:#f59e0b; --border:#243242; }
  body { margin:0; padding:14px; font:14px/1.45 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif; background:var(--bg); color:var(--fg); }
  .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px; max-width:640px; }
  .hdr { display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px; }
  .brand { font-size:11px; letter-spacing:.08em; text-transform:uppercase; color:var(--accent); font-weight:700; }
  .pill { font-size:11px; padding:2px 8px; border-radius:999px; background:#1e293b; color:var(--muted); border:1px solid var(--border); }
  h1 { margin:0 0 8px; font-size:18px; }
  .muted { color:var(--muted); font-size:13px; }
  pre { background:#0b1117; border:1px solid var(--border); border-radius:8px; padding:10px; overflow:auto; font-size:12px; color:#cbd5e1; white-space:pre-wrap; }
</style>
</head>
<body>
  <div class="card" data-view="${escapeHtml(slug)}">
    <div class="hdr">
      <span class="brand">${escapeHtml(BRAND.name)}</span>
      <span class="pill" id="coverage-pill">${escapeHtml(slug)}</span>
    </div>
    <h1>${escapeHtml(def.title)}</h1>
    <p class="muted" id="subtitle">${escapeHtml(def.description)}</p>
    <div id="content"></div>
  </div>
  <script>
    window.addEventListener('message', (ev) => {
      let payload = ev.data?.params?.structuredContent || ev.data?.structuredContent || ev.data;
      if (!payload || typeof payload !== 'object') return;
      // fallback_text is the plain-text answer for text-only hosts and the model; the card already shows the data.
      if ('fallback_text' in payload) {
        payload = Object.assign({}, payload);
        delete payload.fallback_text;
      }
      const pill = document.getElementById('coverage-pill');
      if (payload.coverage && typeof payload.coverage.coverage_pct === 'number') {
        pill.textContent = payload.coverage.records_with_metric + '/' + payload.coverage.matched_records + ' rides (' + payload.coverage.coverage_pct + '%)';
      } else if (payload.load_method) {
        pill.textContent = 'Load: ' + payload.load_method;
      }
      const el = document.getElementById('content');
      el.innerHTML = '';
      const pre = document.createElement('pre');
      pre.textContent = JSON.stringify(payload, null, 2);
      el.appendChild(pre);
    });
  </script>
</body>
</html>`;
}
