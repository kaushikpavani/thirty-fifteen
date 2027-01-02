# Pre-Ride Briefing — UX & Engineering Spec

## 1. Purpose & Big Picture

Picking a ride is half the battle; showing up ready for it is the other half. Whether a rider asks in chat (*“How’s my tomorrow’s ride? How do I need to prep?”*) or receives a proactive briefing the evening before, Pedal Crew turns an upcoming key ride (picked organized/club ride, planned event, or long/key solo workout) into one crisp, calm, actionable briefing: **what the ride is, what the route and weather look like across the whole window, how to ride it, what to wear, what to do tonight, what to check on the bike, and how to handle the morning, warm-up, and fueling.**

This extends Pedal Crew’s existing day-before event brief (which previously sent a short plain-text email only for `events` rows) into a unified **pull + push** pre-ride briefing system across chat cards, chat-app routines, and rich HTML email — without duplicating logic or nagging riders about missing sensors or data.

### Core Principles
1. **Pull + Push, one source of truth.** `get_ride_brief({ date? })` builds the exact same `PreRideBrief` payload used by the chat card (`ui://pedalcrew/ride-brief`), the evening chat routine, and the server-side HTML email.
2. **Only show what exists.** Never comment on missing sensors, missing power meters, missing GPX tracks, or missing start locations. If electronic shifting or a power meter is known from the rider’s gear or ride history, include charging it in the bike check; otherwise omit it silently.
3. **Whole-ride weather, not a single daily high.** Weather is fetched from Open-Meteo (free, no key) at **start**, **midpoint**, and **expected finish** times — computed from route distance and the rider’s own expected speed (or chosen pace group). When route coordinates or a bearing exist, wind direction is translated into outward vs. return headwind/tailwind advice.
4. **Quiet when nothing changed.** The morning-of check (~90 min before rollout) speaks up **only** if rain, wind, or start temperature shifted materially since the evening-before briefing.
5. **Respect rider units, timezone, and email preferences.** Every distance, elevation, temperature, wind speed, and clock time uses the rider’s saved `unit_system` and `timezone`. Emails honor `pre_ride_email_enabled`, `paused_until`, Resend priority-2 quota, and per-ride idempotency.

---

## 2. Pull & Push Flows

### A. Pull (Rider asks in chat)
- Rider asks: *“How’s my tomorrow’s ride? How do I need to prep?”* or *“Brief me for Saturday’s Cascade ride.”*
- Host calls `get_ride_brief({ date? })`. If `date` is omitted, Pedal Crew selects tomorrow if it has a ride, otherwise the next key ride (picked option, planned event, or long/hard workout) within 7 days, falling back to tomorrow’s plan day.
- If the host knows extra details from an event page or route link (start time, meeting place, route URL, lat/lon points, climbs, refill stops), it can pass them directly to `get_ride_brief` or persist them via `update_ride_details`.
- Pedal Crew renders the **Pre-Ride Brief** card (`ui://pedalcrew/ride-brief`) and returns a model-readable summary prefixed with the standard no-repeat directive so the host never restates the card in chat text.

### B. Push 1 — Chat-App Routine (Evening before at ~18:00 local)
- Folded cleanly into the existing **Evening ride check** recommended routine (so the **All set** card stays uncluttered): after checking for today’s rides, if tomorrow has a key ride (long, event, organized/club, or picked ride), call `get_ride_brief` and send the rider the briefing in plain text.
- On the morning of a key ride (~90 min before start), a host routine can call `get_ride_brief({ date: today, check_morning_update: true })` and message the rider **only** if `morning_weather_change.changed` is `true`.

