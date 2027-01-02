# Pedal Crew — Chat Cards & Onboarding UX Spec (MCP Apps)

> Source of truth for Pedal Crew's interactive chat cards (`ui://pedalcrew/*`) and onboarding flow inside hosted chat apps (Grok Bot, Claude, ChatGPT, Le Chat, Perplexity).

---

## 1. Design Principles

1. **Hosted chat apps only (Push + Pull):** Pedal Crew serves riders inside hosted chat apps that have their own computer and can run scheduled/recurring tasks (Grok Bot routines, ChatGPT Tasks, Claude scheduled tasks). Both push (daily morning routines + Pedal Crew daily emails) and pull (on-demand chat coaching) are first-class.
2. **Card speaks for itself (zero duplication):** Every tool that renders an interactive MCP App card returns one short next-step line in `content[0].text` and minimal action-only `structuredContent`; read tools instead return the card-or-plain-text directive plus a compact summary, with key facts in `structuredContent`, so scheduled runs with no card can still relay them. Full card render payloads travel in `_meta['pedalcrew/view']` (hidden from the model per SEP-1865) and plain-text fallback lives in `_meta.fallback_text`.
3. **Personalized from sign-in:** The Welcome card greets the rider by first name from their Google or Apple auth identity (falling back to email local part, or generic "Welcome to Pedal Crew" if unavailable).
4. **One effortless setup card, zero bloat:** Onboarding is **Welcome → 1 Quick Setup card → All set** (no Set 2). Every question is optional, defaults count as answered (so one tap on "Looks right" finishes setup), unanswered optional questions without defaults (age range, sex) never block submission, and tapping all visible questions auto-advances after a cancellable 600 ms beat. Riding level, units, and training philosophy are never asked during onboarding — level is inferred from the goal and logged rides, units are inferred from host locale or timezone (US → miles, otherwise km; changeable anytime by asking), and philosophy defaults silently.
5. **Zero passwords, zero API keys, no `/settings` page:** Pedal Crew never holds passwords or asks riders to copy/paste API keys into a web page. `/settings` redirects to `/`. Email timing, pause, export, and delete live as chat tools/cards. Ride imports run through the rider's own hosted chat assistant using their own logins (bulk-imported via `log_activity` with automatic deduplication).
6. **Lazy-ask for city, ride type & weight:**
   - **City** is never asked at onboarding. It is resolved/asked the first time the rider asks for local group rides or ride options, then saved.
   - **Ride type** (`road` | `gravel` | `mtb` | `mixed`) is never asked at onboarding. It is inferred from activity history and club memberships, and asked with a one-tap picker only when unknown (no rides yet). See `docs/ux/ride-options.md`.
   - **Weight** is never asked at onboarding. Tools that genuinely need weight (W/kg calculations, exact fueling gram targets) ask for it at that moment via a compact card prompt, then save it to `rider_profiles.weight_kg`.

---

## 2. New-Rider Onboarding Flow

### Step 0 — Personalized Welcome (`ui://pedalcrew/welcome`)
- Triggered by `get_onboarding({ step: "auto" })` (or `get_today_brief` for a brand-new rider with no profile/goals/rides).
- Heading: **"Welcome to Pedal Crew, {FirstName}"** (from Google/Apple `user_metadata` or email fallback).
- Four capability tiles: Reach your goals · Plain-English answers · Find local group rides · Your stats, your accounts (zero passwords/keys).
- Actions: **Get started (30 sec)** (calls `get_onboarding({ step: "questions" })` in-place via `tools/call`, falling back to `ui/message`) | **Skip setup for now** (calls `get_onboarding({ step: "done" })`).

