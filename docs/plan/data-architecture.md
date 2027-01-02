# Pedal Crew — Backend Data Architecture

## 1. Big Picture

Pedal Crew is a free, chat-native cycling coach served over remote MCP (`https://heypedalcrew.com/api/mcp`). It shares a dedicated Supabase project (`fcunibywhitwynpfxvuu`) with the 30/15 Coach phone app so a rider's indoor micro-intervals and outdoor rides live under one login.

Riders will bring data from many places over time: manual chat logs, Strava, Garmin Connect, and Intervals.icu pulled by their hosted chat assistant, 30/15 Coach phone workouts, email replies, and future health sources such as Withings, Whoop, Oura, sleep trackers, and nutrition logs.

Our data architecture follows four non-negotiable rules:

1. **Zero-credential custody.** Pedal Crew never stores a rider's Strava, Garmin, or Intervals.icu passwords or API keys. The rider's hosted chat assistant authenticates in their own session and sends structured records into Pedal Crew over MCP.
2. **Nothing is ever lost.** Every ingested ride or observation keeps its original unmodified `raw_payload`, source name, `source_record_id`, `ingested_at` timestamp, and `actor` (`rider`, `host_assistant`, or `system`) alongside normalized fields. Re-normalizing later is always possible, and duplicate imports are blocked by dedupe keys.
3. **Every important action is logged.** An append-only `public.audit_events` ledger records first connects, sign-ins, onboarding welcomes, every mutating tool call, emails sent/received, exports, and account-deletion requests. Updates are forbidden by a database trigger, and deletes are forbidden except inside the account-deletion transaction.
4. **Full data rights by construction.** Every user-owned table across both Pedal Crew and 30/15 Coach is protected by Row Level Security, included in `export_my_data` (complete JSON + CSVs in a 24-hour signed ZIP), and wiped by `delete_my_data` (including Storage export objects and `auth.users`). An automated test parses every SQL migration and fails the build if a new user-owned table is ever added without RLS, export coverage, and delete coverage.

---

## 2. How Pedal Crew Compares to RightAge (BioAge)

