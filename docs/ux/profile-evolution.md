# Profile Evolution & Setup Versioning — UX & Engineering Spec

## 1. Big Picture

Existing riders should **never** be asked to redo onboarding or reconnect their ride accounts when Pedal Crew’s setup questions evolve.

Setup questions are only a 30-second shortcut for new riders. Every coaching feature in Pedal Crew already works with missing data (using safe defaults and transparent fallbacks), and any new profile field introduced after a rider onboarded is filled through a strict four-step ladder:

1. **Convert** — translate old answers into the current data shape automatically on read, preserving the original value in metadata and logging an audit event.
2. **Infer** — derive missing fields from the rider’s rides, streams, clubs, timezone, and health observations before ever asking a question. Never overwrite a rider-supplied value.
3. **Ask once, in context** — if a feature the rider actually uses genuinely benefits from a missing field and inference failed, surface a single one-tap question inside that feature’s card (at most **one question per day** across all surfaces).
4. **Respect skips** — skipping a question suppresses it for **30 days**; skipping the same question **twice** suppresses it forever.

Connections and ride-account statuses (`external_connections`, `ride_account_statuses`) live in separate tables from profile answers and are never reset or modified by profile evolution.

---

## 2. Setup Versions

Every rider profile records `setup_version` (`integer`, nullable while onboarding is incomplete) when onboarding finishes:

| Version | Commit | What changed |
|---|---|---|
| **1** | Original | Initial onboarding (free-text / road-oriented goals like *"Ride my first 60-mile ride"*, weekly hours, no age/sex) |
| **2** | `ed20893` | Single-card Quick Setup with optional `age_range` and `sex` |
| **3** | `bcf3a9a` | Bike-neutral outcome goals (`ride_farther`, `get_faster`, `train_event`, `fitter_healthier`, `ride_enjoy`), `How far?` follow-up, and first ride idea |
| **4** | `4d0bc4e` | Defaults-on after onboarding (morning brief, evening ride check + pre-ride brief, Wednesday weekend preview, and ride account automation on by default) |

### Backfilling Existing Riders
On migration, any rider with `onboarding_completed_at IS NOT NULL` and `setup_version IS NULL` is backfilled deterministically from their stored data:
- **v4** if they already have a v3+ canonical goal (`measure_params ? 'onboarding_goal'` or canonical `measure`) and completed onboarding on or after the defaults-on rollout.
- **v3** if they have a v3+ canonical goal.
- **v2** if they have `age_range` or `sex` set.
- **v1** otherwise.

`whats_new_seen_version` is initialized to `setup_version` for backfilled riders (and to `CURRENT_SETUP_VERSION` for brand-new riders who complete onboarding at the current version).

---

## 3. Automatic Conversion (Lazy Upgrade on Read)

When a rider on an older setup version calls `get_today_brief` or `get_ride_options`, Pedal Crew runs `convertLegacyProfileData` before building the response:

- **Legacy goal strings → canonical goal kinds & target distance**: reuses `classifyGoal()` and `parseGoalDistance()` from `@pedalcrew/coach-core`. For example, `"Ride my first 60-mile ride"` (saved as `measure: "event"`, `measure_params: {}`) is converted in place to:
  - `title`: `"Ride farther — 60 miles"`
  - `measure`: `"distance"`
  - `measure_params`: `{ onboarding_goal: "ride_farther", target_distance_value: 60, target_distance_unit: "mi", legacy_title: "Ride my first 60-mile ride", converted_from_version: 1 }`
- **Idempotent & auditable**: runs once per legacy record; once `measure_params.onboarding_goal` and canonical `measure` are present, subsequent reads are no-ops. Every conversion writes a `profile_auto_converted` event to `audit_events` and tags `field_provenance` with `source: "converted"`.

---

## 4. Infer First & Provenance Rules

Every profile field tracks its provenance in `rider_profiles.field_provenance` (`jsonb`):
`{ source: "rider" | "inferred" | "converted" | "default", inferred_from?: string, updated_at: string }`.

- **Rule 1 (Infer before asking):** Before selecting any backfill question, Pedal Crew runs `infer(ctx)` for every missing field. Examples:
  - `ride_type` from ride titles/sports/elevation (`inferRideTypeFromHistory`) or club memberships (`inferRideTypeFromClubs`).
  - `weight_kg` from the latest `weight_kg` row in `public.observations`.
  - `ftp_w` from the best recent `eftp_w` / `peak_20m_w * 0.95` across power activities or `ftp_w` observation.
  - `max_hr_bpm` from the highest realistic `max_hr_bpm` (140–225 bpm) across HR activities or `max_hr_bpm` observation.
  - `weekly_commitment` from average weekly ride hours over the past 28 days (when ≥ 3 rides exist).
  - `units` from rider `timezone`.
  - `city` from saved club areas or local ride results.
- **Rule 2 (Never overwrite rider answers):** If a field already has a value or `field_provenance[field].source === "rider"`, inference never overwrites it. Any answer saved via `set_profile` or a one-tap question updates provenance to `source: "rider"`.

---

## 5. One-Question Slot & Skip Rules

