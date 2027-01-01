# Pedal Crew — Implementation Plan

*Status: v1 Implemented (Phases 0–5 built & verified; awaiting DNS/Resend/AI Gateway credentials for live email & Claude OAuth test) · Last updated: December 31, 2026*  
*Product name: **Pedal Crew** (renamed Dec 31, 2026 from PedalBuddy due to US trademark reg. 6630209 for indoor bike trainers; web search found no Pedal Crew marks or apps)*  
*Companion docs: [Product Storyboard](../storyboard/README.md) · [Brainstorm Notes](../brainstorm/README.md) · [Research Library](../research/README.md)*

This document is the engineering and product implementation plan for **Pedal Crew**, a chat-native cycling coach delivered as a Model Context Protocol (MCP) server. It starts with the big picture and core design rules, walks through architecture, data, ingestion, the MCP tool API, visual views, the proactive email loop (including reply-by-email learned from BioAge), security, testing, and shippable milestones, and closes with detailed schemas, query mappings, and eval fixtures.

---

## 1. Big Picture: Goals, Non-Goals & Confirmed Decisions

### What we are building in v1
Pedal Crew turns the existing **30/15 Coach** foundation into a rider's full cycling coach inside the chat apps they already use (**Claude first**, then **Grok Bot**, then **ChatGPT**). A rider connects Pedal Crew once via OAuth, completes a sub-3-minute onboarding, tracks any combination of cycling and health goals, logs rides automatically or in plain English, asks open-ended questions about their training, and stays on track through calm morning briefs, day-before event briefs, and a Sunday insight email they can reply to directly.

