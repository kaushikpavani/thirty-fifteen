
// Builds docs/storyboard/PedalCrew-storyboard.html in the BioAge storyboard v3 visual style.
// Run: node build-storyboard.js   then   node render.js
const fs = require('fs');
const path = require('path');
const DIR = __dirname;
// Base look (fonts + stylesheet) reused from the BioAge storyboard v3, vendored here so the build is self-contained.
const base = fs.readFileSync(path.join(DIR, 'bioage-v3-base.css'), 'utf8');
const extra = fs.readFileSync(path.join(DIR, 'extra.css'), 'utf8');

const wm = (s = 16) => '<span class="pb-wm" style="font-size:' + s + 'px">Pedal <span class="b">Crew</span></span>';
const mark = (size = 28) => '<svg width="' + size + '" height="' + size + '" viewBox="0 0 64 64" fill="none" style="flex-shrink:0;border-radius:' + Math.round(size * 0.26) + 'px;display:block">' +
  '<rect width="64" height="64" rx="15" fill="#010102" stroke="rgba(61,214,245,0.35)" stroke-width="1.5"/>' +
  '<circle cx="19" cy="42" r="10" stroke="#ffffff" stroke-width="3.4"/>' +
  '<circle cx="45" cy="42" r="10" stroke="#ffffff" stroke-width="3.4"/>' +
  '<path d="M19 42 L29 24 H41 L45 42 M29 24 L35 42 H19 M41 24 L45 20 H50" stroke="#3dd6f5" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<circle cx="35" cy="42" r="2.6" fill="#ffffff"/></svg>';

const pages = [];
function page(o) { pages.push(o); }

function hostChrome(host) {
  if (host === 'ChatGPT') return { star: '<span class="cl-star" style="color:#10a37f">◉</span>', name: 'ChatGPT', ph: 'Ask anything', send: '↑' };
  if (host === 'Grok Bot') return { star: '<span class="cl-star" style="color:#111">◆</span>', name: 'Grok Bot', ph: 'Message Grok Bot…', send: '↑' };
  return { star: '<span class="cl-star">✦</span>', name: 'Claude', ph: 'Reply to Claude…', send: '↑' };
}

function chat(o) {
  const host = o.host || 'Claude';
  const h = hostChrome(host);
  const connected = o.connected !== false;
  const pill = connected
    ? '<span class="cl-pill on"><span class="dot"></span>Pedal Crew connected</span>'
    : '<span class="cl-pill off">Not connected</span>';
  return '<div class="claude ' + (o.compact ? 'compact' : '') + '">' +
    '<div class="cl-top"><div class="cl-brand">' + h.star + ' <b>' + h.name + '</b> <span class="cl-sep">/</span> <span>' + (o.title || 'Pedal Crew') + '</span></div>' + pill + '</div>' +
    '<div class="cl-body">' + o.messages + '</div>' +
    '<div class="cl-input"><span class="cl-plus">+</span><span class="cl-ph">' + h.ph + '</span><span class="cl-send">' + h.send + '</span></div>' +
    '</div>';
}
const user = (t) => '<div class="msg-u"><div class="bub-u">' + t + '</div></div>';
function bot(html, tool, host) {
  const h = hostChrome(host || 'Claude');
  return '<div class="msg-a"><div class="a-head">' + h.star + ' ' + h.name + (tool ? ' <span class="tool-tag">✓ ' + tool + '</span>' : '') + '</div><div class="a-body">' + html + '</div></div>';
}
const card = (inner, cls = '', style = '') => '<div class="mc ' + cls + '" style="' + style + '"><div class="mc-wm">Pedal <span class="b">Crew</span></div><div class="mc-panel">' + inner + '</div><div class="mc-fine">Pedal Crew shares training and sports-nutrition guidance, not medical advice. Check persistent fatigue, dizziness, or pain with a qualified clinician.</div></div>';
const top = (eye, meta) => '<div class="mc-top"><div class="mc-eye">' + eye + '</div>' + (meta ? '<div class="mc-meta">' + meta + '</div>' : '') + '</div>';

