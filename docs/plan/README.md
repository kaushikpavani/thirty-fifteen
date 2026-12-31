# PedalBuddy — Implementation Plan

*Status: Draft for Review · Last updated: December 31, 2026*  
*Product name: **PedalBuddy** (trademark and domain check pending)*  
*Companion docs: [Product Storyboard](../storyboard/README.md) · [Brainstorm Notes](../brainstorm/README.md) · [Research Library](../research/README.md)*

This document is the engineering and product implementation plan for **PedalBuddy**, a chat-native cycling coach delivered as a Model Context Protocol (MCP) server. It starts with the big picture and core decisions, walks through architecture, data, ingestion, the MCP tool API, visual views, the proactive email loop (including reply-by-email learned from BioAge), security, testing, and shippable milestones, and closes with detailed schemas, query mappings, and eval fixtures.

---

## 1. Big Picture: Goals, Non-Goals & Confirmed Decisions

### What we are building in v1
PedalBuddy turns the existing **30/15 Coach** foundation into a rider's full cycling coach inside the chat apps they already use (**Claude first**, then **Grok Bot**, then **ChatGPT**). A rider connects PedalBuddy once via OAuth, completes a sub-3-minute onboarding, tracks any combination of cycling and health goals, logs rides automatically or in plain English, asks open-ended questions about their training, and stays on track through calm morning briefs, day-before event briefs, and a Sunday insight email they can reply to directly.

