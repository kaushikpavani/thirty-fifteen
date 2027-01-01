# Pedal Crew — In-Chat Experience & MCP App Cards

**Source of truth for Pedal Crew's hosted chat-app UI (`ui://pedalcrew/*`).**

Pedal Crew is a free cycling coach that lives inside hosted chat apps (Claude, ChatGPT, Grok Bot, Le Chat, Perplexity). Every interactive card is served as a self-contained MCP App HTML resource (`ui://pedalcrew/*`) over the Streamable HTTP endpoint at `https://heypedalcrew.com/api/mcp`.

---

## 1. Core Principles

1. **Zero repetition (card vs. text).** When a tool returns an MCP App card, its text content is strictly **one short next-step line** (≤140 characters, no bullet lists or restated numbers). The full plain-text answer lives in `structuredContent.fallback_text` for text-only hosts and model reasoning. The assistant must never repeat data that is already visible on the card.
2. **Goal-first, low-friction onboarding.** A new rider sees a warm visual Welcome card right after connecting, answers at most two tiny optional starter sets with sensible prefilled defaults ("Looks right" works in one tap), and lands on an "All set" card. No second welcome.
3. **Every question is optional and explains why.** Each starter question shows a prefilled default with a `Default` chip and a one-line "Why we ask" explanation. Skipping any question is always allowed.
4. **Lazy-ask for contextual fields.** Fields that are only needed for specific features are not asked upfront:
   - **City / location** is only asked when the rider first asks for local group rides (via `find_local_rides`), with the reason *"Your city helps me find local group rides near you"*, and saved once given.
   - **FTP / power / HR / weight** are never required upfront and never fabricated.
5. **Zero passwords held.** Pedal Crew never asks for Strava, Garmin, or club logins. Those stay in the rider's own chat app or connected read-only sources (Intervals.icu, 30/15 Coach).
6. **Accessible in every host theme & width.** Every card adapts cleanly to **dark** and **light** host themes (via SEP-1865 `hostContext.theme` and `prefers-color-scheme`) and renders cleanly from **360px** mobile width up to **720px+** desktop width.

---

## 2. New-User Onboarding Flow

```
First connect / first tool call (new rider: onboarding_completed_at == null)
   │
   ▼
[1] Welcome Card  (ui://pedalcrew/welcome)
    "Welcome to Pedal Crew"
    4 visual capability tiles:
      • Reach your goals (FTP 180 → 200 W, first 60- or 100-mile ride, target event)
      • Plain-English answers about your riding & progress
      • Find local group rides near you
      • Pull stats from Strava, Garmin & Intervals.icu (no passwords held)
    CTA: [Get started (30 sec)]   [Skip setup]
   │
   ▼
[2] Starter Questions — Set 1 of 2: Your Goal & Time  (ui://pedalcrew/onboarding-questions)
    All optional · prefilled sensible defaults · "Why we ask" on every row
      1. Main goal            Default: Ride my first 60-mile ride
         Why: Shapes your weekly workouts and tracks progress toward something you care about.
      2. Target date          Default: 12 weeks from today
         Why: Paces the build and taper so you arrive ready without burning out.
      3. Weekly riding time   Default: 5 hours / week
         Why: Fits every workout into the hours you actually have.
    CTA: [Looks right — continue]   [Skip these]
   │
   ▼
[3] Starter Questions — Set 2 of 2: Your Riding & Data  (ui://pedalcrew/onboarding-questions)
    All optional · prefilled sensible defaults · "Why we ask" on every row
      1. Experience & style   Default: Enthusiast · Balanced (Pyramidal) · Imperial (mi)
         Why: Sets workout difficulty, coaching tone, and distance units from day one.
      2. Where your rides live Default: Log in chat for now (add Strava, Garmin, or Intervals.icu anytime)
         Why: Lets me pull your ride history and stats — Pedal Crew never holds your passwords.
    CTA: [Looks right — finish setup]   [Skip these]
   │
   ▼
[4] All Set Card  (ui://pedalcrew/onboarding-done)
    "You’re all set"
    Compact summary chips of configured defaults (no second welcome).
    Invite: ask anything about your riding, or connect Strava / Garmin / Intervals.icu
    through your chat app whenever you’re ready.
    Quick-action chips: [Today’s brief] [This week’s plan] [Find local rides] [Connect a source]
```