### C. Push 2 — Rich HTML Email (Evening before at ~18:00 local + optional Morning-of Alert)
- Sent by the existing hourly `/api/cron/daily-loop` runner via Resend (`Pedal Crew Coach <coach@mail.heypedalcrew.com>`, `kind: 'event_brief'`, Priority 2 quota, idempotent per `pre-ride-brief/<user_id>/<date>`).
- Replaces the legacy plain-text-only event brief with a rich, dark/light-safe HTML email containing:
  - Ride header (title, date, start time, meeting place, organizer)
  - Server-rendered **static route map PNG** (HMAC-signed `/api/route-map/<token>.png`, rendered via `@resvg/resvg-js` — zero external tile server requests, fully tile-policy compliant, crisp in Gmail / Apple Mail / Outlook) whenever route points or start lat/lon exist
  - **3-point Weather Strip** (Start · Midpoint · Finish) with temp, feels-like, wind + headwind/tailwind note, rain %, and sunrise/sunset
  - **How to Ride** prescription (pace group, target zone/watts/HR, guardrails)
  - **Prep Checklist** (Kit, Tonight, Bike Check, Morning timeline, Warm-up, On-bike fueling)
  - Reply-to token + `/settings` preferences/unsubscribe footer
- Saves the evening forecast snapshot (`morning_weather_snapshot`) on the picked ride / event / plan day.
- **Morning-of email (~90 min before start):** During the 60–120 min pre-start window, the hourly cron re-fetches Open-Meteo weather and sends a concise weather-change alert (`pre-ride-morning/<user_id>/<date>`) **only** when a material threshold is crossed:
  - Rain probability jumps ≥ 25 percentage points (or crosses ≥ 40% from < 25%), OR
  - Peak wind rises ≥ 12 km/h (7.5 mph) and reaches ≥ 22 km/h, OR
  - Start temperature shifts ≥ 5 °C (9 °F).

---

## 3. Anatomy of a Pre-Ride Briefing

| Section | Contents | Conditional / Omission Rules |
|---|---|---|
| **1. Ride** | Title, date, kind (`organized` / `club` / `solo` / `event`), organizer, start time, meeting place, registration/route links | Shows plan day’s workout intent when solo/unpicked; omits unset fields cleanly |
| **2. Route, Where It Goes & Garmin GPX** | **Pinned at top** of card, email, and summary: distance, climbing, expected duration, plain-English **Where it goes** (`start → key towns/landmarks → turnaround/finish`, from host waypoints or cached Nominatim reverse-geocoding of route points), key climbs, regroup/refill stops, static route polyline PNG, and **Send route to my Garmin** / **Download GPX** (`/api/route-gpx/<token>.gpx`) | If distance/route is unknown, tool flags `missing_route_details: true` so the host pulls distance + RideWithGPS/Strava link from the event page and calls `update_ride_details` before briefing |
| **3. How to Ride** | Existing `RidePrescription` (recommended pace group, primary zone/watts/HR/RPE+speed, structured blocks, guardrails) | Uses rider’s available metric ladder; never comments on missing sensors |
| **4. Weather** | Start, midpoint, and finish time forecasts (temp, feels-like, wind speed + direction + headwind/tailwind out vs. back, rain %), sunrise & sunset | Uses route lat/lon when available, else rider’s `city`; omitted gracefully if neither is known |
| **5. Kit Advice** | Layers matched to start/mid/finish feels-like temps, rain shell/fenders if rain ≥ 35%, wind vest if wind ≥ 20 km/h, lights if near sunrise/sunset or wet | Adapts to rider’s °F / °C preference |
| **6. Night Before** | Dinner carbs scaled to ride length (with concrete meal ideas), hydration cue, target sleep time (~8 h before wake) | Scales up for 2.5 h+ endurance/event rides |
| **7. Bike Check** | Tire pressure, bottles, spares (tube/plugs, CO2/pump, multitool), lights if needed; charge electronic shifting / power meter **only** if present in `gear` or ride history | Never nags about sensors the rider doesn’t have |
| **8. Morning** | Wake time, breakfast 2–3 h before start with examples, leave time when start location is known | Defaults to 08:00 start assumption for timing math only if start time is unset (and labels times as relative if unset) |
| **9. Warm-Up** | Matched to ride kind & intent (e.g. fast-start group ride → 10–15 min easy spin + 2×30 s openers; intervals → 15 min progressive build; Z2 → gentle first 15 min) | Always concise (1–2 sentences) |
| **10. On-Bike Fueling** | Carbs (g/h), fluid (ml/h), sodium (mg/h in warm weather ≥ 21 °C / 70 °F), timing cues (sip at 15–20 min, eat every 25–30 min) | Uses rider weight when known |