### Step 1 — Quick Setup (`ui://pedalcrew/onboarding-questions`, 1 card, about 20 seconds)
Short, plain-English questions. The goal is bike-neutral (works for road, gravel and mountain riders) and has **no default**:
1. **What do you want from riding?** (**no default selected**; chips):
   - *Ride farther* — a big day: a first 50 or 100 miles, an all-day gravel loop. Shows a follow-up **How far?** with chips in the rider's units: *30 miles / 50 miles / 100 miles / An all-day adventure* (metric: *50 km / 80 km / 160 km / An all-day adventure*). How far? is hidden for every other goal and must be answered before auto-advance when shown.
   - *Get faster* — speed, power, climbing.
   - *Train for an event* — race, gran fondo, gravel event, MTB race, charity ride. Shows the optional event name & date text box; if the text names a date (e.g. *STP 2027, Jul 10*), the target date question is skipped and the date is saved as the goal deadline.
   - *Get fitter & healthier* — fitness, weight, energy.
   - *Ride more & enjoy it* — consistency and fun; picking it skips the target date question.
   - Each tap shows one short warm line under the chips: *Ride farther* → “Love it — let’s build up to your big day.” · *Get faster* → “Love it — let’s build your engine.” · *Train for an event* → “Great — let’s get you to the start line ready.” · *Get fitter & healthier* → “Nice — steady riding adds up fast.” · *Ride more & enjoy it* → “Perfect — more good rides, no pressure.”
2. **When is your target date?** (Default: *In ~12 weeks*; options: *In ~12 weeks* / *This summer* / *No fixed date*). Hidden when the event date is known or the goal is *Ride more & enjoy it*.
3. **How much can you ride each week?** Combined days + hours chips:
   - *3 days · 4 h* (`days_per_week: "3 days"`, `weekly_hours_target: 4`)
   - *3–4 days · 5 h* [default] (`days_per_week: "3–4 days"`, `weekly_hours_target: 5`)
   - *4–5 days · 7 h* (`days_per_week: "4–5 days"`, `weekly_hours_target: 7`)
   - *5+ days · 10 h* (`days_per_week: "5+ days"`, `weekly_hours_target: 10`)
   - *Weekends only · 4 h* (`days_per_week: "Weekends only"`, `weekly_hours_target: 4`, `involvement: "weekends_only"`)
4. **Age range** (Optional, **no default selected**; options: *Under 30* / *30–39* / *40–49* / *50–59* / *60+*).
   - *Why we ask:* "Sets heart-rate zones, recovery time, and how fast I build your training."
5. **Sex** (Optional, **no default selected**; options: *Female* / *Male* / *Prefer not to say*).
   - *Why we ask:* "Tunes fueling, iron and recovery guidance and comparison norms."

**Goal mapping (coach-core `goals.ts`):** the saved goal title is the chip label (plus the How far? answer, e.g. *Ride farther · 50 miles*), and `goals.measure` stores the coach goal kind:

| Onboarding goal | `goals.measure` | Plan effect |
|---|---|---|
| Ride farther | `distance` (+ `measure_params.target_distance`, `distance_unit`, or `adventure`) | Weekend long ride becomes “Long Ride — Build Toward {distance}” |
| Get faster | `performance` | Long ride adds optional short climbs/pickups |
| Train for an event | `event` | Event-oriented default week; event taper when the event is on the calendar |
| Get fitter & healthier | `fitness` | Hard days become comfortably hard tempo |
| Ride more & enjoy it | `consistency` | No hard days; steady, low-pressure riding |

Legacy stored titles stay valid: *Ride my first 60-mile ride* / *Finish a 100-mile century* → `distance` (60 / 100 mi), *Raise my FTP / get faster* → `performance`, *Train for a specific event* → `event`; any other saved free-text title is treated as an event goal. When `rider_profiles.ride_type` is `gravel` or `mtb`, long rides are named “Gravel …” / “Trail …” and MTB hard days become trail efforts. Editing setup updates the existing main goal instead of adding a duplicate, and regenerates the current week (unless locked by a human coach).

### In-Card Selection & Auto-Advance Behavior
- **Defaults count as answered; skipped age/sex never block:** Target date and weekly time start with sensible defaults; the goal has no default and must be tapped (or the rider taps **"Looks right — finish setup"**, which saves no goal). Age range and sex are optional and never block **"Looks right — finish setup"**.
- **Auto-advance when all visible questions are tapped:** Tapping chips records choices without sending premature messages. Once every visible choice question in the card has a value — including the goal, and *How far?* when *Ride farther* is picked (and age/sex, as before) — and optional free-text is not focused, the card shows a visible **600 ms** `Finishing setup…` beat (cancellable by tapping another chip) and submits `set_profile({ onboarding_step: "complete", ... })` automatically.
- **Inferred units & level:** The card reads `hostContext.locale` from `ui/initialize` (falling back to rider timezone on the server: US → miles, otherwise km) so units never require a setup question. Riding level defaults sensibly and adapts from goal + logged rides.
- **Direct `tools/call` first, `ui/message` fallback:** On hosts supporting SEP-1865 view-initiated `tools/call`, the card calls `set_profile` directly and renders **All set** in place. Otherwise it sends one unambiguous `ui/message` (`Pedal Crew setup: save my setup answers (...) and finish setup.`).
- **Backward compatibility:** `get_onboarding` accepts `step: "questions"` and keeps `questions_1` / `questions_2` as aliases so older cached hosts never break.

