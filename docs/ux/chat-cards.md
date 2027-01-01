# Pedal Crew — Chat Cards & Onboarding UX Spec (MCP Apps)

> Source of truth for Pedal Crew's interactive chat cards (`ui://pedalcrew/*`) and onboarding flow inside hosted chat apps (Grok Bot, Claude, ChatGPT, Le Chat, Perplexity).

---

## 1. Design Principles

1. **Hosted chat apps only (Push + Pull):** Pedal Crew serves riders inside hosted chat apps that have their own computer and can run scheduled/recurring tasks (Grok Bot routines, ChatGPT Tasks, Claude scheduled tasks). Both push (daily morning routines + Pedal Crew daily emails) and pull (on-demand chat coaching) are first-class.
2. **Card speaks for itself (zero duplication):** Every tool that renders an MCP App card returns one short next-step line in `content[0].text`. Full plain-text fallback lives in `_meta.fallback_text` for text-only hosts.
3. **Personalized from sign-in:** The Welcome card greets the rider by first name from their Google or Apple auth identity (falling back to email local part, or generic "Welcome to Pedal Crew" if unavailable).
4. **Plain-English questions, zero jargon, effortless auto-advance:** Onboarding asks short, plain-English questions with tappable answer chips, a highlighted sensible default, and a one-line "Why we ask" explanation. Every question is optional, defaults count as answered (so one tap on "Looks right" works), and once every multiple-choice question in the set has a selection, the card auto-submits after a short, visible 600 ms beat (cancellable by tapping another chip) and transitions in place to the next set or "All set". Training philosophy (e.g. polarized/pyramidal) is never asked during onboarding — Pedal Crew picks a sensible default silently and explains it only if asked.
5. **Zero passwords, zero API keys, no `/settings` page:** Pedal Crew never holds passwords or asks riders to copy/paste API keys into a web page. `/settings` redirects to `/`. Email timing, pause, export, and delete live as chat tools/cards. Ride imports run through the rider's own hosted chat assistant using their own logins (bulk-imported via `log_activity` with automatic deduplication).
6. **Location-first local rides (no unnecessary city prompts):** City is never asked at onboarding. When the rider asks for local rides, the hosted chat app passes `city` (or `lat`/`lon` + label) and `location_source` (`device` | `memory` | `ip_guess` | `rider`) from what it already knows. Once saved as home, the backend profile city is used automatically with no question and no confirm line. Only if the host truly cannot determine location and no home city is saved does the card show an inline city input as a last resort.

---

## 2. New-Rider Onboarding Flow

### Step 0 — Personalized Welcome (`ui://pedalcrew/welcome`)
- Triggered by `get_onboarding({ step: "auto" })` (or `get_today_brief` for a brand-new rider with no profile/goals/rides).
- Heading: **"Welcome to Pedal Crew, {FirstName}"** (from Google/Apple `user_metadata` or email fallback).
- Four capability tiles: Reach your goals · Plain-English answers · Find local group rides · Your stats, your accounts (zero passwords/keys).
- Actions: **Get started (30 sec)** (calls `get_onboarding({ step: "questions_1" })` in-place via `tools/call`, falling back to `ui/message`) | **Skip setup for now** (calls `get_onboarding({ step: "done" })`).

### Step 1 of 2 — Goal & Weekly Time (`ui://pedalcrew/onboarding-questions`)
Plain-English questions, all optional, with tappable option chips + optional free-text custom goal/event:
1. **What's your main cycling goal?** (Default: *Ride my first 60-mile ride*; options: 60-mile ride / 100-mile century / Raise FTP / Train for a specific event — picking "Train for a specific event" reveals an optional inline text field for event name & date, e.g. *"STP 2027, July 10"*)
2. **When is your target date?** (Default: *~12 weeks out*; options: ~12 weeks / This summer / No fixed date)
3. **How many hours a week can you ride?** (Default: *5 hrs/wk*; options: 3–4 / 5 / 7–8 / 10+ hrs/wk)