### Core product principles
- **Free for good, no dark patterns:** No paywalls, no streak shaming, no engagement-for-engagement's-sake feeds.
- **Philosophy-neutral & pace-flexible:** Supports polarized, pyramidal, sweet-spot, time-crunched, and human-coach Co-Pilot modes; supports week-by-week plans, gentle pings, or weekends-only pacing.
- **Generic multi-goal tracking:** A rider can hold several goals at once (event finish, FTP, weight, muscle/strength, long-ride count, weekly hours) with one primary goal to resolve conflicts.
- **Works for every rider, with or without a power meter:** Many riders only have a phone, a basic GPS computer (e.g., Garmin Edge with time, distance, and maybe heart rate), or manual logs. **Never block a feature because power is missing.** Every metric, plan, chart, and analytic query degrades gracefully to whatever channels exist (duration, distance, elevation, speed, heart rate, cadence, perceived effort).
- **One account, cloud + phone clarity:** Shares the existing 30/15 Supabase project (`fcunibywhitwynpfxvuu`; never touches BioAge's project). Mobile app development is paused for now, so v1 keeps existing 30/15 tables and offline-first phone behavior intact while bridging completed 30/15 workouts into PedalBuddy.

### Confirmed decisions (December 31, 2026)
1. **Name:** PedalBuddy (full trademark and domain check pending before public launch).
2. **Chat host rollout:** Claude first, then Grok Bot, then ChatGPT.
3. **First automatic ride integration:** Intervals.icu read first, while applying to the Garmin Connect partner program in parallel.
4. **Strava:** Upload-only (`activity:write`, FIT format). Strava's API terms forbid feeding Strava data into AI models; riders who want Strava reads in chat can connect Strava's own connector directly.
5. **Cycling-world digest:** Weekly, folded into the Sunday insight email (not in the daily brief).
6. **Account & deletion:** One account; one cloud delete wipes all cloud data; phone-only data stays on the device unless the rider explicitly chooses "erase this phone."
7. **Email charts:** Server-rendered chart images embedded in the Sunday email, paired with a link to a signed-in web view.
8. **Local rides:** Ask city only at onboarding (no street address); general events on the plan with a day-before brief; "find rides near me" handled on request by the chat app's own web search using PedalBuddy's saved city, goals, and plan.

### Explicit v1 non-goals
- No iOS or Android app feature work (paused; existing 30/15 app continues working unchanged).
- No Strava activity reads or AI summarization of Strava-sourced data.
- No scraping or credentialed logins to local club websites (Cascade, etc.).
- No paid third-party web-search API (`find_rides` tool is deferred unless chat-app web search proves uneven).
- No Apple Health / Health Connect bridge yet (remains an open question).

---

## 2. Architecture & Repo Layout

### Recommendation: Monorepo inside `thirty-fifteen`
Keep PedalBuddy inside `https://github.com/kaushikpavani/thirty-fifteen` rather than creating a separate repo:

```text
thirty-fifteen/
├── src/                        # Existing 30/15 Expo mobile app (untouched in v1)
├── site/                       # Existing static marketing/legal site
├── supabase/
│   ├── migrations/             # Single source of truth for fcunibywhitwynpfxvuu
│   └── functions/              # Existing delete-account & notify-feedback Edge Functions
├── packages/
│   ├── coach-core/             # Pure TS: derived metrics, PDC, HR/RPE load, query DSL engine, plan rules, copy
│   └── ai/                     # Vercel AI Gateway structured parsers (email reply-in, NL activity fallback)
├── apps/
│   └── mcp/                    # Next.js 15 App Router deployed to Vercel (Root Directory = apps/mcp)
│       ├── app/
│       │   ├── api/mcp/route.ts              # Streamable HTTP MCP endpoint
│       │   ├── api/cron/daily-loop/route.ts  # Hourly proactive loop endpoint
│       │   ├── api/email/inbound/route.ts    # Resend inbound webhook (reply-by-email)
│       │   ├── api/charts/[token]/route.ts   # Signed server-rendered PNG chart endpoint
│       │   ├── oauth/consent/page.tsx        # OAuth 2.1 consent UI
│       │   ├── insights/page.tsx             # Signed-in web view linked from Sunday email
│       │   └── settings/page.tsx             # Connections, preferences, export, delete
│       └── lib/
│           ├── mcp/            # mcp-handler registration, OAuth JWT verify, ui:// views
│           ├── ingest/         # Intervals.icu, 30/15 bridge, Strava FIT upload, dedup
│           └── dailyLoop/      # Briefs, day-before event brief, Sunday email, Resend inbound
└── docs/
    ├── plan/README.md          # This document
    ├── storyboard/README.md
    ├── brainstorm/README.md
    ├── research/
    └── ux/
```

**Why same repo instead of a new repo:**
1. **One database, one migration history:** `supabase/migrations/` already governs `fcunibywhitwynpfxvuu`. Splitting repos splits schema ownership and risks breaking the 30/15 mobile app.
2. **Shared types:** The 30/15 workout summary shape and PedalBuddy's activity bridge live side by side.
3. **Independent deployment:** Vercel builds `apps/mcp` via Root Directory without touching Expo, Metro, or `package.json` at the root.
4. **One documentation home:** Research, brainstorm, storyboard, and plan stay cross-linked in one repo.

### Proven BioAge patterns to reuse
We mirror BioAge's production-tested architecture (exact reference paths from `kaushikpavani/bioage`):

| Layer | BioAge Reference Path | How PedalBuddy Uses It |
| :--- | :--- | :--- |
| Streamable HTTP MCP | `apps/web/app/api/mcp/route.ts`, `apps/web/lib/mcp/handler.ts` | Next.js 15 App Router + `mcp-handler` (`createMcpHandler`, `withMcpAuth`), `runtime = 'nodejs'`, `maxDuration = 30`. |
| OAuth 2.1 & RLS client | `apps/web/lib/mcp/jwt.ts`, `apps/web/lib/mcp/permissions.ts` | Supabase OAuth 2.1 with Dynamic Client Registration; every tool runs through an RLS-scoped Supabase client for `auth.uid()`. |
| Write idempotency | `apps/web/lib/mcp/writeIdempotency.ts` | Optional `client_id` / deterministic source keys prevent duplicate logs on retries. |
| MCP Apps visual cards | `apps/web/lib/mcp/register.ts`, `apps/web/lib/mcp/apps/catalog.ts` | `@modelcontextprotocol/ext-apps` `ui://pedalbuddy/*` HTML cards, always paired with full plain-text fallback. |
| Security notice email | `apps/web/app/api/mcp/connection-notice/route.ts` | Emails rider when a new chat client is authorized. |
| Hourly proactive cron | `.github/workflows/daily-loop-cron.yml` | GitHub Actions hourly cron (`7 * * * *`) calling `/api/cron/daily-loop` with `Bearer $CRON_SECRET`. |
| Outbound + inbound email | `apps/web/app/api/email/inbound/route.ts`, `apps/web/lib/dailyLoop/inboundEmail.ts`, `replyToken.ts`, `processInboundReply.ts` | Resend outbound + Svix-verified inbound webhook with signed `Reply-To` tokens, quoted-thread stripping, and zero raw-body storage. |
| Structured AI parsing | `packages/ai/src/gateway/config.ts`, `runner.ts`, `replyParse.ts` | Vercel AI Gateway (`moonshotai/kimi-k3.2-flash` default, overridable by env) with Zod structured output. |

---

## 3. Data Model & Supabase Schema (`fcunibywhitwynpfxvuu`)

### Coexistence with existing 30/15 tables
The existing migrations (`20260926120000_foundation.sql`, `20260928120000_ride_summary.sql`, `20261116120000_delete_account_edge.sql`) already define `public.profiles`, `public.devices`, `public.workout_sessions`, and `public.app_events`. We **do not rename or break** any existing columns or RLS policies. Instead:
- Keep `profiles` intact and add a companion `rider_profiles` table (1:1 with `auth.users`) for PedalBuddy onboarding fields (city, timezone, units, rider segment, philosophy, involvement level, gear, HR max/rest, FTP, LTHR, weekly availability).
- Bridge `workout_sessions` into `activities` (via Postgres trigger or sync helper) with `source = 'thirty_fifteen'` and `tags = ARRAY['30_15', 'indoor']` so every 30/15 workout is immediately queryable alongside outdoor rides.

### Core PedalBuddy tables (all with `ENABLE` + `FORCE ROW LEVEL SECURITY` scoped to `auth.uid()`)

1. **`rider_profiles`**
   - `user_id uuid pk references auth.users on delete cascade`
   - `city text`, `timezone text not null default 'America/Los_Angeles'`, `unit_system text not null default 'imperial'` (`'imperial' | 'metric'`)
   - `segment text` (`'everyday' | 'event' | 'racer' | 'elite'`), `philosophy text` (`'polarized' | 'pyramidal' | 'sweet_spot' | 'time_crunched' | 'copilot' | 'unstructured'`), `involvement text` (`'full_plan' | 'gentle_pings' | 'weekends_only' | 'copilot'`)
   - `has_power_meter boolean`, `has_hr_monitor boolean`, `has_smart_trainer boolean` (user-declared gear; actual analytics always inspect per-activity channel flags)
   - `ftp_w integer`, `max_hr_bpm integer`, `resting_hr_bpm integer`, `lthr_bpm integer`, `weight_kg numeric(5,2)`
   - `weekly_hours_target numeric(4,1)`, `availability jsonb` (days/hours), `my_clubs jsonb` (optional saved club links)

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
   - Makes arbitrary best-effort questions ("best 5-min power this year", "days I hit 250 W for 20 min") O(log n) index scans instead of scanning raw streams.

4. **`activity_laps`** (optional per-interval / lap breakdown)
   - `id uuid pk`, `activity_id uuid`, `user_id uuid`, `lap_index smallint`, `duration_s integer`, `distance_m numeric`, `avg_power_w numeric`, `avg_hr_bpm smallint`, `avg_cadence_rpm smallint`, `lap_type text` (`'warmup' | 'work' | 'recovery' | 'cooldown' | 'lap'`).

5. **`daily_training_load`** (materialized daily rollup, recomputed for affected dates on ingest)
   - `user_id uuid`, `local_date date`, `total_duration_s integer`, `total_distance_m numeric`, `primary_load numeric`, `load_method text`, `ctl numeric(6,1)`, `atl numeric(6,1)`, `tsb numeric(6,1)`
   - Primary key `(user_id, local_date)`.

6. **`measurements`** (body & recovery time series)
   - `id uuid pk`, `user_id uuid`, `type_code text not null` (`'weight_kg' | 'sleep_minutes' | 'resting_hr_bpm' | 'hrv_ms' | 'soreness_1_5' | 'mood_1_5' | 'catchup_note'`), `value numeric`, `unit text`, `text_value text`, `measured_at timestamptz not null`, `local_date date not null`, `source text not null`, `source_record_id text`.

7. **`goals`** (unified multi-goal schema)
   - `id uuid pk`, `user_id uuid`, `title text not null`, `measure text not null` (e.g., `'event_finish' | 'ftp_w' | 'weight_kg' | 'rides_over_distance_count' | 'weekly_hours' | 'weekly_distance_m' | 'strength_sessions_per_week' | 'custom'`), `measure_params jsonb` (e.g., `{"min_distance_m": 80467}` for 50+ mi rides), `baseline numeric`, `target numeric`, `deadline date`, `priority text not null` (`'primary' | 'supporting'`), `why text`, `status text not null default 'active'` (`'active' | 'paused' | 'achieved' | 'archived'`).

8. **`events`** (rides on the plan — club rides, centuries, races)
   - `id uuid pk`, `user_id uuid`, `title text not null`, `event_date date not null`, `start_time_local time`, `distance_m numeric`, `elevation_gain_m numeric`, `start_location text`, `source_url text`, `priority text default 'B'` (`'A' | 'B' | 'C'`), `day_before_brief_sent_at timestamptz`, `status text default 'planned'` (`'planned' | 'completed' | 'cancelled'`).

9. **`training_plans` & `plan_days`**
   - `training_plans`: `id uuid pk`, `user_id uuid`, `week_start date not null`, `philosophy text`, `involvement text`, `target_hours numeric`, `summary text`, `locked_by_human_coach boolean default false`.
   - `plan_days`: `plan_id uuid`, `local_date date`, `workout_title text`, `workout_type text` (`'rest' | 'easy' | 'moderate' | 'hard' | 'long' | 'event' | 'strength'`), `target_duration_min integer`, `fuel_day_type text` (`'easy' | 'moderate' | 'hard' | 'long' | 'race'`), `linked_event_id uuid`, `notes text`.

10. **`external_connections`**, **`daily_loop_prefs`**, **`daily_loop_sends`**, **`mcp_write_idempotency`**
    - `external_connections`: encrypted OAuth tokens (or API key for Intervals.icu), scopes, `last_synced_at`, `status`.
    - `daily_loop_prefs`: `brief_time_local time`, `email_fallback_enabled boolean`, `fallback_delay_min integer default 120`, `weekly_email_enabled boolean default true`, `weekly_digest_enabled boolean default true`, `paused_until date`, `unanswered_nudges smallint default 0`, `last_brief_viewed_at timestamptz`.
    - `daily_loop_sends`: idempotency + audit of every brief, day-before event brief, and Sunday email sent.
    - `mcp_write_idempotency`: `(user_id, tool_name, client_id)` unique table returning cached result on retry.

---

## 4. Ingestion Pipelines & Graceful Degradation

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
4. **Strava upload-only (`share_activity`):**
   - Generates a valid binary `.fit` file from a `thirty_fifteen` or manual activity (carrying timestamps, power, HR, cadence where available) and uploads via `POST https://www.strava.com/api/v3/uploads` with `activity:write`.
   - **Hard guardrail:** PedalBuddy never calls Strava read endpoints and never stores Strava-sourced activities.
5. **Garmin Connect (parallel partner application):**
   - Apply for the Garmin Health / Connect Developer Program at project start. Because all ingestion normalizes into one `ActivityIngestRecord` interface in `apps/mcp/lib/ingest/normalize.ts`, Garmin webhooks (and later Withings, WHOOP, Oura) drop in without changing the schema or MCP tools.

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
- **Dual output:** Every tool returns structured JSON (`structuredContent`) + concise plain-text summary + an optional `ui://pedalbuddy/*` MCP Apps view when helpful.

### Reconciliation with the Storyboard's 15 Provisional Tools
All 14 other storyboard tools stay intact with refined schemas; **`get_trends` is upgraded and renamed to `query_data`** so one generic analytic engine powers both visual trend charts and open-ended questions.

| Storyboard Tool | Final v1 Tool | Change |
| :--- | :--- | :--- |
| `get_trends` | **`query_data`** | **Upgraded:** replaces single-metric trend fetch with a generic, safe analytic query engine (filters, time buckets, aggregations, period comparison, coverage reporting, `no_data` fallbacks). Still attaches `ui://pedalbuddy/metric-trends` for time-series queries. |
| `get_today_brief`, `get_progress`, `get_plan`, `set_profile`, `add_event`, `set_goal`, `adjust_plan`, `log_activity`, `log_measurement`, `set_preferences`, `connect_source`, `share_activity`, `export_my_data`, `delete_my_data` | Kept (same names) | Schemas tightened for idempotency (`client_id`), multi-channel coverage, and graceful no-power support. |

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
We ship the 11 storyboard views under `ui://pedalbuddy/*`:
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

Reuses BioAge's hourly GitHub Actions cron pattern (`.github/workflows/daily-loop-cron.yml` → `GET /api/cron/daily-loop` authenticated with `Authorization: Bearer $CRON_SECRET`). Each hourly run queries riders whose local clock matches a due window and records every send in `daily_loop_sends` for strict idempotency.

1. **Morning Daily Brief**
   - Scheduled at the rider's `brief_time_local` (default 07:00 local).
   - Contains: today's planned session (or rest), day-type fueling & sleep cue, short summary of yesterday's ride/log, and active goal snapshot.
   - If the rider opens chat and calls `get_today_brief`, `last_brief_viewed_at` is stamped and the email fallback stays quiet.
   - If `email_fallback_enabled` is true and the brief isn't viewed within `fallback_delay_min` (default 120 min), sends the plain, reply-ready morning email.
   - Respects `paused_until` and backs off after 3 consecutive unanswered emails (calm check-in, never nagging).
2. **Day-Before Event Brief**
   - Fires 18–24 hours before any planned `event`.
   - Fetches weather/daylight for the rider's saved `city` (e.g., Open-Meteo free forecast API — no street address needed), computes personal on-bike carbs (g/hr based on weight & event duration) and night-before meal cue, and reminds them of start time and pacing.
3. **Sunday Weekly Insight Email (with Charts + Cycling Digest)**
   - Sent Sunday evening (e.g., 18:00 local) when `weekly_email_enabled = true`.
   - Sections: (a) week in review (rides, hours, distance, load method used), (b) goal progress & milestones, (c) 1–2 server-rendered PNG trend charts + link to `/insights`, (d) **Weekly Cycling-World Digest** (3–4 short items: news, practical training/nutrition tip, notable video, curated from verified RSS feeds / editorial cache), and (e) a one-line footer inviting the rider to reply directly to log a ride or adjust next week.

---

## 8. Email Out & Reply-In (Adopted & Hardened from BioAge)

### How BioAge's email reply-in works (verified from `bioage-latest` PRs #251 & #252)
1. **Signed `Reply-To` addressing (`apps/web/lib/dailyLoop/replyToken.ts`):** Outbound Resend emails set `Reply-To: reply+<userHex>.<hmac>@<inboundDomain>`, where `<hmac>` is an HMAC-SHA256 signature of the user UUID using a server secret.
2. **Webhook intake & Svix verification (`apps/web/app/api/email/inbound/route.ts`, `apps/web/lib/dailyLoop/inboundEmail.ts`):** Resend delivers `email.received` webhooks. The route verifies `svix-id`, `svix-timestamp` (≤300 s old), and `svix-signature` (HMAC-SHA256, `timingSafeEqual`) over the raw body, then fetches the full email body/headers/attachments from Resend's Receiving API.
3. **Loop & noise filtering (`inboundEmail.ts`):** `autoReplySkipReason` silently drops auto-replies (`Auto-Submitted`, `Precedence: bulk|junk|list|auto_reply`, `X-Auto-Response-Suppress`, `X-Autoreply`, mailer-daemon/postmaster, self-domain, OOO subjects) without ever replying. `extractReplyBody` strips quoted thread history so only the user's new text is parsed.
4. **Idempotency & zero raw-body storage (`apps/web/lib/dailyLoop/processInboundReply.ts`):** Checks `app_events` for `(user_id, event = 'email_reply_processed', correlation_id = emailId)`. Raw email text is parsed in memory and discarded immediately; only sanitized metadata (action, counts, model, latency, token counts) is logged.
5. **AI parsing via Vercel AI Gateway (`packages/ai/src/gateway/config.ts`, `runner.ts`, `replyParse.ts`):** Calls `moonshotai/kimi-k3.2-flash` (overridable via `AI_REPLY_MODEL`, 20 s timeout, 1 retry) with a strict Zod schema.
6. **Safe-intent dispatch & confirmation:** Executes only safe intents (`log`, `catchup`, `age_query`, `pause`, `unclear`, plus PDF/image lab attachments). Sends a threaded `Re:` confirmation email **only to `profile.email`** (never blindly to `email.from`) with Resend `idempotencyKey: "email-reply/" + email.id`. On AI/gateway errors, returns HTTP 200 to Resend (preventing retry storms) and sends a graceful fallback reply.

### What PedalBuddy adopts and improves
PedalBuddy reuses the entire BioAge pipeline structure and adds two cycling-specific upgrades + two security hardenings:

- **Hardening 1 — Sender verification:** BioAge authenticates solely via the signed `Reply-To` token and protects against open-relay abuse by replying only to `profile.email`. Because a forwarded email exposes the `Reply-To` address, PedalBuddy additionally checks `extractEmailAddress(email.from) === profile.email` (case-insensitive, plus any user-verified alias). If the sender doesn't match, PedalBuddy logs nothing and emails a brief notice to `profile.email`.
- **Hardening 2 — Per-user inbound rate limit:** Cap at 20 parsed replies per user per 24 hours to bound AI Gateway cost and block mail-loop abuse.
- **PedalBuddy reply intents (Zod schema in `packages/ai/src/replyParse/schema.ts`):**
  - `log`: rides and/or measurements in one reply — e.g., *"did 42 miles today, felt strong, 2h30m, 172 lb"* logs an activity (`distance_m = 67592`, `duration_s = 9000`, `rpe = 7`, `source = 'email'`) AND a `weight_kg` measurement, then replies with updated goal progress (*"Logged 42 mi (2h 30m) and 172 lb. You're at 4 of 5 long rides."*).
  - `catchup`: multi-day travel or off-bike summary (*"work trip Mon–Fri, walked a lot, back on the bike tomorrow"*).
  - `adjust_plan`: lightweight schedule shift (*"pouring rain tomorrow, move Saturday's long ride to Sunday"*).
  - `status_query`: quick read-only question (*"what's my average weekly ride time this month?"* → runs `query_data` and replies in 3 lines).
  - `pause`: *"pause emails for 2 weeks"* → sets `paused_until`.
  - `unclear`: logs nothing; asks **one** short clarifying question.
- **Strictly forbidden by email (never parsed into writes):** `delete_my_data`, `export_my_data`, `connect_source` (OAuth connect/revoke), `share_activity` (posting externally to Strava), or changing account email/auth. If requested by email, PedalBuddy replies explaining how to do it in chat or signed-in `/settings`.

---

## 9. Auth, Privacy, Deletion & Export

- **Authentication:** Supabase OAuth 2.1 with Dynamic Client Registration (Claude, Grok Bot, ChatGPT) + standard web sign-in (Google / Apple / magic link) for `/insights` and `/settings`. Every MCP tool executes through a user-scoped JWT client so Postgres RLS is enforced at the database layer.
- **Connection security notice:** On every new OAuth client grant, email the rider (reusing BioAge's `connection-notice` pattern) with a one-click link to `/settings` to revoke.
- **Privacy defaults:**
  - City-only location (no street address, no home GPS coordinates stored for weather).
  - Raw inbound email bodies are never persisted.
  - Strava is strictly upload-only.
  - External OAuth tokens in `external_connections` are encrypted at rest (Supabase Vault or AES-256-GCM application key).
- **One-account deletion (`delete_my_data`):**
  - Step 1 (`confirm: false`): returns a clear summary of what will be deleted + offers `export_my_data` first.
  - Step 2 (`confirm: true`): invokes/extends the existing `supabase/functions/delete-account` Edge Function to cascade-delete all cloud tables (`activities`, `measurements`, `goals`, `events`, `training_plans`, `external_connections`, `workout_sessions`, `rider_profiles`, `profiles`, `auth.users`), revoke external OAuth tokens where supported, and confirm clearly that phone-only data stays on the device unless the rider chooses "erase this phone."
- **Data export (`export_my_data`):** Generates an owner-only ZIP (JSON + CSVs for activities, power curves, measurements, goals, events, plans + plain-English README) uploaded to a private Supabase Storage bucket and returned as a 24-hour signed URL.

---

## 10. Testing, Evals & Quality Bar

### Automated test layers
1. **Unit tests (Vitest, `packages/coach-core`):**
   - Derived metrics: Normalized Power, TSS, IF, EF, aerobic decoupling, power-duration curve extraction, Banister TRIMP, hrTSS, session RPE load.
   - Graceful degradation: verify `has_power = false` activities never produce fabricated FTP/TSS and select the right fallback load method.
   - `query_data` compiler: date presets, timezone week boundaries, `fill_empty_buckets`, consistency/trend stats, `coverage`, and `no_data` contract.
2. **Integration & security tests (Vitest, `apps/mcp`):**
   - RLS isolation (User A cannot read or mutate User B's rows).
   - Write idempotency (`client_id` replay returns same result without duplicate rows).
   - Resend/Svix signature verification, timestamp replay rejection (>300 s), signed `Reply-To` verification, sender mismatch rejection, auto-reply loop filter, quoted-thread stripping, and forbidden-action refusal via email.
3. **Analytic Question Eval Suite (`packages/coach-core/evals/`):**
   - Runs against three deterministic fixture riders (**Fixture A: Power + HR rider**, **Fixture B: No-power Garmin Edge rider**, **Fixture C: Manual-only rider**).
   - Verifies both (a) exact `query_data` numeric output + coverage metadata and (b) end-to-end LLM tool-call selection and coach response tone (especially warm, non-blocking `no_data` answers).
4. **Pre-push gate:** `tsc --noEmit`, `eslint`, and `vitest run` must all pass before pushing to `main`.

---

## 11. Shippable Milestones

| Phase | Scope | Acceptance Criteria |
| :--- | :--- | :--- |
| **Phase 0 — Foundation** | Monorepo setup (`apps/mcp`, `packages/coach-core`, `packages/ai`), Supabase migrations on `fcunibywhitwynpfxvuu`, derived-metric calculators, `query_data` engine + unit tests. | Migrations apply cleanly without breaking existing 30/15 tables; `coach-core` unit tests pass for power, HR-only, and manual fixtures. |
| **Phase 1 — Core MCP Server (Claude)** | Next.js 15 MCP endpoint (`mcp-handler`, OAuth 2.1, RLS), onboarding (`set_profile`, `set_goal`, `set_preferences`), manual logging (`log_activity`, `log_measurement`), `get_progress`, and `query_data`. Deploy to Vercel. | Connect in Claude via OAuth; complete onboarding in <3 min; log a ride in plain English; pass all 9 analytic eval questions (including no-power fixtures). |
| **Phase 2 — Plans, Events, Views & 30/15 Bridge** | `get_plan`, `adjust_plan`, `add_event`, `get_today_brief`, all 11 `ui://pedalbuddy/*` MCP Apps views, and `workout_sessions` → `activities` bridge. | 30/15 phone workout appears in PedalBuddy queries; adding a local ride adjusts the week; all 11 cards render in Claude and degrade cleanly to plain text. |
| **Phase 3 — Integrations** | Intervals.icu read sync + deduplication; Strava upload-only (`connect_source`, `share_activity` FIT export); submit Garmin Connect partner application. | Intervals.icu rides & wellness import idempotently with derived power curves and channel flags; 30/15 ride uploads to Strava as a valid FIT file; zero Strava reads. |
| **Phase 4 — Proactive Loop & Email Reply-In** | Hourly GitHub Actions cron, morning brief + email fallback, day-before event brief (with city weather & fueling), Sunday email with Resvg PNG charts + `/insights` web view + weekly cycling digest, Resend inbound webhook + AI Gateway reply-in. | Morning fallback suppresses when brief viewed in chat; replying *"did 42 miles today, 172 lb"* logs ride + weight and sends threaded confirmation; destructive email requests refused; raw email never stored. |
| **Phase 5 — Hardening & Multi-Host** | `export_my_data` (24h signed ZIP), two-step `delete_my_data`, full eval suite in CI, Grok Bot and ChatGPT verification. | Export ZIP opens with all user data; two-step delete wipes cloud account while leaving phone-local note clear; all hosts pass smoke tests. |

---

## 12. Risks, Open Questions & Cost Estimate

### Key risks & mitigations
- **PedalBuddy trademark conflict:** `Velo Buddy` (AI cycling coach) and `Cyclebuddy` (group rides) exist. *Mitigation:* run full USPTO / App Store / domain check before public launch; keep branding strings centralized in `packages/coach-core/src/brand.ts` so renaming is a single-file change if needed.
- **Garmin partner approval lead time:** Garmin Connect partner review can take weeks to months. *Mitigation:* launch with Intervals.icu read sync (which Garmin riders already sync to for free) and submit Garmin's application in Phase 3.
- **Strava 10-athlete cap:** New Strava apps start at 1 athlete and self-upgrade to 10; serving >10 requires Strava review. *Mitigation:* sufficient for Kaushik + early beta; apply for review once beta grows.
- **MCP Apps host differences:** Claude, Grok Bot, and ChatGPT render `ui://` views differently. *Mitigation:* every tool returns complete plain-text fallback content alongside its `ui://` view.
- **No-power data gaps causing awkward answers:** *Mitigation:* enforced at the schema and `query_data` contract level (`coverage` + `no_data_reason`), covered by dedicated no-power evals.

### Open questions needing Kaushik's decision
1. **Domain & inbound email address:** Which domain should we register/use for PedalBuddy's web app and Resend inbound reply domain (e.g., `pedalbuddy.app` or `pedalbuddy.coach` — pending trademark/domain check)?
2. **Trademark check timing:** Proceed with Phase 0–1 under the working name PedalBuddy while running the full trademark/domain check in parallel?
3. **Strict sender match on email reply-in:** Require `email.from === profile.email` (safer against forwarded-email leaks) with an optional verified-alias list in `/settings`, or match BioAge's signed-`Reply-To`-only behavior?
4. **Strava developer subscription:** Strava requires the app-owning developer account to hold a paid Strava subscription ($11.99/mo or $79.99/yr) as of June 1, 2026. Confirm whether Kaushik already has one or wants to hold off on Strava upload until Phase 3.
5. **Apple Health / Health Connect bridge:** Remains open — confirm keeping it out of v1 until mobile work resumes.

### Cost estimate (verified prices only; unverified tiers marked)
| Service | Role | Verified Cost / Notes |
| :--- | :--- | :--- |
| **Vercel AI Gateway** (`moonshotai/kimi-k3.2-flash`) | Email reply-in parsing | **$0.30 / 1M input tokens, $1.20 / 1M output tokens** (verified in BioAge `packages/ai/src/gateway/config.ts`). At ~1,000 tokens per reply, 1,000 email replies cost ~$0.0015–$0.002 total (sub-penny at early scale). |
| **Strava API (app owner account)** | Upload-only FIT push | **$11.99/mo or $79.99/yr** US Strava subscription required for Standard-tier developers since June 1, 2026 (verified in `docs/research/cycling-coaching-market-research.md`). |
| **Intervals.icu API** | Automatic ride & wellness read | Free for riders and developers (rate-limited; no per-user API fee). |
| **Open-Meteo** | City weather for day-before event brief | Free for non-commercial use (commercial/high-volume pricing: verify before public scale). |
| **Vercel** (Next.js hosting) | MCP server + web views | Exact current Hobby/Pro tier limits & pricing: **verify before launch** (free Hobby tier or existing Pro team covers early v1). |
| **Supabase** (`fcunibywhitwynpfxvuu`) | Postgres + Auth + Storage | Exact current Free/Pro tier pricing: **verify before launch** (existing 30/15 project already provisioned). |
| **Resend** | Outbound + inbound email | Exact current Free/Pro tier pricing: **verify before launch** (Free tier covers early beta). |
| **GitHub Actions** | Hourly cron | Free minutes on public/private repo (exact quota: **verify**; ~720 10-second curl runs/mo ≈ 120 min/mo). |
| **Domain registration** | Web + Resend inbound | **Unknown until domain chosen** (typically ~$10–$20/yr). |

---

## 13. Appendices (Detailed Reference)

### Appendix A — Final 15-Tool MCP Catalog

All write tools accept an optional `client_id: string` for idempotency. Annotations: `R` = `readOnlyHint: true`, `W` = `readOnlyHint: false, destructiveHint: false`, `D` = `destructiveHint: true`.

| # | Tool | Mode | View (`ui://pedalbuddy/...`) | Concise Input Schema | Returns |
| :- | :--- | :-: | :--- | :--- | :--- |
| 1 | `get_today_brief` | R | `today-brief` | `{ date?: string }` | Today's session, day-type fuel/sleep cue, yesterday summary, goal snapshot; stamps `last_brief_viewed_at`. |
| 2 | `get_progress` | R | `goal-dashboard` / `goal-conflict` | `{ scope?: 'goals' \| 'readiness' \| 'conflicts' \| 'latest_activity', window_days?: number }` | Active goal progress, readiness/load summary (with `load_method`), conflict flags, or latest activity detail. |
| 3 | `query_data` | R | `metric-trends` (when time-bucketed) | `{ entity, metrics: [{ field, agg }], filters?: { date_range?, where? }, group_by?, fill_empty_buckets?, compare_to?, sort?, limit?, cursor? }` | Structured aggregation/series, `bucket_stats` (avg, min, max, consistency, trend), `coverage`, and `no_data` + `available_fallbacks`. |
| 4 | `get_plan` | R | `week-plan` | `{ week?: 'current' \| 'next' \| string }` | 7-day plan adapted to philosophy, involvement, and scheduled events, with daily fueling type. |
| 5 | `set_profile` | W | `onboarding-defaults` | `{ city?, timezone?, unit_system?, segment?, philosophy?, involvement?, ftp_w?, max_hr_bpm?, resting_hr_bpm?, lthr_bpm?, weight_kg?, weekly_hours_target?, availability?, gear?, my_clubs? }` | Saved profile + sensible defaults; idempotent upsert. |
| 6 | `add_event` | W | `week-plan` | `{ action?: 'add' \| 'update' \| 'cancel', event_id?, title, event_date, start_time_local?, distance?, distance_unit?, elevation_gain?, start_location?, source_url?, priority? }` | Saved event, adjusted taper/easy days before it, and scheduled day-before brief. |
| 7 | `set_goal` | W | `goal-dashboard` | `{ goal_id?, action?: 'upsert' \| 'pause' \| 'archive', title, measure, measure_params?, baseline?, target?, deadline?, priority?, why? }` | Saved goal + updated multi-goal dashboard + conflict check. |
| 8 | `adjust_plan` | W | `week-plan` | `{ week?: string, reason: 'travel' \| 'weather' \| 'fatigue' \| 'illness' \| 'schedule', changes: string, move_day?: { from, to } }` | Updated week plan (blocked with calm explanation if `locked_by_human_coach` in Co-Pilot mode). |
| 9 | `log_activity` | W | `activity-logged` | `{ activity_id?, started_at?, local_date?, title?, sport?, duration_min, distance?, distance_unit?, elevation_gain?, avg_hr_bpm?, avg_power_w?, rpe?, indoor?, tags?, notes?, client_id? }` | Saved activity with computed channel flags, fallback load (`srpe` / `hrtss` / `tss`), and updated goal counts. |
| 10 | `log_measurement` | W | `activity-logged` | `{ type_code, value?, unit?, text_value?, local_date?, client_id? }` | Saved weight, sleep, resting HR, HRV, soreness, or catch-up note. |
| 11 | `set_preferences` | W | `preferences-saved` | `{ involvement?, philosophy?, brief_time_local?, timezone?, email_fallback_enabled?, weekly_email_enabled?, weekly_digest_enabled?, paused_until? }` | Updated preferences; immediate confirmation. |
| 12 | `connect_source` | W | `sources-status` | `{ provider: 'intervals_icu' \| 'strava' \| 'garmin' \| 'withings' \| 'whoop' \| 'oura', action: 'status' \| 'start' \| 'revoke' }` | Connection status, OAuth start URL, or revocation confirmation. |
| 13 | `share_activity` | W | `activity-logged` | `{ activity_id, destination: 'strava', title?, description?, client_id? }` | Generates FIT file and uploads to Strava (`activity:write` only); returns upload status. |
| 14 | `export_my_data` | R | `export-ready` | `{ format?: 'zip' }` | Owner-only 24-hour signed ZIP download URL (JSON + CSVs + README). |
| 15 | `delete_my_data` | D | `delete-warning` → `deleted` | `{ confirm: boolean }` | `confirm: false` returns warning + export prompt; `confirm: true` permanently deletes all cloud data and account. |

---

### Appendix B — Example Analytic Questions → `query_data` Mapping

| # | Rider Question | `query_data` Call | Notes & Graceful Degradation |
| :- | :--- | :--- | :--- |
| 1 | *"On how many days did I hit a peak 20-min power / FTP of 250 W?"* | `{ entity: "activities", metrics: [{ field: "local_date", agg: "count_distinct_days" }], filters: { where: [{ field: "peak_20m_w", op: "gte", value: 250 }] } }` | Uses indexed `peak_20m_w` (or `power_curve` for arbitrary duration). If `has_power` is false on all rides, returns `status: "no_data", no_data_reason: "no_power_data"`. |
| 2 | *"What was my average power on rides over 2 hours in November?"* | `{ entity: "activities", metrics: [{ field: "avg_power_w", agg: "avg" }, { field: "id", agg: "count" }], filters: { date_range: { from: "2026-11-01", to: "2026-11-30" }, where: [{ field: "duration_s", op: "gt", value: 7200 }] } }` | Returns `coverage` (e.g., *"3 of 5 rides over 2 hours had power"*); never silently treats missing power as 0 W. |
| 3 | *"Best 20-minute power this year vs last year?"* | `{ entity: "activities", metrics: [{ field: "peak_20m_w", agg: "max" }], filters: { date_range: { preset: "this_year" } }, compare_to: { preset: "last_year" } }` | Returns both periods + delta W and % change + date achieved. |
| 4 | *"Weekly mileage trend since September"* | `{ entity: "activities", metrics: [{ field: "distance_m", agg: "sum" }], filters: { date_range: { from: "2026-09-01", to: "2026-12-31" } }, group_by: "week", fill_empty_buckets: true }` | Works with or without power; attaches `ui://pedalbuddy/metric-trends` and `bucket_stats.trend`. |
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
