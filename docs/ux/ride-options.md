# Pedal Crew — Ride Options & Prescriptions (Routes, Clubs & How to Ride It) UX Spec

> Source of truth for Pedal Crew’s unified **Ride Options** and **Ride Prescriptions** system: plan-matched organized rides, local club group rides, solo routes, and personalized execution targets inside hosted chat apps.

---

## 1. The Big Picture

Picking a route or group ride is only half the coaching job. A rider also needs to know **how to ride it** so it delivers the training effect on their plan: *“Saturday’s plan is a 3-hour endurance ride. Join Cascade’s Steady group (12–14 mph), stay under 175 W on the flats, spin easy on climbs, and take 60 g carbs/hr.”*

Ride Options + Prescriptions turns every upcoming workout — whether picked from a 3-plan weekend comparison, a club calendar, a solo route, or a plain plan day — into an actionable ride brief, then closes the loop after the ride by comparing what happened against the prescription and adapting next week.

### Core Product Rules
- **Serves the training plan:** Every suggestion and prescription maps to an upcoming workout’s intent (recovery, endurance, tempo, intervals/climbing, event).
- **Only show metrics the rider actually has (zero sensor nagging):** Targets use power zones/watts when FTP is known or estimable from power history (labeled as an estimate), else HR zones (measured or age-based max HR), else RPE plus a terrain-matched speed range drawn from the rider’s own recent rides. Never mention missing sensors.
- **Push + Pull, hosted chat apps only:** Works proactively via the **Wednesday 18:00 Weekend Preview** routine (+ quiet Friday 12:00 check only if nothing is picked yet) and on demand whenever the rider asks.
- **Zero crawling on Pedal Crew’s side, zero passwords:** The rider’s chat app reads public club calendars, event pace categories, and route segments (or Strava/Garmin in the rider’s logged-in browser). Pedal Crew stores public club links, ranks options, builds prescriptions, evaluates adherence, and renders cards.
- **Strict ride-type filter:** Road riders never see gravel or MTB options; mountain bikers never see road group rides.
- **Card speaks for itself (zero duplication):** Full card data travels in `_meta['pedalcrew/view']`, with a compact model-readable summary in `content[0].text` so cardless push runs relay every target cleanly.

---

## 2. How Suggestions Match the Plan & Rider

### Option Mix & Preference Learning
Each key workout gets a mix of **organized rides**, **club group rides**, and **solo routes**, each with a one-line **“Why it fits”** referencing the rider’s own history when possible. Picks via `pick_ride_option` are stored in `ride_option_picks` and update `rider_profiles.ride_mix_prefs` so future rankings boost the kinds the rider prefers.

### Strict Ride-Type Filter (`road` | `gravel` | `mtb` | `mixed`)
Inferred automatically from logged activity history (`sport`, `raw_payload.sport_type`, bike/gear names) and Strava/local club memberships. Asked via a one-tap picker (**Road** · **Gravel** · **Mountain** · **Mix**) only when unknown (no rides yet), and enforced strictly on the server for all standalone options and weekend plan legs.

---

## 3. Ride Prescriptions — How to Ride It

Every picked ride (`pick_ride_option`) and every non-rest workout on the plan (`get_plan`, `get_today_brief`, and previewed on `show_ride_options`) carries a structured **Ride Prescription**:

### Metric Hierarchy (Defaulting to Rider’s Units)
1. **Power (when FTP is known or estimable):** Uses `rider_profiles.ftp_w`, or estimates FTP from recent power rides (`0.95 × peak_20m_w`, `eftp_w`, or `np_w`) and explicitly labels it *(est. FTP)*. Expresses targets as zone + watt range (e.g., `Z2 · 150–175 W`).
2. **Heart Rate (when no power data exists):** Uses measured `max_hr_bpm` or coach-core’s age-based estimate (`208 − 0.7 × age`, labeled as age-estimated) to give zone + bpm range (e.g., `Z2 · 122–141 bpm`).
3. **RPE + Terrain-Matched Speed (when neither power nor HR exists):** Computes a realistic speed range in the rider’s units (`mph` or `km/h`) from their own recent outdoor rides on similar terrain (**flat** < 40 ft/mi vs **hilly** ≥ 40 ft/mi), paired with an RPE target (e.g., `RPE 4–5/10 · 14.0–15.5 mph`).

### Solo Routes & Plain Plan Days (Structured Blocks + Segment Placement)
- Matched to the day’s workout intent:
  - **Easy / Recovery:** Z1–Z2 conversational spin; stay capped on flats and climbs.
  - **Long / Endurance:** Steady Z2 aerobic work; controlled cadence on climbs.
  - **Moderate / Tempo:** Z2 warmup + sustained Z3 tempo blocks + Z2 cooldown.
  - **Hard / Intervals:** Z2 warmup + structured Z4/Z5 efforts (e.g., `3×5 min` or `4×4 min`) + easy recovery.
- **Segment placement:** When the host supplies route `segments[]` (`name`, `distance`, `grade_pct`, `elevation`), Pedal Crew places tempo or interval blocks onto the best-matching climb/segment (e.g., *“On Zoo Hill (6.5%): do 3×5 min at 235–260 W, easy spin between”*).