### Step 2 of 2 — A Few Quick Details (`ui://pedalcrew/onboarding-questions`)
Shows a compact summary bar of Step 1 at the top with a small **Edit** button to jump back and adjust Set 1 answers. No jargon, no training-philosophy question:
1. **How would you describe your riding?** (Options: *New to it* / *Weekend rider* / *Regular amateur* [default] / *Racer*)
2. **How many days a week can you ride?** (Options: *2 days* / *3–4 days* [default] / *5+ days* / *Weekends only*)
3. **Miles or kilometers?** (Options: *Miles (mi)* [default] / *Kilometers (km)*)
4. **How should I get your rides?** (Options: *Log them here in chat* [default] / *Have my chat app pull them from Strava or Garmin* / *Have my chat app pull them from Intervals.icu*)
5. **Anything else about your week?** Optional inline free-text input (e.g. weekend long rides, midweek gym strength days) saved to `profile.availability.weekly_notes`. Never blocks auto-advance.

### In-Card Selection & Auto-Advance Behavior
- **Defaults count as answered:** Each question starts with its sensible default pre-selected, so one tap on **"Looks right — continue"** (Set 1) or **"Looks right — finish setup"** (Set 2) submits immediately without tapping every chip.
- **Auto-advance when all questions are answered:** Tapping a chip records the rider's choice for that question (without sending a premature chat message). Once every multiple-choice question in the set has been tapped, the card shows a visible **600 ms** `Saving…` beat (cancellable if the rider taps another chip or focuses an optional free-text field) and then submits automatically.
- **Direct `tools/call` first, `ui/message` fallback:** On hosts supporting SEP-1865 view-initiated `tools/call`, the card calls `set_profile` directly and renders the next set (or **All set**) **in place** in the same card with zero chat clutter. On hosts without view-initiated `tools/call`, the card falls back to a single compact `ui/message` (e.g. `Pedal Crew setup: save my Set 1 answers (goal=Finish a 100-mile century, target=This summer, hours=7–8 hrs/wk) and show Set 2.`), and the server's tool result instructs the host not to re-ask or restate it.
- **Go back / Edit anytime:** Set 2 displays a compact `Set 1: …` summary line with a small **Edit** button, and **All set** includes an **Edit answers** action so the rider can adjust choices at any time.