### Step 2 — You're All Set (Defaults-On, Zero Setup Buttons) (`ui://pedalcrew/onboarding-done`)
- **Everything defaults ON** — no setup buttons asking whether to connect ride accounts or create daily routines. Riders opt out anytime by saying so (*“don’t send me morning emails”*, *“stop morning briefs”*) via `set_preferences`.
- Summary chips (goal, weekly commitment, age range if provided, sex if provided, inferred units) + small **Edit answers** button (`tools/call` → `get_onboarding`).
- **Your first ride this week** tile directly below the chips: the plan's first key day (first non-rest day on or after today this week, else next week's first ride), e.g. *Saturday: Long Ride — Build Toward 50 miles · 100 min* plus its one-line note. The current week is generated with the saved goal and ride type when setup completes. The chat text does not repeat it.
- Compact **What’s on** list:
  - **Ride accounts** — Handled by your chat app
  - **Morning brief** — 7:00 AM daily
  - **Evening ride check + pre-ride brief** — 6:00 PM daily
  - **Weekend preview** — Wed 6:00 PM
  - **Emails** — Morning fallback, pre-ride & weekly
  - Quiet footer line: *“Say ‘stop morning briefs’ or similar anytime to change this.”*
- Single optional secondary button: **This week’s plan** (`tools/call` → `get_plan` rendered inline in the same card).
- **Model-visible host instructions on completion:** tells the host to immediately (without asking) create the 3 `recommended_routines` in its scheduler using their prompts verbatim and run `get_account_setup` (signing in to Strava, Garmin Connect, Ride with GPS in its own browser as needed and calling `report_account_status`, asking the rider only for sign-ins it actually needs). When a rider opts out via `set_preferences`, the host deletes the corresponding scheduled routine. If the host cannot create scheduled tasks, Pedal Crew’s server-side emails (all ON by default in `daily_loop_prefs`) cover the push.

---

## 3. Evidence-Based Age & Sex Guidance (`packages/coach-core`)

Conservative, modest, evidence-based adjustments only — no speculative claims:
- **Estimated Max HR (when no measured `max_hr_bpm` is saved):** Tanaka formula `208 - 0.7 × age_midpoint` (Under 30 → 191 bpm, 30–39 → 184, 40–49 → 177, 50–59 → 170, 60+ → 163) used to compute conservative 5-zone HR ranges; overridden immediately once a rider provides or logs a measured max HR.
- **Masters recovery & ramp cap (50–59, 60+):** Weekly training-load ramp cap tightened to **6%/week** (within 5–8%/wk) vs **10%/week** for younger riders, and `generateWeeklyPlan` enforces extra recovery spacing (never scheduling back-to-back hard/long sessions and adding recovery emphasis between intensity days).
- **Female fueling & iron/recovery guidance:** On hard, long, and race days, `getDayTypeFuelCue` adds a brief, evidence-based reminder to avoid fasted hard sessions, prioritize carbs + 25–35 g post-ride protein within 45 min, and keep iron-rich foods on the radar for endurance recovery.

---

## 4. Automatic Ride Sync, Original-File Ingest & Sensor Silence

- **On by default for everyone — Daily Strava ride check (6 PM local):**
  - `get_sync_status` returns `last_activity_at`, `last_sync_at`, the `check_from_date`..`check_to_date` window, a 1-hour signed `activity_upload_url` (`POST /api/activities/upload?token=...`), Intervals.icu status, and `recommended_routines` (Morning brief at 07:00, Evening ride check + pre-ride brief at 18:00, Weekend preview Wed 18:00 — all `default_on: true`). Passing `mark_checked: true` stamps `last_ride_sync_at` quietly when there are no new rides.
  - Turned on automatically when onboarding finishes; opt-outs go through `set_preferences`. The Evening ride check instructs the host assistant to open `strava.com` (Garmin Connect fallback) in the rider's logged-in browser, skip quietly when there are no new rides, and send a short post-ride note when rides are logged.