### UX Behavior
- **Card surface (`today-brief`, `ride-options`):** A compact, single-row tile at the bottom of the card (above the primary action buttons) with:
  - A short question (e.g., *"What’s your age range?"*) and a 1-line reason (*"Sharpens your heart-rate zones."*).
  - One-tap option buttons + a subtle **Skip** button.
  - Every button calls `tools/call` → `set_profile` directly (never a bare `ui/message`) and replaces only the question tile inline with a brief confirmation (e.g., *"Saved — 40–49."* or *"Got it — we won’t ask again for a month."*), with a **Retry** option on error.
- **No-card hosts:** The question and options appear in the model-readable `text` fallback only. When a card renders, `cardText` never repeats the question or options.

### Guardrails
- **At most 1 question per day across all surfaces:** Checked against `profile_question_log.asked_date = riderToday` (in the rider’s local timezone). If a rider answered or skipped any question today on `today_brief`, `ride_options` will not ask another question today. Re-opening the same brief on the same day keeps the same pending question without swapping to a second one.
- **Feature relevance:** A field is only eligible when its `context_triggers` include the active surface, its `features` match what the rider uses, it is still missing after inference, and it has not been suppressed.
- **Skip cadence:**
  - **1st skip:** `skip_count = 1`, `next_eligible_at = now() + 30 days`, `permanently_suppressed = false`.
  - **2nd skip:** `skip_count = 2`, `next_eligible_at = null`, `permanently_suppressed = true` (never asked again).

---

## 6. One-Time "What’s New" Line

Riders with `onboarding_completed_at IS NOT NULL` and `(whats_new_seen_version ?? setup_version ?? 0) < CURRENT_SETUP_VERSION` receive a **single, one-line** *"What’s new"* note at the top of their next `get_today_brief` card (drawn from `WHATS_NEW_CHANGELOG` in `profileFields.ts` for the latest unseen version).

- It is **never** a modal, interstitial, or separate screen.
- As soon as it is included in the brief, `rider_profiles.whats_new_seen_version` is updated to `CURRENT_SETUP_VERSION` and a `whats_new_shown` audit event is recorded, so it appears exactly once.

---

## 7. Connections Stay Separate

Profile evolution never reads, modifies, or resets `external_connections` or `ride_account_statuses`. Updating `setup_version`, converting legacy goals, inferring fields, or skipping questions cannot disconnect Strava, Garmin Connect, Ride with GPS, or Intervals.icu.

---

## 8. Technical Reference

### Field Registry (`apps/mcp/lib/mcp/profileFields.ts`)

| Field ID | Introduced | Features | Context Triggers | Inference Source | One-Tap Question |
|---|---|---|---|---|---|
| `goal` | v1 | `plan`, `today_brief` | — | Active goal in `goals` | — |
| `goal_type` | v3 | `plan`, `ride_options` | — | `classifyGoal()` on goal title | — |
| `target_distance` | v3 | `plan`, `fueling` | — | `parseGoalDistance()` on goal title | — |
| `target_date` | v1 | `plan` | — | Active A-priority event date | — |
| `weekly_commitment` | v1 | `plan`, `today_brief` | `today_brief` | 28-day average ride hours (≥ 3 rides) | 3–4 h · 5–6 h · 7–9 h · 10+ h |
| `age_range` | v2 | `hr_zones`, `plan` | `today_brief` | — | Under 30 · 30–39 · 40–49 · 50–59 · 60+ |
| `sex` | v2 | `hr_zones`, `fueling` | `today_brief` | — | Female · Male · Prefer not to say |
| `ride_type` | v3 | `ride_options`, `local_rides` | `ride_options`, `today_brief` | Ride history + club memberships | Road · Gravel · Mountain · Mix |
| `city` | v1 | `local_rides`, `ride_options`, `pre_ride_brief` | — | Club memberships / local ride results | — |
| `weight_kg` | v1 | `fueling`, `power_zones` | — | Latest `weight_kg` observation | — |
| `ftp_w` | v1 | `power_zones`, `plan` | — | Best recent `eftp_w` / 20m power / `ftp_w` observation | — |
| `max_hr_bpm` | v1 | `hr_zones` | — | Max realistic HR across activities / observation | — |
| `units` | v1 | `units`, `today_brief`, `ride_options` | — | `inferUnitSystemFromTimezone()` | — |

### Database Schema (`supabase/migrations/20270102003000_profile_evolution.sql`)

- **`public.rider_profiles` additions:**
  - `setup_version integer`
  - `whats_new_seen_version integer`
  - `field_provenance jsonb not null default '{}'::jsonb`
- **New table `public.profile_question_log`:**
  - Primary key `id uuid`, unique `(user_id, field_id)`
  - Tracks `surface`, `status` (`shown` / `answered` / `skipped`), `asked_date`, `shown_count`, `skip_count`, `last_shown_at`, `last_skipped_at`, `next_eligible_at`, `permanently_suppressed`, `answered_at`, `answer_value`.
  - RLS enabled and forced (`TO authenticated`, `(select auth.uid()) = user_id` for SELECT/INSERT/UPDATE/DELETE).
  - Registered in `apps/mcp/lib/dataRights/userTables.ts`, exported in `export_my_data`, and deleted in `public.delete_user_cloud_data(uuid)`.

### Tool Contract Additions
- `set_profile` accepts optional:
  - `answer_question_field`: field id answered from a card’s quick-question row.
  - `skip_question_field`: field id skipped from a card’s quick-question row (triggers 30-day / permanent skip rule without changing profile fields).
  - `question_surface`: `'today_brief' | 'ride_options' | 'local_rides' | 'pre_ride_brief'`.