### Step 3 — You're All Set + Push Daily Morning Routine (`ui://pedalcrew/onboarding-done`)
- Summary chips (goal, weekly hours, days/wk, units, weekly notes) + small **Edit answers** button.
- Returns `structuredContent.recommended_routine` with:
  - `schedule`: rider's local morning (e.g. `Daily at 07:00 (America/Los_Angeles)`)
  - `prompt`: exact verbatim prompt for the host assistant to create a recurring morning routine (with the rider's OK) that signs in to Strava/Garmin/Intervals.icu with the rider's own logins, bulk-imports yesterday's rides via `log_activity`, calls `get_today_brief`, and messages the rider with yesterday's summary, today's workout, and any coaching question.
  - `on_signin_failure`: skip syncing, still send `get_today_brief`, and note sign-in in one short line.
- Pedal Crew's own daily morning emails remain active as an additional push channel.

---

## 3. Ride Data Sources & Bulk Import

- `connect_source` supports `strava`, `garmin`, `intervals_icu`, `withings`, `whoop`, `oura` without ever asking for passwords or API keys.
- Returns `sources-status` card + `next_actions: [{ type: "chat_app_pull_rides", target_tool: "log_activity", batch_supported: true, deduped: true }]`.
- `log_activity` accepts either a single ride or a bulk `activities` array and automatically deduplicates by `(source, source_record_id)` or matching date/start-time/duration/distance window.
- Structured cleanly so an optional one-tap Intervals.icu OAuth background sync can be added later (`oauth_background_sync: "planned"`).

---

## 3b. Local Group Rides (`find_local_rides` + `show_local_rides`)

Pedal Crew does **no crawling** and has **no club-specific integrations**. The rider's hosted chat assistant searches real club/shop ride calendars in its browser and passes structured dated rides back to Pedal Crew to render as an interactive card.

### Location & "Near Me" Rules
- **Saved home city wins silently:** Once a rider's home city is saved on `rider_profiles.city`, future `find_local_rides` calls use it with **no city prompt and no confirm line**.
- **Host-known location (no home saved yet):** Hosts pass `city` (or `lat`/`lon` + label) and `location_source: "device" | "memory" | "ip_guess" | "rider"`. Because guesses can be wrong (e.g. VPN), a guessed location is **not** saved as home yet — rides render immediately (never blocking on confirmation) with a slim top bar: `Based on your location: Redmond, WA · Change` (for `device`/`memory`) or `Best guess: Redmond, WA · Change` (for `ip_guess`). Tapping **Change** opens an inline city input right in the card. Once the rider enters/confirms a city or picks a ride from that guessed city without changing it, it is saved as home.
- **Traveling ("near me" differs from saved home):** If the host reports a clearly different current city than the saved home city (and `save_as_home` is not `true`), Pedal Crew searches there for that request **without overwriting home**, showing a slim top bar: `Near Portland, OR · Use home instead` (plus `Change`).
- **Last-resort city input:** When no home city is saved and no location was passed, `find_local_rides` first instructs the host to determine the rider's location itself (device location tool, memory, conversation) and call `find_local_rides` again. Only if the host truly cannot determine it does the card display an inline city input + **Save** button (plus a suggested metro chip from `hostContext` or timezone). Saving calls `find_local_rides({ city, location_source: "rider", save_as_home: true })` via `tools/call` (fallback `ui/message`: `"Pedal Crew: my city is <city>, find local rides"`). Never tells the rider to type their city in chat.

### Two-Step Search & Card Flow (`ui://pedalcrew/local-rides`)
1. `find_local_rides({ city?, lat?, lon?, location_source?, save_as_home?, when?: "this_week" | "next_14_days" | "date", date?, max_distance_mi?, pace? })`
   - Returns concise model-visible guidance instructing the host to open real local club/shop ride calendar and event pages in its browser (not stale search snippets), filter to dated rides in the requested window (default next 14 days from today in the rider's timezone), discard past or undated pages, and call `show_local_rides` with the results (never list rides in text).
   - Card renders a compact searching state: *"Searching rides near Redmond, WA for the next 2 weeks…"* (with the slim location/Change or Use-home bar if applicable).
2. `show_local_rides({ city, location_source?, window, rides: [...] })`
   - Validates every ride, rejects past dates (in the rider's timezone), deduplicates, persists to `local_ride_results` (RLS-protected, included in `export_my_data` and `delete_my_data`), logs `local_rides_shown` in `audit_events`, and renders the polished rides card:
     - **Results state:** each ride row shows date & time, title & organizer, start location, distance & pace chips, a **Source** link, **Add to my plan** (`tools/call` → `add_event`, adding a day-before brief and saving an unset guessed city as home), and **Register me** (`ui/message`: `"Register me for <title> on <date> at <time> at <registration_url or source_url> using my account"`).
     - **Empty state:** *"No dated rides found in the next 2 weeks"* with **Widen to 30 days** and **Watch for new rides** (prompts host to set up a weekly routine with recommended routine text).

---

## 4. Card Catalog (16 `ui://pedalcrew/*` Views)

| Slug | Tools | Purpose |
|---|---|---|
| `welcome` | `get_onboarding(auto/welcome)`, `get_today_brief` (new rider) | Personalized welcome, capabilities, Get started / Skip |
| `onboarding-questions` | `get_onboarding(questions_1/2)`, `set_profile(set_1)` | Plain-English questions, tappable option chips with auto-advance, optional free-text, previous-set Edit |
| `onboarding-done` | `get_onboarding(done)`, `set_profile(complete)` | All-set confirmation, summary chips, Edit answers, daily morning routine setup |
| `today-brief` | `get_today_brief` | Planned session, fueling & sleep cue, yesterday summary, active goals |
| `week-plan` | `get_plan`, `add_event`, `adjust_plan` | 7-day schedule with workout & fuel pills, event registration handoff |
| `goal-dashboard` | `get_progress`, `set_goal` | Multi-goal progress bars, 28-day volume stats, load method & coverage pill |
| `goal-conflict` | `get_progress(conflicts)`, `set_goal` | Competing goals warning and resolution guidance |
| `metric-trends` | `query_data` (grouped) | Responsive SVG chart, human date range, coverage pill, no-power fallback |
| `activity-logged` | `log_activity`, `log_measurement`, `export_activity_file`, `get_progress(latest_activity)` | Single/bulk ride confirmation, measurement log, or `.fit` export + Strava handoff |
| `onboarding-defaults` | `set_profile` | Saved rider profile grid |
| `sources-status` | `connect_source` | Zero-password / zero-key chat-app ride pull guide & quick actions |
| `preferences-saved` | `set_preferences` | Brief time, email cadence, timezone, pause state |
| `local-rides` | `find_local_rides`, `show_local_rides` | Location-first local ride search, inline city fallback, dated ride results with Add to plan / Register me, and empty-state widen/watch actions |
| `export-ready` | `export_my_data` | 24-hour signed ZIP download with record counts |
| `delete-warning` | `delete_my_data(confirm: false)` | Destructive warning with export-first & confirm buttons |
| `deleted` | `delete_my_data(confirm: true)` | Cloud account deleted confirmation + phone-only rides note |

---

## 5. MCP Apps Wire Contract (SEP-1865)

- **Tool definitions (`tools/list`):** Every tool is registered via `server.registerTool` with `_meta.ui: { resourceUri, visibility: ['model', 'app'] }` and legacy `_meta['ui/resourceUri']`.
- **Resources (`resources/list` & `resources/read`):** Every `ui://pedalcrew/*` resource is registered via `server.registerResource` with `mimeType: "text/html;profile=mcp-app"` and `_meta: { ui: { prefersBorder: false, csp: { connectDomains: [], resourceDomains: [] } } }`.
- **Multi-view dispatch:** Every card tool result includes `_meta.view_slug` and `_meta.ui.resourceUri` + `_meta['ui/resourceUri']`; the view runtime dispatches on `payload.view_slug || SLUG` so multi-view tools render the exact right card on every host.
- **Bridge:** `ui/initialize` (`2026-01-26`) -> `ui/notifications/initialized`, `ui/notifications/tool-result`, `ui/notifications/host-context-changed`, `ui/notifications/size-changed`, `tools/call` (with automatic fallback to `ui/message`), `ui/message`, `ui/resource-teardown`.

## Single-action-surface & no-repeat rule

- Every MCP App card is the primary answer. Tool result text uses an explicit short directive telling the host model what the card shows and not to list, summarize, or add duplicate option chips.
- Full card render payloads (`_meta['pedalcrew/view']`), plain-text fallback (`_meta.fallback_text`), and `view_slug` travel exclusively in `_meta` (hidden from the model per SEP-1865, forwarded to the iframe via `ui/notifications/tool-result`). Model-visible `structuredContent` contains only minimal status/action fields (e.g. `{ status: 'shown', view: 'onboarding_questions_2', awaiting: 'rider answers in the card' }`) so the host LLM has no question list, option chips, or day-by-day schedule to restate.
- `week-plan` highlights modified days from `adjust_plan` with a left accent bar and an `Updated` pill, plus a top summary banner showing the old → new weekly hours and minute delta. Locked weeks, past dates, and unresolvable requests are refused with an explicit reason and alternative (never silently saved as a note).