// ---------- charts ----------
function lineChart(o) {
  const W = o.w || 400, H = o.h || 130;
  const L = 34, R = 10, T = 10, B = 22;
  const xs = o.x, [ymin, ymax] = o.y;
  const X = (x) => L + (x - xs[0]) / (xs[1] - xs[0]) * (W - L - R);
  const Y = (y) => T + (ymax - y) / (ymax - ymin) * (H - T - B);
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Outfit,sans-serif">';
  for (const t of o.yticks) {
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(t) + '" y2="' + Y(t) + '" stroke="rgba(255,255,255,0.07)"/>';
    s += '<text x="' + (L - 6) + '" y="' + (Y(t) + 3) + '" font-size="8.5" fill="#627786" text-anchor="end">' + t + '</text>';
  }
  if (o.target != null) {
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(o.target) + '" y2="' + Y(o.target) + '" stroke="#e2b657" stroke-width="1.1" stroke-dasharray="4 4"/>';
    s += '<text x="' + (W - R - 2) + '" y="' + (Y(o.target) - 4) + '" font-size="8" fill="#e2b657" text-anchor="end">target ' + o.targetLabel + '</text>';
  }
  for (const seg of o.segments) {
    const pts = seg.map(p => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join(' ');
    if (seg.length > 1) s += '<polyline points="' + pts + '" fill="none" stroke="' + (o.color || '#2ee6c0') + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>';
    for (const p of seg) s += '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="3.2" fill="' + (o.color || '#2ee6c0') + '"/>';
  }
  if (o.gap) {
    const gx = (X(o.gap[0]) + X(o.gap[1])) / 2;
    s += '<text x="' + gx + '" y="' + (T + 14) + '" font-size="8.5" fill="#627786" text-anchor="middle">(gap · no logs)</text>';
  }
  for (const xl of o.xlabels) s += '<text x="' + X(xl[0]) + '" y="' + (H - 6) + '" font-size="8.5" fill="#8ca3b3" text-anchor="middle">' + xl[1] + '</text>';
  s += '</svg>';
  return s;
}
function bars(vals, labels, o = {}) {
  const W = o.w || 200, H = o.h || 80, B = 14, T = 6;
  const max = o.max || Math.max(...vals) * 1.15;
  const bw = (W - 8) / vals.length;
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" font-family="Outfit,sans-serif">';
  vals.forEach((v, i) => {
    const h = (v / max) * (H - T - B);
    const x = 4 + i * bw + bw * 0.18;
    s += '<rect x="' + x.toFixed(1) + '" y="' + (H - B - h).toFixed(1) + '" width="' + (bw * 0.64).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="' + (i === vals.length - 1 ? '#3dd6f5' : '#2ee6c0') + '" opacity="' + (i === vals.length - 1 ? 1 : 0.75) + '"/>';
    if (labels && labels[i]) s += '<text x="' + (x + bw * 0.32).toFixed(1) + '" y="' + (H - 3) + '" font-size="7" fill="#8ca3b3" text-anchor="middle">' + labels[i] + '</text>';
  });
  s += '</svg>';
  return s;
}

// ============================ FRONT MATTER ============================
page({ kind: 'cover' });

page({
  kicker: 'The Big Picture', title: 'A coach for the rider\'s whole cycling life', badge: 'Vision', tone: 'cyan',
  caption: 'Pedal Crew is a free, philosophy-neutral cycling coach that lives inside the chat apps riders already use. The 30/15 Coach app is one tool inside it.',
  body: '<p class="lead">Most cycling coaching tools force a rider into one mold: one race date, one FTP number, one rigid calendar, and one subscription fee. Real riders are messier and more interesting than that. A working parent preparing for a 206-mile charity ride also wants to drop 5 pounds without dragging through Thursday afternoons. A Cat 3 racer wants a tight spring crit peak without blowing up a May gravel race. A Cat 1 team rider already has a human coach and just wants a fast debrief and a fueling checklist.</p>' +
    '<p class="lead"><b style="color:#fff">Pedal Crew</b> is a free-for-good, philosophy-neutral cycling coach delivered as an <b style="color:#fff">MCP server</b> inside Claude, Grok Bot, and ChatGPT. This storyboard imagines it as if the server already exists, and walks from the first connect to event day and data deletion, so we can judge the feel and spot gaps before locking tool schemas or writing code.</p>' +
    '<div class="grid2">' +
    '<div class="panel"><h3>Whole-cycling-life scope</h3><p>Long outdoor rides, indoor intervals, races, recovery, sleep, nutrition by day type, and smart-scale trends live in one place. The existing <b>30/15 Coach</b> app is one specialized tool in this wider system, great for raising FTP and VO2max in about 35 minutes on a trainer, never the whole universe.</p></div>' +
    '<div class="panel"><h3>One generic multi-goal model</h3><p>Every goal has the same simple shape: <i>what is measured, the target, the deadline, priority (primary or supporting, or A/B/C event), and why it matters</i>. Lose 5 lb, raise FTP, ride 100 miles by June 30: new goal types never need a new tool or screen.</p></div>' +
    '<div class="panel"><h3>Philosophy- and pace-neutral</h3><p>Riders choose how hands-on the coach is (full week-by-week plan, day-by-day adaptive guide, light weekend-only check-ins, or analytics co-pilot) and which training style they prefer (polarized, pyramidal, sweet spot, time-crunched HIIT including 30/15, traditional base, hard/easy, or "recommend for me").</p></div>' +
    '<div class="panel"><h3>Visual, multimodal replies</h3><p>Through <b>MCP Apps</b> (<code class="inl">ui://</code> views), key answers render cards and charts right inside chat: multi-goal dashboards, FTP and weight trends, weekly calendars, logged-ride receipts, paired with concise coach prose.</p></div>' +
    '</div>' +
    '<div class="panel"><div class="ph"><h3>Push and pull</h3><span class="pill">Chat + email</span></div><p>Riders can ask anything anytime (<i>"how\'s my FTP?"</i>, <i>"only have 40 minutes today"</i>), and the coach reaches out on its own with a morning brief, timely insights, and periodic chart emails from a generic app address.</p></div>' +
    '<div class="panel"><div class="ph"><h3>Local rides, on the rider\'s terms</h3><span class="pill">City · events · search</span></div><p>Onboarding asks for the rider\'s city only, never a street address. Any ride the rider names, from a club or solo, can go on the plan, with lighter days before it and a personal day-before brief that uses the local forecast. When the rider asks <i>"find rides near me"</i>, the chat app\'s web search returns a few nearby rides ranked by fit with the plan. Pedal Crew never registers, cancels, or messages anyone for the rider.</p></div>' +
    '<div class="note-box"><div class="nb-h"><span>GROUNDED IN RESEARCH</span></div>Built on <b>docs/research/cycling-coaching-market-research.md</b> and <b>docs/research/nutrition-and-sleep.md</b>, and follows the conversational, visual-card MCP design patterns proven in RightAge (BioAge).</div>'
});

page({
  kicker: 'Principles & Channels', title: 'How the coach behaves, and how it reaches riders', badge: 'Guardrails', tone: 'mint',
  caption: 'Six guardrails shape every reply, and three channels carry them: pull in chat, a scheduled morning brief, and email.',
  body: '<div class="panel"><h3>Product principles & guardrails</h3><div class="plist">' +
    '<div class="pitem"><span class="num">1</span><span><b>Save on the first call.</b> "Did 60 miles in 5:23 yesterday on the Centennial Trail" or "182.4 lb this morning" is saved immediately with a compact Logged card, never "Would you like me to log that?" Corrections update the matching record in one line.</span></div>' +
    '<div class="pitem"><span class="num">2</span><span><b>Zero guilt, zero resetting streaks, zero shaming.</b> Consistency goals read "3 of 5 long rides done", never a streak that resets after a sick week. Weight and food cues stay matter-of-fact and fuel-first.</span></div>' +
    '<div class="pitem"><span class="num">3</span><span><b>Fuel for the work required.</b> Steady protein (roughly 1.4–2.0 g/kg/day); carbs scaled from rest days (3–5 g/kg) up to long-ride days (8–12 g/kg); mild calorie deficits placed on easy days, not hard sessions.</span></div>' +
    '<div class="pitem"><span class="num">4</span><span><b>Educational coaching, never medical advice.</b> No diagnoses (RED-S, arrhythmias, clinical sleep disorders); suggest a clinician or registered sports dietitian when fatigue, dizziness, or pain persists.</span></div>' +
    '<div class="pitem"><span class="num">5</span><span><b>Respect data rights and platform rules.</b> One-command ZIP export and two-step confirmed deletion. Rides are read from Intervals.icu, Garmin Connect, and the 30/15 app. There is no Strava API integration; outside-site actions (uploading a .FIT file to Strava or registering for a club ride) use the Action Handoff.</span></div>' +
    '<div class="pitem"><span class="num">6</span><span><b>Calm, concise coach voice.</b> Lead with the answer. Three lines for a morning brief; a chart plus two sentences for a trend check; one clear option when life disrupts the plan.</span></div>' +
    '</div></div>' +
    '<div class="sec-h">Three channels, because an MCP server cannot open a chat on its own</div>' +
    '<div class="grid3">' +
    '<div class="panel"><div class="ph"><h3>1 · Pull</h3><span class="pill">In chat</span></div><p>The rider asks, logs, or adjusts the week. The chat app calls a read or write tool, renders the <code class="inl">ui://</code> card when visuals help, and replies in plain language.</p></div>' +
    '<div class="panel"><div class="ph"><h3>2 · Morning brief</h3><span class="pill">Scheduled</span></div><p>At setup, the chat app schedules a recurring morning task (e.g., 7:00 AM local) that calls the read-only <code class="inl">get_today_brief</code>. Read-only, so scheduled runs never stall on write prompts.</p></div>' +
    '<div class="panel"><div class="ph"><h3>3 · Email</h3><span class="pill">Push & fallback</span></div><p><b>Brief fallback</b> if no chat app fetched the brief within ~12 hours. <b>Periodic insight emails</b> with trend charts. <b>Welcome-back</b> and <b>security</b> notices. All from a generic Pedal Crew address.</p></div>' +
    '</div>'
});

page({
  kicker: 'Personas & Journey', title: 'Three riders, sixteen scenes', badge: 'Overview', tone: 'cyan',
  caption: 'The same coach serves a long-distance rider, an amateur racer, and an elite rider with a human coach, without clutter.',
  body: '<table class="t"><tr><th style="width:20%">Rider</th><th style="width:27%">Active goals</th><th style="width:25%">Involvement & style</th><th>Data sources</th></tr>' +
    '<tr><td><b>Kaushik</b><br>46, Redmond, WA, working parent, doesn\'t race<br><span style="color:#8ca3b3">Long-distance / event + weight & health</span></td><td><b>Primary:</b> finish 2-day STP (206 mi, Jul 18–19)<br>Lose 5 lb (185 → 180 lb)<br>Raise FTP 180 → 210 W<br>5 long rides (50+ mi) in 5 weeks</td><td><b>Day-by-day adaptive</b><br><i>Recommend for me</i> → Polarized Weekend-Anchor + midweek 30/15</td><td>30/15 iOS app, Garmin Edge, Withings scale, manual chat logs; hands off 30/15 .FIT files to Strava</td></tr>' +
    '<tr><td><b>Maya</b><br>38, software engineer<br><span style="color:#8ca3b3">Cat 3 road/crit & gravel racer</span></td><td><b>Primary:</b> 10 Cat 2 upgrade points at June State Crit<br>5-min power 315 → 335 W<br><b>B-event:</b> May 70-mi gravel race</td><td><b>Full week-by-week plan</b><br>Pyramidal → race-specific build</td><td>Garmin Edge + power meter, Intervals.icu, WHOOP</td></tr>' +
    '<tr><td><b>Devon</b><br>27<br><span style="color:#8ca3b3">Cat 1 domestic team rider with a human coach</span></td><td><b>Primary:</b> peak for July regional stage race (plan owned by human coach)<br>Late-race durability after 2,500 kJ & race-day fueling</td><td><b>Analytics & co-pilot mode</b><br>Defers all workout changes to human coach</td><td>Intervals.icu (read-only), WHOOP, manual debrief notes</td></tr>' +
    '</table>' +
    '<div class="journey">' +
    '<div class="jphase"><div class="ph"><h3>Phase 1 · Connect, onboard & set goals</h3><span class="pill">Scenes 1–3</span></div><div class="jgrid"><div><b>1</b> First connect & one-tap consent</div><div><b>2</b> Under-3-minute questionnaire, city & plan style</div><div><b>3</b> Multiple goals & first weekly plan</div><div><b>7</b> Linking automatic data sources</div></div></div>' +
    '<div class="jphase"><div class="ph"><h3>Phase 2 · Everyday coaching loop</h3><span class="pill">Scenes 4–9</span></div><div class="jgrid"><div><b>4</b> Morning brief, day-type fueling & sleep</div><div><b>5</b> Plain-language manual ride log</div><div><b>6</b> Local rides: find rides near me & day-before brief</div><div><b>8</b> 30/15 session synced & .FIT handed off</div><div><b>9</b> "How am I doing?" status & trend charts</div><div></div></div></div>' +
    '<div class="jphase"><div class="ph"><h3>Phase 3 · Insights, setbacks & emails</h3><span class="pill">Scenes 10–12</span></div><div class="jgrid"><div><b>10</b> Goal conflict: weight loss vs. peak build</div><div><b>11</b> Weekly insight email with charts</div><div><b>12</b> Missed days & calm welcome back</div><div></div></div></div>' +
    '<div class="jphase"><div class="ph"><h3>Phase 4 · Racers, event day & control</h3><span class="pill">Scenes 13–16</span></div><div class="jgrid"><div><b>13</b> Maya\'s race-week taper & openers</div><div><b>14</b> Devon\'s co-pilot alongside a human coach</div><div><b>15</b> STP weekend & what comes next</div><div><b>16</b> Preferences, export & two-step deletion</div></div></div>' +
    '</div>' +
    '<div class="note-box"><div class="nb-h"><span>HOW TO READ EACH SCENE</span></div>Each scene shows the rider\'s message or trigger, the MCP tool call(s) the chat app makes (illustrative names), the visual card, and the coach\'s reply. All numbers are storyboard illustrations, not real rider data.</div>'
});

// ============================ SCENES ============================
const fuel = (k, t) => '<span class="fuel ' + k + '">' + t + '</span>';
function weekTable(rows) {
  return '<table class="wk">' + rows.map(r => '<tr><td class="d">' + r[0] + '</td><td>' + r[1] + '</td><td class="t">' + (r[2] || '') + '</td><td class="f">' + fuel(r[3], r[4]) + '</td></tr>').join('') + '</table>';
}
function goalRow(tag, name, status, pct, right) {
  return '<div class="goal"><div class="gl"><span>' + tag + name + '</span><span style="font-weight:500;color:#9fb4c2;font-size:10px;white-space:nowrap">' + (right || '') + '</span></div>' +
    '<div class="gs"><span>' + status + '</span><span>' + pct + '%</span></div><div class="bar"><i style="width:' + pct + '%"></i></div></div>';
}

// Scene 1
page({
  scene: 1, kicker: 'Scene 1 · First Connect', title: 'Add Pedal Crew, allow access in one tap, start setup', badge: 'Kaushik · Claude', tone: 'cyan',
  caption: 'Kaushik adds the Pedal Crew connector in Claude and approves one consent screen. His existing 30/15 Coach account carries over, so his last FTP is already known.',
  body: chat({ title: 'New chat', connected: false, compact: true, messages:
      user('"I just added Pedal Crew. Let\'s get set up."') +
      bot('<p>I can connect your <b>Pedal Crew</b> account here to plan your riding, track your goals, and check in with you each morning.</p>' +
        '<div class="connect-cta">' + mark(34) + '<div style="flex:1"><div style="font-weight:600;color:#111827;font-size:13px">Connect Pedal Crew</div><div style="color:#4b5563;font-size:11.5px">Read your goals and rides, save logs, and manage the data sources you link.</div></div><span class="cta-btn">Connect Pedal Crew →</span></div>') }) +
    '<div class="consent-card" style="padding:15px 18px;gap:9px">' +
      '<div class="consent-head">' + mark(32) + '<div><div class="consent-eyebrow">CONNECTED APPS</div><div class="consent-title" style="font-size:18px">Allow Claude to use your Pedal Crew account?</div></div></div>' +
      '<p class="consent-lead" style="font-size:12px">Signed in as <span style="color:#3dd6f5">kaushik@example.com</span> · Redirect host: claude.ai</p>' +
      '<div class="consent-box" style="padding:9px 12px"><div class="consent-note" style="font-size:11.5px">• Read your goals, rides, measurements, and plan<br>• Save rides, check-ins, and preference updates<br>• Manage connected data sources you choose to link</div></div>' +
      '<div class="consent-actions"><span class="ra-btn-primary">Allow access</span><span class="ra-btn-ghost">Cancel</span></div>' +
      '<div class="consent-fine">Pedal Crew shares training and sports-nutrition guidance, not medical advice.</div>' +
    '</div>' +
    chat({ compact: true, messages:
      bot('<p>You\'re connected, and I can see your 30/15 Coach history (last FTP: <b>180 W</b>). Let\'s set up your coaching profile. It takes under 3 minutes.</p>' +
        '<p><b>Quick basics to start:</b><br>1. What are you riding toward right now? (You can list more than one goal.)<br>2. How many days and hours can you realistically ride in a normal week, and which days work best for longer rides?<br>3. What gear or apps do you use (trainer, Garmin/Wahoo, smart scale, wearables, or none)?<br>4. What city do you ride from? City only is enough; no street address needed.</p>', 'Pedal Crew connected · get_progress') }) +
    '<div class="side-note"><b>Behind the scenes:</b> one tap issues an OAuth 2.1 PKCE token, saves the browser timezone (America/Los_Angeles), and sends a security notice email ("Claude was connected to your Pedal Crew account"). Pedal Crew and the 30/15 Coach app share one account, so past 30/15 sessions are visible right away. An empty profile gets text only, with no empty charts.</div>'
});

// Scene 2
page({
  scene: 2, kicker: 'Scene 2 · Questionnaire & Plan Style', title: 'Answer in plain English, then confirm a prefilled setup', badge: 'Kaushik · Claude', tone: 'mint',
  caption: 'Instead of a 30-field form, the rider answers a few basics and gets a suggested setup to confirm or tweak in one reply. The rider picks the plan style and training approach; no single philosophy is pushed.',
  body: chat({ compact: true, messages:
    user('"Main goal is finishing the 2-day STP (206 miles) on July 18–19. I\'d also like to lose 5 pounds (I\'m around 185 lb now) and bump my FTP from 180 to 210 W. I don\'t race. I can ride 4 days a week, about 6–7 hours total, with Saturday or Sunday for a long ride. I ride from Redmond, WA. I have a smart trainer with the 30/15 app, a Garmin Edge, and a Withings scale."') +
    bot(card(
      top('Suggested coaching setup', 'Confirm or tweak in 1 reply') +
      '<div class="mc-row"><span class="k">City</span><span class="v">Redmond, WA · city only, no street address</span></div>' +
      '<div class="grp"><div class="grp-l">How hands-on should I be?</div><div class="chips"><span class="chip">Full week-by-week plan</span><span class="chip on">✓ Day-by-day adaptive · suggested</span><span class="chip">Light weekend-only check-ins</span><span class="chip">Gentle pings</span><span class="chip">Co-pilot (you have a coach)</span></div></div>' +
      '<div class="grp"><div class="grp-l">Training style</div><div class="chips"><span class="chip on">✓ Recommend for me → Polarized</span><span class="chip">Pyramidal</span><span class="chip">Sweet spot</span><span class="chip">Time-crunched HIIT (30/15)</span><span class="chip">Traditional base</span><span class="chip">Hard/easy</span></div><div class="opt"><span class="d">Suggestion: Weekend-Anchor + midweek 30/15. Mostly easy Zone 2, plus 1–2 hard days.</span></div></div>' +
      '<div class="grp"><div class="grp-l">Brief & mail</div>' +
        '<div class="opt"><span class="box on">✓</span><span>7:00 AM daily brief in chat</span></div>' +
        '<div class="opt"><span class="box on">✓</span><span>Email fallback if chat isn\'t opened</span></div>' +
        '<div class="opt"><span class="box on">✓</span><span>Weekly insight email with charts</span></div>' +
        '<div class="opt"><span class="box"></span><span>Weekly cycling news & video digest (Sunday email)</span></div></div>',
      '', 'width:470px') +
    '<p style="margin-top:8px">Got it. I saved your schedule, city, and gear. Based on 6–7 hours a week and an STP target, I\'ve prefilled a starting setup above: <b>day-by-day adaptive</b> coaching with a <b>Polarized Weekend-Anchor</b> style (easy midweek miles, one 30/15 session for FTP, and a progressive weekend long ride), plus a 7:00 AM brief and weekly chart email.</p><p>Does that look right, or do you want to change anything, like the plan style or training approach?</p>',
    'set_profile · saved immediately') })
});

// Scene 3
page({
  scene: 3, kicker: 'Scene 3 · Multiple Goals & First Plan', title: 'Four goals saved under one schema, and Week 1 laid out', badge: 'Kaushik · Claude', tone: 'mint',
  caption: 'Every goal (an event, weight, FTP, a consistency count) uses the same shape. STP is marked primary so the supporting goals serve it, and the first week shows a fueling label for each day type.',
  body: chat({ compact: true, messages:
    user('"Looks right, and yes, turn on the weekly cycling news and video digest in the Sunday email too. Also add a goal to get 5 long rides of 50+ miles in the next 5 weeks."') +
    bot(card(
      top('Week 1 of STP base · Polarized Weekend-Anchor', 'Target 6.5 hrs · 4 rides') +
      weekTable([
        ['Mon', 'Rest / easy mobility', '', 'easy', 'Easy day'],
        ['Tue', '30/15 Coach: 3×13×(30s/15s)', '45m', 'hard', 'Hard day'],
        ['Wed', 'Easy Zone 2 spin', '60m', 'mod', 'Moderate'],
        ['Thu', 'Easy Zone 2 + cadence', '60m', 'mod', 'Moderate'],
        ['Fri', 'Rest', '', 'easy', 'Easy day'],
        ['Sat', 'Long ride #1 (52 mi, Z2)', '3.5h', 'long', 'Long day'],
        ['Sun', 'Optional 30m spin or off', '', 'easy', 'Easy day'],
      ]) +
      '<div class="chips"><span class="chip on">Primary: STP · 28 wks</span><span class="chip">FTP 180→210 W</span><span class="chip">185→180 lb</span><span class="chip">Long rides 0 of 5</span></div>',
      '', 'width:480px') +
    '<p style="margin-top:8px">All four goals are saved, with <b>STP</b> as your primary target so the other three support it rather than fight it. Your Week 1 guide is ready, and flexible if work or weather shifts a day.</p><p>Want to link <b>Garmin</b> and <b>Withings</b> now so rides and weight sync automatically, or start with manual logging? I\'ll also schedule your <b>7:00 AM daily brief</b> in Claude, with email backup if you don\'t open chat.</p>',
    'set_preferences · set_goal ×4 · get_plan') }) +
    '<div class="grid2">' +
    '<div class="panel"><h3>Goals saved</h3><p><b>Finish 2-day STP</b> · 206 mi · Jul 18 · primary<br><b>Lose 5 lb</b> · 185 → 180 lb · Jul 1 · supporting<br><b>Raise FTP to 210 W</b> · 180 → 210 W · Jul 1 · supporting<br><b>5 long rides (50+ mi) in 5 weeks</b> · by Feb 7 · supporting</p></div>' +
    '<div class="panel"><h3>Other riders, other shapes</h3><p>The same goal model holds "lose 2 kg", "gain muscle", "100 miles by June 30", or Maya\'s "10 upgrade points at State Crit". Each rider also keeps the plan style they chose in Scene 2.</p></div>' +
    '</div>'
});

// Scene 4
page({
  scene: 4, kicker: 'Scene 4 · Morning Brief', title: 'A 7:00 AM brief: today\'s ride, yesterday, fuel and sleep', badge: 'Scheduled · Claude', tone: 'cyan',
  caption: 'The scheduled brief leads with today\'s session and a summary of yesterday, adds fueling and sleep for the day type, and checks goal progress. The cycling-world digest is not part of the morning brief; it arrives weekly in the Sunday insight email (Scene 11).',
  body: '<div class="cols-chat" style="grid-template-columns:.62fr 1.38fr">' +
    '<div class="stack"><div class="lbl2">1 · Phone notification · 7:00 AM</div>' +
      '<div class="lock-phone"><div class="lock-time">7:00</div><div class="lock-date">Tuesday, Jan 5</div><div class="lock-notif"><div class="ln-icon" style="background:#06121a;color:#3dd6f5">P</div><div class="ln-body"><div class="ln-top"><b>Claude</b><span>now</span></div><div class="ln-msg">Your Pedal Crew morning brief is ready: 30/15 day, hard-day fueling.</div></div></div></div>' +
      '<div class="side-note"><b>Summary of yesterday</b><br>Monday was a rest day. Sleep synced from Garmin: 7h 20m. Weight from the Withings scale: 184.2 lb.</div>' +
      '<div class="side-note"><b>Read-only by design.</b> The scheduled task calls <code class="inl">get_today_brief</code>, which marks the brief viewed so the email fallback stays quiet today.</div>' +
    '</div>' +
    '<div class="stack"><div class="lbl2">2 · Morning brief in Claude</div>' +
    chat({ compact: true, title: 'Pedal Crew · Morning brief', messages:
      bot(card(
        top('Good morning · Tue Jan 5', '28 wks to STP') +
        '<div class="mc-h">Today: 30/15 Coach, 3×13 micro-intervals (45m)</div>' +
        '<div class="mc-sub">Target 215–220 W hard / ~100 W easy</div>' +
        '<div class="mc-row"><span class="k">Yesterday</span><span class="v">Rest day · slept 7h 20m · 184.2 lb</span></div>' +
        '<div class="mc-row"><span class="k">Fuel & sleep</span><span class="v">Hard day: carbs ~5–6 g/kg, protein ~150 g<br>Carb snack 60–90m before intervals</span></div>' +
        '<div class="mc-row"><span class="k">Goals</span><span class="v">Long rides 1 of 5 · Weight 184.2 lb</span></div>',
        'wide') +
      '<p style="margin-top:8px"><b>Tuesday brief:</b> Today is your midweek <b>30/15 session</b> (45 min). Fuel it properly with carbs before and after, and save any calorie deficit for Friday\'s rest day. You\'re at <b>1 of 5</b> long rides and <b>184.2 lb</b>.</p><p>Ready for intervals tonight, or do you need to swap Tuesday and Wednesday?</p>',
      'get_today_brief · read-only') }) + '</div></div>'
});

// Scene 5
page({
  scene: 5, kicker: 'Scene 5 · Manual Log', title: '"I did a 60 mile ride in 5:23 yesterday on the Centennial Trail"', badge: 'Kaushik · Claude mobile', tone: 'mint',
  caption: 'One natural sentence logs the ride on the first call, with no bike computer needed. It counts toward the distance and consistency goals right away, and the coach adds one useful fueling note.',
  body: chat({ messages:
    user('"Hey, I did a 60 mile ride in 5 hours and 23 minutes yesterday on the Centennial Trail. Legs felt steady, fueled with two bottles and three gels."') +
    bot(card(
      top('Ride logged · Sun Jan 10', 'Source: chat log') +
      '<div class="mc-h">Centennial Trail</div>' +
      '<div class="kv"><div><div class="a">Distance</div><div class="b">60.0 mi</div></div><div><div class="a">Moving time</div><div class="b">5h 23m</div></div><div><div class="a">Avg speed</div><div class="b">11.1 mph</div></div></div>' +
      '<div class="mc-row"><span class="k">Effort</span><span class="v">RPE 6/10 · legs steady</span></div>' +
      '<div class="mc-row"><span class="k">Power / HR</span><span class="v">Not recorded (manual log)</span></div>' +
      '<div class="grp"><div class="grp-l">Goal impact</div>' +
        '<div class="goal"><div class="gs"><span style="color:#fff">Long rides (50+ mi)</span><span>2 of 5</span></div><div class="bar"><i style="width:40%"></i></div></div>' +
        '<div class="mc-sub">STP build: longest ride so far (60 mi)</div></div>',
      '', 'width:440px') +
    '<p style="margin-top:8px">Saved your <b>60-mile Centennial Trail ride (5:23)</b>. That puts you at <b>2 of 5</b> long rides done and sets your longest ride of the STP build so far.</p><p>One fueling note for next weekend: three gels over 5+ hours is roughly 15–20 g of carbs per hour. For 5-hour rides, bumping toward <b>50–60 g/hour</b> (carb mix in both bottles plus a snack every 45 minutes) will keep hour 5 feeling much stronger. Anything to adjust on that log?</p>',
    'log_activity · saved immediately') }) +
    '<div class="grid2"><div class="panel"><h3>Also logged this way</h3><p>"182.4 lb this morning", "slept about 6 hours", "hotel gym twice, mostly walking". Measurements go to <code class="inl">log_measurement</code> and are saved on the first call.</p></div>' +
    '<div class="panel"><h3>Corrections</h3><p>"Actually it was 58 miles" updates the matching record in one line instead of creating a duplicate.</p></div></div>'
});


// Scene 6a · Local rides: find rides near me
const rideCard = (n, name, meta, fit, best) =>
  '<div style="display:flex;gap:9px;padding:7px 9px;border-radius:10px;border:1px solid ' + (best ? 'rgba(61,214,245,.55)' : 'rgba(255,255,255,.09)') + ';background:' + (best ? 'rgba(61,214,245,.08)' : 'rgba(255,255,255,.03)') + '">' +
  '<div style="font-weight:700;color:' + (best ? '#7ae4fa' : '#9fb4c2') + ';font-size:12px;width:14px">' + n + '</div>' +
  '<div style="flex:1"><div style="display:flex;justify-content:space-between;gap:8px"><span style="color:#fff;font-weight:600;font-size:12px">' + name + '</span>' + (best ? '<span class="chip on">Best fit for your plan</span>' : '') + '</div>' +
  '<div class="mc-sub">' + meta + '</div><div style="font-size:11px;color:#dce8f0;margin-top:2px">' + fit + ' <span class="lnk" style="color:#7ae4fa">Source page →</span></div></div></div>';
page({
  scene: 6, kicker: 'Scene 6 · Local Rides', title: '"Find rides near me this Saturday"', badge: 'Kaushik · Claude + web search', tone: 'cyan',
  caption: 'On request, the chat app searches the web for the rider\'s saved city and reads club and event pages. Pedal Crew ranks a few rides by fit with the plan. Search is read-only: it never registers or cancels, and the rider confirms details on the linked page. Rides shown are illustrative.',
  body: chat({ compact: true, messages:
    user('"Find rides near me this Saturday."') +
    bot(card(
      top('Rides near Redmond · Sat Jan 16', 'Illustrative rides') +
      rideCard(1, 'Eastside endurance ride · 52 mi', 'Sat 8:00 AM · steady pace · ~1,900 ft climbing · Marymoor Park', 'Fits your Saturday long ride (50+ mi).', true) +
      rideCard(2, 'Sammamish social loop · 32 mi', 'Sat 9:00 AM · relaxed pace · ~1,100 ft · Redmond', 'Shorter than your planned long ride.', false) +
      rideCard(3, 'Foothills century · 100 mi', 'Sat 7:00 AM · brisk pace · ~5,400 ft · Issaquah', 'A big step up from your longest ride (60 mi).', false) +
      '<div class="mc-sub">Details come from each ride\'s own page. Check the linked page before you go.</div>',
      '', 'width:500px') +
    '<p style="margin-top:8px">I found three rides near Redmond this Saturday. The <b>52-mile eastside endurance ride</b> is the best fit: it\'s steady-paced and matches the long ride in your plan, so it would count toward your <b>5 long rides</b>. The 32-mile social loop is a nice easy day if your legs are tired, and the 100-mile century is a big jump this early in the build.</p><p>Details come from each ride\'s own page, so check the linked page for the start time and meeting point. Want me to add one to your plan?</p>',
    'web search · get_plan · read-only') }) +
    '<div class="grid2"><div class="panel"><h3>How the search works</h3><p>Claude\'s own web search looks for rides near the saved city, <b>Redmond, WA</b>. Pedal Crew supplies the city, goals, and this week\'s plan so results are ranked by fit. A Pedal Crew <code class="inl">find_rides</code> tool with a paid search service comes only if results are uneven across apps.</p></div>' +
    '<div class="panel"><h3>Limits, said plainly</h3><p>Results are only as good as each club\'s page. Coverage is strong in big cities and thin in small towns. No per-club scrapers, no stored copies of club calendars, and no logins.</p></div></div>'
});

// Scene 6b · Local rides: add to plan and day-before brief
page({
  scene: 6, kicker: 'Scene 6 · Local Rides', title: 'Add the ride to the plan, with lighter days before it', badge: 'Kaushik · Claude', tone: 'mint',
  caption: 'One general event tool puts any ride the rider names on the plan, from a search result, a pasted link, or a description. The day before, a personal brief covers the forecast, target pace, fueling for the rider\'s weight and the ride\'s length, and dinner. Afterward the ride is credited to goals.',
  body: chat({ compact: true, messages:
      user('"Add the 52-mile ride on Saturday."') +
      bot(card(
        top('Week 3 · Saturday ride added', 'add_event') +
        weekTable([
          ['Thu', 'Easy Zone 2 + cadence', '60m', 'mod', 'Moderate'],
          ['Fri', 'Easy spin (lighter)', '40m', 'easy', 'Easy day'],
          ['Sat', '<b>Event:</b> Eastside endurance ride · 52 mi · 8:00 AM · Marymoor Park', '', 'long', 'Long day'],
          ['Sun', 'Rest or optional 30m spin', '', 'easy', 'Easy day'],
        ]) +
        '<div class="mc-sub">Day-before brief: Friday 6:00 PM, with the forecast</div>',
        '', 'width:100%') +
      '<p style="margin-top:6px">Added the <b>52-mile ride on Saturday at 8:00 AM</b> from Marymoor Park. I made Friday a lighter 40-minute spin so your legs are fresh. I\'ll send your day-before brief on Friday evening.</p>',
      'add_event') }) +
    '<div class="grid2"><div class="panel"><h3>Any ride, by link or in words</h3><p>"Add this ride: &lt;link&gt;" or "I\'m doing a solo century from Redmond on March 6, starting at 7." The chat app reads the page, and <code class="inl">add_event</code> takes the same date, start time, distance, climbing, and start location. Works in any city, with no code per club.</p></div>' +
    '<div class="panel"><h3>Lighter days before</h3><p>Friday becomes an easy 40-minute spin, and Sunday stays a rest day, so Saturday\'s 52 miles land on fresh legs.</p></div></div>'
});

// Scene 6c · Local rides: day-before brief
page({
  scene: 6, kicker: 'Scene 6 · Local Rides', title: 'The day-before brief: forecast, pace, fueling, dinner', badge: 'Kaushik · Claude', tone: 'cyan',
  caption: 'The evening before a planned ride, a scheduled read-only brief uses the saved city for the local forecast and daylight, and gives a target pace, fueling for the rider\'s weight and the ride\'s length, and dinner the night before. Afterward the ride is logged and credited to goals.',
  body: chat({ compact: true, messages:
      bot(card(
        top('Day-before brief · tomorrow, Sat Jan 16', 'Illustrative forecast') +
        '<div class="mc-h" style="font-size:13.5px">Eastside endurance ride · 52 mi · 8:00 AM</div>' +
        '<div class="mc-sub">Start: Marymoor Park, Redmond</div>' +
        '<div class="mc-row"><span class="k">Forecast</span><span class="v">41°F, light rain early, drying by 10 AM<br>SW wind 8 mph · sunset 4:52 PM</span></div>' +
        '<div class="mc-row"><span class="k">Pace</span><span class="v">Steady, conversational · about 3.5–4 hours</span></div>' +
        '<div class="mc-row"><span class="k">Fueling</span><span class="v">60–75 g carbs/hour · carb mix in both bottles + a snack each hour</span></div>' +
        '<div class="mc-row"><span class="k">Tonight</span><span class="v">Carb-rich dinner · lay out rain jacket, lights, and bottles</span></div>',
        '', 'width:440px') +
      '<p style="margin-top:6px">Tomorrow\'s ride starts at <b>8:00 AM</b>. Expect <b>41°F and light rain early</b>, so bring a rain jacket and lights. Keep it steady, and aim for <b>60–75 g of carbs per hour</b>.</p>',
      'get_today_brief · read-only') }) +
    '<div class="panel"><h3>Afterward: logged and credited</h3><p>When the ride syncs from Garmin or Kaushik says "Did the 52-mile ride, 3h 40m", Pedal Crew matches it to the planned event and credits it: <b>long rides (50+ mi): 3 of 5</b>.</p></div></div>'
});

// Scene 7
page({
  scene: 7, kicker: 'Scene 7 · Automatic Sync', title: 'Link Garmin and Withings once; rides, sleep and weight flow in', badge: 'Kaushik & Maya · Claude', tone: 'cyan',
  caption: 'Automatic data removes typing. Reads come from Intervals.icu (first), Garmin Connect, scales and wearables. There is no Strava API connection.',
  body: chat({ messages:
    user('"Connect my Garmin and Withings scale so I don\'t have to type weight and outdoor rides."') +
    bot(card(
      top('Connected data sources', '') +
      '<div><div class="src"><span class="n">30/15 Coach app</span><span class="st ok">Connected (same account)</span><span class="dir">Auto-sync</span></div>' +
      '<div class="src"><span class="n">Garmin Connect</span><span class="st"><span class="mc-btn">Connect Garmin →</span></span><span class="dir">Read rides / HRV</span></div>' +
      '<div class="src"><span class="n">Withings scale</span><span class="st"><span class="mc-btn">Connect Withings →</span></span><span class="dir">Read weight</span></div>' +
      '<div class="src"><span class="n">Intervals.icu</span><span class="st">Not connected · optional</span><span class="dir">Read rides</span></div>' +
      '<div class="src"><span class="n">WHOOP / Oura</span><span class="st">Not connected · optional</span><span class="dir">Read recovery</span></div>' +
      '<div class="src"><span class="n">Apple Health / Health Connect</span><span class="st">Via the 30/15 phone app · later</span><span class="dir">Read on phone</span></div>' +
      '</div>',
      '', 'width:470px') +
    '<p style="margin-top:8px">Tap the Garmin and Withings links above to authorize them. Once linked, outdoor rides, sleep, and morning weigh-ins flow in automatically and deduplicate against anything you log by hand. Whenever you want an indoor 30/15 session on Strava, just ask and I will hand over a signed .FIT link.</p>',
    'connect_source') }) +
    '<div class="panel"><h3>How Strava is handled</h3><p>Strava\'s API agreement prohibits feeding Strava API data into third-party AI models, so Pedal Crew does <b>not</b> pull rides from Strava into the coaching backend. Riders connect Garmin or Intervals.icu, log in chat, or, if they use Strava\'s official connector in Claude, let Claude pass a user-approved summary into chat. Sharing 30/15 rides to Strava uses the Action Handoff (signed .FIT link, no Strava API) in Scene 8.</p></div>' +
    '<div class="variant-note"><b>Decision (confirmed Dec 31, 2026):</b> Intervals.icu is the first automatic ride integration, with the Garmin partner program application filed in parallel. Phone health stores (Apple Health, Health Connect) come later through the 30/15 mobile app, since a web server cannot read them directly.</div>'
});

// Scene 8
page({
  scene: 8, kicker: 'Scene 8 · 30/15 Ride & Action Handoff', title: 'A finished 30/15 session syncs in and hands off a .FIT file for Strava', badge: 'Kaushik · 30/15 app → FIT Handoff', tone: 'mint',
  caption: 'The 30/15 Coach app and Pedal Crew share one account. Pedal Crew has no Strava API; export_activity_file hands over a signed .FIT link and next_actions hint for a hosted assistant or manual upload.',
  body: chat({ messages:
    '<div class="msg-a"><div class="a-head" style="color:#8a8178">Earlier · 30/15 Coach app on the trainer</div><div class="a-body"><p>Rønnestad 30/15 session completed: 3×13 (30s hard / 15s easy). Saved to the shared account and ready for coaching or .FIT export.</p></div></div>' +
    user('"Just finished my 30/15 ride. Did it come through? Give me the .FIT file for Strava."') +
    bot(card(
      top('30/15 Coach session · Tue Jan 12', 'Synced from 30/15') +
      '<div class="mc-h">Rønnestad 3×13 (30s hard / 15s easy)</div>' +
      '<div class="kv"><div><div class="a">Duration</div><div class="b">42m</div></div><div><div class="a">Hard avg</div><div class="b">218 W</div></div><div><div class="a">Avg HR</div><div class="b">154 bpm</div></div></div>' +
      '<div class="mc-row"><span class="k">Estimated FTP signal</span><span class="v">186 W (+6 W vs. Jan 1 baseline)</span></div>' +
      '<div class="mc-row"><span class="k">FIT export</span><span class="v">Ready for Strava &nbsp;<span class="mc-btn">Download .FIT →</span></span></div>' +
      '<div class="goal"><div class="gs"><span style="color:#fff">FTP goal 180 → 210 W (now ~186 W)</span><span>20%</span></div><div class="bar"><i style="width:20%"></i></div></div>',
      '', 'width:450px') +
    '<p style="margin-top:8px">Yes, your <b>3×13 30/15 session</b> is in, and your signed <b>.FIT file</b> is ready above for your assistant or a quick upload to Strava. You held <b>218 W</b> across the hard blocks with steady heart rate, which nudges your estimated FTP up to <b>~186 W</b> (20% of the way to 210 W).</p><p>Grab a recovery meal with protein and carbs tonight, and keep tomorrow\'s 60-minute ride truly easy (Zone 2).</p>',
    'get_progress · latest_activity') }) +
    '<div class="side-note"><b>Action Handoff.</b> <code class="inl">export_activity_file</code> returns a short-lived signed .FIT URL plus <code class="inl">next_actions</code> so a hosted assistant with a cloud computer and vault can upload it, or the rider can tap the link.</div>'
});

// Scene 9
const ftpChart = lineChart({ x: [0, 60], y: [172, 216], yticks: [180, 195, 210], target: 210, targetLabel: '210 W',
  segments: [[[0, 180], [10, 180], [20, 181]], [[27, 183], [36, 186], [45, 190], [60, 192]]],
  xlabels: [[0, 'Dec 16'], [20, 'Jan 5'], [40, 'Jan 25'], [60, 'Feb 14']] });
const wtChart = lineChart({ x: [0, 60], y: [178.5, 187], yticks: [180, 183, 186], target: 180, targetLabel: '180 lb', color: '#3dd6f5',
  segments: [[[0, 185.2], [8, 185.0], [18, 184.2]], [[40, 183.3], [50, 182.9], [60, 182.6]]], gap: [20, 38],
  xlabels: [[0, 'Dec 16'], [20, 'Jan 5'], [40, 'Jan 25'], [60, 'Feb 14']] });
page({
  scene: 9, kicker: 'Scene 9 · "How Am I Doing?"', title: 'Status across every goal, plus FTP and weight trends', badge: 'Kaushik · Claude', tone: 'mint',
  caption: 'A pull question gets a multimodal answer: a multi-goal status card and trend charts with real gaps (missing days stay empty, never invented) and plain dates.',
  body: chat({ compact: true, messages:
    user('"How am I doing across all my goals? Show me my FTP and weight trends."') +
    bot('<div style="display:flex;gap:10px;align-items:stretch">' +
      card(top('Goal status · Feb 14', '22 weeks to STP') +
        goalRow('<span class="tagp">PRIMARY</span>', 'Finish 2-day STP', 'Longest ride 68 mi · on track', 62, '206 mi · Jul 18') +
        goalRow('<span class="tags">SUPPORTING</span>', 'Raise FTP', 'Now 192 W (+12 W)', 40, '180 → 210 W') +
        goalRow('<span class="tags">SUPPORTING</span>', 'Lose 5 lb', 'Now 182.6 lb (−2.4)', 48, '185 → 180 lb') +
        goalRow('<span class="tags">CONSISTENCY</span>', '5 long rides in 5 weeks', '4 of 5 · 1 left', 80, ''),
        '', 'width:300px;flex-shrink:0') +
      card(top('Trends · Dec 16 – Feb 14', '60 days') +
        '<div><div class="chart-t">FTP (W)</div><div class="chart-s">Steady climb from 180 W to 192 W</div><div class="chart">' + ftpChart + '</div></div>' +
        '<div><div class="chart-t">Weight (lb, 7-day avg)</div><div class="chart-s">Down 2.4 lb, no crash drops</div><div class="chart">' + wtChart + '</div></div>',
        '', 'flex:1;min-width:0') +
      '</div>' +
      '<p style="margin-top:8px">You\'re ahead of pace on all four goals: <b>FTP is up 12 W to 192 W</b>, <b>weight is down 2.4 lb to 182.6 lb</b> at a sustainable ~0.4 lb/week, and you\'re at <b>4 of 5</b> long rides with one weekend left.</p><p>Next weekend\'s 65-mile ride closes out your 5-of-5 consistency goal cleanly. Want to keep the same rhythm for the next block?</p>',
    'get_progress · get_trends') }) +
    '<div class="side-note"><b>Same pattern for single questions.</b> "How\'s my FTP?" returns just the FTP chart card and two sentences. Any stored metric (weekly hours, sleep, HRV, long-ride count) can be charted over any range.</div>'
});

// Scene 10
page({
  scene: 10, kicker: 'Scene 10 · Goal Conflict', title: 'When losing weight starts to fight the STP build', badge: 'Kaushik · Proactive insight', tone: 'pink',
  caption: 'A push insight spots under-fueling during peak volume and offers a rebalance that protects the primary goal. The rider decides; the coach never shames.',
  body: chat({ messages:
    user('"My legs felt dead on today\'s 30/15, barely finished Set 2. What\'s going on?"') +
    bot(card(
      top('Goal trade-off detected', 'Late May') +
      '<div class="grid2" style="gap:8px"><div class="side-note" style="background:rgba(61,214,245,.07)"><b>Primary goal</b><br>STP 206 mi · 7 weeks away · Peak build</div><div class="side-note" style="background:rgba(255,79,216,.07)"><b>Tension with</b><br>Lose 5 lb · cutting hard during peak volume</div></div>' +
      '<div class="grp"><div class="grp-l">Signals over the last 7 days</div>' +
      '<div class="mc-row"><span class="k">Weight</span><span class="v">−1.8 lb in 7 days (faster than ~0.5 lb/wk)</span></div>' +
      '<div class="mc-row"><span class="k">Sleep</span><span class="v">5h 45m avg (down 1h 15m vs. baseline)</span></div>' +
      '<div class="mc-row"><span class="k">30/15</span><span class="v">Set 3 power down 14 W · RPE 9/10</span></div></div>' +
      '<div class="grp"><div class="grp-l">Suggested rebalance (your call)</div>' +
      '<div class="opt"><span class="num" style="width:15px;height:15px;font-size:9px">1</span><span>Pause the deficit on Tue (30/15) and Sat (long ride)</span></div>' +
      '<div class="opt"><span class="num" style="width:15px;height:15px;font-size:9px">2</span><span>Keep a mild 250–300 kcal deficit on easy/rest days</span></div>' +
      '<div class="opt"><span class="num" style="width:15px;height:15px;font-size:9px">3</span><span>Or hold weight at 181 lb until after STP</span></div></div>',
      '', 'width:470px') +
    '<p style="margin-top:8px">Two of your goals are pulling against each other right now. You\'re in your biggest STP volume month while dropping <b>1.8 lb in one week</b> on under 6 hours of sleep. That\'s classic under-fueling for a hard block, and it explains why Set 2 felt heavy.</p><p>Since <b>STP is your primary goal</b> (7 weeks out), I\'d recommend <b>fueling Tuesday\'s 30/15 and Saturday\'s long ride fully</b> and either holding weight around <b>181 lb</b> until after STP or keeping only a small deficit on rest days. Which option feels better to you?</p><p><i>If fatigue lingers even after eating and sleeping well for a week, it\'s worth checking in with your doctor.</i></p>',
    'get_progress · conflict_check') }) +
    '<div class="side-note"><b>Also pushed:</b> the same insight can arrive inside the morning brief before the rider asks, as a calm heads-up rather than a warning.</div>'
});

// Scene 11
const m1 = lineChart({ w: 200, h: 78, x: [0, 20], y: [174, 214], yticks: [180, 210], target: 210, targetLabel: '210', segments: [[[0, 180], [4, 182], [8, 186], [12, 192], [16, 195], [20, 198]]], xlabels: [[0, 'Jan'], [20, 'May']] });
const m2 = lineChart({ w: 200, h: 78, x: [0, 20], y: [178.5, 186.5], yticks: [180, 185], target: 180, targetLabel: '180', color: '#3dd6f5', segments: [[[0, 185], [4, 184.2], [8, 183.1], [12, 182.4]], [[15, 181.6], [20, 181.2]]], xlabels: [[0, 'Jan'], [20, 'May']] });
const m3 = bars([5.5, 5.8, 6.4, 6.1, 6.9, 7.2, 6.6, 7.4], ['', '', '', '', '', '', '', ''], { w: 200, h: 78 });
page({
  scene: 11, kicker: 'Scene 11 · Insight Email', title: 'Sunday insight email with trend charts, from a generic address', badge: 'Email', tone: 'cyan',
  caption: 'The weekly email shows charts for the metrics tied to the rider\'s own goals, a goal snapshot, and one focus for next week. A short daily email covers the brief if chat wasn\'t opened.',
  body: '<div class="cols-chat" style="grid-template-columns:1.5fr .5fr">' +
    '<div class="stack"><div class="lbl2">Weekly insight email · Sunday 6:00 PM</div>' +
    '<div class="mail"><div class="mail-h">' +
      '<div class="r"><span>From</span><b>Pedal Crew &lt;noreply@mail.heypedalcrew.com&gt;</b></div>' +
      '<div class="r"><span>To</span><b>kaushik@example.com</b></div>' +
      '<div class="r"><span>Subject</span><b>Your week in cycling: 7.4 hrs, FTP 198 W, 8 weeks to STP</b></div></div>' +
      '<div class="mail-b"><div style="display:flex;justify-content:space-between;align-items:center">' + wm(17) + '<span style="font-size:9.5px;letter-spacing:.14em;color:#3dd6f5;font-weight:700">WEEKLY INSIGHT · MAY 17 – MAY 23</span></div>' +
      '<div class="hi">Strong aerobic week</div>' +
      '<div class="mail-p">7h 24m across 4 rides, anchored by your 78-mile Saturday ride (average HR 138 bpm, 6 bpm lower than your 60-mile ride in January).</div>' +
      '<div class="mail-charts">' +
        '<div class="mini"><div class="mt">FTP trend</div><div class="ms">180 W → 198 W</div>' + m1 + '</div>' +
        '<div class="mini"><div class="mt">Weight, 7-day avg</div><div class="ms">185 → 181.2 lb</div>' + m2 + '</div>' +
        '<div class="mini"><div class="mt">Weekly hours</div><div class="ms">5.5 → 7.4 hrs</div>' + m3 + '</div></div>' +
      '<div class="mail-sec">Goal snapshot</div>' +
      '<div class="snap"><div><span>STP (206 mi · Jul 18)</span><span>8 weeks out · on track</span></div><div><span>FTP (210 W)</span><span>198 W (60% of gain)</span></div><div><span>Weight (180 lb)</span><span>181.2 lb (holding steady)</span></div></div>' +
      '<div class="mail-sec">One focus for next week</div><div class="mail-p">Test your STP Day 1 bottle mix (65 g carbs/hr) on Saturday\'s 85-mile ride.</div>' +
      '<div class="mail-sec">In the cycling world this week <span style="color:#f0cf86;letter-spacing:.04em">· weekly digest</span></div>' +
      '<div class="mail-p">• <b>Video:</b> fueling for back-to-back long days (GCN). Fits your STP weekend. <span style="color:#7ae4fa">Watch →</span><br>• <b>News:</b> STP 2027 registration and route notes. <span style="color:#7ae4fa">Read →</span></div>' +
      '<div style="display:flex;gap:8px"><span class="mbtn">Open in chat →</span><span class="mbtn ghost">See full charts</span><span class="mbtn ghost">Pause emails</span></div>' +
      '<div class="mail-foot">Pedal Crew shares training and sports-nutrition guidance, not medical advice. Charts are server-rendered images; "See full charts" opens a signed-in web view.</div>' +
      '</div></div></div>' +
    '<div class="stack"><div class="lbl2">Daily brief fallback</div>' +
      '<div class="mail"><div class="mail-h"><div class="r"><span>From</span><b>Pedal Crew</b></div><div class="r"><span>Subject</span><b>Today: easy 60m spin</b></div></div>' +
      '<div class="mail-b" style="padding:11px 12px;gap:6px"><div class="mail-p">You didn\'t open chat today, so here\'s your brief. <b>Today:</b> easy 60-minute Zone 2 spin. <b>Fuel:</b> moderate day. <b>Goals:</b> long rides 4 of 5.</div><span class="mbtn">Open in chat →</span></div></div>' +
      '<div class="side-note">Sent at most once a day, only if no chat app fetched the brief within ~12 hours of the brief time and email fallback is on.</div>' +
      '<div class="side-note"><b>Generic sender.</b> Every email comes from a plain Pedal Crew address, never a personal one.</div>' +
      '<div class="side-note"><b>Per rider.</b> Charts follow whatever each rider cares about, such as weight, FTP, hours, or sleep.</div>' +
    '</div></div>'
});

// Scene 12
page({
  scene: 12, kicker: 'Scene 12 · Missed Days', title: 'Back from a work trip: no broken streak, no guilt', badge: 'Kaushik · Claude', tone: 'mint',
  caption: 'After five quiet days the coach welcomes the rider back, offers an optional one-line catch-up, and reshuffles the weekend so missed hours aren\'t crammed into Sunday.',
  body: chat({ messages:
    bot(card(
      top('Welcome back · Sat Jun 6', '6 weeks to STP') +
      '<div class="mc-h">Quiet week logged (Mon–Fri)</div>' +
      '<div class="mc-sub">No worries. Fitness barely moves in 5 days off the bike.</div>' +
      '<div class="grp"><div class="grp-l">Suggested re-entry</div>' +
      '<div class="mc-row"><span class="k">Today</span><span class="v">Easy 60–75 min Zone 2 spin (shake out travel)</span></div>' +
      '<div class="mc-row"><span class="k">Sun</span><span class="v">65-mile steady endurance ride (not 95 mi!)</span></div></div>' +
      '<div class="mc-sub">Optional: reply in one line if you walked or lifted on your trip and want an approximate note saved.</div>',
      '', 'width:450px') +
    '<p style="margin-top:8px">Welcome back from the trip. Five days off doesn\'t erase six months of base, and we won\'t try to "make up" missed hours this weekend.</p><p>Take an easy <b>60-minute spin today</b> to open the legs, then a <b>65-mile steady ride tomorrow</b>. Want to save a quick note for the travel week (like <i>"hotel gym twice, mostly walking"</i>), or just jump straight into Saturday?</p>',
    'get_today_brief · read-only') +
    user('"Hotel gym twice, mostly walking."') +
    bot('<p>Noted: two hotel-gym sessions and mostly walking during the travel week. Enjoy the spin today.</p>', 'log_measurement · saved immediately') }) +
    '<div class="side-note">If the rider stays quiet for several days, one calm welcome-back email may go out. Never a nag sequence.</div>'
});

// Scene 13
page({
  scene: 13, kicker: 'Scene 13 · Racer\'s Taper', title: 'Maya\'s race-week taper and Saturday openers', badge: 'Maya · Week-by-week plan', tone: 'cyan',
  caption: 'For a rider on a full week-by-week plan, taper week cuts volume about in half while keeping short, sharp efforts, with race-week carb and sleep cues.',
  body: chat({ host: 'ChatGPT', messages:
    user('"State Crit is Sunday. Walk me through taper week and my Saturday openers."') +
    bot(card(
      top('Race week taper · State Crit (A-event · Sun Jun 14)', 'Volume −50%') +
      '<div class="mc-sub">5.5 hrs vs. 11 hrs · TSB target +8 to +12</div>' +
      weekTable([
        ['Mon', 'Full rest', '', 'easy', 'Sleep priority'],
        ['Tue', '3×4m @ 105% FTP (330 W)', '60m', 'hard', 'Keep legs sharp'],
        ['Wed', 'Easy Z2 + 4×10s sprints', '60m', 'mod', 'Normal carbs'],
        ['Thu', 'Easy spin', '45m', 'easy', 'Start carb bump'],
        ['Fri', 'Full rest (bike check + tires)', '', 'race', '8–10 g/kg carbs'],
        ['Sat', 'Openers: 3×1m @ VO2 + 3×15s', '45m', 'race', '8–10 g/kg carbs'],
        ['Sun', 'A-race: State Crit (60 min)', '', 'race', 'Pre-race + gel'],
      ]) +
      '<div class="chips"><span class="chip">WHOOP / Intervals.icu</span><span class="chip">CTL 74</span><span class="chip">ATL 66</span><span class="chip on">TSB +8 · rising</span></div>',
      '', 'width:490px') +
    '<p style="margin-top:8px">Your CTL is <b>74</b> and form is climbing right into the <b>+8 to +12</b> window for Sunday. Volume drops in half this week while Tuesday and Saturday keep short, snappy efforts so your legs stay responsive for crit surges.</p><p><b>Two race-week reminders:</b> prioritize Thursday and Friday night sleep (Saturday night nerves rarely hurt performance if the two nights before are solid), and shift to <b>8–10 g/kg carbs</b> Friday–Saturday with lower fiber on Saturday night. Want a 15-minute warm-up protocol for the parking lot on Sunday?</p>',
    'get_plan · get_progress', 'ChatGPT') })
});

// Scene 14
page({
  scene: 14, kicker: 'Scene 14 · Co-Pilot With a Human Coach', title: 'Devon\'s durability debrief and race fueling card', badge: 'Devon · Co-pilot mode', tone: 'mint',
  caption: 'When a human coach owns the calendar, Pedal Crew never alters or second-guesses the plan. It acts as a fast debrief and fueling co-pilot.',
  body: chat({ messages:
    user('"Look at today\'s 4-hour ride from Intervals.icu. How did my 5-minute power hold up after 2,500 kJ? And draft a 90 g/hr bottle + gel plan for Saturday\'s 110-mile road race."') +
    bot(card(
      top('Durability debrief · 4h 08m team ride', 'Intervals.icu') +
      '<div class="kv"><div><div class="a">Work</div><div class="b">3,120 kJ</div></div><div><div class="a">NP</div><div class="b">274 W</div></div><div><div class="a">IF</div><div class="b">0.78</div></div></div>' +
      '<div class="mc-row"><span class="k">5-min power fresh (0–1,000 kJ)</span><span class="v">392 W</span></div>' +
      '<div class="mc-row"><span class="k">5-min power late (&gt;2,500 kJ)</span><span class="v">376 W (−4.1% fade)</span></div>' +
      '<div class="chips"><span class="chip on">Mode: Co-pilot</span><span class="chip">Human coach owns your workout calendar</span></div>',
      '', 'width:460px') +
    '<p style="margin-top:8px">Your late-ride durability looks sharp: only a <b>4.1% drop</b> in 5-minute power after 2,500 kJ (<b>376 W</b> vs. <b>392 W</b> fresh). Worth flagging to your coach as a green light for Saturday.</p>' +
    '<p><b>Saturday 110-mile race (~4.5 hrs), 90 g/hr fueling card (405 g total):</b><br>• <b>2× 750 mL bottles on bike:</b> 60 g glucose:fructose mix each (120 g)<br>• <b>Feed zone at mile 58:</b> swap for 2 fresh 60 g bottles (120 g)<br>• <b>Pockets:</b> 5× 30 g gels + 1× 25 g chew pack (175 g), one every 40 min from 0:30 onward<br>• <b>Caffeine:</b> 100 mg gel at ~2h 45m (60 min before the final climb)</p>' +
    '<p>Want me to save a short debrief note so you can paste it to your coach?</p>',
    'get_progress · latest_activity · durability') })
});

// Scene 15
page({
  scene: 15, kicker: 'Scene 15 · Event Weekend', title: 'STP: Day 1 recovery cues, then 206 miles done', badge: 'Kaushik · Claude', tone: 'cyan',
  caption: 'On STP weekend the coach logs Day 1, gives a calm overnight reset for Day 2, then celebrates the finish and offers a next chapter without pressure.',
  body: chat({ compact: true, messages:
    '<div class="msg-u"><div class="bub-u"><span style="display:block;font-size:10px;color:#78716c;margin-bottom:2px">Saturday night in Centralia</span>"Day 1 done! 105 miles in 7 hours 15 minutes. Legs are tired, stomach held up great on 60 g/hr. How do I set myself up for Day 2?"</div></div>' +
    bot('<p>Huge Day 1: <b>105 miles</b> with a happy stomach means your fueling practice paid off.</p><p><b>Tonight\'s 3-step Day 2 reset:</b><br>1. <b>Dinner:</b> high-carb, familiar meal + <b>30–40 g protein</b> and plenty of salty fluids. Skip alcohol tonight so sleep quality stays high.<br>2. <b>Feet up:</b> 10 minutes of gentle stretching; lay out bottles and chamois cream now.<br>3. <b>Morning:</b> eat breakfast 90–120 min before roll-out, and start Day 2 <b>easy for the first 30 minutes</b> while stiff legs warm up.</p>',
      'log_activity · saved immediately') }) +
    chat({ compact: true, messages:
    bot(card(
      top('Event complete · Seattle to Portland (206 mi)', 'Jul 19') +
      '<div class="mc-row"><span class="k">Day 1</span><span class="v">105.0 mi · 7h 15m</span></div>' +
      '<div class="mc-row"><span class="k">Day 2</span><span class="v">101.4 mi · 6h 58m</span></div>' +
      '<div class="mc-h">Total 206.4 mi · zero bonks · finished strong</div>' +
      '<div class="grp"><div class="grp-l">6-month journey</div>' +
      '<div class="kv"><div><div class="a">FTP</div><div class="b">180 → 206 W</div></div><div><div class="a">Weight</div><div class="b">185.0 → 180.4 lb</div></div><div><div class="a">Long rides</div><div class="b">14 over 50 mi</div></div></div></div>' +
      '<div class="mc-sub">Next 7 days: recovery week (easy spins only, no plan pressure). Pick your next goal whenever you\'re ready.</div>',
      '', 'width:460px') +
    '<p style="margin-top:8px">You did it: <b>206.4 miles</b> across two days, <b>+26 W</b> on your FTP, and <b>4.6 lb</b> lighter than January. Take this week completely easy. Next Sunday we can decide whether you want light summer maintenance pings, a fall hill-climb target, or a break.</p>',
    'get_progress · all_goals') })
});

// Scene 15a
page({
  scene: 16, kicker: 'Scene 16 · Control & Export', title: 'Pause in one line, and export everything as a ZIP', badge: 'Kaushik · Claude', tone: 'cyan',
  caption: 'Preferences and pauses change in one line with no confirmation friction. The export is a ZIP that only the signed-in owner can download, and it expires after download or 24 hours.',
  body: chat({ title: 'Pedal Crew · Data & privacy', messages:
    user('"Pause my daily emails for two weeks while I\'m on vacation, and turn off the weekly cycling digest."') +
    bot(card(top('Preferences saved', '') + '<div class="mc-h" style="font-size:13.5px">Paused until Aug 8 · All rides and goals kept · Weekly digest: Off</div>', '', 'width:450px') +
      '<p style="margin-top:6px">Done. Daily emails are paused until August 8 and the weekly cycling digest is off. All your rides and goals stay right where they are.</p>', 'set_preferences') +
    user('"Export all my Pedal Crew data."') +
    bot(card(top('Data export ready', '') +
      '<div class="mc-row"><span class="k">Includes</span><span class="v">profile.json, goals.json, activities.csv,<br>measurements.csv, plans.json, README.txt</span></div>' +
      '<div class="mc-row"><span class="k">Link</span><span class="v"><span class="mc-btn">Download ZIP (signed-in owner only) →</span></span></div>' +
      '<div class="mc-row"><span class="k">Security</span><span class="v">Deleted after first download or 24 hours</span></div>', '', 'width:450px') +
      '<p style="margin-top:6px">Your export is ready above. Only you can download it while signed in, and the file clears after download or 24 hours.</p>', 'export_my_data · read-only') }) +
    '<div class="grid2"><div class="panel"><h3>One-line changes</h3><p>Brief time, email fallback, weekly insight email, digest, involvement level, and training style can all be changed with <code class="inl">set_preferences</code> in a single call.</p></div>' +
    '<div class="panel"><h3>Pause without loss</h3><p>A pause stops messages until the chosen date. Rides, goals, and history stay exactly where they are, and the coach picks up calmly when the pause ends.</p></div></div>'
});

// Scene 15b
page({
  scene: 16, kicker: 'Scene 16 · Deleting Data', title: 'One warning with an export offer, then an explicit yes, then gone', badge: 'Kaushik · Claude', tone: 'pink',
  caption: 'Deletion always shows a warning with an export offer first, and only an explicit yes in the latest message deletes.',
  body: chat({ title: 'Pedal Crew · Data & privacy', messages:
    user('"Delete my Pedal Crew data."') +
    bot(card(top('Delete your Pedal Crew data?', 'Step 1 of 2') +
      '<div class="mc-h" style="font-size:14px">This permanently deletes your Pedal Crew goals, rides and logs, measurements, preferences, and connected-source links. It can\'t be recovered.</div>' +
      '<div class="mc-sub">Want a copy first? I can export it.</div>' +
      '<div class="mc-actions"><span class="mc-btn">Export a ZIP first</span></div>', '', 'width:450px') +
      '<p style="margin-top:6px">This will permanently delete your Pedal Crew goals, logs, and connected-source links. Want to export a ZIP first? If you\'re sure, reply <b>"Yes, delete my Pedal Crew data"</b> and I\'ll remove it.</p>', 'delete_my_data · confirm: false · warning only') +
    user('"Yes, delete my Pedal Crew data."') +
    bot(card(top('Deleted', 'Step 2 of 2') + '<div class="mc-h" style="font-size:14px">Deleted. Your Pedal Crew data is gone, and this connection is closed.</div>', '', 'width:450px') +
      '<p style="margin-top:6px">Your Pedal Crew data is permanently deleted, and this chat connection has been removed.</p>', 'delete_my_data · confirm: true') }) +
  '<div class="variant-note"><b>Decision (confirmed Dec 31, 2026):</b> one account, one delete. Deleting wipes all cloud data for the account; data that lives only on the phone stays unless the rider also picks "erase this phone".</div>'
});

// ============================ APPENDICES ============================
page({
  kicker: 'Appendix A', title: 'Candidate MCP tool catalog (provisional)', badge: '15 tools', tone: 'cyan',
  caption: 'A small, generic, long-lived tool set. New goal types, metrics, or integrations add data, not new tools.',
  body: '<table class="t"><tr><th>Tool</th><th>Type</th><th>View (ui://)</th><th>Purpose</th></tr>' +
  [
    ['get_today_brief','Read-only','today-brief','Short morning message: today\'s ride, yesterday, day-type fuel/sleep cue, summary of yesterday, goal snapshot; marks brief viewed so email fallback stays quiet.'],
    ['get_progress','Read-only','goal-dashboard / activity-logged / goal-conflict','Overview of all active goals, latest activity (including durability), readiness, or goal-conflict check.'],
    ['get_trends','Read-only','metric-trends','Time-series chart for any stored metric (FTP, weight, weekly hours, sleep, HRV, long-ride count) with real gaps.'],
    ['get_plan','Read-only','week-plan','Current, next, or named week\'s training and fueling guide, adapted to involvement level and philosophy.'],
    ['set_profile','Write','onboarding-defaults','Save or update rider segment, weekly availability, gear, and baselines on the first call.'],
    ['add_event','Write','week-plan','Add any ride the rider names (club ride or solo century), from a pasted link or in words: date, start time, distance, climbing, start location. Fits it into the plan with lighter days before and schedules the day-before brief.'],
    ['set_goal','Write','goal-dashboard','Create, update, pause, or archive a goal using the unified schema (measure, target, deadline, priority, why).'],
    ['adjust_plan','Write','week-plan','Reshuffle or scale the week for travel, weather, fatigue, or illness (blocked in co-pilot mode).'],
    ['log_activity','Write','activity-logged','Save a plain-language manual ride or a correction on the first call; counts toward all matching goals.'],
    ['log_measurement','Write','activity-logged','Save weight, sleep, resting HR, HRV, soreness, or a catch-up note on the first call.'],
    ['set_preferences','Write','preferences-saved','Update involvement, training style, brief time, email fallback, insight email, digest, or pause dates.'],
    ['connect_source','Write','sources-status','Start, inspect, or revoke Intervals.icu (v1), and future Garmin Connect, Withings, WHOOP, or Oura.'],
    ['export_activity_file','Read-only','activity-logged','Generate a short-lived signed .FIT link plus next_actions handoff for Strava upload.'],
    ['export_my_data','Read-only','export-ready','Owner-only, 24-hour signed ZIP export (JSON + CSVs + README).'],
    ['delete_my_data','Destructive','delete-warning → deleted','Two-step deletion: confirm: false warns and offers export; confirm: true permanently removes data.'],
  ].map(r => '<tr><td><code>' + r[0] + '</code></td><td>' + r[1] + '</td><td>' + r[2] + '</td><td>' + r[3] + '</td></tr>').join('') + '</table>' +
  '<div class="note-box"><b>Optional later, not in v1:</b> <code class="inl">find_rides</code> (read-only), backed by a paid search service, only if "find rides near me" results from the chat apps\' own web search turn out uneven across apps. Cost per query matters for a free app.</div>' +
  '<div class="note-box">Everything in the appendices is provisional. Final tool names, schemas, and data models are locked only after the brainstorm on this storyboard. Every tool carries clear <code class="inl">readOnlyHint</code> and <code class="inl">destructiveHint</code> annotations.</div>'
});

page({
  kicker: 'Appendix B', title: 'MCP Apps (ui://) visual views', badge: 'Provisional', tone: 'cyan',
  caption: 'Thirteen MCP Apps views, each with a plain-text fallback for hosts that do not render MCP Apps views.',
  body: 
  '<table class="t"><tr><th>View URI</th><th>Shown when</th><th>Key visual elements</th></tr>' +
  [
    ['onboarding-defaults','After the basics during onboarding','Prefilled involvement, training style, and notification toggles for one-reply confirmation'],
    ['ride-cards','Asking "find rides near me"','A few nearby rides ranked by fit with the plan: date, start time, distance, pace, start point, fit note, link to the source page'],
    ['event-brief','Day-before brief for a planned event','Event summary, local forecast and daylight, target pace, personal fueling, dinner the night before'],
    ['week-plan','Viewing or adjusting a training week, or adding an event','7-day grid with session, duration/intensity, day-type fueling label, linked goals'],
    ['today-brief','Morning brief or welcome-back','Personal brief (ride, yesterday, fuel/sleep, goals) '],
    ['activity-logged','After logging or syncing a ride or measurement','Compact receipt: distance/time/power, signed .FIT link when exported, updated goals'],
    ['goal-dashboard','Multi-goal status or event completion','All active goals with progress bars, primary/supporting badges, "x of N" counts'],
    ['metric-trends','Asking about FTP, weight, hours, or sleep','Chart with target line, real empty gaps, human dates, one-sentence summary'],
    ['goal-conflict','Conflicting goals detected','Side-by-side goal tension, 7-day signals, 2–3 rebalance choices'],
    ['sources-status','Linking or checking devices/apps','Connection list with status, OAuth buttons, direction labels (read vs. upload-only)'],
    ['preferences-saved','Changing brief time, digest, or pause','One-line confirmation showing active channels and pause window'],
    ['export-ready','Requesting a data export','Contents summary, owner-only download link, 24-hour expiry notice'],
    ['delete-warning & deleted','Requesting data deletion','List of removed items + export-first option, then final confirmation'],
  ].map(r => '<tr><td><code>ui://pedalcrew/' + r[0] + '</code></td><td>' + r[1] + '</td><td>' + r[2] + '</td></tr>').join('') + '</table>'
});

page({
  kicker: 'Appendix C', title: 'Core data entities (conceptual)', badge: 'Provisional', tone: 'cyan',
  caption: 'Nine conceptual data entities in the app\'s own Supabase project.',
  body:   '<p class="lead" style="font-size:11px">No SQL or schema code yet. Hosted in the dedicated Supabase project <code class="inl">fcunibywhitwynpfxvuu</code> with per-user Row Level Security.</p>' +
  '<table class="t"><tr><th style="width:22%">Entity</th><th>Contents</th></tr>' +
  [
    ['rider_profiles','Segment, weekly days/hours, long-ride days, indoor/outdoor access, gear, involvement level, training style, baseline FTP/weight, saved city (city only), timezone.'],
    ['events','Rides the rider puts on the plan: name, date, start time, distance, climbing, start location, optional source link, matched activity once ridden and credited.'],
    ['goals','Generic multi-goal table: title, category, measure key, baseline, target, unit, deadline, priority (primary/supporting or A/B/C), status, personal why.'],
    ['activities','Unified ride/workout log across 30/15 sessions, Garmin/Intervals.icu syncs, and manual chat logs, with source tag, dedupe key, optional power/HR/kJ, and outbound share links.'],
    ['measurements','Weight, sleep duration, resting HR, HRV, RPE/soreness, catch-up notes, with local calendar date and source tag.'],
    ['training_plans','Current and historical weekly guides: sessions, day-type fueling labels, taper/phase metadata, locked flag for co-pilot mode.'],
    ['connected_sources','Per-user OAuth tokens, provider, granted scopes (read vs. upload-only), last-sync timestamp.'],
    ['preferences','Brief time, email fallback, insight email cadence, digest opt-in and topic filters, pause window, quiet hours.'],
    ['insight_deliveries','Audit of briefs viewed, fallback emails, weekly chart emails, and security notices, to prevent duplicates.'],
  ].map(r => '<tr><td><code>' + r[0] + '</code></td><td>' + r[1] + '</td></tr>').join('') + '</table>'
});

page({
  kicker: 'Appendix D', title: 'Decisions (confirmed Dec 31, 2026)', badge: 'Confirmed · Dec 31, 2026', badgeText: 1, tone: 'mint',
  caption: 'All product decisions are confirmed as of December 31, 2026. The only remaining open item is buying heypedalcrew.com ($11.81/yr at Porkbun).',
  body: '<div class="variant-note"><b>Status: decisions, confirmed Dec 31, 2026.</b> Product name is Pedal Crew (domain heypedalcrew.com). Only remaining open item: buying heypedalcrew.com.</div>' +
  '<table class="t"><tr><th style="width:4%">#</th><th style="width:36%">Question</th><th>Decision</th></tr>' +
  [
    ['1','<b>Product name & domain.</b> What do we call the wider coaching product, and which domain hosts the MCP endpoint and sends email?','<b>Pedal Crew</b>, chosen Dec 31, 2026 (renamed after finding a US trademark for the earlier name, reg. 6630209). Web trademark search found no Pedal Crew marks or apps. Domain: <b>heypedalcrew.com</b> ($11.81/yr at Porkbun, not bought yet).'],
    ['2','<b>First chat app to build & test in.</b>','<b>Claude first</b>, then <b>Grok Bot</b>, then <b>ChatGPT</b>.'],
    ['3','<b>First automatic ride integration.</b> Garmin Connect or Intervals.icu?','<b>Intervals.icu first</b>, and <b>apply to the Garmin partner program in parallel</b> so Garmin can follow without waiting.'],
    ['4','<b>Strava & outside actions.</b>','<b>No Strava API integration.</b> Outside-site actions (Strava .FIT upload, club registration) use the Action Handoff (signed links + next_actions) to a hosted assistant with a cloud computer and vault, or direct links.'],
    ['5','<b>Cycling-world digest.</b> Daily or weekly?','Start <b>weekly</b>, folded into the <b>Sunday insight email</b>, rather than a daily morning digest.'],
    ['6','<b>Relationship to the 30/15 Coach mobile app & deletion.</b>','<b>One account, one delete:</b> deleting wipes all cloud data for the account. Data that lives only on the phone stays unless the rider also picks <b>"erase this phone"</b>.'],
    ['7','<b>Charts in weekly emails.</b> Embedded images or a web view?','<b>Both:</b> server-rendered chart images in the email, plus a link to a signed-in web view.'],
    ['8','<b>Apple Health bridge.</b> Should the 30/15 iOS app forward Apple Health data for riders without Garmin or Withings?','Out of v1 by default while mobile app work is paused.'],
  ].map(r => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td><td>' + r[2] + '</td></tr>').join('') + '</table>' +
  '<div class="note-box"><div class="nb-h"><span>NEXT</span></div>Implementation plan is in docs/plan/README.md. Only remaining open item: buying heypedalcrew.com ($11.81/yr at Porkbun).</div>'
});

// ============================ RENDER HTML ============================
const TOTAL = pages.length;
function renderPage(p, i) {
  const num = i + 1;
  if (p.kind === 'cover') {
    return '<section class="page" id="p-' + String(num).padStart(2, '0') + '-cover">' +
      '<div class="cover-top"><div class="cover-brand">' + mark(34) + wm(22) + '</div><span class="badge cyan">Product Storyboard · v1</span></div>' +
      '<div class="cover">' +
      '<div><div class="cover-kicker">Pedal Crew · Claude, Grok Bot & ChatGPT · Complete rider journey</div>' +
      '<h1 style="margin-top:10px">A cycling coach in your chat, from first connect to event day.</h1></div>' +
      '<p class="cover-lead">A walkthrough of what a rider sees, says, and gets back when using <b>Pedal Crew</b> inside a chat app: connecting in one tap, a short questionnaire, choosing a plan style, setting several goals, logging rides by voice or sync, morning briefs, trend charts, insight emails, race week, and deleting data.</p>' +
      '<div class="stat-row">' +
      '<div class="stat"><div class="n">16 Scenes</div><div class="t">Connect to deletion</div><div class="d">Onboarding, goals, logs, sync, briefs, insights, emails, racers, STP, and data control.</div></div>' +
      '<div class="stat"><div class="n">3 Riders</div><div class="t">One coach, many paces</div><div class="d">Kaushik (STP, long-distance), Maya (Cat 3 racer), Devon (Cat 1 with a human coach).</div></div>' +
      '<div class="stat"><div class="n">15 Tools</div><div class="t">Provisional MCP catalog</div><div class="d">Small and generic: new goals, metrics, or devices add data, not tools.</div></div>' +
      '</div>' +
      '<div class="note-box"><div class="nb-h"><span>ABOUT THIS STORYBOARD</span><span>DEC 31, 2026</span></div>Product name <b>Pedal Crew</b>, chosen December 31, 2026 (domain <code>heypedalcrew.com</code>; web trademark search found no marks or apps). It assumes the MCP server is built and follows the look of the RightAge (BioAge) storyboards. All rider numbers are illustrations. All product decisions at the end are confirmed; the only open item is buying <code>heypedalcrew.com</code>.</div>' +
      '</div>' +
      '<footer class="pfoot"><span>' + wm(11.5) + ' · Chat Experience Storyboard</span><span class="ex-pill">Illustrative rider data · Training guidance, not medical advice</span><span>Page ' + num + ' of ' + TOTAL + '</span></footer>' +
      '</section>';
  }
  const id = 'p-' + String(num).padStart(2, '0') + (p.scene ? '-scene-' + String(p.scene).padStart(2, '0') : '-front');
  const tag = p.scene ? 'SCENE ' + p.scene : p.kicker.toUpperCase();
  return '<section class="page" id="' + id + '">' +
    '<header class="phead"><div><div class="kicker">' + p.kicker + '</div><h2>' + p.title + '</h2></div>' +
    '<div class="badges"><span class="badge ' + (p.tone || 'cyan') + '">' + p.badge + '</span></div></header>' +
    '<div class="pbody">' + p.body + '<div class="caption"><span class="tag">' + tag + '</span><span>' + p.caption + '</span></div></div>' +
    '<footer class="pfoot"><span>' + wm(11.5) + ' · Chat Experience Storyboard</span><span class="ex-pill">Illustrative rider data · Training guidance, not medical advice</span><span>Page ' + num + ' of ' + TOTAL + '</span></footer>' +
    '</section>';
}

const html = '<!doctype html><html><head><meta charset="utf-8"><title>Pedal Crew · Product Storyboard</title><style>' + base + '\n' + extra + '</style></head><body>' +
  pages.map(renderPage).join('\n') + '</body></html>';
fs.writeFileSync(path.join(DIR, 'PedalCrew-storyboard.html'), html);
console.log('Wrote HTML with', TOTAL, 'pages');
