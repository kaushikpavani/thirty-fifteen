# Pedal Crew — Ride Options (Routes & Clubs) UX Spec

> Source of truth for Pedal Crew’s unified **Ride Options** system: plan-matched organized rides, local club group rides, and solo routes inside hosted chat apps.

---

## 1. The Big Picture

A list of popular trails near you is nice to have, but it does not get you to your goal. **“Saturday’s plan is a 3-hour endurance ride, and here are three ways to do it”** does.

Ride Options turns every upcoming key workout — especially weekend endurance, hill, and long rides — into concrete, ready-to-ride choices tailored to the rider’s plan, history, location, and riding discipline. It unites three things riders actually do:

1. **Organized rides** (e.g., regional club series or charity rides that often require registering ahead).
2. **Club group rides** (regular rides with a local crew or the rider’s own club).
3. **Solo routes** (popular public routes from Strava route suggestions or Ride with GPS, plus routes the rider has already ridden).

### Core Product Rules
- **Serves the training plan:** Every suggestion maps to an upcoming workout on the rider’s plan on distance/duration, climbing, and surface — never a disconnected trail directory.
- **Push + Pull, hosted chat apps only:** Works proactively as a scheduled routine (**Wednesday evening Weekend Preview**, with a light **Friday nudge** only if nothing is picked yet) and on demand whenever the rider asks (e.g., *“What’s the plan? Suggest three plans for this weekend.”*).
- **Zero crawling on Pedal Crew’s side, zero passwords:** The rider’s own hosted chat app performs web searches, checks club calendars, and opens Strava/Garmin in the rider’s own signed-in browser. Pedal Crew stores public club links, ranks options against the plan and history, learns preferences, and renders the card.
- **Strict ride-type filter:** A road rider never sees gravel or mountain-bike options; a mountain biker never sees road group rides.
- **Card speaks for itself (zero duplication):** Full card data rides in `_meta['pedalcrew/view']`, with a compact model-readable summary in `content[0].text` so scheduled push runs without a card on screen still relay every option cleanly.
- **Only mention what exists; no nagging:** Never comment on missing sensors or missing data. Empty states offer helpful next steps (widen to 30 days, try solo routes, or set up the Wednesday preview).

---

## 2. How Suggestions Match the Plan & Rider

### Workout-to-Option Fit
When Pedal Crew prepares options for a workout on `plan_days`, it scores and explains each candidate against that day’s intent:
- **Hard / hill workout** → climbing routes or hilly group rides; calls out elevation gain.
- **Long / endurance workout** → distance and duration match; favors steady loops or organized rides near target mileage.
- **Easy / recovery workout** → flat, quiet, low-stress routes (e.g., paved multi-use trails).
- **Moderate / tempo workout** → rolling routes or steady club pace groups.

Every option includes a **one-line “Why it fits”** note that references the rider’s own ride history whenever possible (for example: *“Matches Saturday’s 3 h endurance ride — like your Lake Sammamish loop (31 mi), with extra climbing for your goal”*).

### Option Mix & Preference Learning
Each rider has their own natural mix across **organized**, **club**, and **solo** rides:
- Picking an option via `pick_ride_option` records a row in `ride_option_picks` and updates `rider_profiles.ride_mix_prefs`.
- Future rankings boost the option kinds the rider chooses most, while still offering variety when multiple kinds are available.
- A mountain biker who always picks solo routes naturally sees solo routes first; a road rider who alternates between club rides and organized events sees both at the top.

### Strict Ride-Type Filter (`road` | `gravel` | `mtb` | `mixed`)
- **Inferred first, asked lazily:** Pedal Crew infers `ride_type` from logged activity history (`sport`, `raw_payload.sport_type`, bike/gear names) and Strava/local club memberships.
- **One-tap ask only when unknown:** If a rider has no rides and no saved `ride_type`, `get_ride_options` renders a compact one-tap picker (**Road** · **Gravel** · **Mountain** · **Mix**) and saves the choice with `ride_type_source = 'rider'`.
- **Enforced on server:** `show_ride_options` strictly filters both standalone `options` and every leg inside `plans`. Wrong-surface items (or items whose title/notes signal another surface, such as “singletrack” or “gravel” for a `road` rider) are dropped before rendering.

---

## 3. Shared Club Directory & Private Membership

Pedal Crew never maintains a hand-curated global list of clubs — it would go stale immediately. Instead, **chat apps discover clubs and Pedal Crew remembers them per area**:

1. **First search in an area:** When `get_ride_options` (or `find_local_rides`) runs for a city with no clubs in `local_clubs`, it instructs the host assistant to search the web for local `{ride_type}` clubs, bike-shop rides, and organized ride calendars near that city, then save the real public URLs via `add_club`.
2. **Reuse across riders:** The next rider in that area immediately gets the saved `known_clubs` list and their `calendar_url` links, so their assistant skips discovery and checks calendars directly.
3. **30-day freshness:** Each club carries `last_verified_at`. Any entry older than **30 days** is flagged `stale: true` so the next host run re-verifies its calendar URL and refreshes `last_verified_at`.
4. **“I ride with X” (private membership):** A rider can tell their assistant *“I ride with Element in Redmond”* at any time. `add_club({ ..., is_member: true })` adds the public club metadata to `local_clubs` (if not already present) and saves the rider’s private membership in `rider_club_memberships` (protected by per-user RLS, included in data export and account deletion). Strava clubs observed during ride sync are also recorded here.

---

## 4. Push & Pull Flows

