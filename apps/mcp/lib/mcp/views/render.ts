import { BRAND } from '@pedalcrew/coach-core';
import { escapeHtml } from '../../dailyLoop/emailTemplate';
import { signViewTelemetryToken } from '../../security/secrets';
import { PEDAL_CREW_LOGO_DATA_URI } from '../logoDataUri';
import { CLIENT_SCRIPT } from './clientScript';
import { MCP_APP_VIEWS, type McpViewSlug } from './registry';
import { SHARED_CSS } from './styles';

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

