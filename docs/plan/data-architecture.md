# Pedal Crew — Backend Data Architecture

## 1. Big Picture

Pedal Crew is a free, chat-native cycling coach served over remote MCP (`https://heypedalcrew.com/api/mcp`). It shares a dedicated Supabase Postgres project (`fcunibywhitwynpfxvuu`) with the 30/15 Coach phone app so a rider's indoor micro-intervals, outdoor rides, and health context live under one login.

Riders bring data from a growing set of sources: manual chat logs, Strava, Garmin Connect, Ride with GPS, Intervals.icu, 30/15 Coach phone workouts, email replies, and health sources such as Whoop, Oura, Apple Health, Withings smart scales, DEXA body-composition scans, continuous glucose monitors (CGM), and blood lab panels.

Our architecture follows five core rules:

1. **Zero-credential custody.** Pedal Crew never stores a rider's Strava, Garmin, Ride with GPS, Whoop, or Oura passwords or API keys. The rider's hosted chat assistant signs in within its own session and sends structured records over MCP.
2. **Nothing is ever lost.** Every ingested ride or observation keeps its unmodified `raw_payload`, source name, `source_record_id`, `original_value` / `original_unit`, optional `raw_file_path` in private Storage, `ingested_at` timestamp, and `actor` (`rider`, `host_assistant`, or `system`) alongside normalized fields.
3. **New data sources never require a database migration.** All non-ride health, body, sleep, recovery, lab, and metabolic data flows into one general `public.observations` model backed by an extensible `public.observation_types` catalog, source adapters in code, and configurable source priorities.
4. **Derived coaching metrics are versioned and recomputable.** Computed values (NP, IF, TSS, hrTSS, TRIMP, power/HR zones, eFTP, CTL/ATL/TSB) are stored separately from raw inputs and tagged with `derived_version` and `derived_at` so formula improvements can be recomputed cleanly.
5. **Auditability and data rights by construction.** An append-only `public.audit_events` ledger records every mutating action. Every user-owned table has forced Row Level Security, is included in `export_my_data` (JSON + CSV ZIP), and is wiped by `delete_my_data`. An automated test (`tests/dataRightsCoverage.test.ts`) parses every SQL migration and fails the build if a new user-owned table lacks RLS, export, or deletion coverage.

---

## 2. The Observation Model (Open mHealth / FHIR-Aligned)

The original `measurements` table could only store a single `numeric(10,3)` number or text at one instant. That breaks down for real health data: sleep sessions have a start/end span and stage components; DEXA scans have regional body-composition trees; blood panels have multiple biomarkers; Garmin and Whoop report overlapping HRV/sleep readings that disagree.

Pedal Crew replaces `measurements` with a general **Observation** model inspired by **Open mHealth** and **HL7 FHIR Observation**, kept pragmatic for Postgres:

