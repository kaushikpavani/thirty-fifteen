export const SHARED_CSS = `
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