---

## 4. Technical Reference (Tools, Schema, Endpoints)

### MCP Tools
- **`get_ride_brief`** (read + optional detail enrichment):
  - Input: `{ date?, start_time?, start_location?, route_url?, lat?, lon?, route_points?, segments?, refill_stops?, check_morning_update? }`
  - View: `ui://pedalcrew/ride-brief`
  - Returns full model-readable summary (relayable when no card is shown, suppressed when card renders) + `structuredContent` with `date`, `is_key_ride`, `summary`, `morning_update_needed`, `morning_weather_change`, and `brief`.
- **`update_ride_details`** (write):
  - Input: `{ date, title?, start_time?, start_location?, route_url?, lat?, lon?, route_points?, gpx_base64?, segments?, refill_stops? }`
  - Persists details onto the matching `ride_option_picks`, `events`, or `plan_days` row (parsing GPX trackpoints when `gpx_base64` is supplied) and returns the refreshed `ui://pedalcrew/ride-brief` card.
- **`set_preferences`** (existing): adds optional `pre_ride_email_enabled?: boolean`.

### Database Columns (Migration `20270101210000_pre_ride_brief.sql`)
- `ride_option_picks`: `start_time_local`, `start_location`, `route_url`, `route_data jsonb`, `day_before_brief_sent_at`, `morning_weather_snapshot jsonb`, `morning_update_sent_at`.
- `events`: `route_url`, `route_data jsonb`, `morning_weather_snapshot jsonb`, `morning_update_sent_at`.
- `plan_days`: `start_time_local`, `start_location`, `route_url`, `route_data jsonb`, `day_before_brief_sent_at`, `morning_weather_snapshot jsonb`, `morning_update_sent_at`.
- `daily_loop_prefs`: `pre_ride_email_enabled boolean not null default true`.
- Zero new tables — all existing RLS policies, `export_my_data`, and `delete_user_cloud_data` cover these columns automatically.

### Sending the Route to Garmin (Assistant Executes Directly)
- The chat assistant **does the push itself in its own browser** — it must never tell the rider "you’re one tap away, tap Send to Garmin yourself."
- **1. Preferred path (Ride with GPS website):** If signed in to `ridewithgps.com` (ask the rider once for a one-time secure sign-in and remember it), open `route_url` in the assistant’s browser and click **"Send to Garmin"** (uses RWGPS linked to Garmin).
- **2. Fallback path (Garmin Connect Courses):** Get the route GPX (RWGPS export, or Pedal Crew’s signed `/api/route-gpx/<token>.gpx` when already supplied) and import it into **Garmin Connect → Courses** (`connect.garmin.com/modern/courses`).
- **Sign-in & confirmation:** If not signed in, ask the rider for a one-time sign-in through the host’s secure login flow and remember it. Once saved, confirm: *"Saved to Garmin Connect Courses — it’ll appear on your device at next sync."*

### Static Route Map & Signed GPX Endpoints
- `GET /api/route-gpx/[token]` (accepts `.gpx` suffix): verifies HMAC-SHA256 signed route points/title/waypoints and serves a standards-compliant GPX 1.1 file (`application/gpx+xml`) for Garmin Connect Courses import or direct email download.

### Static Route Map Endpoint
- `GET /api/route-map/[token]` (accepts `.png` suffix): verifies HMAC-SHA256 signed payload (`title`, `points`, `climbs`, `distanceLabel`, `elevationLabel`, `exp`) and renders a crisp 2× dark-mode PNG via `@resvg/resvg-js` with `Cache-Control: public, max-age=86400, immutable`.