- **Main path — Original file download + full stream storage:**
  - The host downloads the original ride file (Strava `strava.com/activities/<id>/export_original` or `...` → "Export Original"; Garmin Connect → "Export File") and POSTs it to `activity_upload_url` (or passes raw/gzipped `file_base64` to `log_activity`).
  - Pedal Crew parses `.fit`, `.gpx`, and `.tcx` files, saves the raw file in private per-user Supabase Storage (`pedalcrew-activity-files/{userId}/{activityId}.{ext}`) and per-second streams (`time_s`, `power_w`, `hr_bpm`, `cadence_rpm`, `speed_mps`, `altitude_m`, `lat`, `lng`) in `public.activity_streams`, and computes NP, IF, TSS, power curve, and HR/power zones automatically.
  - **Fallback (only if file export is unavailable):** read both Strava Overview and Analysis tabs and include avg/max HR, avg power, weighted/normalized power (`np_w`), max power, cadence, calories, elevation gain, and moving time. Power and HR recorded by the rider's devices are real data and must never be left out.
  - **Silent backfill:** re-logging a matching ride (or uploading a file for a previously summary-logged ride) merges missing fields and attaches streams without creating a duplicate.
- **Sensor-silence rule (no nagging):**
  - Not every rider has a power meter or HR strap. When a ride has no HR or power, Pedal Crew estimates effort silently from duration, speed, and elevation. The `activity-logged` card only renders tiles for metrics that exist (never showing "Effort: —" or "Load: None"), and the assistant must only mention metrics that exist — never commenting on missing sensors.
- **Optional upgrade — Intervals.icu one-tap OAuth + instant webhook:**
  - Gated behind `INTERVALS_CLIENT_ID`, `INTERVALS_CLIENT_SECRET`, and `INTERVALS_WEBHOOK_SECRET`. When unset, the one-tap OAuth button is hidden on the cards.
  - When configured, riders connect in one tap at `https://heypedalcrew.com/connect/intervals` (revocable Bearer OAuth token stored encrypted with AES-256-GCM; never a password; one-tap disconnect revokes remotely via `DELETE /api/v1/disconnect-app`).
  - `POST /api/webhooks/intervals` verifies `secret`, ingests `ACTIVITY_UPLOADED` / `ACTIVITY_ANALYZED` events idempotently, updates sync status, and sends an automatic post-ride email via Resend.
---

## 5. MCP Apps Wire Contract (SEP-1865) & Single-Action-Surface Rule