### Push — Wednesday Weekend Preview (+ Optional Friday Nudge)
Friday is often too late to register for organized rides. The recommended routine runs on **Wednesday at 18:00 local**:
- Calls `get_ride_options({ scope: "weekend", include_plans: true })`.
- Checks known club calendars (re-verifying stale entries), finds organized rides, club group rides, and solo routes matched strictly to the rider’s `ride_type` and weekend workouts.
- Calls `show_ride_options` with 3 complete weekend plans (e.g., **Organized**, **Group / Club**, **Solo**) plus individual workout options.
- **Light Friday nudge (Friday 12:00 local):** Calls `get_ride_options({ scope: "weekend" })` and checks `has_weekend_pick`. If the rider already picked an option or plan, it skips quietly without messaging. Only if nothing is picked yet does it send a brief one-line reminder.
- Surfaced in `get_sync_status.recommended_routines`, on the **All set** onboarding card, and mentioned briefly in the Sunday weekly email.

### Pull — On-Demand Weekend Plans & Workout Ideas
At any time, the rider can ask:
- *“What’s the plan? Suggest three plans for this weekend.”*
- *“Give me a hilly road route for Saturday’s workout.”*
- *“I ride with Element in Redmond — include their rides.”*

The assistant calls `get_ride_options` → gathers fresh calendar/route candidates → calls `show_ride_options`. Tapping **Pick this plan** or **Pick for plan** calls `pick_ride_option`, which:
1. Records the pick in `ride_option_picks` and updates `ride_mix_prefs`.
2. Adds dated organized/club rides to `events` (reusing `add_event` semantics) and updates the corresponding `plan_days` workout (reusing `adjust_plan` semantics).
3. Optionally hands off to the host assistant to open the registration page (**Register me**) or save a solo route to Strava/Garmin (**Save to Strava / Garmin**).

---

## 5. Card States (`ui://pedalcrew/ride-options`)

| State | Trigger | What Renders | Primary Actions |
|---|---|---|---|
| `needs_ride_type` | No saved or inferred `ride_type` and no rides yet | One-tap discipline picker: Road · Gravel · Mountain · Mix | Tap calls `get_ride_options({ ride_type })` |
| `needs_city` | No saved home city and host did not pass location | Compact city input with timezone suggestion | Submit calls `get_ride_options({ city, location_source: "rider" })` |
| `search_brief` | Ready for host to check calendars & routes | Target workouts, strict ride type badge, known clubs (with stale badge if >30d), and host checklist | Assistant runs searches/browser checks and calls `show_ride_options` |
| `plans` / `results` | `show_ride_options` with plans and/or options | 3 alternative weekend plan cards (when `plans` provided) and/or per-workout option cards with kind badge, distance, climbing, and one-line *Why it fits* | **Pick this plan** / **Pick for plan** · **Register me** · **Save to Strava / Garmin** |
| `empty` | No matching options in window | Clear empty state with no nagging | **Widen to 30 days** · **Try solo routes** · **Set up Wednesday preview** |

---

## 6. Tool API Reference

| Tool | Purpose | Key Inputs | Key Outputs |
|---|---|---|---|
| `get_ride_options` | Plan-linked search brief for host assistant | `scope` (`weekend` | `week` | `date`), `date?`, `city?`, `lat?`, `lon?`, `location_source?`, `save_as_home?`, `ride_type?`, `count?`, `include_plans?` | `target_workouts`, `strict_ride_type`, `known_clubs` (with `stale`), `my_clubs`, `past_routes`, `mix_preferences`, `has_weekend_pick`, `host_instructions`, `recommended_preview_routine` |
| `show_ride_options` | Filter, rank, explain, persist & render options/plans | `city`, `scope?`, `ride_type?`, `options[]`, `plans[]?`, `window?` | Strictly filtered & ranked `plans` and `options` with `why_it_fits`, `rejected_ride_type_count`, card view `ride-options`, model-readable summary |
| `pick_ride_option` | Commit a picked option or multi-day weekend plan | `plan_date`, `option_kind`, `title`, `legs[]?`, `register_with_host?`, `save_route_to_device?` | Persisted pick(s), updated `ride_mix_prefs`, updated `plan_days` / `events`, optional host handoff for registration or Strava/Garmin route save |
| `add_club` | Save discovered clubs to shared directory and/or mark rider membership | Single club fields or `clubs[]`, `city?`, `is_member?` | Saved/refreshed `local_clubs` rows + private `rider_club_memberships` when `is_member: true` |
| `find_local_rides` / `show_local_rides` | Back-compatible local rides tools | Existing schema preserved | Now enriched with shared `local_clubs` and `ride_type` filter |

---

## 7. Data Model, RLS & Data Rights

| Table | Scope | RLS Policy | Export & Delete Coverage |
|---|---|---|---|
| `public.local_clubs` | Shared per-area catalog (public club names & URLs only) | `ENABLE + FORCE RLS`; `SELECT` to `authenticated`; writes via `service_role` | Catalog table (not user-owned; listed in `CATALOG_TABLES`) |
| `public.rider_club_memberships` | Private per-rider club memberships | `ENABLE + FORCE RLS`; `ALL` to `authenticated` where `(select auth.uid()) = user_id` | Included in `export_my_data` (`rider_club_memberships`) and `delete_user_cloud_data` |
| `public.ride_option_picks` | Private per-rider pick history for preference learning | `ENABLE + FORCE RLS`; `ALL` to `authenticated` where `(select auth.uid()) = user_id` | Included in `export_my_data` (`ride_option_picks`) and `delete_user_cloud_data` |
| `public.rider_profiles` (new cols) | `ride_type`, `ride_type_source`, `ride_type_inferred_from`, `ride_mix_prefs` | Existing owner-only RLS | Included automatically in `rider_profiles` export & delete |