### Triggering Welcome & Lazy-Ask
- **Welcome trigger:** Server instructions direct the assistant to call `get_onboarding` on a new rider's first turn. In addition, if `get_today_brief` is called directly for a brand-new rider (`onboarding_completed_at == null`, 0 activities, 0 goals), it returns the `welcome` card automatically so a new rider never lands on an empty brief.
- **Lazy-ask for city:** When a rider asks to find local rides, the assistant calls `find_local_rides`. If `profile.city` is not set and no `city` argument was passed, `find_local_rides` returns `ui://pedalcrew/local-rides` in `needs_city: true` mode explaining *"Your city helps me find local group rides near you."* Once the rider provides their city, `find_local_rides({ city })` saves it to their profile and returns their local rides context and search hints.

---

## 3. Visual Design System

Matches the `heypedalcrew.com` brand while staying crisp in both host themes:

| Token | Dark (default) | Light (`data-theme="light"` / `prefers-color-scheme: light`) |
| --- | --- | --- |
| Canvas | `#070a0f` | `#f4f7f9` |
| Card surface | `#111822` → `#0c121b` subtle glass gradient | `#ffffff` |
| Elevated tile | `rgba(255, 255, 255, 0.04)` | `#f8fafc` |
| Border | `rgba(255, 255, 255, 0.10)` | `rgba(15, 23, 42, 0.10)` |
| Primary text | `#f8fafc` | `#0f172a` |
| Secondary text | `#cbd5e1` | `#334155` |
| Muted text | `#94a3b8` | `#64748b` |
| Primary accent | `#00f19f` (ink `#04120c`) | `#059669` (ink `#ffffff`) |
| Gold / warning | `#f5c451` | `#b45309` |
| Danger | `#f87171` | `#dc2626` |

- **Header:** Inline 28×28 Pedal Crew victory logo (rider holding inverted road bike overhead) + **Pedal Crew** wordmark + right-aligned status/coverage pill.
- **Buttons:** Rounded pill buttons (`border-radius: 999px`, min height 40px) that send follow-up user messages via SEP-1865 `ui/message`.

---

## 4. Card Catalog (`ui://pedalcrew/*`)

| Slug | Tool(s) | Purpose |
| --- | --- | --- |
| `welcome` | `get_onboarding`, first-run `get_today_brief` | Warm hello, 4 capability tiles, one-tap start |
| `onboarding-questions` | `get_onboarding`, `set_profile` (step 1) | Optional starter set (1 of 2 or 2 of 2) with defaults, why-text, one-tap "Looks right" |
| `onboarding-done` | `get_onboarding`, `set_profile` (complete) | "You’re all set" summary chips + quick-start action buttons |
| `today-brief` | `get_today_brief` | Planned workout hero, fueling & sleep strip, yesterday summary, active goals |
| `week-plan` | `get_plan`, `adjust_plan`, `add_event` | 7-day schedule with workout type dots, fuel chips, event/coach-lock banners |
| `goal-dashboard` | `get_progress`, `set_goal` | Multi-goal progress bars, 28-day volume stats, load method & sensor coverage pill |
| `goal-conflict` | `get_progress(conflicts)`, `set_goal` | Competing goals warning, explanation, and recommended resolution |
| `metric-trends` | `query_data` (grouped) | Responsive SVG chart, human date range, coverage pill, graceful no-power note |
| `activity-logged` | `log_activity`, `log_measurement`, `export_activity_file`, `get_progress(latest_activity)` | Ride stats tiles, measurement confirmation, or 1-hour `.fit` download & Strava handoff |
| `onboarding-defaults` | `set_profile` | Saved rider profile grid (city, units, philosophy, weekly hours, thresholds) |
| `sources-status` | `connect_source` | Connected & built-in ride sources, zero-password trust note, Settings link |
| `preferences-saved` | `set_preferences` | Updated brief time, email digest cadence, timezone, and pause state |
| `local-rides` | `find_local_rides` | Lazy-ask city prompt (`needs_city`) or saved city, clubs & upcoming local rides |
| `export-ready` | `export_my_data` | 24-hour signed ZIP download button with record counts |
| `delete-warning` | `delete_my_data(confirm: false)` | Destructive warning with item counts, export-first & confirm buttons |
| `deleted` | `delete_my_data(confirm: true)` | Cloud account deleted confirmation + phone-only rides note |

---

## 5. Host Bridge Contract (SEP-1865)

Every `ui://pedalcrew/*` view embeds a lightweight zero-dependency bridge:
- Sends `ui/initialize` on load and `ui/notifications/initialized` on ack.
- Receives `ui/notifications/tool-result` (and direct `{ structuredContent }` fallback for test harnesses).
- Applies `ui/notifications/host-context-changed` (`theme: 'light' | 'dark'`).
- Reports height changes via `ResizeObserver` → `ui/notifications/size-changed`.
- Sends button taps via `ui/message` (`{ role: 'user', content: [{ type: 'text', text }] }`).