We audited Pedal Crew's schema and code against RightAge's data platform design (read-only code inspection; RightAge's live database was never touched) and first principles.

| Principle | RightAge / BioAge Pattern | Pedal Crew Before Audit | Pedal Crew After Hardening |
|---|---|---|---|
| **Append-only audit / event log** | `mcp_access_log` + `private.request_log` + append-only trigger allowing delete only inside `delete_my_data` | None for Pedal Crew (`app_events` was 30/15-only, no-PII, non-readable by rider) | `public.audit_events` with RLS + `trg_audit_events_append_only` trigger; wired into auth/connect, all mutating MCP tools, emails, exports, and deletion previews |
| **Raw payload & provenance retention** | Source provenance (`source`, `source_record_id`), file metadata, raw inputs preserved alongside normalized rows | `activities` dropped raw payloads and silently downgraded `source: "strava"` to `"manual"`; `measurements` had no `source_record_id`, no `raw_payload`, no dedupe | Open lowercase `source` vocabulary on `activities`, `measurements`, and `external_connections`; `raw_payload jsonb`, `ingested_at`, `actor` on `activities` and `measurements`; unique dedupe index on `measurements(user_id, source, source_record_id)` |
| **Extensible observation model** | Generic `measurements` time-series + read-only `measurement_types` catalog | `measurements` existed without a catalog, metadata, or dedupe | Added read-only `public.measurement_types` catalog (18 seeded cycling/recovery/sleep/nutrition/body types) + open `type_code` + `metadata jsonb` |
| **Complete JSON + CSV export** | Shared export builder covering all user tables + README + CSVs | `export_my_data` exported only 6 tables, hardcoded `training_plans: []` and `plan_days: []`, and omitted 14 user tables | `export_my_data` (format v2) exports all 22 user-owned tables across Pedal Crew and 30/15 Coach in `data.json` + 11 CSVs, redacting `encrypted_credentials` |
| **Complete deletion + Storage cleanup** | Storage objects deleted via Storage API before DB wipe; SQL guard tests every user table | `delete_user_cloud_data` wiped DB tables, but `executeAccountDeletion` left Storage ZIP/FIT files behind; `delete_my_account` missed Pedal Crew tables | `executeAccountDeletion` recursively deletes all Storage objects in `pedalcrew-exports/{userId}/` before calling `delete_user_cloud_data`; both delete RPCs set `app.deleting_account = 'on'` and clear all 22 tables |
| **Regression guard tests** | `deleteAccountSql.test.ts` and `accountExport.test.ts` guard every table | No coverage test for export or delete | `apps/mcp/tests/dataRightsCoverage.test.ts` parses all `supabase/migrations/*.sql` and fails if any user-owned table lacks RLS, export coverage, or delete coverage |
| **Security Advisors** | Strict `SECURITY DEFINER` privilege revocation | `bridge_workout_session_to_activity()` trigger function was executable by `anon` and `authenticated` | Revoked `EXECUTE` from `public, anon, authenticated` on `bridge_workout_session_to_activity()` and `audit_events_append_only()` |

---

## 3. Target Data Architecture

### 3.1 Provenance & Ingestion Flow

All ride and health data enters through one of four paths and converges on the same normalized + raw-retained tables:

1. **Hosted chat assistant pull (Strava, Garmin, Intervals.icu, Withings, Whoop, Oura):** The rider's chat app reads recent records using the rider's own login and calls `log_activity` (single or bulk) or `log_measurement`. Each call saves normalized metrics alongside `source`, `source_record_id`, `raw_payload`, `ingested_at`, and `actor = 'host_assistant'`. Duplicate records are skipped via `(user_id, source, source_record_id)` and start-time/duration/distance matching.
2. **Manual chat logging:** The rider tells the coach about a ride, weight, sleep, or nutrition entry. `log_activity` / `log_measurement` saves `source = 'manual'`, `actor = 'rider'`, and the exact tool input as `raw_payload`.
3. **30/15 Coach phone app bridge:** When a phone session writes to `public.workout_sessions`, the `trg_bridge_workout_session_to_activity` trigger upserts a normalized row in `public.activities` with `source = 'thirty_fifteen'`, `actor = 'system'`, and `raw_payload = to_jsonb(new)`.
4. **Email replies:** Inbound replies to daily loop emails are parsed in memory (raw email bodies are intentionally never stored for privacy), normalized into activities/measurements, and logged as `email_received` metadata in `daily_loop_sends` and `audit_events`.

### 3.2 Append-Only Audit Trail (`public.audit_events`)

Every state-changing or security-relevant event appends one immutable row to `public.audit_events`:

- **Auth & onboarding:** `first_connect`, `sign_in` (debounced to once per 30 min), `oauth_authorized`, `welcome_shown`
- **Profile & planning:** `profile_updated`, `local_rides_city_saved`, `goal_saved`, `event_saved`, `plan_adjusted`, `preferences_updated`
- **Data ingestion & sources:** `activity_logged`, `measurement_logged`, `source_connect_started`, `source_disconnected`
- **Communications:** `email_sent`, `email_received`
- **Data rights:** `export_requested`, `delete_previewed`

RLS grants `authenticated` only `SELECT` and `INSERT` on their own rows. `trg_audit_events_append_only` blocks all `UPDATE` statements unconditionally and blocks `DELETE` statements unless `app.deleting_account = 'on'` is set inside the account-deletion transaction (or `supabase_auth_admin` cascades a user delete).

### 3.3 Generic Observation Model (`public.measurements` + `public.measurement_types`)

Instead of creating a new table for every wearable or metric (sleep, HRV, weight, nutrition, soreness, hydration), all non-ride time-series observations live in `public.measurements` keyed by an open lowercase `type_code`. Known types are documented with canonical units and plausible ranges in the read-only `public.measurement_types` catalog. New sources can write immediately with `source`, `source_record_id`, `raw_payload`, and `metadata` without requiring a migration.

### 3.4 Data Rights: Export & Delete

- **Export (`export_my_data`):** Logs `export_requested` first so the request itself appears in the archive, then queries all 22 user-owned tables scoped strictly to `userId`, strips `encrypted_credentials` from `external_connections`, builds `data.json` (`pedalcrew-export` v2) + 11 CSV files + `README.txt`, uploads the ZIP to private bucket `pedalcrew-exports/{userId}/exports/...`, and returns a 24-hour signed URL.
- **Delete (`delete_my_data`):** Two-step confirmation (`confirm: false` previews counts and logs `delete_previewed`; `confirm: true` runs `executeAccountDeletion`). Deletion executes in strict order: (1) recursively list and remove all Storage objects in `pedalcrew-exports/{userId}/`, (2) call `delete_user_cloud_data(p_uid)` which sets `app.deleting_account = 'on'` and clears all 22 tables (unlinking `devices` so anonymous phone installs stay intact), (3) delete the `auth.users` row via the Auth Admin API.

---

## 4. What We Changed vs. What Is Deferred

### Implemented Now
- Migration `supabase/migrations/20261231235900_data_audit_provenance_rights.sql` applied to `fcunibywhitwynpfxvuu`:
  - Created `public.audit_events` with RLS and `trg_audit_events_append_only`.
  - Added `raw_payload`, `ingested_at`, `actor` and open `source` check to `public.activities`; updated `bridge_workout_session_to_activity()` and revoked its public execute grants.
  - Created `public.measurement_types` (18 seeded metrics) and added `source_record_id`, `ingested_at`, `raw_payload`, `metadata`, `actor`, `updated_at`, and dedupe unique index to `public.measurements`.
  - Widened `external_connections.provider` to open lowercase snake_case.
  - Updated `delete_user_cloud_data(uuid)` and `delete_my_account()` to set `app.deleting_account = 'on'` and delete `audit_events` + all Pedal Crew and 30/15 tables.
- Single source of truth `apps/mcp/lib/dataRights/userTables.ts` + complete v2 `exportZip.ts` + Storage-aware `deleteAccount.ts`.
- Wired audit logging and `raw_payload` preservation into `handler.ts`, `store.ts`, `tools.ts`, `normalize.ts`, `connection-notice/route.ts`, and `resend.ts`.
- Added migration-parsing coverage guard test `apps/mcp/tests/dataRightsCoverage.test.ts`.

### Deferred (Not Needed Yet)
- **Private IP/geo fraud request log (`private.request_log`):** RightAge tracks raw IP/country/device hashes for fraud detection. Pedal Crew is free, OAuth-authenticated through hosted chat apps, and has zero paid/fraud surface today; `public.audit_events` covers product and security provenance cleanly without storing raw IPs.
- **Per-tool OAuth scope matrix (`mcp_app_permissions`):** All Pedal Crew tools currently run under the rider's single OAuth grant; granular per-tool read/write toggles can be added later if third-party apps request read-only access.
- **RLS `(select auth.uid())` initplan optimization on legacy 30/15 tables & uncovered FK indexes:** Minor performance advisor warnings on zero-row tables; safe to batch in a future perf polish pass once user volume exists.
- **Bulk `log_measurement` array input:** Single-item `log_measurement` with `source_record_id` dedupe is live; adding a batch `measurements[]` parameter (mirroring `log_activity`) is straightforward when Withings/Whoop/Oura pulls are added.

---

## 5. Reference: Complete Table Inventory (`fcunibywhitwynpfxvuu`)

### 5.1 Pedal Crew User-Owned Tables (15)

| Table | Purpose | RLS | In Export (`data.json` key) | In Delete |
|---|---|---|---|---|
| `public.rider_profiles` | Rider preferences, thresholds, city, onboarding state | Yes (forced) | `rider_profiles` (+ `profile`) | Deleted |
| `public.activities` | Normalized rides + channel flags + `raw_payload`, `ingested_at`, `actor` | Yes (forced) | `activities` | Deleted |
| `public.activity_power_curve` | Canonical 5s–7200s peak power points per ride | Yes (forced) | `activity_power_curve` | Deleted |
| `public.activity_laps` | Per-lap splits for rides | Yes (forced) | `activity_laps` | Deleted |
| `public.daily_training_load` | Materialized CTL / ATL / TSB daily rollup | Yes (forced) | `daily_training_load` | Deleted |
| `public.measurements` | Extensible observations (weight, sleep, HRV, nutrition) + `raw_payload` + dedupe | Yes (forced) | `measurements` | Deleted |
| `public.goals` | Multi-goal tracking (FTP, event distance, weight) | Yes (forced) | `goals` | Deleted |
| `public.events` | Scheduled races, fondos, and club rides | Yes (forced) | `events` | Deleted |
| `public.training_plans` | Weekly training plan headers | Yes (forced) | `training_plans` | Deleted |
| `public.plan_days` | Daily prescribed sessions and fuel day types | Yes (forced) | `plan_days` | Deleted |
| `public.external_connections` | Provider status rows (`encrypted_credentials` redacted on export) | Yes (forced) | `external_connections` | Deleted |
| `public.daily_loop_prefs` | Brief time, email fallback, pause state, `last_ride_sync_at` & `last_ride_sync_source` | Yes (forced) | `daily_loop_prefs` | Deleted |
| `public.daily_loop_sends` | Outbound/inbound email metadata & idempotency (no raw email bodies) | Yes (forced) | `daily_loop_sends` | Deleted |
| `public.mcp_write_idempotency` | Tool write idempotency cache (`client_id`) | Yes (forced) | `mcp_write_idempotency` | Deleted |
| `public.audit_events` | Append-only event & audit log (trigger-enforced) | Yes (forced) | `audit_events` | Deleted (`app.deleting_account='on'`) |

### 5.2 Shared 30/15 Coach User-Owned Tables (7)

| Table | Purpose | RLS | In Export (`data.json` key) | In Delete |
|---|---|---|---|---|
| `public.profiles` | 30/15 phone rider profile (`id = auth.users.id`) | Yes | `thirty_fifteen_profiles` | Deleted |
| `public.devices` | Phone install records | Yes | `thirty_fifteen_devices` | Unlinked (`user_id = null`) |
| `public.app_events` | Sparse 30/15 phone analytics | Yes | `thirty_fifteen_app_events` | Deleted |
| `public.workout_sessions` | Finished 30/15 phone workouts (bridged to `activities`) | Yes | `thirty_fifteen_workout_sessions` | Deleted |
| `public.app_feedback` | Rider feedback notes from phone app | Yes | `thirty_fifteen_app_feedback` | Deleted |
| `public.connections` | 30/15 provider link status | Yes | `thirty_fifteen_connections` | Deleted |
| `public.imported_activities` | 30/15 imported provider rides | Yes | `thirty_fifteen_imported_activities` | Deleted |

### 5.3 Shared Catalog Tables (1, non-user-owned)

| Table | Purpose | RLS |
|---|---|---|
| `public.measurement_types` | Read-only catalog of 18 canonical observation types, units, and plausible ranges | Yes (public read-only) |