- **Tool definitions (`tools/list`):** Every tool is registered via `server.registerTool` with `_meta.ui: { resourceUri, visibility: ['model', 'app'] }` and legacy `_meta['ui/resourceUri']`.
- **Resources (`resources/list` & `resources/read`):** Every `ui://pedalcrew/*` resource is registered with `mimeType: "text/html;profile=mcp-app"` and `_meta: { ui: { prefersBorder: false, csp: { connectDomains: ['https://heypedalcrew.com'], resourceDomains: [] } } }`.
- **No-repeat data isolation:** Full card render payloads (`_meta['pedalcrew/view']`), `view_slug`, and `fallback_text` travel exclusively in `_meta` (hidden from the model per SEP-1865, forwarded to the iframe via `ui/notifications/tool-result`). For interactive cards, model-visible `structuredContent` contains only minimal status/action fields so the host LLM has nothing to restate. Read tools are the exception (see below).
- **Read tools stay relayable without a card (fix for empty briefs in scheduled runs).** The daily brief, week plan (including after add_event / adjust_plan), progress, trend charts, and local ride results keep a model-readable summary. Their result text reads “If the Pedal Crew card rendered above, don't restate it. If no card is visible (e.g. scheduled task), summarize this for the rider: …” followed by a compact one-line summary (today’s workout and duration, fueling and sleep cue, yesterday, goals; or the week’s days). Their model-visible `structuredContent` also keeps the key facts (`summary`, `today_workout`, `fuel_cue`, `sleep_cue`, `days`, and so on). The full render payload still travels in `_meta['pedalcrew/view']`. Interactive cards (onboarding, logging confirmations, exports, deletion) keep the short no-repeat directive. When the card is displayed, the model still must not restate it; when no card is visible (routines, pushes, hosts without MCP Apps), the assistant relays the summary in plain text.
- The daily brief and week plan never return an empty result: if the week has no saved plan, they generate and save one. A rider who hasn’t finished setup gets a starter brief from default settings, plus a line saying Quick Setup is still open.
- The `recommended_routine.prompt` on the All set card tells the assistant to message the brief in plain text, using the summary in the tool result when no card is shown.
- **Bridge & Card Button Reliability Rule:** `ui/initialize` (`2026-01-26`) -> `ui/notifications/initialized`, `ui/notifications/tool-result`, `ui/notifications/host-context-changed`, `ui/notifications/size-changed`, `tools/call` (12 s timeout when advertised), `ui/message`, `ui/resource-teardown`.
  - **Every button must produce visible results.** Prefer app-initiated `tools/call` with the result rendered inline in the same card (loading state → new view, or a clear inline error banner with a **Retry** button on failure/timeout).
  - Use `ui/message` **only** as a fallback when a host lacks `serverTools` or for host-browser actions that cannot be an MCP tool call (e.g., signing in to Strava, registering on a club site, sending a route to Garmin). Never falsely display `Sent ✓`: always show *“Asked your chat app…”* plus an inline fallback hint such as *“Nothing yet? Say ‘find local rides’.”*

---

## 5. Ride Options Card (`ui://pedalcrew/ride-options`)

Full spec in [`docs/ux/ride-options.md`](./ride-options.md).
- Connects upcoming plan workouts to strictly ride-type-filtered **organized rides**, **club group rides**, and **solo routes**.
- Supports both **3-plan weekend comparison** (*“suggest three plans for this weekend”*) and **per-workout option lists** with one-tap **Pick this plan** / **Pick for plan**, **Register me**, and **Save to Strava / Garmin** actions.
- Paired with the **Wednesday 18:00 Weekend preview** routine (plus a quiet Friday noon nudge only when nothing is picked yet), surfaced on the **All set** card and in `get_sync_status.recommended_routines`.

---

## 6. Pre-Ride Briefing Card (`ui://pedalcrew/ride-brief`)

Full spec in [`docs/ux/pre-ride-brief.md`](./pre-ride-brief.md).
- Triggered by `get_ride_brief({ date? })` (pull: *“How’s my tomorrow’s ride? How do I need to prep?”*) or `update_ride_details`.
- Shows ride details (start time, meeting place), route stats + server-rendered static route map PNG (when route/lat-lon exists), key climbs & refill stops, 3-point Open-Meteo weather strip (start / midpoint / finish with wind & headwind/tailwind), existing ride prescription, kit advice, night-before prep, tailored bike check (only mentioning electronic shifting / power meter charging when the rider has them), morning timeline, warm-up, and on-bike fueling.
- Paired with evening-before push via the folded **Evening ride check** routine (~18:00 local) and a rich HTML email from `/api/cron/daily-loop`, plus a quiet-by-default morning-of weather-change check (~90 min before rollout).

---

## 7. Ride Account Setup Card (`ui://pedalcrew/account-setup`)

Full spec in [`docs/ux/ride-accounts.md`](./ride-accounts.md).
- Triggered automatically by the host right after onboarding finishes (and on demand via `get_account_setup` or whenever an automation step needs an account it lacks).
- Lists Strava, Garmin Connect, Ride with GPS, and the rider’s clubs (e.g. Cascade Bicycle Club) with status pills (`Ready`, `Not set up`, `Needs sign-in again`, `Not used`) and what each automates (ride pulls, routes to Garmin, event sign-ups).
- Pedal Crew stores **only status flags** (`ride_account_statuses`) — never usernames, emails, passwords, or third-party tokens. Re-auth is requested **only on failure** (plus a single quiet line on `today-brief` only when an active automation is blocked in `needs_signin`).