- **Time instants and time spans:** every observation has `start_at timestamptz not null` and optional `end_at timestamptz` (null for point-in-time readings like weight or resting HR; populated for intervals like `sleep_session`, daily `strain`, or fasting windows), plus `local_date` in the rider's timezone.
- **Typed scalar or structured values:** `value_num double precision` (no `numeric(10,3)` precision ceiling), `value_json jsonb` (for multi-component payloads such as sleep stages, DEXA regions, or blood panel markers), `value_text`, and `value_bool`.
- **Unit canonicalization without data loss:** adapters convert incoming units to each type's `canonical_unit` (for example, `lb → kg`, `mmol/L → mg/dL`, `min → h`) while keeping `original_value` and `original_unit`.
- **Provenance and confidence:** every row records `source`, `source_record_id`, `device`, `confidence` (`0.0–1.0`, e.g., `1.0` clinical/DEXA, `0.9` wearable sensor, `0.6` estimated, `0.5` self-reported), `raw_payload`, optional `raw_file_path`, `actor`, `ingested_at`, and `schema_version`.
- **Idempotent deduplication:** a deterministic `dedupe_key` with a unique index on `(user_id, dedupe_key)` ensures re-syncing the same Whoop night or Garmin wellness day updates rather than duplicates.
- **Source priority & `is_primary`:** when multiple sources report the same metric for an overlapping window (for example, Whoop and Garmin both logging last night's HRV or sleep), `source_priorities` (global defaults) and `user_source_priorities` (optional per-rider overrides) determine which row gets `is_primary = true`. Coaching queries read primary observations by default while retaining every secondary reading for comparison or audit.

### Adding a New Source in the Future

Adding a new wearable or lab format (e.g., Whoop, Oura, Apple Health, DEXA, CGM, blood panel) requires **zero schema migrations**:

1. Add any new `type_code` rows to `public.observation_types` (and optional priority order to `public.source_priorities`).
2. Add a small adapter module under `apps/mcp/lib/ingest/adapters/<source>.ts` that maps the source payload into canonical observations.
3. Send records through `log_measurement` (with `source` + `payload` or `observations[]`). Export, deletion, deduplication, and priority resolution work automatically on day one.

---

## 3. Source Adapters & Priority Resolution

Adapters live in `apps/mcp/lib/ingest/adapters/`:

| Adapter | File | What It Normalizes |
|---|---|---|
| Manual | `manual.ts` | Rider chat logs (weight in lb/kg, RHR, HRV, sleep, soreness, notes) |
| Garmin | `garmin.ts` | Garmin Connect daily wellness (HRV, RHR, sleep stages, body battery/readiness, steps, VO2max, weight) |
| Whoop | `whoop.ts` | Whoop recovery score, HRV rMSSD, RHR, daily strain, and sleep sessions with stage breakdown (`deep_min`, `rem_min`, `light_min`, `awake_min`, `efficiency_pct`) |
| Oura | `oura.ts` | Oura readiness, HRV, RHR, sleep sessions with stages, skin temperature delta |
| Apple Health | `apple_health.ts` | HealthKit samples (weight, HRV, RHR, steps, sleep, glucose, VO2max) |
| DEXA | `dexa.ts` | DEXA scans (`dexa_scan` regional tree for arms/legs/trunk + canonical `body_fat_pct`, `lean_mass`, `weight_kg`, and `raw_file_path`) |
| Generic | `generic.ts` | Open escape hatch accepting `{ type_code, value / components, start_at, end_at, unit, source, device, confidence }` |

### Default Source Priorities

| Type Code | Default Priority Order (Highest → Lowest) |
|---|---|
| `hrv_rmssd`, `hrv_rmssd_ms` | `whoop`, `oura`, `garmin`, `apple_health`, `intervals_icu`, `manual` |
| `sleep_session`, `sleep_hours`, `sleep_score` | `whoop`, `oura`, `garmin`, `apple_health`, `intervals_icu`, `manual` |
| `recovery_score`, `readiness_score` | `whoop`, `oura`, `garmin`, `intervals_icu`, `manual` |
| `resting_hr`, `resting_hr_bpm` | `whoop`, `oura`, `garmin`, `apple_health`, `intervals_icu`, `manual` |
| `strain` | `whoop`, `garmin`, `apple_health`, `manual` |
| `dexa_scan`, `body_fat_pct`, `lean_mass` | `dexa`, `dexa_upload`, `withings`, `garmin`, `apple_health`, `manual` |
| `weight`, `weight_kg` | `withings`, `dexa`, `dexa_upload`, `garmin`, `apple_health`, `manual` |
| `glucose` | `cgm`, `dexcom`, `libre`, `blood_lab`, `apple_health`, `manual` |
| `blood_panel` | `blood_lab`, `manual` |
| `steps` | `garmin`, `apple_health`, `oura`, `whoop`, `manual` |
| `vo2max` | `garmin`, `apple_health`, `intervals_icu`, `manual` |

On ingest, observations overlapping the same time span (for intervals) or same `local_date` / overlap window (for instants) are grouped by `(user_id, type_code)`, ranked by user override (if set) or global default priority, and broken on ties by higher `confidence`, then latest `ingested_at`. Exactly one winner receives `is_primary = true`.

---

## 4. Derived Metrics Versioning

Raw activity inputs (duration, distance, HR/power streams, raw FIT/GPX/TCX files) are immutable. Derived coaching metrics are tagged with the algorithm version that produced them:

- `public.activities`: `derived_version text not null default 'v1'`, `derived_at timestamptz` (covers `np_w`, `if_ratio`, `tss`, `hr_tss`, `trimp`, `primary_load`, `eftp_w`, `power_zone_seconds`, `hr_zone_seconds`).
- `public.daily_training_load`: `derived_version text not null default 'v1'`, `derived_at timestamptz` (covers daily `primary_load`, `ctl`, `atl`, `tsb`).
- `public.rider_profiles`: `ftp_derived_version text`, `ftp_derived_at timestamptz` (tracks when and how estimated FTP was computed).
- `public.daily_readiness`: `derived_version text not null default 'readiness-v1'`, `derived_at timestamptz` (stores per-day green/yellow/red body check status, personal baseline z-scores, reasons, recommended action, and whether the rider kept the original plan).
- `public.plan_days.readiness_adjustment jsonb`: reversible snapshot of the original workout before a yellow/red body-check scaling so "Keep original plan" restores the exact original session.

`packages/coach-core` exports `DERIVED_METRICS_VERSION`, `recomputeActivityDerivedMetrics()`, and `recomputeDailyTrainingLoadSeries()`, and `PedalCrewStore.recomputeDerivedMetrics()` allows batch recomputation whenever formulas evolve.

---

## 5. Database Tables & Schema Reference

### Core Observation & Catalog Tables

| Table | Ownership | Purpose |
|---|---|---|
| `public.observation_types` | Catalog (public read, RLS forced) | Canonical registry of observation types: `value_kind` (`numeric`/`json`/`text`/`boolean`), `span_kind` (`instant`/`interval`), `aggregation`, `canonical_unit`, `allowed_units` (conversion factors), `component_schema`, bounds, description. |
| `public.source_priorities` | Catalog (public read, RLS forced) | Global default `source_order text[]` and `overlap_window_minutes` per `type_code`. |
| `public.observations` | User-owned (RLS forced) | Unified time-series & structured observation store (`start_at`, `end_at`, `local_date`, `value_num`, `value_json`, `value_text`, `value_bool`, `unit`, `original_value`, `original_unit`, `source`, `device`, `confidence`, `is_primary`, `dedupe_key`, `raw_payload`, `raw_file_path`, `actor`, `ingested_at`, `schema_version`). |
| `public.user_source_priorities` | User-owned (RLS forced) | Optional per-rider override of `source_order text[]` per `type_code`. |
| `public.measurements` (view) | Compatibility view (`security_invoker = true`) | Read-only view over primary `public.observations` rows preserving legacy column names (`recorded_at`, `value`, `text_value`). |
| `public.measurement_types` (view) | Compatibility view (`security_invoker = true`) | Read-only view over `public.observation_types` preserving legacy catalog columns. |

### Complete User-Owned Table Inventory

Every table below is registered in `apps/mcp/lib/dataRights/userTables.ts`, protected by forced RLS, exported in `export_my_data`, and deleted by `delete_user_cloud_data(p_uid)`:

- **Pedal Crew:** `rider_profiles`, `activities`, `activity_power_curve`, `activity_laps`, `activity_streams`, `daily_training_load`, `daily_readiness`, `observations`, `user_source_priorities`, `goals`, `events`, `training_plans`, `plan_days`, `external_connections`, `ride_account_statuses`, `local_ride_results`, `rider_club_memberships`, `ride_option_picks`, `daily_loop_prefs`, `daily_loop_sends`, `mcp_write_idempotency`, `audit_events`.
- **30/15 Coach (shared project):** `profiles`, `devices` (unlinked on delete), `app_events`, `workout_sessions`, `app_feedback`, `connections`, `imported_activities`.
- **Catalog tables (non-user-owned, RLS forced):** `observation_types`, `source_priorities`, `local_clubs`, `mcp_view_telemetry`.

### Migration & Backward Compatibility

Migration `20270101230000_observations_and_derived_versioning.sql`:
1. Creates `observation_types`, `source_priorities`, `observations`, and `user_source_priorities` with forced RLS and indexes.
2. Seeds all existing `measurement_types` plus future standard types (`hrv_rmssd`, `resting_hr`, `sleep_session`, `recovery_score`, `strain`, `body_fat_pct`, `lean_mass`, `dexa_scan`, `glucose`, `steps`, `vo2max`, `weight`, `blood_panel`, etc.) and default source priorities.
3. Losslessly copies every existing row from `public.measurements` into `public.observations` using `dedupe_key = 'legacy:measurement:' || id::text` and `legacy_measurement_id = id`.
4. Replaces `public.measurements` and `public.measurement_types` with `security_invoker = true` compatibility views over `observations` and `observation_types`.
5. Adds `derived_version` / `derived_at` columns to `activities`, `daily_training_load`, and `rider_profiles`.
6. Updates `delete_user_cloud_data(p_uid)` to delete `observations` and `user_source_priorities`.