### Organized & Club Rides (Pace Group Selection + Guardrails)
- When the host reads an event’s real pace categories from the event page (e.g., Cascade Bicycle Club’s Easy <10, Leisurely 10–12, Steady 12–14, Moderate 14–16, Brisk 16–18, Vigorous 18–20 mph — always read from the real page, never invented) and passes `pace_groups[]`, Pedal Crew recommends the best group using:
  - The rider’s recent outdoor speeds on similar terrain (stepping down on hilly routes), and
  - The day’s training intent (**easy day → one group slower** even if the rider can ride faster; **repeatedly over-cooked Z2 history → one group calmer**).
- **Guardrails & Fueling:** Every organized/club ride prescription includes clear guardrails in the rider’s available metric (e.g., *“Stay under 175 W on the flats; OK to drift higher on climbs; don’t chase surges”*) plus a duration-matched fueling and hydration cue.

---

## 4. Post-Ride Adherence & Next-Week Adaptation

When a ride is logged or its original FIT/GPX/TCX file is uploaded (`log_activity` / `/api/activities/upload`), `postRideNote.ts` checks for a prescription on that date:
- **One-line comparison:** Compares actual time-in-zones (or avg power/HR, or avg speed vs chosen pace group) against the prescription target and appends a concise `adherence_line` (e.g., *“Prescription check: on target — 81% of your ride sat in Z2”* or *“Prescription check: ran hot — 192 W avg vs 150–175 W Z2 target”*).
- **Stored adherence:** Saves `adherence_status` (`on_target` | `over_cooked` | `under_target`), `adherence_summary`, and `adherence_detail` on `ride_option_picks`.
- **Next-week adaptation:** When recent endurance/easy rides were repeatedly `over_cooked` (≥ 2 recent rides), `generateWeeklyPlan` and `buildRidePrescription` automatically nudge the next week’s guidance (tighter flat-road cap / recommending one pace group calmer on group rides).

---

## 5. Shared Club Directory & Push/Pull Rhythm

- **Shared per-area `local_clubs` directory:** Chat apps discover public clubs on first search in an area and save them via `add_club`; later riders in that area reuse them; entries older than **30 days** trigger re-verification.
- **Private memberships (`rider_club_memberships`):** “I ride with X” or Strava clubs observed during sync are saved privately per rider (RLS, export, delete).
- **Push:** **Wednesday 18:00 Weekend Preview** routine (+ quiet Friday 12:00 check that skips silently if `has_weekend_pick` is true), surfaced in `get_sync_status.recommended_routines`, on the **All set** card, and mentioned in the Sunday weekly email.
- **Pull:** On-demand requests like *“Suggest three plans for this weekend”* or *“How should I ride Saturday’s Cascade ride?”*.

---

## 6. Tool API & Schema Reference

| Tool | Purpose | Key Inputs (incl. Prescription Fields) | Key Outputs |
|---|---|---|---|
| `get_ride_options` | Plan-linked search brief | `scope`, `date?`, `city?`, `ride_type?`, `count?`, `include_plans?` | `target_workouts` (with prescriptions), `strict_ride_type`, `known_clubs`, `my_clubs`, `past_routes`, `mix_preferences`, `has_weekend_pick`, `host_instructions` (incl. reading real `pace_groups` & route `segments`) |
| `show_ride_options` | Filter, rank, prescribe & render options/plans | `city`, `scope?`, `ride_type?`, `options[]` (each accepting optional `segments[]` & `pace_groups[]`), `plans[]?` | Strictly filtered & ranked `plans` / `options` each carrying a preview `prescription`, `why_it_fits`, `ride-options` card + model-readable summary |
| `pick_ride_option` | Commit picked option/plan with full prescription | `plan_date`, `option_kind`, `title`, `segments[]?`, `pace_groups[]?`, `legs[]?`, `register_with_host?`, `save_route_to_device?` | Persisted `ride_option_picks` (with `prescription`), updated `plan_days` (with `prescription`) & `events`, updated `ride_mix_prefs`, `week-plan` card + readable prescription summary |
| `add_club` | Save public clubs and/or private membership | Single club or `clubs[]`, `city?`, `is_member?` | Saved `local_clubs` + private `rider_club_memberships` |

### Data Model, RLS & Data Rights

| Table | Scope | Columns Added for Prescriptions | RLS & Data Rights |
|---|---|---|---|
| `public.local_clubs` | Shared per-area catalog | — | `ENABLE + FORCE RLS`; `SELECT` to `authenticated`; `CATALOG_TABLES` |
| `public.rider_club_memberships` | Private per-rider | — | Owner-only RLS; in `export_my_data` & `delete_user_cloud_data` |
| `public.ride_option_picks` | Private per-rider | `prescription jsonb`, `adherence_status`, `adherence_summary`, `adherence_detail jsonb`, `matched_activity_id` | Owner-only RLS; in `export_my_data` & `delete_user_cloud_data` |
| `public.plan_days` | Private per-rider | `prescription jsonb` | Owner-only RLS; in `export_my_data` & `delete_user_cloud_data` |