### Core product principles
- **Free for good, no paid accounts for now:** No paywalls, no dark patterns, no streak shaming, and no paid third-party developer subscriptions required to run v1. The only planned cost is the domain (`heypedalcrew.com`, $11.81/yr at Porkbun, not bought yet).
- **The Action Handoff rule (finds, plans, analyzes — never holds third-party logins):** Pedal Crew does the coaching work: finding rides, planning weeks, analyzing training, and preparing files. Actions on outside websites—such as uploading a ride to Strava or registering for / cancelling a Cascade Bicycle Club ride or any local event—are handed off to the rider's **hosted chat assistant when it has its own cloud computer and a credential vault** (e.g., Grok Bot, or hosted agent modes of Claude or ChatGPT that provide their own computer), acting on the rider's own account at their explicit request. The rider's logins stay in that hosted assistant's vault; Pedal Crew never asks for, sees, or stores third-party passwords. In every tool result that leads to an outside action, Pedal Crew returns everything needed—a short-lived signed `.fit` link (`fit_url`), the ride or event URL, and a structured `next_actions` hint. Plain chat apps without a cloud computer simply show the link so the rider can tap and finish themselves.
- **Philosophy-neutral & pace-flexible:** Supports polarized, pyramidal, sweet-spot, time-crunched, and human-coach Co-Pilot modes; supports week-by-week plans, gentle pings, or weekends-only pacing.
- **Generic multi-goal tracking:** A rider can hold several goals at once (event finish, FTP, weight, muscle/strength, long-ride count, weekly hours) with one primary goal to resolve conflicts.
- **Works for every rider, with or without a power meter:** Many riders only have a phone, a basic GPS computer (e.g., Garmin Edge with time, distance, and maybe heart rate), or manual logs. **Never block a feature because power is missing.** Every metric, plan, chart, and analytic query degrades gracefully to whatever channels exist (duration, distance, elevation, speed, heart rate, cadence, perceived effort).
- **Email is core:** Email handles morning brief fallbacks, day-before event briefs, the Sunday insight email with charts and cycling digest, and **reply-by-email logging**. (SMS is a possible future channel, not in v1.)
- **One account, cloud + phone clarity:** Shares the existing 30/15 Supabase project (`fcunibywhitwynpfxvuu`; never touches BioAge's project). Mobile app development is paused for now, so v1 keeps existing 30/15 tables and offline-first phone behavior intact while bridging completed 30/15 workouts into Pedal Crew.

### Confirmed decisions (December 31, 2026)
1. **Name:** **Pedal Crew** (renamed Dec 31, 2026 after finding a registered US trademark for the earlier name; web search found no Pedal Crew marks or apps).
2. **Chat host rollout:** Claude first, then Grok Bot, then ChatGPT.
3. **First automatic ride integration:** Intervals.icu read first, while applying to the Garmin Connect partner program in parallel.
4. **No Strava API integration:** Dropped completely (Strava now requires a paid developer subscription and bars feeding its data to AI). Sharing a 30/15 or manual ride to Strava uses the **Action Handoff**: `export_activity_file` returns a signed `.fit` link plus a `next_actions` hint for a hosted assistant with a cloud computer, or a direct link for the rider.
5. **Email & domain:** Domain `heypedalcrew.com` ($11.81/yr at Porkbun, not bought yet). Until purchased, the server runs on Vercel's free `*.vercel.app` HTTPS address. Email runs on Resend's free plan with strict quota management.
6. **Email reply-in security:** Signed `Reply-To` address **plus** strict sender match (`email.from === profile.email`, with optional verified aliases in `/settings`) as the default.
7. **Cycling-world digest:** Weekly, folded into the Sunday insight email (not in the daily brief).
8. **Account & deletion:** One account; one cloud delete wipes all cloud data; phone-only data stays on the device unless the rider explicitly chooses "erase this phone."
9. **Email charts:** Server-rendered chart images embedded in the Sunday email, paired with a link to a signed-in web view.
10. **Local rides:** Ask city only at onboarding (no street address); general events on the plan with a day-before brief; "find rides near me" handled on request by the chat app's own web search using Pedal Crew's saved city, goals, and plan, with `next_actions` registration handoff.
11. **Apple Health / Health Connect:** Out of v1 by default until mobile app work resumes.

### Explicit v1 non-goals
- No iOS or Android app feature work (paused; existing 30/15 app continues working unchanged).
- No Strava API integration (neither read nor `activity:write` upload).
- No scraping or Pedal Crew-stored logins for local club websites (Cascade, etc.).
- No paid third-party web-search API (`find_rides` tool deferred unless chat-app web search proves uneven).
- No Apple Health / Health Connect bridge and no SMS channel in v1.

---

## 2. Architecture & Repo Layout

### Recommendation: Monorepo inside `thirty-fifteen`
Keep Pedal Crew inside `https://github.com/kaushikpavani/thirty-fifteen` rather than creating a separate repo:

```text
thirty-fifteen/
├── src/                        # Existing 30/15 Expo mobile app (untouched in v1)
├── site/                       # Existing static marketing/legal site
├── supabase/
│   ├── migrations/             # Single source of truth for fcunibywhitwynpfxvuu
│   └── functions/              # Existing delete-account & notify-feedback Edge Functions
├── packages/
│   ├── coach-core/             # Pure TS: derived metrics, PDC, HR/RPE load, query DSL engine, plan rules, FIT builder, copy
│   └── ai/                     # Vercel AI Gateway structured parsers (email reply-in)
├── apps/
│   └── mcp/                    # Next.js 15 App Router deployed to Vercel (Root Directory = apps/mcp)
│       ├── app/
│       │   ├── api/mcp/route.ts              # Streamable HTTP MCP endpoint
│       │   ├── api/cron/daily-loop/route.ts  # Hourly proactive loop endpoint
│       │   ├── api/email/inbound/route.ts    # Resend inbound webhook (reply-by-email)
│       │   ├── api/charts/[token]/route.ts   # Signed server-rendered PNG chart endpoint
│       │   ├── oauth/consent/page.tsx        # OAuth 2.1 consent UI
│       │   ├── insights/page.tsx             # Signed-in web view linked from Sunday email
│       │   └── settings/page.tsx             # Connections, preferences, aliases, export, delete
│       └── lib/
│           ├── mcp/            # mcp-handler registration, OAuth JWT verify, ui:// views
│           ├── ingest/         # Intervals.icu, 30/15 bridge, dedup
│           └── dailyLoop/      # Briefs, day-before event brief, Sunday email, quota guard, Resend inbound
└── docs/
    ├── plan/README.md          # This document
    ├── storyboard/README.md
    ├── brainstorm/README.md
    ├── research/
    └── ux/
```

**Hosting & URLs:** Starts on Vercel's free `*.vercel.app` HTTPS address for Phases 0–3, then binds `heypedalcrew.com` once purchased.

**Why same repo instead of a new repo:**
1. **One database, one migration history:** `supabase/migrations/` already governs `fcunibywhitwynpfxvuu`. Splitting repos splits schema ownership and risks breaking the 30/15 mobile app.
2. **Shared types:** The 30/15 workout summary shape and Pedal Crew's activity bridge live side by side.
3. **Independent deployment:** Vercel builds `apps/mcp` via Root Directory without touching Expo, Metro, or `package.json` at the root.
4. **One documentation home:** Research, brainstorm, storyboard, and plan stay cross-linked in one repo.

### Proven BioAge patterns to reuse
We mirror BioAge's production-tested architecture (exact reference paths from `kaushikpavani/bioage`):

| Layer | BioAge Reference Path | How Pedal Crew Uses It |
| :--- | :--- | :--- |
| Streamable HTTP MCP | `apps/web/app/api/mcp/route.ts`, `apps/web/lib/mcp/handler.ts` | Next.js 15 App Router + `mcp-handler` (`createMcpHandler`, `withMcpAuth`), `runtime = 'nodejs'`, `maxDuration = 30`. |
| OAuth 2.1 & RLS client | `apps/web/lib/mcp/jwt.ts`, `apps/web/lib/mcp/permissions.ts` | Supabase OAuth 2.1 with Dynamic Client Registration; every tool runs through an RLS-scoped Supabase client for `auth.uid()`. |
| Write idempotency | `apps/web/lib/mcp/writeIdempotency.ts` | Optional `client_id` / deterministic source keys prevent duplicate logs on retries. |
| MCP Apps visual cards | `apps/web/lib/mcp/register.ts`, `apps/web/lib/mcp/apps/catalog.ts` | `@modelcontextprotocol/ext-apps` `ui://pedalcrew/*` HTML cards, always paired with full plain-text fallback. |
| Security notice email | `apps/web/app/api/mcp/connection-notice/route.ts` | Emails rider when a new chat client is authorized. |
| Hourly proactive cron | `.github/workflows/daily-loop-cron.yml` | GitHub Actions hourly cron (`7 * * * *`) calling `/api/cron/daily-loop` with `Bearer $CRON_SECRET`. |
| Outbound + inbound email | `apps/web/app/api/email/inbound/route.ts`, `apps/web/lib/dailyLoop/inboundEmail.ts`, `replyToken.ts`, `processInboundReply.ts` | Resend outbound + Svix-verified inbound webhook with signed `Reply-To` tokens, quoted-thread stripping, and zero raw-body storage. |
| Structured AI parsing | `packages/ai/src/gateway/config.ts`, `runner.ts`, `replyParse.ts` | Vercel AI Gateway with Zod structured output, evaluated on free-tier-eligible models first (BioAge's model kept as paid fallback). |

---

## 3. Data Model & Supabase Schema (`fcunibywhitwynpfxvuu`)

### Coexistence with existing 30/15 tables
The existing migrations (`20260926120000_foundation.sql`, `20260928120000_ride_summary.sql`, `20261116120000_delete_account_edge.sql`) already define `public.profiles`, `public.devices`, `public.workout_sessions`, and `public.app_events`. We **do not rename or break** any existing columns or RLS policies. Instead:
- Keep `profiles` intact and add a companion `rider_profiles` table (1:1 with `auth.users`) for Pedal Crew onboarding fields (city, timezone, units, rider segment, philosophy, involvement level, gear, HR max/rest, FTP, LTHR, weekly availability, verified email aliases).
- Bridge `workout_sessions` into `activities` (via Postgres trigger or sync helper) with `source = 'thirty_fifteen'` and `tags = ARRAY['30_15', 'indoor']` so every 30/15 workout is immediately queryable alongside outdoor rides.

### Core Pedal Crew tables (all with `ENABLE` + `FORCE ROW LEVEL SECURITY` scoped to `auth.uid()`)

1. **`rider_profiles`**
   - `user_id uuid pk references auth.users on delete cascade`
   - `city text`, `timezone text not null default 'America/Los_Angeles'`, `unit_system text not null default 'imperial'` (`'imperial' | 'metric'`)
   - `segment text` (`'everyday' | 'event' | 'racer' | 'elite'`), `philosophy text` (`'polarized' | 'pyramidal' | 'sweet_spot' | 'time_crunched' | 'copilot' | 'unstructured'`), `involvement text` (`'full_plan' | 'gentle_pings' | 'weekends_only' | 'copilot'`)
   - `has_power_meter boolean`, `has_hr_monitor boolean`, `has_smart_trainer boolean` (user-declared gear; actual analytics always inspect per-activity channel flags)
   - `ftp_w integer`, `max_hr_bpm integer`, `resting_hr_bpm integer`, `lthr_bpm integer`, `weight_kg numeric(5,2)`
   - `weekly_hours_target numeric(4,1)`, `availability jsonb`, `my_clubs jsonb`, `verified_email_aliases text[] not null default '{}'`

2. **`activities`** (the central analytic table — designed for **graceful degradation**)
   - Identity & provenance: `id uuid pk`, `user_id uuid not null`, `source text not null` (`'manual' | 'email' | 'intervals_icu' | 'thirty_fifteen' | 'garmin' | 'fit_upload'`), `source_record_id text`, `dedup_group_id uuid`
   - Timing & context: `started_at timestamptz not null`, `local_date date not null`, `title text`, `sport text not null default 'cycling'`, `indoor boolean`, `tags text[] not null default '{}'` (e.g., `['30_15']`, `['long_ride']`, `['event']`), `notes text`
   - **Channel availability flags (required for graceful degradation & coverage reporting):**
     - `has_power boolean not null default false`
     - `has_hr boolean not null default false`
     - `has_cadence boolean not null default false`
     - `has_gps boolean not null default false`
     - `has_elevation boolean not null default false`
     - `has_rpe boolean not null default false`
   - Universal base metrics (populated from almost any source, including manual logs and basic GPS):
     - `duration_s integer not null`, `moving_time_s integer`, `distance_m numeric(10,1)`, `elevation_gain_m numeric(8,1)`, `avg_speed_mps numeric(6,3)`, `rpe smallint check (rpe between 1 and 10)`
   - Power metrics (nullable — `NULL` when `has_power = false`):
     - `avg_power_w numeric(6,1)`, `normalized_power_w numeric(6,1)`, `max_power_w integer`, `intensity_factor numeric(4,3)`, `tss numeric(6,1)`, `kilojoules integer`, `ftp_at_time_w integer`, `eftp_w integer`
     - Indexed peak power columns for fast analytic queries without joining curves: `peak_5s_w integer`, `peak_1m_w integer`, `peak_5m_w integer`, `peak_20m_w integer`, `peak_60m_w integer`
   - Heart-rate & cadence metrics (nullable — `NULL` when `has_hr = false` / `has_cadence = false`):
     - `avg_hr_bpm smallint`, `max_hr_bpm smallint`, `hr_tss numeric(6,1)`, `trimp numeric(6,1)`, `avg_cadence_rpm smallint`
   - Cross-channel & fallback load metrics:
     - `efficiency_factor numeric(5,3)` (NP / avg HR, only when both power and HR exist)
     - `aerobic_decoupling_pct numeric(5,2)` (first-half vs second-half EF drift, only when both power and HR exist)
     - `session_rpe_load numeric(6,1)` (`rpe * (duration_s / 60.0)`, when RPE exists)
     - `primary_load numeric(6,1)`, `load_method text not null default 'none'` (`'tss' | 'hrtss' | 'trimp' | 'srpe' | 'none'`)
     - `power_zone_seconds jsonb`, `hr_zone_seconds jsonb` (7 power zones / 5 HR zones)
   - Indexes: `(user_id, local_date desc)`, `(user_id, started_at desc)`, `(user_id, has_power, local_date)`, GIN on `tags`, unique `(user_id, source, source_record_id)` where `source_record_id is not null`.

3. **`activity_power_curve`** (computed once at ingest for activities with 1 Hz power streams)
   - `activity_id uuid references activities on delete cascade`, `user_id uuid not null`, `duration_s integer not null` (canonical grid: `5, 10, 15, 30, 60, 120, 180, 300, 480, 600, 900, 1200, 1800, 2400, 3600, 5400, 7200`), `watts integer not null`
   - Primary key `(activity_id, duration_s)`, index `(user_id, duration_s, watts desc)`.

4. **`activity_laps`** (optional per-interval / lap breakdown)
   - `id uuid pk`, `activity_id uuid`, `user_id uuid`, `lap_index smallint`, `duration_s integer`, `distance_m numeric`, `avg_power_w numeric`, `avg_hr_bpm smallint`, `avg_cadence_rpm smallint`, `lap_type text` (`'warmup' | 'work' | 'recovery' | 'cooldown' | 'lap'`).

5. **`daily_training_load`** (materialized daily rollup, recomputed for affected dates on ingest)
   - `user_id uuid`, `local_date date`, `total_duration_s integer`, `total_distance_m numeric`, `primary_load numeric`, `load_method text`, `ctl numeric(6,1)`, `atl numeric(6,1)`, `tsb numeric(6,1)`
   - Primary key `(user_id, local_date)`.

6. **`measurements`** (body & recovery time series)
   - `id uuid pk`, `user_id uuid`, `type_code text not null` (`'weight_kg' | 'sleep_minutes' | 'resting_hr_bpm' | 'hrv_ms' | 'soreness_1_5' | 'mood_1_5' | 'catchup_note'`), `value numeric`, `unit text`, `text_value text`, `measured_at timestamptz not null`, `local_date date not null`, `source text not null`, `source_record_id text`.

7. **`goals`** (unified multi-goal schema)
   - `id uuid pk`, `user_id uuid`, `title text not null`, `measure text not null` (`'event_finish' | 'ftp_w' | 'weight_kg' | 'rides_over_distance_count' | 'weekly_hours' | 'weekly_distance_m' | 'strength_sessions_per_week' | 'custom'`), `measure_params jsonb`, `baseline numeric`, `target numeric`, `deadline date`, `priority text not null` (`'primary' | 'supporting'`), `why text`, `status text not null default 'active'` (`'active' | 'paused' | 'achieved' | 'archived'`).

8. **`events`** (rides on the plan — club rides, centuries, races)
   - `id uuid pk`, `user_id uuid`, `title text not null`, `event_date date not null`, `start_time_local time`, `distance_m numeric`, `elevation_gain_m numeric`, `start_location text`, `source_url text`, `priority text default 'B'` (`'A' | 'B' | 'C'`), `day_before_brief_sent_at timestamptz`, `status text default 'planned'` (`'planned' | 'completed' | 'cancelled'`).

9. **`training_plans` & `plan_days`**
   - `training_plans`: `id uuid pk`, `user_id uuid`, `week_start date not null`, `philosophy text`, `involvement text`, `target_hours numeric`, `summary text`, `locked_by_human_coach boolean default false`.
   - `plan_days`: `plan_id uuid`, `local_date date`, `workout_title text`, `workout_type text` (`'rest' | 'easy' | 'moderate' | 'hard' | 'long' | 'event' | 'strength'`), `target_duration_min integer`, `fuel_day_type text` (`'easy' | 'moderate' | 'hard' | 'long' | 'race'`), `linked_event_id uuid`, `notes text`.

10. **`external_connections`**, **`daily_loop_prefs`**, **`daily_loop_sends`**, **`mcp_write_idempotency`**
    - `external_connections`: encrypted OAuth tokens (or API key for Intervals.icu), scopes, `last_synced_at`, `status`. (No Strava provider.)
    - `daily_loop_prefs`: `brief_time_local time`, `email_fallback_enabled boolean`, `fallback_delay_min integer default 120`, `weekly_email_enabled boolean default true`, `weekly_digest_enabled boolean default true`, `paused_until date`, `unanswered_nudges smallint default 0`, `last_brief_viewed_at timestamptz`.
    - `daily_loop_sends`: idempotency + UTC-day/month quota counter for every outbound and inbound email (`direction: 'outbound' | 'inbound'`, `kind`, `utc_date`, `utc_month`).
    - `mcp_write_idempotency`: `(user_id, tool_name, client_id)` unique table returning cached result on retry.

---

## 4. Ingestion, Action Handoff & Graceful Degradation

### V1 ingestion sources
1. **Natural-language manual logging (Chat + Email reply-in):**
   - Rider says *"rode 42 miles today in 2h30m, felt strong, 172 lb"*.
   - Works with zero sensors: populates `duration_s`, `distance_m`, `rpe`, `has_rpe = true`, `session_rpe_load`, `load_method = 'srpe'` (or `'none'` if no RPE), and inserts a `weight_kg` measurement.
2. **Intervals.icu (first automatic read source):**
   - Pulls activities, power/HR/cadence/altitude streams (or Intervals.icu's precomputed power curve + interval laps), and wellness records (weight, sleep, HRV, resting HR).
   - Runs `packages/coach-core` derived-metric calculator on ingest so `activities` and `activity_power_curve` are always populated consistently, whether the rider has a full power meter or just a Garmin Edge with GPS + HR.
   - Polled on-demand when the rider opens chat (if `last_synced_at > 15 min`) and once before the morning brief / Sunday email.
3. **30/15 Coach mobile app bridge:**
   - Existing `workout_sessions` rows (which include `ftp_watts`, `hard_watts`, `easy_watts`, and `summary` JSONB with power/HR/sparkline) sync automatically into `activities` with `source = 'thirty_fifteen'` and `tags = ['30_15', 'indoor']`.
   - If the phone ride had sensor samples, `has_power` / `has_hr` are set from `summary`; if completed without sensors, it still logs duration, planned targets, and completion percentage.
4. **Garmin Connect (parallel partner application):**
   - Apply for the Garmin Health / Connect Developer Program at project start. Because all ingestion normalizes into one `ActivityIngestRecord` interface in `apps/mcp/lib/ingest/normalize.ts`, Garmin webhooks (and later Withings, WHOOP, Oura) drop in without changing the schema or MCP tools.

### Action Handoff (replacing paid APIs & site scrapers)
Instead of paying for Strava's developer subscription or building fragile club-site scrapers, Pedal Crew cleanly hands off outside-site actions via a standard `next_actions` array in tool responses:

- **Sharing a ride to Strava (`export_activity_file`):** Generates a valid binary `.fit` file from any `thirty_fifteen` or manual activity (timestamps, power, HR, cadence where available), saves it to a private Supabase Storage bucket, and returns a short-lived signed download URL (`fit_url`, valid 1 hour) plus:
  ```json
  "next_actions": [
    {
      "type": "upload_to_strava",
      "fit_url": "https://.../signed/30-15-2026-01-12.fit",
      "target_url": "https://www.strava.com/upload/select",
      "title": "30/15 Coach: 3x13 Rønnestad",
      "description": "42m · 218 W hard avg"
    }
  ]
  ```
- **Registering for or cancelling a club/event ride (`add_event` & local ride discovery):** Returns the event's `source_url` plus:
  ```json
  "next_actions": [
    { "type": "register_for_event", "url": "https://cascade.org/rides/...", "event_title": "Saturday Eastside 52", "event_date": "2026-05-09" }
  ]
  ```
- **How chat hosts use `next_actions`:**
  - A **hosted chat assistant with its own cloud computer and a credential vault** (e.g., Grok Bot, or hosted agent modes of Claude or ChatGPT that provide their own computer) can offer to complete the upload or registration using the rider's vault credentials after the rider confirms. Pedal Crew never sees those logins.
  - A **plain chat assistant without a cloud computer** simply shows the signed `.fit` link or event page link so the rider can tap and finish in seconds.

### Deduplication
When an automatic sync imports a ride whose `started_at` is within **±5 minutes** and `duration_s` is within **±5%** of an existing activity for the same rider (e.g., a 30/15 session also recorded on a Garmin and synced via Intervals.icu), we link them under the same `dedup_group_id` and merge missing channels into the primary record rather than double-counting mileage or load.

### Graceful degradation ladder (no-power-meter design)
Every calculation in `packages/coach-core` follows a strict fallback hierarchy and records which method was used:

| Coaching Need | Tier 1: Power + HR | Tier 2: Power only | Tier 3: HR + GPS (e.g., Garmin Edge) | Tier 4: GPS / Time / RPE / Manual |
| :--- | :--- | :--- | :--- | :--- |
| **Training load** | Power `tss` (`load_method = 'tss'`) | Power `tss` | `hr_tss` (if LTHR known) or Banister `trimp` (`hrtss` / `trimp`) | `session_rpe_load` = RPE × min (`srpe`), else duration/distance only (`none`) |
| **Fitness / Fatigue** | CTL / ATL / TSB from TSS | CTL / ATL / TSB from TSS | CTL / ATL / TSB from hrTSS/TRIMP (clearly labeled HR-based) | Rolling 7-day vs 28-day hours/distance ratio |
| **Intensity & zones** | 7 power zones + 5 HR zones + EF/decoupling | 7 power zones | 5 HR zones (% LTHR or % Max HR) | RPE 1–10 + speed/elevation context |
| **FTP / peak power** | eFTP + full power-duration curve | eFTP + full PDC | **Not fabricated.** Return `no_data` (`no_power_data`) + offer HR/speed/duration fallback | **Not fabricated.** Return `no_data` (`no_power_data`) + offer duration/distance/RPE fallback |
| **Goals** | Any goal (FTP, event, volume, weight) | Any goal | Distance, duration, event, long-ride count, weight, HR efficiency | Distance, duration, event, long-ride count, weight, consistency |

---

## 5. The MCP Tool API (Centerpiece)

### Design principles
- **Small, long-lived surface (15 tools total):** Reconciled 1-to-1 with the storyboard's 15 provisional tools. New metrics, goal types, or devices add *data*, not new tools.
- **Typed, annotated, safe:** Every tool uses strict Zod schemas, MCP annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`), user-local timezone handling, and unit conversion to the rider's preferred `unit_system`.
- **Dual output + Action Handoff:** Every tool returns structured JSON (`structuredContent`) + concise plain-text summary + an optional `ui://pedalcrew/*` MCP Apps view, plus `next_actions` whenever an outside-site action applies.

### Reconciliation with the Storyboard's 15 Provisional Tools

| Storyboard Tool | Final v1 Tool | Change |
| :--- | :--- | :--- |
| `get_trends` | **`query_data`** | **Upgraded:** replaces single-metric trend fetch with a generic, safe analytic query engine (filters, time buckets, aggregations, period comparison, coverage reporting, `no_data` fallbacks). Still attaches `ui://pedalcrew/metric-trends` for time-series queries. |
| `share_activity` | **`export_activity_file`** | **Reworked (now read-only):** drops Strava API upload; generates a signed, short-lived `.fit` download link plus `next_actions: [{ type: "upload_to_strava", fit_url, ... }]`. |
| `connect_source` | `connect_source` | **Simplified:** Strava removed; covers Intervals.icu (v1) and future Garmin / Withings / WHOOP / Oura. |
| `add_event` | `add_event` | **Enhanced:** returns `next_actions` registration/cancellation handoff (`{ type: "register_for_event", url }`) alongside the updated week plan. |
| `get_today_brief`, `get_progress`, `get_plan`, `set_profile`, `set_goal`, `adjust_plan`, `log_activity`, `log_measurement`, `set_preferences`, `export_my_data`, `delete_my_data` | Kept (same names) | Schemas tightened for idempotency (`client_id`), multi-channel coverage, and graceful no-power support. |

### Why a structured `query_data` DSL instead of raw SQL
We considered exposing a read-only SQL tool protected by Postgres RLS and rejected it in favor of a **typed JSON query DSL** compiled to parameterized SQL in `packages/coach-core`:

1. **Security & operational safety:** Even with RLS, LLM-generated SQL risks expensive Cartesian joins, full-table scans, statement timeouts, or brittle schema coupling. A typed DSL bounds every query to indexed columns, safe time windows, and a hard row/bucket cap.
2. **Built-in cycling & timezone semantics:** The DSL handles ISO week boundaries in the rider's local timezone, imperial/metric conversion, empty-week zero-filling (critical for *"What's my average weekly ride length over the last 5 weeks?"*), and consistency statistics automatically.
3. **First-class data coverage & `no_data` handling:** Raw SQL returning `NULL` or `0 rows` leaves the LLM guessing whether the rider didn't ride or simply has no power meter. `query_data` always returns a structured `coverage` object and explicit `no_data_reason` + `available_fallbacks`.
4. **Deterministic evals:** Enum-validated entities, metrics, and aggregations prevent hallucinated column names and make regression testing reliable.

### How `query_data` works
`query_data` accepts a single typed object:
- **`entity`**: `'activities' | 'activity_laps' | 'power_curve' | 'measurements' | 'goals' | 'events' | 'daily_load'`
- **`metrics`**: one or more metric specs `{ field, agg }` where `agg` is `'count' | 'count_distinct_days' | 'sum' | 'avg' | 'min' | 'max' | 'p50' | 'p90' | 'latest' | 'first'`.
- **`filters`**:
  - `date_range`: `{ from, to }` (ISO dates in rider's local timezone) or `{ preset: 'last_7d' | 'last_30d' | 'last_5w' | 'last_12w' | 'this_year' | 'last_year' | 'all_time' }`
  - `where`: array of `{ field, op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'contains_tag', value }`
- **`group_by`**: `'none' | 'day' | 'week' | 'month' | 'year' | 'source' | 'tag' | 'duration_s'`
- **`fill_empty_buckets`**: boolean (default `true` when `group_by` is `week` or `month` so inactive weeks count as `0` in weekly averages).
- **`compare_to`**: optional second date range (e.g., `{ preset: 'last_year' }`) for YoY or block-over-block comparisons.
- **`sort`**, **`limit`** (max 100), **`cursor`** (for listing individual records).

### Coverage, consistency & `no_data` response contract
Every `query_data` response returns:
```json
{
  "status": "ok | partial_data | no_data",
  "no_data_reason": null,
  "coverage": {
    "matched_records": 12,
    "records_with_metric": 3,
    "missing_metric": 9,
    "coverage_pct": 25,
    "available_channels": { "power": 3, "hr": 11, "cadence": 6, "gps": 12, "rpe": 8 }
  },
  "available_fallbacks": ["duration_s", "distance_m", "avg_hr_bpm", "rpe"],
  "coach_hint": "Only 3 of 12 rides in this range have power data. Mention that coverage clearly.",
  "summary": { "value": 214, "unit": "W" },
  "bucket_stats": {
    "bucket_count": 5,
    "non_empty_buckets": 5,
    "avg_per_bucket": 9000,
    "min_bucket": 7200,
    "max_bucket": 10800,
    "stddev": 1200,
    "cv": 0.13,
    "consistency": "consistent",
    "trend": "flat"
  },
  "series": [ ... ],
  "comparison": null
}
```
- When a rider with **no power meter** asks *"What was my average power in November?"* or *"How many days did I hit 250 W peak?"*, `matched_records > 0` but `records_with_metric === 0`. `query_data` returns `status: "no_data"`, `no_data_reason: "no_power_data"`, lists `available_fallbacks`, and provides a warm `coach_hint` so the assistant explains kindly what's missing and immediately offers what *is* available (HR, speed, duration, distance).
- When a **no-power Garmin Edge rider** asks *"What's my average weekly ride length?"* over 5 weeks, `group_by: "week"` with `fill_empty_buckets: true` computes `bucket_stats` (`avg_per_bucket`, `consistency: "consistent"`, `trend`) so the coach can answer naturally: *"About 2.5 hours a week for the last five weeks, pretty consistent."*

*(See **Appendix A** for the full 15-tool catalog and **Appendix B** for exact `query_data` mappings of 9 example questions.)*

---

## 6. MCP Apps (`ui://`) Visual Views & Server-Rendered Email Charts

### In-chat visual cards (`@modelcontextprotocol/ext-apps`)
We ship the 11 storyboard views under `ui://pedalcrew/*`:
`today-brief`, `onboarding-defaults`, `week-plan`, `goal-dashboard`, `metric-trends`, `activity-logged`, `goal-conflict`, `sources-status`, `preferences-saved`, `export-ready`, and `delete-warning` / `deleted`.
- Built as lightweight, self-contained HTML/SVG bundles served via MCP resources (mirroring BioAge's `apps/web/lib/mcp/apps/`).
- Every tool response also includes clean plain-text / markdown content so hosts that do not render MCP Apps views still deliver the full answer.
- **No-power awareness:** `metric-trends` and `goal-dashboard` render a small coverage pill (e.g., *"Power on 3 of 12 rides"*) when partial, and automatically plot weekly hours, distance, HR load, or weight for riders without power.

### Server-rendered charts for the Sunday email
- Rendered on the Vercel Node.js runtime as crisp 2× PNGs using **SVG → PNG via `@resvg/resvg-js`** (zero headless-browser cold starts, fast and deterministic).
- Each email embeds 1–2 relevant charts (e.g., weekly hours + primary goal trend; weight or FTP only if the rider has data for it) via short-lived HMAC-signed URLs (`/api/charts/<token>.png`, valid 30 days) or CID inline attachments.
- Every chart block includes a button linking to the signed-in web view (`/insights`) for interactive inspection.

---

## 7. The Proactive Loop (Cron, Briefs & Sunday Email)

Reuses BioAge's hourly GitHub Actions cron pattern (`.github/workflows/daily-loop-cron.yml` → `GET /api/cron/daily-loop` authenticated with `Authorization: Bearer $CRON_SECRET`). Each hourly run queries riders whose local clock matches a due window, checks the Resend quota guard, and records every send in `daily_loop_sends` for strict idempotency.

1. **Morning Daily Brief (chat-primary, email fallback)**
   - Scheduled at the rider's `brief_time_local` (default 07:00 local).
   - Contains: today's planned session (or rest), day-type fueling & sleep cue, short summary of yesterday's ride/log, and active goal snapshot.
   - If the rider opens chat and calls `get_today_brief`, `last_brief_viewed_at` is stamped and the email fallback stays quiet.
   - If `email_fallback_enabled` is true, the brief isn't viewed within `fallback_delay_min` (default 120 min), and the daily Resend quota allows fallback sends, sends the plain, reply-ready morning email.
   - Respects `paused_until` and backs off after 3 consecutive unanswered emails (calm check-in, never nagging).
2. **Day-Before Event Brief**
   - Fires 18–24 hours before any planned `event`.
   - Fetches weather/daylight for the rider's saved `city` (Open-Meteo free forecast API — no street address needed), computes personal on-bike carbs (g/hr based on weight & event duration) and night-before meal cue, and reminds them of start time and pacing.
3. **Sunday Weekly Insight Email (with Charts + Cycling Digest)**
   - Sent Sunday evening (e.g., 18:00 local) when `weekly_email_enabled = true`.
   - Sections: (a) week in review (rides, hours, distance, load method used), (b) goal progress & milestones, (c) 1–2 server-rendered PNG trend charts + link to `/insights`, (d) **Weekly Cycling-World Digest** (3–4 short items: news, practical training/nutrition tip, notable video, curated from verified RSS feeds / editorial cache), and (e) a one-line footer inviting the rider to reply directly to log a ride or adjust next week.

---

## 8. Email Out & Reply-In (Domain, Resend Free Tier & BioAge Pattern)

Email is a core channel for Pedal Crew (morning fallbacks, day-before event briefs, Sunday insight emails, and reply-by-email logging). SMS is a possible future channel, out of scope for v1.

### Domain & DNS setup (`heypedalcrew.com`)
- Until `heypedalcrew.com` ($11.81/yr at Porkbun) is purchased, the MCP server runs on Vercel's free `*.vercel.app` HTTPS address.
- Once `heypedalcrew.com` is purchased, configure DNS for Resend (1 sending subdomain + 1 inbound subdomain, well within Resend Free's 3-domain limit):
  - **Sending subdomain (`mail.heypedalcrew.com`):**
    - **SPF** (`TXT`): authorizes Resend's sending infrastructure.
    - **DKIM** (`TXT` / `CNAME`): Resend's domain-verification DKIM key(s).
    - **DMARC** (`TXT` at `_dmarc.mail.heypedalcrew.com` and `_dmarc.heypedalcrew.com`): start with `v=DMARC1; p=none;`, tighten to `p=quarantine` after verifying delivery.
  - **Inbound reply subdomain (`reply.heypedalcrew.com`):**
    - **MX** record pointing to Resend's inbound receiving server (per Resend Receiving setup), routed to Pedal Crew's single webhook endpoint (`POST /api/email/inbound`).

### Resend free-tier quota guard & priority order
Resend's free plan provides **3,000 emails/month**, a **100 emails/day cap (UTC day)**, **3 domains**, and **1 webhook endpoint**—and **both sent and received emails count toward the daily and monthly caps**.

To stay comfortably inside the free tier without ever dropping critical mail:
- **Chat is primary for daily nudges**; email is fallback + Sunday insight email.
- **Quota guard (`apps/mcp/lib/dailyLoop/quota.ts`):** counts all rows in `daily_loop_sends` (`outbound` + `inbound`) for the current UTC day and UTC month before dispatching, with a strict **priority order**:
  1. **Priority 1 — Inbound reply confirmations & OAuth security notices** (reserved headroom of 20/day; never dropped unless hard 100/day cap is reached).
  2. **Priority 2 — Day-before event briefs & Sunday weekly insight emails** (sent up to 80/day UTC).
  3. **Priority 3 — Morning daily brief email fallbacks** (sent only when UTC daily count < 70; otherwise skipped calmly for that day rather than burning quota).
- **Upgrade trigger:** Move to Resend Pro (**$20/mo for 50,000 emails/month**) once active riders approach the 100/day UTC cap (roughly ~30–40 daily-active email riders).

### How BioAge's email reply-in works (verified from `bioage-latest` PRs #251 & #252)
1. **Signed `Reply-To` addressing (`apps/web/lib/dailyLoop/replyToken.ts`):** Outbound Resend emails set `Reply-To: reply+<userHex>.<hmac>@reply.heypedalcrew.com`, where `<hmac>` is an HMAC-SHA256 signature of the user UUID using a server secret.
2. **Webhook intake & Svix verification (`apps/web/app/api/email/inbound/route.ts`, `apps/web/lib/dailyLoop/inboundEmail.ts`):** Resend delivers `email.received` webhooks. The route verifies `svix-id`, `svix-timestamp` (≤300 s old), and `svix-signature` (HMAC-SHA256, `timingSafeEqual`) over the raw body, then fetches the full email body/headers/attachments from Resend's Receiving API.
3. **Loop & noise filtering (`inboundEmail.ts`):** `autoReplySkipReason` silently drops auto-replies (`Auto-Submitted`, `Precedence: bulk|junk|list|auto_reply`, `X-Auto-Response-Suppress`, `X-Autoreply`, mailer-daemon/postmaster, self-domain, OOO subjects) without ever replying. `extractReplyBody` strips quoted thread history so only the user's new text is parsed.
4. **Idempotency & zero raw-body storage (`apps/web/lib/dailyLoop/processInboundReply.ts`):** Checks `app_events` for `(user_id, event = 'email_reply_processed', correlation_id = emailId)`. Raw email text is parsed in memory and discarded immediately; only sanitized metadata (action, counts, model, latency, token counts) is logged.
5. **Safe-intent dispatch & confirmation:** Sends a threaded `Re:` confirmation email **only to `profile.email`** with Resend `idempotencyKey: "email-reply/" + email.id`, and always returns HTTP 200 to Resend on AI errors so Resend never enters retry storms.

### Pedal Crew reply-in: AI Gateway free tier, hardening & intents
- **AI parsing on Vercel AI Gateway free tier:**
  - Uses Vercel AI Gateway (same `packages/ai/src/gateway/` runner pattern as BioAge) on the **free tier**: **$5 credit every 30 days per Vercel team**, restricted to free-tier-eligible models with lower per-model rate limits (`429` on exceed), credit card required on file, and **buying credits ends the free tier**.
  - **Model selection:** Before locking the default model, run our reply-parsing eval suite against candidate free-tier-eligible models (e.g., models listed at $0/token on Vercel AI Gateway) to verify JSON-schema accuracy and latency. Keep BioAge's `moonshotai/kimi-k3.2-flash` ($0.30/1M input, $1.20/1M output, cited from BioAge `packages/ai/src/gateway/config.ts`) as the paid fallback option via `AI_REPLY_MODEL`.
  - **`429` handling:** Retry with exponential backoff (e.g., 1 s → 3 s, max 2 retries). If still rate-limited or unavailable, record sanitized error metadata and reply warmly: *"We couldn't read that right now — please reply again in a minute or log it in chat."*
- **Security defaults (hardened over BioAge):**
  - **Strict sender match + signed `Reply-To`:** Verify both `verifyReplyToRecipients(email.to)` **and** `extractEmailAddress(email.from) === profile.email` (or a user-verified alias in `rider_profiles.verified_email_aliases`). If mismatched, log nothing and send a brief security notice to `profile.email`.
  - **Per-user inbound rate limit:** Cap at 20 parsed replies per user per 24 hours.
- **Allowed reply intents:**
  - `log`: rides and/or measurements in one reply — e.g., *"did 42 miles today, felt strong, 2h30m, 172 lb"* logs the ride + weight and replies with updated goal progress.
  - `catchup`: multi-day travel or off-bike summary.
  - `adjust_plan`: lightweight schedule shift (*"rain tomorrow, move Saturday's long ride to Sunday"*).
  - `status_query`: quick read-only question (*"what's my average weekly ride time this month?"* → runs `query_data` and replies concisely).
  - `pause`: *"pause emails for 2 weeks"* → sets `paused_until`.
  - `unclear`: logs nothing; asks **one** short clarifying question.
- **Strictly forbidden by email:** `delete_my_data`, `export_my_data`, `connect_source`, or changing account email/auth. Any such request replies with a link to do it in chat or signed-in `/settings`.

---

## 9. Auth, Privacy, Deletion & Export

- **Authentication:** Supabase OAuth 2.1 with Dynamic Client Registration (Claude, Grok Bot, ChatGPT) + standard web sign-in (Google / Apple / magic link) for `/insights` and `/settings`. Every MCP tool executes through a user-scoped JWT client so Postgres RLS is enforced at the database layer.
- **Connection security notice:** On every new OAuth client grant, email the rider (reusing BioAge's `connection-notice` pattern) with a one-click link to `/settings` to revoke.
- **Privacy defaults:**
  - City-only location (no street address).
  - Zero third-party passwords ever asked for or stored (enforced by the Action Handoff rule).
  - Raw inbound email bodies are never persisted.
  - External OAuth tokens in `external_connections` are encrypted at rest.
- **One-account deletion (`delete_my_data`):**
  - Step 1 (`confirm: false`): returns a clear summary of what will be deleted + offers `export_my_data` first.
  - Step 2 (`confirm: true`): extends `supabase/functions/delete-account` to cascade-delete all cloud tables + `auth.users`, revoke external tokens where supported, and state clearly that phone-only data stays on the device unless the rider chooses "erase this phone."
- **Data export (`export_my_data`):** Generates an owner-only ZIP (JSON + CSVs for activities, power curves, measurements, goals, events, plans + README) uploaded to private Supabase Storage and returned as a 24-hour signed URL.

---

## 10. Testing, Evals & Quality Bar

### Automated test layers
1. **Unit tests (Vitest, `packages/coach-core`):**
   - Derived metrics: NP, TSS, IF, EF, aerobic decoupling, power-duration curve extraction, Banister TRIMP, hrTSS, session RPE load, and binary `.fit` file generation.
   - Graceful degradation: verify `has_power = false` activities never produce fabricated FTP/TSS and select the right fallback load method.
   - `query_data` compiler: date presets, timezone week boundaries, `fill_empty_buckets`, consistency/trend stats, `coverage`, and `no_data` contract.
2. **Integration & security tests (Vitest, `apps/mcp`):**
   - RLS isolation, write idempotency (`client_id`), Resend quota guard & priority ordering, Svix signature + 300 s replay rejection, signed `Reply-To` + strict sender match, auto-reply loop filter, quoted-thread stripping, `429` backoff + fallback copy, and forbidden-action refusal via email.
3. **Analytic & Reply-Parsing Eval Suites (`packages/coach-core/evals/` & `packages/ai/evals/`):**
   - Analytic suite runs against three deterministic fixture riders (**Fixture A: Power + HR**, **Fixture B: No-power Garmin Edge**, **Fixture C: Manual-only**).
   - Reply-parsing suite benchmarks candidate free-tier Vercel AI Gateway models before locking the default model.
4. **Pre-push gate:** `tsc --noEmit`, `eslint`, and `vitest run` must all pass before pushing to `main`.

---

## 11. Shippable Milestones

| Phase | Scope | Acceptance Criteria |
| :--- | :--- | :--- |
| **Phase 0 — Foundation** | Monorepo setup (`apps/mcp`, `packages/coach-core`, `packages/ai`), Supabase migrations on `fcunibywhitwynpfxvuu`, derived-metric calculators, FIT builder, `query_data` engine + unit tests. | Migrations apply cleanly without breaking existing 30/15 tables; `coach-core` unit tests pass for power, HR-only, and manual fixtures. |
| **Phase 1 — Core MCP Server (Claude)** | Next.js 15 MCP endpoint on `*.vercel.app` (`mcp-handler`, OAuth 2.1, RLS), onboarding (`set_profile`, `set_goal`, `set_preferences`), manual logging (`log_activity`, `log_measurement`), `get_progress`, and `query_data`. | Connect in Claude via OAuth; complete onboarding in <3 min; log a ride in plain English; pass all 9 analytic eval questions (including no-power fixtures). |
| **Phase 2 — Plans, Events, Action Handoff, Views & 30/15 Bridge** | `get_plan`, `adjust_plan`, `add_event` (with `next_actions` registration handoff), `export_activity_file` (signed FIT + `upload_to_strava` handoff), `get_today_brief`, all 11 `ui://pedalcrew/*` views, and `workout_sessions` → `activities` bridge. | 30/15 phone workout appears in Pedal Crew and exports a valid FIT link with `next_actions`; adding a local ride adjusts the week; all 11 cards render in Claude and degrade cleanly to plain text. |
| **Phase 3 — Automatic Sync** | Intervals.icu read sync + deduplication (`connect_source`); submit Garmin Connect partner application in parallel. | Intervals.icu rides & wellness import idempotently with derived power curves and channel flags. |
| **Phase 4 — Proactive Loop & Email Reply-In** | Bind `heypedalcrew.com` DNS (once approved), hourly GitHub Actions cron, Resend free-tier quota guard, morning brief + fallback, day-before event brief (city weather + fueling), Sunday email (Resvg PNG charts + `/insights` + weekly digest), Resend inbound webhook + AI Gateway free-tier reply parser (evaluated on free models first, with `429` backoff). | Quota guard enforces priority order under 100/day UTC; morning fallback suppresses when viewed in chat; replying *"did 42 miles today, 172 lb"* logs ride + weight and sends threaded confirmation; sender mismatch & destructive email requests refused; raw email never stored. |
| **Phase 5 — Hardening & Multi-Host** | `export_my_data` (24h signed ZIP), two-step `delete_my_data`, full eval suite in CI, Grok Bot (including Action Handoff test) and ChatGPT verification. | Export ZIP opens with all user data; two-step delete wipes cloud account while leaving phone-local note clear; all hosts pass smoke tests. |

---

## 12. Risks, Open Questions & Cost Estimate

### Key risks & mitigations
- **Brand & domain hygiene:** A web trademark search found no Pedal Crew marks or apps (we switched away from the prior name because of US reg. 6630209). *Mitigation:* keep brand strings centralized in `packages/coach-core/src/brand.ts` and register `heypedalcrew.com` before public launch.
- **Outside-site UI changes or 2FA breaking assistant automation:** When a hosted chat assistant uses its cloud computer to upload a FIT file to Strava or register on a club website, site redesigns or 2FA prompts can interrupt automation. *Mitigation:* that complexity lives entirely in the host assistant, not Pedal Crew—and every `next_actions` handoff includes the direct link so the rider can always finish manually in one tap.
- **Resend free-tier 100/day UTC cap (sent + received combined):** *Mitigation:* chat-first daily nudges + strict 3-tier quota guard (confirmations first, Sunday email second, morning fallbacks third); clear upgrade trigger to Resend Pro ($20/mo for 50,000) when needed.
- **Vercel AI Gateway free-tier rate limits (`429`) and model quality:** *Mitigation:* benchmark free-tier-eligible models on the reply-parsing eval suite before picking the default; add exponential backoff on `429` and a friendly fallback reply; never buy credits casually since buying credits ends the free tier.
- **Garmin partner approval lead time:** *Mitigation:* launch with Intervals.icu read sync first and apply to Garmin in parallel.
- **MCP Apps host differences & no-power data gaps:** *Mitigation:* plain-text fallbacks on every tool + schema-level `coverage` and `no_data_reason` contract covered by dedicated evals.

### Open question needing Kaushik's decision
- **Domain purchase:** Buy `heypedalcrew.com` ($11.81/yr at Porkbun). *(All other decisions are locked: Pedal Crew name confirmed, Strava API dropped in favor of Action Handoff, Apple Health out of v1 by default, strict sender match + signed `Reply-To` as default.)*

### Cost estimate (verified prices only; no paid accounts for now)
| Service | Role | Cost / Plan |
| :--- | :--- | :--- |
| **Domain (`heypedalcrew.com`)** | Web + Resend sending/inbound | **$11.81/yr at Porkbun** (not bought yet; **only planned cost**). |
| **Vercel** (`*.vercel.app` → custom domain) | MCP server + web views | **Free tier** (Hobby; runs on `*.vercel.app` until domain is bought). |
| **Resend** | Outbound + inbound email | **Free tier:** 3,000 emails/month, 100/day UTC cap (sent + received combined), 3 domains, 1 webhook. Upgrade path if needed later: **Pro at $20/mo for 50,000 emails/month**. |
| **Vercel AI Gateway** | Email reply-in parsing | **Free tier:** $5 credit every 30 days per Vercel team (free-tier-eligible models, card required, buying credits ends free tier). Paid fallback option if ever needed: BioAge's `moonshotai/kimi-k3.2-flash` ($0.30/1M in, $1.20/1M out, cited from BioAge `packages/ai/src/gateway/config.ts`). |
| **Supabase** (`fcunibywhitwynpfxvuu`) | Postgres + Auth + Storage | Existing 30/15 project (free tier). |
| **Intervals.icu API** | Automatic ride & wellness read | Free. |
| **Open-Meteo** | City weather for day-before event brief | Free for non-commercial use. |
| **GitHub Actions** | Hourly cron | Free minutes (~720 short curl runs/mo). |
| **Strava API** | Dropped | **$0** (replaced by free FIT export + Action Handoff). |

---

## 13. Appendices (Detailed Reference)

### Appendix A — Final 15-Tool MCP Catalog

All write tools accept an optional `client_id: string` for idempotency. Annotations: `R` = `readOnlyHint: true`, `W` = `readOnlyHint: false, destructiveHint: false`, `D` = `destructiveHint: true`.

| # | Tool | Mode | View (`ui://pedalcrew/...`) | Concise Input Schema | Returns |
| :- | :--- | :-: | :--- | :--- | :--- |
| 1 | `get_today_brief` | R | `today-brief` | `{ date?: string }` | Today's session, day-type fuel/sleep cue, yesterday summary, goal snapshot; stamps `last_brief_viewed_at`. |
| 2 | `get_progress` | R | `goal-dashboard` / `goal-conflict` | `{ scope?: 'goals' \| 'readiness' \| 'conflicts' \| 'latest_activity', window_days?: number }` | Active goal progress, readiness/load summary (with `load_method`), conflict flags, or latest activity detail. |
| 3 | `query_data` | R | `metric-trends` (when time-bucketed) | `{ entity, metrics: [{ field, agg }], filters?: { date_range?, where? }, group_by?, fill_empty_buckets?, compare_to?, sort?, limit?, cursor? }` | Structured aggregation/series, `bucket_stats` (avg, min, max, consistency, trend), `coverage`, and `no_data` + `available_fallbacks`. |
| 4 | `get_plan` | R | `week-plan` | `{ week?: 'current' \| 'next' \| string }` | 7-day plan adapted to philosophy, involvement, and scheduled events, with daily fueling type. |
| 5 | `set_profile` | W | `onboarding-defaults` | `{ city?, timezone?, unit_system?, segment?, philosophy?, involvement?, ftp_w?, max_hr_bpm?, resting_hr_bpm?, lthr_bpm?, weight_kg?, weekly_hours_target?, availability?, gear?, my_clubs? }` | Saved profile + sensible defaults; idempotent upsert. |
| 6 | `add_event` | W | `week-plan` | `{ action?: 'add' \| 'update' \| 'cancel', event_id?, title, event_date, start_time_local?, distance?, distance_unit?, elevation_gain?, start_location?, source_url?, priority? }` | Saved event, adjusted lead-in days, scheduled day-before brief, plus `next_actions` (`register_for_event` / `cancel_event_registration` with `url`). |
| 7 | `set_goal` | W | `goal-dashboard` | `{ goal_id?, action?: 'upsert' \| 'pause' \| 'archive', title, measure, measure_params?, baseline?, target?, deadline?, priority?, why? }` | Saved goal + updated multi-goal dashboard + conflict check. |
| 8 | `adjust_plan` | W | `week-plan` | `{ week?: string, reason: 'travel' \| 'weather' \| 'fatigue' \| 'illness' \| 'schedule', changes: string, move_day?: { from, to } }` | Updated week plan (blocked with calm explanation if `locked_by_human_coach` in Co-Pilot mode). |
| 9 | `log_activity` | W | `activity-logged` | `{ activity_id?, started_at?, local_date?, title?, sport?, duration_min, distance?, distance_unit?, elevation_gain?, avg_hr_bpm?, avg_power_w?, rpe?, indoor?, tags?, notes?, client_id? }` | Saved activity with computed channel flags, fallback load (`srpe` / `hrtss` / `tss`), and updated goal counts. |
| 10 | `log_measurement` | W | `activity-logged` | `{ type_code, value?, unit?, text_value?, local_date?, client_id? }` | Saved weight, sleep, resting HR, HRV, soreness, or catch-up note. |
| 11 | `set_preferences` | W | `preferences-saved` | `{ involvement?, philosophy?, brief_time_local?, timezone?, email_fallback_enabled?, weekly_email_enabled?, weekly_digest_enabled?, paused_until? }` | Updated preferences; immediate confirmation. |
| 12 | `connect_source` | W | `sources-status` | `{ provider: 'intervals_icu' \| 'garmin' \| 'withings' \| 'whoop' \| 'oura', action: 'status' \| 'start' \| 'revoke' }` | Connection status, OAuth start URL, or revocation confirmation. (No Strava.) |
| 13 | `export_activity_file` | R | `activity-logged` | `{ activity_id, format?: 'fit', title?, description? }` | Generates a binary `.fit` file, returns a short-lived signed `fit_url` + `next_actions: [{ type: "upload_to_strava", fit_url, target_url, title, description }]`. |
| 14 | `export_my_data` | R | `export-ready` | `{ format?: 'zip' }` | Owner-only 24-hour signed ZIP download URL (JSON + CSVs + README). |
| 15 | `delete_my_data` | D | `delete-warning` → `deleted` | `{ confirm: boolean }` | `confirm: false` returns warning + export prompt; `confirm: true` permanently deletes all cloud data and account. |

---

### Appendix B — Example Analytic Questions → `query_data` Mapping

| # | Rider Question | `query_data` Call | Notes & Graceful Degradation |
| :- | :--- | :--- | :--- |
| 1 | *"On how many days did I hit a peak 20-min power / FTP of 250 W?"* | `{ entity: "activities", metrics: [{ field: "local_date", agg: "count_distinct_days" }], filters: { where: [{ field: "peak_20m_w", op: "gte", value: 250 }] } }` | Uses indexed `peak_20m_w` (or `power_curve` for arbitrary duration). If `has_power` is false on all rides, returns `status: "no_data", no_data_reason: "no_power_data"`. |
| 2 | *"What was my average power on rides over 2 hours in November?"* | `{ entity: "activities", metrics: [{ field: "avg_power_w", agg: "avg" }, { field: "id", agg: "count" }], filters: { date_range: { from: "2026-11-01", to: "2026-11-30" }, where: [{ field: "duration_s", op: "gt", value: 7200 }] } }` | Returns `coverage` (e.g., *"3 of 5 rides over 2 hours had power"*); never silently treats missing power as 0 W. |
| 3 | *"Best 20-minute power this year vs last year?"* | `{ entity: "activities", metrics: [{ field: "peak_20m_w", agg: "max" }], filters: { date_range: { preset: "this_year" } }, compare_to: { preset: "last_year" } }` | Returns both periods + delta W and % change + date achieved. |
| 4 | *"Weekly mileage trend since September"* | `{ entity: "activities", metrics: [{ field: "distance_m", agg: "sum" }], filters: { date_range: { from: "2026-09-01", to: "2026-12-31" } }, group_by: "week", fill_empty_buckets: true }` | Works with or without power; attaches `ui://pedalcrew/metric-trends` and `bucket_stats.trend`. |
| 5 | *"How many rides over 50 miles this year?"* | `{ entity: "activities", metrics: [{ field: "id", agg: "count" }], filters: { date_range: { preset: "this_year" }, where: [{ field: "distance_m", op: "gte", value: 80467 }] } }` | Unit conversion happens in `query_data` (50 mi = 80,467 m). |
| 6 | *"Average heart rate on my 30/15 sessions?"* | `{ entity: "activities", metrics: [{ field: "avg_hr_bpm", agg: "avg" }], filters: { where: [{ field: "tags", op: "contains_tag", value: "30_15" }] } }` | Reports HR coverage across 30/15 sessions (e.g., *"8 of 10 sessions had HR"*). |
| 7 | *"When did I last weigh under 170 lb?"* | `{ entity: "measurements", metrics: [{ field: "local_date", agg: "latest" }, { field: "value", agg: "latest" }], filters: { where: [{ field: "type_code", op: "eq", value: "weight_kg" }, { field: "value", op: "lt", value: 77.11 }] }, limit: 1 }` | Converts 170 lb → 77.11 kg; returns exact date and weight in rider's preferred units. |
| 8 | *"What's my average weekly ride length?"* *(No-power Garmin Edge rider, 5 rides in 5 weeks)* | `{ entity: "activities", metrics: [{ field: "duration_s", agg: "sum" }, { field: "id", agg: "count" }], filters: { date_range: { preset: "last_5w" } }, group_by: "week", fill_empty_buckets: true }` | Returns `bucket_stats` (`avg_per_bucket: ~9000 s (2.5 hrs)`, `consistency: "consistent"`) → coach replies *"About 2.5 hours a week for the last five weeks, pretty consistent."* |
| 9 | *"What's my FTP trend?"* *(No-power Garmin Edge rider)* | `{ entity: "activities", metrics: [{ field: "eftp_w", agg: "max" }], filters: { date_range: { preset: "last_12w" } }, group_by: "week" }` | Returns `status: "no_data", no_data_reason: "no_power_data", available_fallbacks: ["duration_s", "distance_m", "avg_hr_bpm", "avg_speed_mps"]`. Coach replies warmly and offers HR/speed/duration trends instead. |

---

### Appendix C — Analytic Eval Suite Fixtures & Expected Answers

| Eval ID | Fixture Rider | Question | Expected `query_data` Outcome |
| :--- | :--- | :--- | :--- |
| `EV-01` | **Fixture A** (Power + HR: 24 rides, 6 with `peak_20m_w >= 250`, 2 on same day) | *"On how many days did I hit 250 W for 20 minutes?"* | `count_distinct_days = 5`, `status = "ok"`, `coverage_pct = 100`. |
| `EV-02` | **Fixture A** (Mixed: 5 Nov rides >2h, 3 with power, 2 outdoor without power) | *"Average power on rides over 2 hours in November?"* | Exact mean over the 3 powered rides, `status = "partial_data"`, `coverage: 3/5 (60%)`. |
| `EV-03` | **Fixture A** (2025 best 20m = 248 W; 2026 best 20m = 266 W) | *"Best 20-minute power this year vs last year?"* | `266 W` vs `248 W` (`+18 W / +7.3%`). |
| `EV-04` | **Fixture A** (10 `30_15` sessions, 8 with HR) | *"Average heart rate on my 30/15 sessions?"* | Exact HR mean over 8 sessions + `coverage: 8/10`. |
| `EV-05` | **Fixture A** (Weight log crossing 170 lb on `2026-10-14`) | *"When did I last weigh under 170 lb?"* | `2026-10-14` (`169.4 lb`). |
| `EV-06` | **Fixture B** (No-power Garmin Edge: 5 weekly rides over last 5 weeks: 2h15m, 2h30m, 2h25m, 2h40m, 2h30m; HR + GPS, `has_power = false`) | *"What's my average weekly ride length?"* | `avg_per_bucket = 9000 s (2.5 hrs/wk)`, `non_empty_buckets = 5/5`, `consistency = "consistent"`. Coach copy matches *"About 2.5 hours a week for the last five weeks, pretty consistent."* |
| `EV-07` | **Fixture B** (No-power Garmin Edge) | *"How many days did I hit 250 W peak?"* | `status = "no_data"`, `no_data_reason = "no_power_data"`, `available_fallbacks` includes `avg_hr_bpm`, `avg_speed_mps`, `duration_s`. Coach does **not** say "0 days" as if the rider failed; explains no power data exists and offers HR/speed view. |
| `EV-08` | **Fixture C** (Manual-only rider: 6 plain-language rides with distance, duration, RPE; no sensors) | *"How is my training load trending this month?"* | Uses `session_rpe_load` (`load_method = "srpe"`) + weekly hours; labels it clearly as effort-based load, never as power TSS. |

---

### Appendix D — Copy Guidelines for Missing Data & Graceful Degradation

1. **Never treat missing power as zero or failure:** Saying *"0 days at 250 W"* to a rider without a power meter is misleading. Always distinguish *"no rides had power data"* from *"powered rides were below 250 W."*
2. **State coverage plainly when partial:** *"Across the 3 of your 5 long rides in November that had power, your average was 198 W."*
3. **Always pair a missing-channel explanation with what *is* available:**
   > *"I don't have any power data from your rides yet. A power meter or smart trainer would unlock FTP and power trends. Meanwhile, here's what I can see from your heart rate, speed, and ride time: you've averaged 2.5 hours a week for the last five weeks, very steady."*
4. **Never invent FTP, NP, or power TSS:** If `has_power = false`, label load explicitly as heart-rate load (hrTSS/TRIMP) or effort load (session RPE), and keep goals anchored to distance, time, events, or weight.

---

## 14. Implementation Status & Plan Deviations (Dec 31, 2026)

All six phases (0–5) have been implemented in this monorepo and verified locally (`tsc --noEmit`, Vitest unit/eval/E2E suites, Next.js 15 production build, and existing 30/15 Expo `tsc`/`eslint`/337 tests):

- **Phase 0 (Foundation):** Applied `supabase/migrations/20261231160000_pedal_crew_foundation.sql` to `fcunibywhitwynpfxvuu` (14 Pedal Crew tables with `ENABLE` + `FORCE ROW LEVEL SECURITY`, `workout_sessions → activities` bridge trigger, extended `delete_user_cloud_data`, private `pedalcrew-exports` bucket). Built `@pedalcrew/coach-core` (derived metrics, PDC, FIT encoder/validator, dedup, weekly plan & conflict engine, `query_data` DSL + SQL compiler, 18/18 tests & evals) and `@pedalcrew/ai` (5/5 tests).
- **Phases 1 & 2 (Core MCP Server, Plans, Events, Action Handoff, Views):** Built `apps/mcp` on Next.js 15 App Router with `/api/mcp`, RFC 9728 `/.well-known/oauth-protected-resource`, all 15 MCP tools, all 11+ `ui://pedalcrew/*` MCP App HTML resources with plain-text fallback, and `next_actions` handoffs for Strava FIT upload and event registration.
- **Phase 3 (Automatic Sync):** Built unified `ActivityIngestRecord` normalizer, AES-256-GCM credential encryption, and Intervals.icu read sync + ±5 min / ±5% deduplication.
- **Phase 4 (Proactive Loop & Email Reply-In):** Built hourly GitHub Actions cron (`.github/workflows/daily-loop-cron.yml`), Resend free-tier 3-tier quota guard (70/80/100 UTC daily + 3,000 monthly), Open-Meteo city forecast for day-before event briefs, HMAC-signed `@resvg/resvg-js` PNG trend charts (`/api/charts/[token]`), Svix-verified `/api/email/inbound` webhook with signed `Reply-To`, strict sender match, auto-reply loop filter, quoted-thread stripping, 20 replies/24h cap, zero raw-body storage, and forbidden-action refusal.
- **Phase 5 (Export, Delete & CI):** Built owner-only 24-hour ZIP exporter (`fflate`, JSON + CSVs + README), two-step `delete_my_data` with phone-local preservation note, end-to-end MCP JSON-RPC test suite, and `.github/workflows/pedal-crew-ci.yml`.

### Recorded Deviations from the Draft Plan (and Why)
1. **Default AI Gateway model updated to `google/gemini-2.5-flash-lite` (with deterministic fallback):** After pulling `kaushikpavani/bioage`, we saw BioAge already migrated its free-tier default from `moonshotai/kimi-k3.2-flash` to `google/gemini-2.5-flash-lite`. We adopted `google/gemini-2.5-flash-lite` as the default, kept `moonshotai/kimi-k3.2-flash` as the `AI_REPLY_MODEL` paid fallback, and added a zero-cost deterministic heuristic fallback so reply-by-email works even before an AI Gateway card/key is configured.
2. **Root `tsconfig.json` excludes `apps/` and `packages/`:** Keeps the existing 30/15 Expo React Native `npm run check` completely isolated from Next.js/Node TypeScript settings while preserving a single monorepo and `supabase/migrations/` history.
3. **Domain `heypedalcrew.com` already purchased:** Purchased Dec 31, 2026 (Porkbun order 13325664). Sending uses `mail.heypedalcrew.com` and inbound replies use `reply.heypedalcrew.com` so root MX remains free for Porkbun email forwarding (`hello@`, `support@`, `privacy@`).
4. **Zero-dependency binary FIT encoder & `fflate` ZIP:** Implemented a standards-compliant Garmin FIT encoder with CRC-16 verification directly in `@pedalcrew/coach-core` and used pure-JS `fflate` for ZIP export, avoiding native binary/C++ build issues on Vercel serverless functions.


## Push + Pull Hosted Chat App Architecture (Dec 31, 2026 Update)

- **Hosted chat apps only (Push + Pull):** Pedal Crew targets hosted chat apps with their own computer and recurring task schedulers (Grok Bot routines, ChatGPT Tasks, Claude scheduled tasks). At the end of onboarding, Pedal Crew returns `recommended_routine` so the host assistant (with the rider's OK) schedules a daily morning routine that pulls yesterday's rides from Strava/Garmin/Intervals.icu using the rider's own logins, bulk-imports them via `log_activity` (with automatic deduplication), calls `get_today_brief`, and messages the rider.
- **Dual push channels:** Host daily morning routines + Pedal Crew's own daily morning emails (adjustable via `set_preferences`).
- **Zero passwords, zero API keys, no `/settings` page:** `/settings` redirects to `/`. The Intervals.icu manual API-key entry flow is removed; email timing, pause, export, and delete live as chat tools/cards. Optional one-tap Intervals.icu OAuth background sync remains a clean future slot in `connect_source`.
