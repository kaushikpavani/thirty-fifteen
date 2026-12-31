# PedalBuddy — Product Storyboard (MCP)

*Status: Vision & Brainstorm Artifact · Last updated: December 31, 2026*  
*Product name: **PedalBuddy** (chosen December 31, 2026; trademark and domain check pending)*  
*PDF version: [`PedalBuddy-storyboard.pdf`](PedalBuddy-storyboard.pdf) (source: [`PedalBuddy-storyboard.html`](PedalBuddy-storyboard.html), built by [`build-storyboard.js`](build-storyboard.js))*

This storyboard imagines **PedalBuddy** as if the MCP server already exists and is connected to a rider's chat app (Claude, ChatGPT, or Grok Bot). It walks through the complete product experience—from the first OAuth tap to event day and data deletion—so we can critique the feel, spot gaps, and align on the vision before locking tool schemas or writing implementation code.

It builds directly on the evidence in [`docs/research/cycling-coaching-market-research.md`](../research/cycling-coaching-market-research.md) and [`docs/research/nutrition-and-sleep.md`](../research/nutrition-and-sleep.md), and follows the conversational, visual-card MCP design patterns proven in RightAge (BioAge). Decisions made while brainstorming, starting with local rides, are recorded in the [brainstorm notes](../brainstorm/README.md), and the engineering blueprint is in the [implementation plan](../plan/README.md).

---

## Table of Contents

1. [The Big Picture](#1-the-big-picture)
2. [Product Principles & Guardrails](#2-product-principles--guardrails)
3. [How Push, Pull & Visual Cards Work Together](#3-how-push-pull--visual-cards-work-together)
4. [The Three Riders in This Storyboard](#4-the-three-riders-in-this-storyboard)
5. [The Journey — 16 Scenes](#5-the-journey--16-scenes)
   - [Scene 1 — First Connect & One-Tap OAuth Consent](#scene-1--first-connect--one-tap-oauth-consent)
   - [Scene 2 — Under-3-Minute Onboarding (Prefilled Sets & Philosophy Choice)](#scene-2--under-3-minute-onboarding-prefilled-sets--philosophy-choice)
   - [Scene 3 — Multi-Goal Setup & First Weekly Plan](#scene-3--multi-goal-setup--first-weekly-plan)
   - [Scene 4 — Morning Daily Brief, Summary of Yesterday & Day-Type Fueling](#scene-4--morning-daily-brief-summary-of-yesterday--day-type-fueling)
   - [Scene 5 — Plain-Language Manual Ride Log (No Bike Computer Needed)](#scene-5--plain-language-manual-ride-log-no-bike-computer-needed)
   - [Scene 6 — Local Rides: "Find Rides Near Me", Add One to the Plan & Day-Before Brief](#scene-6--local-rides-find-rides-near-me-add-one-to-the-plan--day-before-brief)
   - [Scene 7 — Automatic Device Sync (Garmin, Withings, Intervals.icu, WHOOP)](#scene-7--automatic-device-sync-garmin-withings-intervalsicu-whoop)
   - [Scene 8 — 30/15 Coach Session Synced & Handed Off to Strava](#scene-8--3015-coach-session-synced--handed-off-to-strava)
   - [Scene 9 — "How Am I Doing?" Multi-Goal Status & Trend Charts](#scene-9--how-am-i-doing-multi-goal-status--trend-charts)
   - [Scene 10 — Goal Conflict Moment (Weight Loss vs. Peak Build)](#scene-10--goal-conflict-moment-weight-loss-vs-peak-build)
   - [Scene 11 — Weekly Insight Email with Charts & Daily Brief Fallback](#scene-11--weekly-insight-email-with-charts--daily-brief-fallback)
   - [Scene 12 — Missed Days & Calm Welcome Back](#scene-12--missed-days--calm-welcome-back)
   - [Scene 13 — Racer's Race-Week Taper & Opener Session (Maya)](#scene-13--racers-race-week-taper--opener-session-maya)
   - [Scene 14 — Elite Co-Pilot Alongside a Human Coach (Devon)](#scene-14--elite-co-pilot-alongside-a-human-coach-devon)
   - [Scene 15 — Event Weekend & What Comes Next (STP 206 Miles)](#scene-15--event-weekend--what-comes-next-stp-206-miles)
   - [Scene 16 — Preferences, Pausing, Data Export & Account Deletion](#scene-16--preferences-pausing-data-export--account-deletion)
6. [Appendices (Provisional Details for the Brainstorm)](#6-appendices-provisional-details-for-the-brainstorm)
   - [Appendix A — Candidate MCP Tool Catalog (Provisional)](#appendix-a--candidate-mcp-tool-catalog-provisional)
   - [Appendix B — MCP Apps (ui://) Visual Views](#appendix-b--mcp-apps-ui-visual-views)
   - [Appendix C — Core Data Entities (Conceptual)](#appendix-c--core-data-entities-conceptual)
   - [Appendix D — Decisions (confirmed Dec 31, 2026)](#appendix-d--decisions-confirmed-dec-31-2026)

---

## 1. The Big Picture

Most cycling coaching tools force a rider into a single mold: one race date, one FTP number, one rigid calendar, and one subscription fee ($100–$300/year for apps, $150–$500+/month for a human coach). Real riders are messier and more interesting than that. A working parent preparing for a 206-mile charity ride also wants to drop 5 pounds without dragging through Thursday afternoons. A Cat 3 racer wants a tight spring crit peak without blowing up their May gravel race. A Cat 1 team rider already has a human coach and just wants a fast debrief and fueling checklist.

**PedalBuddy** is a free-for-good, philosophy-neutral cycling coach delivered as an **MCP server** inside the chat apps riders already use (Claude, ChatGPT, Grok Bot).

- **Whole-cycling-life scope:** Long outdoor rides, indoor intervals, races, recovery, sleep, nutrition by day type, and smart-scale trends all live in one place. The existing **30/15 Coach** mobile app is one specialized tool inside this wider system—great for raising FTP and VO2max in 35 minutes on a trainer—never the whole universe.
- **One generic multi-goal model:** Every goal has the same simple shape—*what is measured, the target, the deadline, priority (primary or supporting / A-B-C event), and why it matters*. Adding a new kind of goal never requires a new tool or special-case screen.
- **Philosophy- and involvement-neutral:** Riders choose how hands-on the coach should be (full week-by-week plan, day-by-day adaptive guide, light weekend-only check-ins, or analytics co-pilot) and which training style they prefer (polarized, pyramidal, sweet spot, time-crunched HIIT including 30/15, traditional base, hard/easy, or "recommend for me").
- **Visual, multimodal replies:** Through **MCP Apps** (`ui://` views), key answers render real interactive cards and charts directly inside chat—multi-goal dashboards, FTP and weight trend lines, weekly calendars, logged-ride receipts—paired with concise coach prose.
- **Push and pull:** Riders can ask anything anytime (*"how's my FTP?"*, *"only have 40 minutes today"*), and the coach reaches out proactively with a brief morning check-in, timely insights, and periodic chart emails from a generic app address.
- **Local rides, on the rider's terms:** Onboarding asks for the rider's city only (no street address). Any ride the rider names, from a club or solo, can go on the plan, with lighter days before it and a personal day-before brief that uses the local forecast. When the rider asks, *"find rides near me"*, the chat app's web search returns a few nearby rides ranked by fit with the plan. PedalBuddy never stores third-party logins or registers on its own; instead it hands off the ride link and a structured `next_actions` hint so a hosted chat assistant with its own cloud computer and vault can register at the rider's request (or the rider can tap the link directly).

---

## 2. Product Principles & Guardrails

1. **Save on the first call.** When a rider says *"did 60 miles in 5:23 yesterday on the Centennial Trail"* or *"182.4 lb this morning"*, the coach saves it immediately and shows a compact Logged card—never *"Would you like me to log that?"* Corrections update the matching record in one line.
2. **Zero guilt, zero resetting streaks, zero shaming.** Consistency goals are counted as *"3 of 5 long rides done"*—never a streak that resets to zero after a sick week or work trip. Weight and food cues stay matter-of-fact and fuel-first, never diet-shaming.
3. **Fuel for the work required.** Nutrition guidance tracks the day's actual load: steady protein (roughly 1.4–2.0 g/kg/day), carbohydrates scaled from rest days (3–5 g/kg) up to long-ride days (8–12 g/kg), and mild calorie deficits placed on easy days rather than hard sessions.
4. **Educational coaching, never medical advice.** PedalBuddy shares sports-nutrition and training principles, never diagnoses medical conditions (such as RED-S, arrhythmias, or clinical sleep disorders), and encourages checking with a qualified clinician or registered sports dietitian when persistent fatigue, dizziness, or pain shows up.
5. **Respect data rights and platform rules.** Riders own their data: one-command ZIP export and two-step confirmed deletion. For third-party platforms, PedalBuddy follows current API terms strictly—pulling automatic rides from Intervals.icu, Garmin Connect, and the 30/15 app, with no Strava API integration at all (see [Appendix D](#appendix-d--decisions-confirmed-dec-31-2026)). Outside-site actions like uploading a `.FIT` file to Strava or registering for a club ride use the Action Handoff pattern.
6. **Calm, concise coach voice.** Lead with the answer. Three lines for a morning brief; a chart plus two sentences for a trend check; one clear option when life disrupts the plan.

---

## 3. How Push, Pull & Visual Cards Work Together

An MCP server cannot open a chat window on its own, so PedalBuddy uses the same proven three-channel loop as RightAge:

1. **Pull (in chat, anytime):** The rider asks a question, logs a ride or weight, or adjusts the week. The chat app calls a read or write tool, renders the returned `ui://` card when visual context helps, and replies in plain language.
2. **Scheduled chat push (daily brief):** During setup, the chat app schedules a recurring morning task (e.g., 7:00 AM local) that calls the read-only `get_today_brief` tool. Because it is read-only, scheduled runs do not stall on write prompts.
3. **Email push & fallback (Resend from a generic app address):**
   - *Daily brief fallback:* If no chat app has called `get_today_brief` within ~12 hours of the rider's brief time (and email fallback is on), an hourly server job emails the brief once that day from `PedalBuddy <noreply@mail.pedalbuddy.example>` to the rider's registered email, with a deep link back to chat.
   - *Periodic insight emails:* Weekly or biweekly progress emails with trend charts for the rider's active goal metrics (e.g., FTP, weight, weekly hours, long-ride count).
   - *Welcome-back & security emails:* A single calm check-in after several quiet days, plus a transactional security email whenever a new chat app is authorized.

---

## 4. The Three Riders in This Storyboard

To test that PedalBuddy works across rider segments without becoming cluttered, the scenes follow three riders:

| Rider | Segment | Active Goals | Involvement & Style | Data Sources |
| :--- | :--- | :--- | :--- | :--- |
| **Kaushik** *(46, Redmond, WA, working parent, doesn't race)* | Long-Distance / Event + Weight-Loss & Health | **Primary (A-event):** Finish 2-day STP (206 mi, July 18–19)<br>**Supporting:** Lose 5 lb (185 → 180 lb)<br>**Supporting:** Raise FTP 180 → 210 W<br>**Consistency:** 5 long rides (50+ mi) in 5 weeks | **Day-by-day adaptive**<br>*Recommend for me* → Polarized / Weekend-Anchor + midweek 30/15 | 30/15 iOS app, Garmin Edge, Withings scale, manual chat logs; pushes 30/15 rides to Strava |
| **Maya** *(38, software engineer, Cat 3 road/crit & gravel)* | Amateur / Masters Racer | **Primary (A-event):** 10 Cat 2 upgrade points at June State Crit<br>**Supporting:** 5-min power 315 → 335 W<br>**B-event:** May 70-mi gravel race | **Full week-by-week plan**<br>Pyramidal → Race-specific build | Garmin Edge + power meter, Intervals.icu, WHOOP |
| **Devon** *(27, Cat 1 domestic team rider)* | Elite / Pro with a Human Coach | **Primary:** Peak for July regional stage race (plan owned by human coach)<br>**Supporting:** Late-race durability after 2,500 kJ & race-day fueling execution | **Analytics & Co-Pilot Mode**<br>Defers all workout changes to human coach | Intervals.icu (read-only), WHOOP, manual debrief notes |

---

## 5. The Journey — 16 Scenes

Every scene shows: **(1) the trigger or user message**, **(2) the MCP tool call(s)** the chat app makes (illustrative generic names, provisional until brainstorm), **(3) the visual MCP Apps card** (`ui://` view), and **(4) the coach's reply**.

---

### Scene 1 — First Connect & One-Tap OAuth Consent

**Persona:** Kaushik · **Channel:** Claude (mobile or desktop)

Kaushik wants to start training for the July Seattle-to-Portland ride and pastes the PedalBuddy setup link (or adds the PedalBuddy connector in Claude). Claude discovers the MCP server's OAuth 2.1 metadata and opens the PedalBuddy consent screen on the web, where Kaushik signs in with the same account he already uses in the **30/15 Coach** app (Supabase project `fcunibywhitwynpfxvuu`).

**User message:**
> "I just added PedalBuddy. Let's get set up."

**OAuth consent screen (web, before first tool call):**
```text
+----------------------------------------------------------+
|  PEDALBUDDY                                              |
|                                                          |
|  Allow Claude to use your PedalBuddy account?            |
|  Signed in as: kaushik@example.com                       |
|  Redirect host: claude.ai                                |
|                                                          |
|  Permissions requested:                                  |
|  • Read your goals, rides, measurements, and plan        |
|  • Save rides, check-ins, and preference updates         |
|  • Manage connected data sources you choose to link      |
|                                                          |
|        [ Allow Access ]          [ Cancel ]              |
+----------------------------------------------------------+
```

*Behind the scenes:* One tap on **Allow Access** issues an OAuth 2.1 PKCE token, saves Kaushik's browser timezone (`America/Los_Angeles`), and triggers a transactional security notice email (*"Claude was connected to your PedalBuddy account"*). Because Kaushik already uses the 30/15 Coach app on the same Supabase account, his past 30/15 sessions and last known FTP (180 W) are immediately visible to PedalBuddy.

**Tool call:**
```json
// Read-only (readOnlyHint: true)
get_progress({ "scope": "overview" })
```

**Visual card:** *None yet* (no goals or coaching profile exist yet—just like RightAge, an empty profile returns text only so there are no awkward empty charts).

**Coach reply:**
> You're connected, and I can see your 30/15 Coach history (last FTP: **180 W**). Let's set up your coaching profile—it takes under 3 minutes.
>
> **Quick basics to start:**
> 1. What are you riding toward right now? (You can list more than one goal.)
> 2. How many days and hours can you realistically ride in a normal week, and which days work best for longer rides?
> 3. What gear or apps do you use (trainer, Garmin/Wahoo, smart scale, wearables—or none)?
> 4. What city do you ride from? City only is enough; no street address needed.

---

### Scene 2 — Under-3-Minute Onboarding (Prefilled Sets & Philosophy Choice)

**Persona:** Kaushik · **Channel:** Claude

Instead of a 30-field form, onboarding uses two short conversational beats: Kaushik answers the basics in plain English, and PedalBuddy replies with a **prefilled smart-default set** for coaching involvement, training style, and notification preferences so Kaushik can confirm or tweak everything in one message.

**User message:**
> "Main goal is finishing the 2-day STP (206 miles) on July 18–19. I'd also like to lose 5 pounds—I'm around 185 lb now—and bump my FTP from 180 to 210 W. I don't race. I can ride 4 days a week, about 6–7 hours total, with Saturday or Sunday for a long ride. I ride from Redmond, WA. I have a smart trainer with the 30/15 app, a Garmin Edge, and a Withings scale."

**Tool call:**
```json
// Write (readOnlyHint: false) — saves basics immediately on first call
set_profile({
  "segment": "long_distance_event",
  "weekly_days": 4,
  "weekly_hours_range": [6, 7],
  "long_ride_days": ["Sat", "Sun"],
  "city": "Redmond, WA",
  "indoor_access": true,
  "outdoor_access": true,
  "equipment": ["smart_trainer", "30_15_app", "garmin_edge", "withings_scale"],
  "baseline_ftp_w": 180,
  "baseline_weight_lb": 185
})
```

**Visual card (`ui://pedalbuddy/onboarding-defaults`):**
```text
+----------------------------------------------------------+
|  SUGGESTED COACHING SETUP        Confirm or tweak in 1   |
|                                  reply                   |
|----------------------------------------------------------|
|  City           Redmond, WA (city only, no address)      |
|                                                          |
|  Involvement   [x] Day-by-day adaptive (recommended)     |
|                    Options: Full plan · Adaptive ·       |
|                    Light weekend check-ins · Co-pilot    |
|                                                          |
|  Style         [x] Recommend for me -> Polarized         |
|                    Weekend-Anchor + midweek 30/15        |
|                    (Mostly easy Zone 2 + 1–2 hard days)  |
|                                                          |
|  Brief & Mail  [x] 7:00 AM daily brief in chat           |
|                [x] Email fallback if chat isn't opened   |
|                [x] Weekly insight email with charts      |
|                [ ] Weekly cycling news & video digest    |
|                    (in the Sunday insight email)         |
+----------------------------------------------------------+
```

**Coach reply:**
> Got it—saved your schedule, city, and gear. Based on 6–7 hours/week and an STP target, I've prefilled a starting setup above: **day-by-day adaptive** coaching with a **Polarized Weekend-Anchor** style (easy midweek miles, one 30/15 session for FTP, and a progressive weekend long ride), plus a 7:00 AM brief and weekly chart email.
>
> Does that look right, or want to change anything (for example, turn on the weekly cycling news/video digest in the Sunday email or switch to a different training style)?

---

### Scene 3 — Multi-Goal Setup & First Weekly Plan

**Persona:** Kaushik · **Channel:** Claude

**User message:**
> "Looks right—and yes, turn on the weekly cycling news and video digest in the Sunday email too. Also add a goal to get 5 long rides of 50+ miles in the next 5 weeks."

**Tool calls (batched in one turn):**
```json
// Write — saves confirmed preferences
set_preferences({
  "involvement": "adaptive_daily",
  "training_style": "polarized_weekend_anchor",
  "brief_time_local": "07:00",
  "email_fallback": true,
  "weekly_insight_email": true,
  "weekly_digest": true
})

// Write — saves all four goals under one generic schema
set_goal({ "title": "Finish 2-day STP", "measure": "event_distance_mi", "target": 206, "deadline": "2027-07-18", "priority": "primary", "why": "Big summer endurance milestone" })
set_goal({ "title": "Lose 5 lb", "measure": "body_weight_lb", "baseline": 185, "target": 180, "deadline": "2027-07-01", "priority": "supporting", "why": "Feel lighter on climbs without losing strength" })
set_goal({ "title": "Raise FTP to 210 W", "measure": "ftp_w", "baseline": 180, "target": 210, "deadline": "2027-07-01", "priority": "supporting", "why": "Hold a steadier pace across 206 miles" })
set_goal({ "title": "5 long rides (50+ mi) in 5 weeks", "measure": "rides_over_50mi_count", "target": 5, "deadline": "2027-02-07", "priority": "supporting", "why": "Build saddle comfort and steady pacing" })

// Read-only — generates/reads the initial adaptive week
get_plan({ "week": "current" })
```

**Visual card (`ui://pedalbuddy/week-plan`):**
```text
+----------------------------------------------------------+
|  WEEK 1 OF STP BASE · Polarized Weekend-Anchor           |
|  Target: 6.5 hrs · 4 rides · Primary: STP (28 wks out)   |
|----------------------------------------------------------|
|  Mon   Rest / easy mobility              Fuel: Easy day  |
|  Tue   30/15 Coach: 3x13x(30s/15s) 45m   Fuel: Hard day  |
|  Wed   Easy Zone 2 spin            60m   Fuel: Moderate  |
|  Thu   Easy Zone 2 + cadence       60m   Fuel: Moderate  |
|  Fri   Rest                              Fuel: Easy day  |
|  Sat   Long Ride #1 (52 mi, Z2)   3.5h   Fuel: Long day  |
|  Sun   Optional 30m spin or off          Fuel: Easy day  |
|----------------------------------------------------------|
|  Goals linked: STP · FTP 180->210W · 185->180lb · 0 of 5 |
+----------------------------------------------------------+
```

**Coach reply:**
> All four goals are saved, with **STP** as your primary target so the other three support it rather than fight it. Your Week 1 guide is ready—flexible if work or weather shifts a day.
>
> Next step: want to link **Garmin** and **Withings** now so rides and weight sync automatically, or start with manual logging? I'll also schedule your **7:00 AM daily brief** in Claude (with email backup if you don't open chat).

---

### Scene 4 — Morning Daily Brief, Summary of Yesterday & Day-Type Fueling

**Persona:** Kaushik · **Channel:** Scheduled 7:00 AM task in Claude

Claude's scheduled morning job calls the read-only `get_today_brief` tool. PedalBuddy marks `brief_viewed` so the email fallback stays quiet today. The brief covers today's ride, a short summary of yesterday, day-type fueling and sleep, and goal progress. The cycling-world digest is not part of the morning brief; it arrives weekly in the Sunday insight email (Scene 11), per the decisions in [Appendix D](#appendix-d--decisions-confirmed-dec-31-2026).

**Trigger:** Scheduled 7:00 AM local task in Claude

**Tool call:**
```json
// Read-only (readOnlyHint: true)
get_today_brief({})
```

**Visual card (`ui://pedalbuddy/today-brief`):**
```text
+----------------------------------------------------------+
|  GOOD MORNING · TUE JAN 5         28 wks to STP          |
|----------------------------------------------------------|
|  TODAY'S RIDE    30/15 Coach — 3x13 micro-intervals (45m)|
|                  Target: 215–220 W hard / ~100 W easy    |
|  FUEL & SLEEP    Hard day: carbs ~5–6 g/kg, protein ~150g|
|                  Eat a carb snack 60–90m before intervals|
|                  Sleep logged: 7h 20m (good to go)       |
|  GOALS           Long rides: 1 of 5 · Weight: 184.2 lb   |
|  YESTERDAY       Rest day · slept 7h 20m · 184.2 lb      |
+----------------------------------------------------------+
```

**Coach reply:**
> **Tuesday brief:** Today is your midweek **30/15 session** (45 min)—fuel it properly with carbs before and after, and save any calorie deficit for Friday's rest day. You're at **1 of 5** long rides and **184.2 lb**.
>
> Ready for intervals tonight, or do you need to swap Tuesday and Wednesday?

---

### Scene 5 — Plain-Language Manual Ride Log (No Bike Computer Needed)

**Persona:** Kaushik · **Channel:** Claude (mobile)

On a weekend ride, Kaushik leaves his Garmin at home or rides a borrowed bike—or represents any rider who doesn't own a bike computer at all. He logs the ride in one natural sentence. PedalBuddy saves it on the first call, marks power/HR as unavailable, and immediately counts it toward his distance and *"5 long rides in 5 weeks"* goals.

**User message:**
> "Hey, I did a 60 mile ride in 5 hours and 23 minutes yesterday on the Centennial Trail. Legs felt steady, fueled with two bottles and three gels."

**Tool call:**
```json
// Write (readOnlyHint: false) — saves immediately on first call
log_activity({
  "date": "2027-01-10",
  "sport": "cycling",
  "source": "manual_chat",
  "distance_mi": 60,
  "moving_time_sec": 19380,
  "location": "Centennial Trail",
  "rpe": 6,
  "notes": "Legs felt steady; fueled with two bottles and three gels."
})
```

**Visual card (`ui://pedalbuddy/activity-logged`):**
```text
+----------------------------------------------------------+
|  RIDE LOGGED · SUN JAN 10              Source: Chat log  |
|----------------------------------------------------------|
|  Centennial Trail                                        |
|  60.0 mi  ·  5h 23m  ·  11.1 mph avg  ·  RPE 6/10        |
|  Power / HR: not recorded (manual log)                   |
|----------------------------------------------------------|
|  Goal impact:                                            |
|  • Long rides (50+ mi): 2 of 5 complete                  |
|  • STP build: longest ride so far (60 mi)                |
+----------------------------------------------------------+
```

**Coach reply:**
> Saved your **60-mile Centennial Trail ride (5:23)**—that puts you at **2 of 5** long rides done and sets your longest ride of the STP build so far.
>
> One fueling note for next weekend: three gels over 5+ hours is roughly 15–20 g of carbs/hour. For 5-hour rides, bumping toward **50–60 g/hour** (e.g., carb mix in both bottles plus a snack every 45 minutes) will keep hour 5 feeling much stronger. Anything to adjust on that log?

---

### Scene 6 — Local Rides: "Find Rides Near Me", Add One to the Plan & Day-Before Brief

**Persona:** Kaushik · **Channel:** Claude (with Claude's own web search)

Kaushik is three weeks into his STP build and wants company on Saturday's long ride. Because he gave his city at onboarding (Scene 2), PedalBuddy knows where to look and which forecast to use. The chat app searches the web for rides near Redmond, reads the club and event pages it finds, and PedalBuddy ranks what comes back against his plan. He adds one ride, gets a personal brief the day before, and the ride is credited to his goals afterward. The same general event tool also accepts a ride he names himself, from a pasted link or in words. Why this shape was chosen, and which local-ride ideas were set aside, is recorded in the [brainstorm notes](../brainstorm/README.md#2-local-rides-city-events-on-the-plan-and-finding-rides).

**1. Find rides near me (read-only search on request)**

**User message (Wednesday, Jan 13):**
> "Find rides near me this Saturday."

**Behind the scenes:** Claude searches the web for rides near **Redmond, WA** this Saturday and reads the pages it finds. PedalBuddy supplies the saved city, goals, and this week's plan (for example through the read-only `get_plan`), so the results can be ranked by fit. There is no PedalBuddy search tool in v1; a `find_rides` tool backed by a paid search service is optional later, only if results turn out uneven across chat apps.

**Visual card (`ui://pedalbuddy/ride-cards`):**
```text
+----------------------------------------------------------+
|  RIDES NEAR REDMOND · SAT JAN 16      Illustrative rides |
|----------------------------------------------------------|
|  1. BEST FIT FOR YOUR PLAN                               |
|     Eastside endurance ride · 52 mi · steady pace        |
|     Sat 8:00 AM · ~1,900 ft climbing · Marymoor Park     |
|     Fits your Saturday long ride (50+ mi).  [Source ->]  |
|                                                          |
|  2. Sammamish social loop · 32 mi · relaxed pace         |
|     Sat 9:00 AM · ~1,100 ft · Redmond                    |
|     Shorter than your planned long ride.    [Source ->]  |
|                                                          |
|  3. Foothills century · 100 mi · brisk pace              |
|     Sat 7:00 AM · ~5,400 ft · Issaquah                   |
|     A big step up from your longest ride (60 mi).        |
|                                              [Source ->] |
|----------------------------------------------------------|
|  Details come from each ride's own page. Check the       |
|  linked page before you go.                              |
+----------------------------------------------------------+
```

*The ride names, distances, and times above are illustrative Seattle-area examples for the storyboard, not any club's actual schedule.*

**Coach reply:**
> I found three rides near Redmond this Saturday. The **52-mile eastside endurance ride** is the best fit: it's steady-paced and matches the long ride in your plan, so it would count toward your **5 long rides**. The 32-mile social loop is a nice easy day if your legs are tired, and the 100-mile century is a big jump this early in the build.
>
> Details come from each ride's own page, so check the linked page for the start time and meeting point. Want me to add one to your plan?

**2. Add the ride to the plan**

**User message:**
> "Add the 52-mile ride on Saturday."

**Tool call:**
```json
// Write (readOnlyHint: false) — one general event tool for any ride the rider names
add_event({
  "name": "Eastside endurance ride",
  "date": "2027-01-16",
  "start_time": "08:00",
  "distance_mi": 52,
  "climbing_ft": 1900,
  "start_location": "Marymoor Park, Redmond",
  "source_url": "https://example.com/illustrative-ride-page"
})
```

**Visual card (`ui://pedalbuddy/week-plan`):**
```text
+----------------------------------------------------------+
|  WEEK 3 · SATURDAY RIDE ADDED                            |
|----------------------------------------------------------|
|  Thu   Easy Zone 2 + cadence       60m   Moderate        |
|  Fri   Easy 40m spin (lighter)     40m   Moderate        |
|  Sat   EVENT: Eastside endurance ride                    |
|        52 mi · 8:00 AM · Marymoor Park   Long day        |
|  Sun   Rest or optional 30m spin         Easy day        |
|----------------------------------------------------------|
|  Day-before brief: Fri 6:00 PM, with the forecast        |
+----------------------------------------------------------+
```

**Coach reply:**
> Added the **52-mile ride on Saturday at 8:00 AM** from Marymoor Park. I made Friday a lighter 40-minute spin so your legs are fresh. I'll send your day-before brief on Friday evening with the forecast and your fueling numbers.

**Adding a ride by link or in words (same tool):** A rider can also paste a ride's link (*"add this ride: <link>"*) or describe it (*"I'm doing a solo century from Redmond on March 6, starting at 7"*). The chat app reads the page when there is a link, and `add_event` takes the same date, start time, distance, climbing, and start location. This works for any club or solo ride, in any city, with no code per club.

**3. Day-before brief (Friday, Jan 15, 6:00 PM)**

**Trigger:** Scheduled chat task the evening before a planned event, calling the read-only `get_today_brief` tool. If chat isn't opened, the email fallback carries the same brief.

**Tool call:**
```json
// Read-only (readOnlyHint: true)
get_today_brief({ "for": "tomorrow_event" })
```

**Visual card (`ui://pedalbuddy/event-brief`):**
```text
+----------------------------------------------------------+
|  TOMORROW · SAT JAN 16            Illustrative forecast  |
|----------------------------------------------------------|
|  Eastside endurance ride · 52 mi · 8:00 AM               |
|  Start: Marymoor Park, Redmond                           |
|                                                          |
|  FORECAST   41°F at 8 AM, light rain early, drying by    |
|             10 AM · SW wind 8 mph · sunset 4:52 PM       |
|  PACE       Steady endurance, conversational effort.     |
|             Expect about 3.5–4 hours of riding.          |
|  FUELING    60–75 g carbs per hour (ride over 2.5 h):    |
|             carb mix in both bottles + a snack hourly    |
|             Breakfast 2 hours before the start           |
|  TONIGHT    Carb-rich dinner, normal portions;           |
|             lay out rain jacket, lights, and bottles     |
+----------------------------------------------------------+
```

**Coach reply:**
> Tomorrow's 52-mile ride starts at **8:00 AM** from Marymoor Park. Expect **41°F and light rain early**, drying by mid-morning, with a light southwest wind, so bring a rain jacket and lights for the darker start.
>
> Keep it **steady and conversational**. Since the ride is over 2.5 hours, aim for **60–75 g of carbs per hour**, from carb mix in both bottles plus a snack each hour. Tonight, eat a carb-rich dinner at normal portions and get your bottles and layers ready.

**4. Afterward: logged and credited**

When the ride syncs from Garmin or Kaushik logs it in chat (*"Did the 52-mile ride, 3h 40m"*), PedalBuddy matches it to the planned event, saves it once, and credits it toward his goals: **long rides (50+ mi): 3 of 5**.

**Limits, said plainly:** Results are only as good as each club's page, so the rider confirms details on the linked page. Coverage is strong in big cities and thin in small towns. Search is read-only: PedalBuddy never stores club logins, never logs in to a club site, and never stores copies of club calendars. When the rider wants to register, PedalBuddy hands off the event URL via `next_actions` so a hosted chat assistant with its own cloud computer and vault can complete it at their request, or the rider can tap the link themselves.

---

### Scene 7 — Automatic Device Sync (Garmin, Withings, Intervals.icu, WHOOP)

**Persona:** Kaushik (and Maya) · **Channel:** Claude + background webhook sync

Automatic data removes manual friction. PedalBuddy connects directly to **Garmin Connect** (Starter tier for `.FIT` rides + sleep/HRV), **Withings** (smart scale weight), **Intervals.icu** (open analytics hub across Garmin/Wahoo/Hammerhead/Zwift), and **WHOOP / Oura** (recovery/sleep).

*How Strava is handled:* Because Strava's API agreement prohibits feeding Strava API data into third-party AI models, PedalBuddy does **not** pull rides from Strava's API into our coaching backend. Riders either connect Garmin/Intervals.icu directly, log in chat, or—if they already use Strava's official MCP connector in Claude—let Claude pass a user-approved summary into chat. Sharing 30/15 rides to Strava uses the Action Handoff (signed `.FIT` file link, no Strava API) in Scene 8.

**User message:**
> "Connect my Garmin and Withings scale so I don't have to type weight and outdoor rides."

**Tool call:**
```json
// Write — initiates OAuth link flow for selected sources
connect_source({
  "providers": ["garmin_connect", "withings"],
  "permissions": ["read_activities", "read_sleep_hrv", "read_weight"]
})
```

**Visual card (`ui://pedalbuddy/sources-status`):**
```text
+----------------------------------------------------------+
|  CONNECTED DATA SOURCES                                  |
|----------------------------------------------------------|
|  30/15 Coach App    Connected (same account)   Auto-sync |
|  Garmin Connect     [ Connect Garmin -> ]      Rides/HRV |
|  Withings Scale     [ Connect Withings -> ]    Weight    |
|  Intervals.icu      Not connected              Optional  |
|  WHOOP / Oura       Not connected              Optional  |
+----------------------------------------------------------+
```

**Coach reply:**
> Tap the Garmin and Withings links above to authorize them—once linked, outdoor rides, sleep, and morning weigh-ins will flow in automatically and deduplicate against anything you log by hand. (Whenever you want an indoor 30/15 session on Strava, just ask—I'll hand over a ready-to-upload `.FIT` file link.)

---

### Scene 8 — 30/15 Coach Session Synced & Handed Off to Strava

**Persona:** Kaushik · **Channel:** 30/15 Coach mobile app → PedalBuddy MCP → Action Handoff

Kaushik finishes a 35-minute Rønnestad 30/15 workout on his trainer in the **30/15 Coach** Expo app. Because both apps share the same Supabase project (`fcunibywhitwynpfxvuu`), the completed session appears in PedalBuddy immediately. PedalBuddy has no Strava API integration; instead, `export_activity_file` generates a signed, short-lived `.FIT` download link plus a `next_actions` handoff (`upload_to_strava`) so a hosted chat assistant with its own cloud computer and vault can upload it at Kaushik's request—or Kaushik can tap the link himself.

**User message (opening chat after his shower):**
> "Just finished my 30/15 ride. Did it come through? Give me the file for Strava."

**Tool calls:**
```json
// Read-only — fetches latest activity and generates signed .FIT + next_actions handoff
get_progress({ "scope": "latest_activity" })
export_activity_file({ "activity_id": "latest", "format": "fit" })
```

**Visual card (`ui://pedalbuddy/activity-logged`):**
```text
+----------------------------------------------------------+
|  30/15 COACH SESSION · TUE JAN 12   Synced from 30/15    |
|----------------------------------------------------------|
|  Rønnestad 3x13 (30s hard / 15s easy)                    |
|  42m  ·  218 W hard avg  ·  154 bpm avg  ·  IF 0.88      |
|  Estimated FTP signal: 186 W (+6 W vs. Jan 1 baseline)   |
|----------------------------------------------------------|
|  FIT export:    [Download .FIT ->] · Ready for Strava    |
|  Goal impact:   FTP goal 180 -> 210 W (now ~186 W, 20%)  |
+----------------------------------------------------------+
```

**Coach reply:**
> Yes—your **3x13 30/15 session** is in. You held **218 W** across the hard blocks with steady heart rate, which nudges your estimated FTP up to **~186 W** (20% of the way to 210 W). Your `.FIT` file is ready above; if your assistant has a cloud computer and your Strava login in its vault, ask it to upload it for you, or tap the link to drop it onto Strava yourself.
>
> Grab a recovery meal with protein and carbs tonight, and keep tomorrow's 60-minute ride truly easy (Zone 2).

---

### Scene 9 — "How Am I Doing?" Multi-Goal Status & Trend Charts

**Persona:** Kaushik · **Channel:** Claude

Six weeks in, Kaushik checks his overall status across all four goals. PedalBuddy returns two visual MCP Apps views: a **multi-goal status card** and a **trend chart** with real gaps (missing days stay empty rather than fabricated) and clear human dates.

**User message:**
> "How am I doing across all my goals? Show me my FTP and weight trends."

**Tool calls:**
```json
// Read-only
get_progress({ "scope": "all_goals" })
get_trends({ "metrics": ["ftp_w", "body_weight_lb"], "range": "60d" })
```

**Visual card 1 (`ui://pedalbuddy/goal-dashboard`):**
```text
+----------------------------------------------------------+
|  GOAL STATUS · FEB 14             22 weeks to STP        |
|----------------------------------------------------------|
|  [PRIMARY] Finish 2-day STP (206 mi · Jul 18)            |
|  Longest ride: 68 mi  [======..............] On track    |
|                                                          |
|  Raise FTP: 180 -> 210 W                                 |
|  Now: 192 W (+12 W)   [========............] 40% done    |
|                                                          |
|  Lose 5 lb: 185 -> 180 lb                                |
|  Now: 182.6 lb (-2.4) [==========..........] 48% done    |
|                                                          |
|  5 long rides (50+ mi) in 5 weeks                        |
|  Completed: 4 of 5    [================....] 1 left      |
+----------------------------------------------------------+
```

**Visual card 2 (`ui://pedalbuddy/metric-trends`):**
```text
+----------------------------------------------------------+
|  TRENDS · DEC 16 – FEB 14 (60 DAYS)                      |
|----------------------------------------------------------|
|  FTP (W) — Steady climb from 180 W to 192 W              |
|  210 | - - - - - - - - - - - - - - - - - - - - target    |
|  195 |                                    *---*          |
|  180 | *------*------*--------*-----*                    |
|        Dec 16        Jan 5         Jan 25       Feb 14   |
|                                                          |
|  WEIGHT (lb, 7-day avg) — Down 2.4 lb, no crash drops    |
|  186 | *---*                                             |
|  183 |      \----*-----*    (gap)    *---*               |
|  180 | - - - - - - - - - - - - - - - - - - - - target    |
|        Dec 16        Jan 5         Jan 25       Feb 14   |
+----------------------------------------------------------+
```

**Coach reply:**
> You're ahead of pace on all four goals: **FTP is up +12 W to 192 W**, **weight is down 2.4 lb to 182.6 lb** at a sustainable ~0.4 lb/week, and you're at **4 of 5** long rides with one weekend left.
>
> Next weekend's 65-mile ride closes out your 5-of-5 consistency goal cleanly. Want to keep the same rhythm for the next block?

---

### Scene 10 — Goal Conflict Moment (Weight Loss vs. Peak Build)

**Persona:** Kaushik · **Channel:** Proactive insight inside the morning brief (or when Kaushik asks why his legs feel flat)

In late May, Kaushik's STP volume ramps to 9 hours/week with 85-mile Saturday rides. Trying to finish the last 2 pounds of his weight goal fast, he cuts carbs hard on Tuesday and Wednesday. PedalBuddy spots three converging signals: rapid 7-day weight drop (-1.8 lb), poor sleep (5h 45m average), and a failed 30/15 session (power dropped 14 W in Set 3).

**User message:**
> "My legs felt dead on today's 30/15—barely finished Set 2. What's going on?"

**Tool call:**
```json
// Read-only — checks recent load, weight trend, sleep, and goal interactions
get_progress({ "scope": "conflict_check", "window_days": 14 })
```

**Visual card (`ui://pedalbuddy/goal-conflict`):**
```text
+----------------------------------------------------------+
|  GOAL TRADE-OFF DETECTED                                 |
|----------------------------------------------------------|
|  Primary goal:  STP 206 mi (7 weeks away — Peak Build)   |
|  Tension with:  Lose 5 lb (cutting hard during peak vol) |
|                                                          |
|  Signals over the last 7 days:                           |
|  • Weight: -1.8 lb in 7 days (faster than ~0.5 lb/wk)    |
|  • Sleep:  5h 45m avg (down 1h 15m vs. your baseline)    |
|  • 30/15:  Set 3 power down 14 W, RPE 9/10               |
|----------------------------------------------------------|
|  Suggested rebalance (your call):                        |
|  1. Pause deficit on Tue (30/15) & Sat (long ride)       |
|  2. Keep a mild 250–300 kcal deficit on easy/rest days   |
|  3. Or hold weight at 181 lb until after STP             |
+----------------------------------------------------------+
```

**Coach reply:**
> Two of your goals are pulling against each other right now. You're in your biggest STP volume month while dropping **1.8 lb in one week** on under 6 hours of sleep—classic under-fueling for a hard block, which explains why Set 2 felt heavy.
>
> Since **STP is your primary goal** (7 weeks out), I'd recommend **fueling Tuesday's 30/15 and Saturday's long ride fully** (carbs before, during, and after) and either holding weight around **181 lb** until after STP or keeping only a small deficit on rest days. Which option feels better to you? *(Note: if fatigue lingers even after eating and sleeping well for a week, it's worth checking in with your doctor.)*

---

### Scene 11 — Weekly Insight Email with Charts & Daily Brief Fallback

**Persona:** Kaushik · **Channel:** Email from `PedalBuddy <noreply@mail.pedalbuddy.example>` to `kaushik@example.com`

Two email patterns keep riders engaged without spamming them:
1. **Daily brief fallback:** If Kaushik didn't open Claude by 7:00 PM on a day his brief was set for 7:00 AM, the hourly job sends one short text-first email (max 1/day).
2. **Weekly insight email with charts:** Sent Sunday evening (configurable), showing rendered trend charts for the exact metrics tied to his active goals, plus one concrete focus for the week ahead. For riders who opt in, it also carries the weekly "In the cycling world" digest: cycling news, tips, and a notable video, filtered for the rider's segment, with original 1-sentence summaries and direct outbound links (never copying full articles).

**Trigger:** Sunday 6:00 PM local scheduled server job (Resend)

**Email preview (rendered in inbox):**
```text
From:    PedalBuddy <noreply@mail.pedalbuddy.example>
To:      kaushik@example.com
Subject: Your week in cycling: 7.4 hrs, FTP 198 W, 8 weeks to STP

+----------------------------------------------------------+
|  PEDALBUDDY · WEEKLY INSIGHT (MAY 17 – MAY 23)           |
|----------------------------------------------------------|
|  HIGHLIGHT                                               |
|  Strong aerobic week: 7h 24m across 4 rides, anchored by |
|  your 78-mile Saturday ride (average HR 138 bpm—6 bpm    |
|  lower than your 60-mile ride in January).               |
|                                                          |
|  [Embedded Chart 1: FTP Trend — 180 W -> 198 W]          |
|  [Embedded Chart 2: Weight 7-day avg — 185 -> 181.2 lb]  |
|  [Embedded Chart 3: Weekly Hours — 5.5 -> 7.4 hrs]       |
|                                                          |
|  GOAL SNAPSHOT                                           |
|  • STP (206 mi · Jul 18):  8 weeks out · On track        |
|  • FTP (210 W):            198 W (60% of gain)           |
|  • Weight (180 lb):        181.2 lb (holding steady)     |
|                                                          |
|  ONE FOCUS FOR NEXT WEEK                                 |
|  Test your STP Day-1 bottle mix (65 g carbs/hr) on       |
|  Saturday's 85-mile ride.                                |
|                                                          |
|  IN THE CYCLING WORLD THIS WEEK                          |
|  • Video: fueling for back-to-back long days (GCN).      |
|    Fits your STP weekend. [Watch ->]                     |
|  • News: STP 2027 registration and route notes.          |
|    [Read ->]                                             |
|                                                          |
|          [ Open in Chat -> ]   [ Pause emails ]          |
+----------------------------------------------------------+
```

---

### Scene 12 — Missed Days & Calm Welcome Back

**Persona:** Kaushik · **Channel:** Claude (after 5 quiet days during a work trip)

Kaushik travels for work Monday through Friday—no bike, no logs, no chat opens. On Saturday morning he opens Claude. There is **no broken streak**, **no red warning banner**, and **no guilt**. PedalBuddy offers a one-line approximate catch-up if he wants to note the week, and reshuffles the weekend gently so he doesn't try to cram 6 missed hours into Sunday.

**Trigger:** Scheduled brief or Kaushik opening chat after 5 missed days

**Tool call:**
```json
// Read-only
get_today_brief({})
```

**Visual card (`ui://pedalbuddy/today-brief`):**
```text
+----------------------------------------------------------+
|  WELCOME BACK · SAT JUN 6          6 weeks to STP        |
|----------------------------------------------------------|
|  Quiet week logged (Mon–Fri) — no worries, fitness       |
|  barely moves in 5 days off the bike.                    |
|                                                          |
|  SUGGESTED RE-ENTRY                                      |
|  • Today: Easy 60–75 min Zone 2 spin (shake out travel)  |
|  • Sun:   65-mile steady endurance ride (not 95 mi!)     |
|                                                          |
|  Optional: reply in one line if you walked/lifted on     |
|  your trip and want an approximate note saved.           |
+----------------------------------------------------------+
```

**Coach reply:**
> Welcome back from the trip. Five days off doesn't erase six months of base—and we won't try to "make up" missed hours this weekend.
>
> Take an easy **60-minute spin today** to open the legs, then a **65-mile steady ride tomorrow**. Want to save a quick note for the travel week (like *"hotel gym twice, mostly walking"*), or just jump straight into Saturday?

---

### Scene 13 — Racer's Race-Week Taper & Opener Session (Maya)

**Persona:** Maya (Cat 3 crit & gravel racer · Full week-by-week plan) · **Channel:** ChatGPT or Claude

Six days before her A-event (the June State Criterium, where she is chasing 10 upgrade points toward Cat 2), Maya asks for her race-week taper. PedalBuddy drops weekly volume by ~50% while keeping brief high-intensity touches so freshness (TSB) rises without feeling flat, and layers in race-week carb and sleep cues.

**User message:**
> "State Crit is Sunday. Walk me through taper week and my Saturday openers."

**Tool calls:**
```json
// Read-only
get_plan({ "week": "2027-06-08" })
get_progress({ "scope": "readiness", "window_days": 14 })
```

**Visual card (`ui://pedalbuddy/week-plan`):**
```text
+----------------------------------------------------------+
|  RACE WEEK TAPER · STATE CRIT (A-EVENT · SUN JUN 14)     |
|  Volume: -50% (5.5 hrs vs. 11 hrs) · TSB target: +8/+12  |
|----------------------------------------------------------|
|  Mon   Full rest                        Sleep priority   |
|  Tue   60m: 3x4m @ 105% FTP (330 W)     Keep legs sharp  |
|  Wed   60m easy Z2 + 4x10s sprints      Normal carbs     |
|  Thu   45m easy spin                    Start carb bump  |
|  Fri   Full rest (bike check + tires)   8–10 g/kg carbs  |
|  Sat   45m Openers: 3x1m @ VO2 + 3x15s  8–10 g/kg carbs  |
|  Sun   A-RACE: State Crit (60 min)      Pre-race + gel   |
|----------------------------------------------------------|
|  WHOOP / Intervals: CTL 74 · ATL 66 · TSB +8 (rising)    |
+----------------------------------------------------------+
```

**Coach reply:**
> Your CTL is **74** and form is climbing right into the **+8 to +12** window for Sunday. Volume drops in half this week while Tuesday and Saturday keep short, snappy efforts so your legs stay responsive for crit surges.
>
> **Two race-week reminders:** prioritize Thursday and Friday night sleep (Saturday night nerves rarely hurt performance if the two nights before are solid), and shift to **8–10 g/kg carbs** Friday–Saturday with lower fiber on Saturday night. Want a 15-minute warm-up protocol for the parking lot on Sunday?

---

### Scene 14 — Elite Co-Pilot Alongside a Human Coach (Devon)

**Persona:** Devon (Cat 1 team rider · Analytics & Co-Pilot Mode) · **Channel:** Claude

Devon's human coach writes his workouts in Intervals.icu. PedalBuddy **never alters or second-guesses his coach's plan**—instead, it acts as a fast debrief and fueling co-pilot. After a 4-hour team training ride, Devon asks how his late-ride power held up and wants a bottle/gel plan for next weekend's 110-mile road race.

**User message:**
> "Look at today's 4-hour ride from Intervals.icu—how did my 5-minute power hold up after 2,500 kJ? And draft a 90 g/hr bottle + gel plan for Saturday's 110-mile road race."

**Tool call:**
```json
// Read-only — inspects synced Intervals.icu ride data
get_progress({ "scope": "latest_activity", "include_durability": true })
```

**Visual card (`ui://pedalbuddy/activity-logged`):**
```text
+----------------------------------------------------------+
|  DURABILITY DEBRIEF · 4h 08m TEAM RIDE   Intervals.icu   |
|----------------------------------------------------------|
|  Work: 3,120 kJ  ·  NP: 274 W  ·  IF: 0.78               |
|  5-min power fresh (0–1,000 kJ):    392 W                |
|  5-min power late  (>2,500 kJ):     376 W (-4.1% fade)   |
|----------------------------------------------------------|
|  Mode: Co-Pilot (human coach owns your workout calendar) |
+----------------------------------------------------------+
```

**Coach reply:**
> Your late-ride durability looks sharp: only a **4.1% drop** in 5-minute power after 2,500 kJ (**376 W** vs. **392 W** fresh). Worth flagging to your coach as a green light for Saturday.
>
> **Saturday 110-mile race (~4.5 hrs) — 90 g/hr fueling card (405 g total):**
> - **2x 750 mL bottles on bike:** 60 g glucose:fructose mix each (120 g)
> - **Feed zone at mile 58:** swap for 2 fresh 60 g bottles (120 g)
> - **Pockets:** 5x 30 g gels + 1x 25 g chew pack (175 g) — one every 40 min from 0:30 onward
> - **Caffeine:** 100 mg gel at ~2h 45m (60 min before the final climb)
>
> Want me to save a short debrief note so you can paste it to your coach?

---

### Scene 15 — Event Weekend & What Comes Next (STP 206 Miles)

**Persona:** Kaushik · **Channel:** Claude

July arrives. Kaushik finishes Day 1 (Seattle to Centralia, ~105 miles), checks in from his hotel for a calm Day 1 → Day 2 recovery cue, and completes Day 2 into Portland. Afterward, PedalBuddy celebrates the milestone, schedules a light recovery week, and invites him to choose his next chapter—without pressuring him into an immediate new target.

**User message (Saturday night in Centralia):**
> "Day 1 done! 105 miles in 7 hours 15 minutes. Legs are tired, stomach held up great on 60 g/hr. How do I set myself up for Day 2?"

**Tool call:**
```json
// Write — logs Day 1 (or reconciles with Garmin sync)
log_activity({
  "date": "2027-07-18",
  "sport": "cycling",
  "source": "manual_chat",
  "distance_mi": 105,
  "moving_time_sec": 26100,
  "location": "STP Day 1: Seattle -> Centralia",
  "rpe": 7,
  "notes": "Stomach held up great at 60 g/hr."
})
```

**Visual card (`ui://pedalbuddy/goal-dashboard` — after Day 2 completion):**
```text
+----------------------------------------------------------+
|  EVENT COMPLETE · SEATTLE TO PORTLAND (206 MI)           |
|----------------------------------------------------------|
|  Day 1: 105.0 mi (7h 15m)  ·  Day 2: 101.4 mi (6h 58m)   |
|  Total: 206.4 mi  ·  Zero bonks  ·  Finished strong      |
|                                                          |
|  6-MONTH JOURNEY                                         |
|  • FTP:        180 W -> 206 W (+26 W)                    |
|  • Weight:     185.0 lb -> 180.4 lb (-4.6 lb)            |
|  • Long rides: 14 rides over 50 mi                       |
|----------------------------------------------------------|
|  Next 7 days: Recovery week (easy spins only, no plan    |
|  pressure). Pick your next goal whenever you're ready.   |
+----------------------------------------------------------+
```

**Coach reply (Saturday night):**
> Huge Day 1—**105 miles** with a happy stomach means your fueling practice paid off.
>
> **Tonight's 3-step Day 2 reset:**
> 1. **Dinner:** High-carb, familiar meal + **30–40 g protein** and plenty of salty fluids—skip alcohol tonight so sleep quality stays high.
> 2. **Feet up:** 10 minutes gentle stretching, lay out bottles and chamois cream now.
> 3. **Morning:** Eat breakfast 90–120 min before roll-out, and start Day 2 **easy for the first 30 minutes** while stiff legs warm up.
>
> *(And after Day 2 in Portland:)* You did it—**206.4 miles** across two days, **+26 W** on your FTP, and **4.6 lb** lighter than January. Take this week completely easy; next Sunday we can decide whether you want light summer maintenance pings, a fall hill-climb target, or a break.

---

### Scene 16 — Preferences, Pausing, Data Export & Account Deletion

**Persona:** Kaushik · **Channel:** Claude

Riders stay in full control of notifications and data at all times, in plain English—modeled directly on RightAge's one-line preference updates, zero-loss pause, owner-only ZIP export, and two-step confirmed delete.

**1. One-line preference change or pause (no confirmation friction):**
- User: *"Pause my daily emails for two weeks while I'm on vacation, and turn off the weekly cycling digest."*
- Tool call: `set_preferences({ "pause_until": "2027-08-08", "weekly_digest": false })` *(Write)*
- Visual card (`ui://pedalbuddy/preferences-saved`): Shows *"Paused until Aug 8 · All rides and goals kept · Weekly digest: Off"*.
- Coach reply: *"Done—daily emails are paused until August 8 and the weekly cycling digest is off. All your rides and goals stay right where they are."*

**2. Export my data (read-only, owner-only ZIP):**
- User: *"Export all my PedalBuddy data."*
- Tool call: `export_my_data({})` *(Read-only)*
- Visual card (`ui://pedalbuddy/export-ready`):
```text
+----------------------------------------------------------+
|  DATA EXPORT READY                                       |
|----------------------------------------------------------|
|  Includes: profile.json, goals.json, activities.csv,     |
|            measurements.csv, plans.json, README.txt      |
|  Link:     [ Download ZIP (signed-in owner only) -> ]    |
|  Security: Deleted after first download or 24 hours.     |
+----------------------------------------------------------+
```
- Coach reply: *"Your export is ready above—signed-in owner access only, and the file clears after download or 24 hours."*

**3. Delete my data (two-step destructive guard):**
- User: *"Delete my PedalBuddy data."*
- Step 1 tool call: `delete_my_data({ "confirm": false })` *(Destructive, returns warning without deleting)*
- Visual card (`ui://pedalbuddy/delete-warning`): Lists what will be permanently removed (goals, synced & manual logs, preferences, connected-source tokens), clarifies whether the 30/15 Coach mobile account is affected, and offers one-tap export first.
- Coach reply: *"This will permanently delete your PedalBuddy goals, logs, and connected-source links. Want to export a ZIP first? If you're sure, reply **'Yes, delete my PedalBuddy data'** and I'll remove it."*
- Step 2 (only after clear confirmation in the latest message): `delete_my_data({ "confirm": true })` → renders `ui://pedalbuddy/deleted` and confirms removal in one line.

---

## 6. Appendices (Provisional Details for the Brainstorm)

> **Note:** Everything below is provisional. Final tool names, schemas, and data models will be locked after we brainstorm on this storyboard.

### Appendix A — Candidate MCP Tool Catalog (Provisional)

Designed to stay **small, generic, and long-lived** (15 tools total). New goal types, metrics, or device integrations add *data*, not new tools. Every tool carries clear `readOnlyHint` and `destructiveHint` annotations.

| Tool | Type | View (`ui://`) | One-Line Purpose |
| :--- | :--- | :--- | :--- |
| `get_today_brief` | Read-only | `today-brief` | Short morning message: today's ride, day-type fuel/sleep cue, summary of yesterday, goal snapshot; marks brief viewed so email fallback stays quiet. |
| `get_progress` | Read-only | `goal-dashboard` / `activity-logged` / `goal-conflict` | Overview of all active goals, latest activity details (including durability), readiness summary, or goal-conflict check. |
| `get_trends` | Read-only | `metric-trends` | Time-series chart for any stored metric (FTP, weight, weekly hours, sleep, HRV, long-ride count) over a chosen range with real gaps. |
| `get_plan` | Read-only | `week-plan` | Current, next, or named week's training and fueling guide adapted to involvement level and philosophy. |
| `set_profile` | Write | `onboarding-defaults` | Save or update rider segment, weekly availability, gear, and baseline metrics on the first call. |
| `add_event` | Write | `week-plan` | Add any ride the rider names (a club ride, another club's ride, or a solo century), from a pasted link or in words: date, start time, distance, climbing, start location, optional source link. Fits it into the plan with lighter days before it and schedules the day-before brief. |
| `set_goal` | Write | `goal-dashboard` | Create, update, pause, or archive a goal using the unified schema (measure, target, deadline, priority, why). |
| `adjust_plan` | Write | `week-plan` | Reshuffle or scale the current week's plan for travel, weather, fatigue, or illness (blocked in Co-Pilot mode when a human coach owns the calendar). |
| `log_activity` | Write | `activity-logged` | Save a plain-language manual ride/workout or update a correction on the first call; counts toward all matching goals. |
| `log_measurement` | Write | `activity-logged` | Save a body or recovery measurement (weight, sleep hours, resting HR, HRV, soreness, or catch-up note) on the first call. |
| `set_preferences` | Write | `preferences-saved` | Update involvement level, training style, brief time/timezone, email fallback, weekly insight email, weekly cycling digest, or pause/resume dates in one call. |
| `connect_source` | Write | `sources-status` | Start, inspect, or revoke connections to Intervals.icu (v1), and future Garmin Connect, Withings, WHOOP, or Oura. (No Strava API.) |
| `export_activity_file` | Read-only | `activity-logged` | Generate a short-lived signed `.FIT` download link plus a `next_actions` handoff (`upload_to_strava`) for a hosted assistant or manual upload. |
| `export_my_data` | Read-only | `export-ready` | Generate an owner-only, 24-hour signed ZIP export of all PedalBuddy data (JSON + CSVs + README). |
| `delete_my_data` | Destructive | `delete-warning` → `deleted` | Two-step deletion: `confirm: false` shows warning and export offer; `confirm: true` permanently removes PedalBuddy data. |

**Optional later, not in v1:** `find_rides` (read-only), backed by a paid search service, only if "find rides near me" results from the chat apps' own web search turn out uneven across apps. Cost per query matters for a free app. In v1 the chat app searches the web, and PedalBuddy supplies the saved city, goals, and plan.

---

### Appendix B — MCP Apps (`ui://`) Visual Views

Every view also returns clean plain-text fallback content for hosts that do not render MCP Apps HTML views.

| View URI | Shown When | Key Visual Elements |
| :--- | :--- | :--- |
| `ui://pedalbuddy/onboarding-defaults` | After Step 1 basics during onboarding | Prefilled involvement, training style, and notification toggles ready for one-reply confirmation |
| `ui://pedalbuddy/ride-cards` | Asking "find rides near me" | A few nearby rides ranked by fit with the plan: date, start time, distance, pace, climbing, start point, a one-line fit note, and a link to the source page; reminder to confirm details on that page |
| `ui://pedalbuddy/event-brief` | Day-before brief for a planned event | Event summary, local forecast and daylight, target pace, personal fueling (carbs per hour from weight and ride length), and dinner the night before |
| `ui://pedalbuddy/week-plan` | Viewing or adjusting a training week, or adding an event | 7-day grid with session, duration/intensity, day-type fueling label, and linked goals |
| `ui://pedalbuddy/today-brief` | Morning brief or welcome-back | Personal brief (ride, yesterday, fuel/sleep, goals) |
| `ui://pedalbuddy/activity-logged` | After logging or syncing a ride/measurement | Compact receipt: distance/time/power, signed `.FIT` download link (when exported), and updated goal progress |
| `ui://pedalbuddy/goal-dashboard` | Multi-goal status or event completion | All active goals with progress bars, primary/supporting badges, and "x of N" consistency counts |
| `ui://pedalbuddy/metric-trends` | Asking about FTP, weight, hours, or sleep over time | Multi-line chart with target line, real empty gaps, human dates, and one-sentence summary per metric |
| `ui://pedalbuddy/goal-conflict` | Conflicting goals detected (e.g., deficit during peak build) | Side-by-side goal tension, 7-day signals, and 2–3 clear rebalance choices |
| `ui://pedalbuddy/sources-status` | Linking or checking devices/apps | Connection list with status, OAuth link buttons, and data-direction labels (read vs. upload-only) |
| `ui://pedalbuddy/preferences-saved` | Changing brief time, digest, or pause state | One-line confirmation card showing active channels and pause window |
| `ui://pedalbuddy/export-ready` | Requesting a data export | Contents summary + owner-only download link + 24-hour expiry notice |
| `ui://pedalbuddy/delete-warning` & `deleted` | Requesting account/data deletion | Clear list of removed items + export-first option, then final confirmation card |

---

### Appendix C — Core Data Entities (Conceptual)

Provisional conceptual model (no SQL or schema code yet), hosted in our dedicated Supabase project (`fcunibywhitwynpfxvuu`) with per-user Row Level Security:

- **`rider_profiles`** — Segment, weekly days/hours, long-ride days, indoor/outdoor access, gear list, involvement level, training style, baseline FTP/weight, saved city (city only, no street address), timezone.
- **`events`** — Rides the rider puts on the plan (club rides, solo centuries, target events): name, date, start time, distance, climbing, start location, optional source link, and the matched activity once ridden and credited to goals.
- **`goals`** — Generic multi-goal table: title, category, measure key, baseline, target, unit, deadline, priority (`primary` / `supporting` or A/B/C), status, and personal `why`.
- **`activities`** — Unified ride/workout log across 30/15 Coach sessions, Garmin/Intervals.icu syncs, and manual chat logs (with source tag, deduplication key, optional power/HR/kJ, and outbound share links such as Strava URL).
- **`measurements`** — Daily/periodic body and recovery values (weight, sleep duration, resting HR, HRV, RPE/soreness, approximate catch-up notes) with local calendar date and source tag.
- **`training_plans`** — Current and historical weekly guides (sessions, day-type fueling labels, taper/phase metadata, locked flag for Co-Pilot mode).
- **`connected_sources`** — Per-user OAuth tokens, provider name, granted scopes (read vs. upload-only), and last-sync timestamp.
- **`preferences`** — Brief time, email fallback on/off, weekly insight email cadence, weekly digest opt-in + topic filters, pause window, and quiet hours.
- **`insight_deliveries`** — Audit of daily briefs viewed, fallback emails sent, weekly chart emails sent, and security notices (prevents duplicate emails).

---

### Appendix D — Decisions (confirmed Dec 31, 2026)

> **Status: decisions, confirmed Dec 31, 2026.** Kaushik confirmed and accepted all seven items below. The Apple Health bridge (item 8) is still open.

| # | Question | Decision |
| :--- | :--- | :--- |
| 1 | **Product name & domain.** What do we call the wider coaching product, and which domain hosts the MCP endpoint and sends email? | **PedalBuddy**, chosen before the build. The trademark, app-store, and domain checks are still to run. Nearby names to weigh: **Velo Buddy** (a cycling app with an AI training coach) and **Cyclebuddy** (a group-ride app). The domain is still open. |
| 2 | **First chat app to build & test in.** | **Claude first**, then **Grok Bot**, then **ChatGPT**. |
| 3 | **First automatic ride integration.** Garmin Connect or Intervals.icu? | **Intervals.icu first**, and **apply to the Garmin partner program in parallel** so Garmin can follow without waiting. |
| 4 | **Strava & outside-site actions.** | **No Strava API integration** (dropped to avoid paid developer accounts). PedalBuddy uses the **Action Handoff**: `export_activity_file` returns a signed `.FIT` link + `next_actions` so a hosted chat assistant with its own cloud computer and vault (or the rider via direct link) handles Strava uploads and club registrations. |
| 5 | **Cycling-world digest.** Daily or weekly? | Start **weekly**, folded into the **Sunday insight email**, rather than a daily morning digest. |
| 6 | **Relationship to the 30/15 Coach mobile app & deletion.** | **One account, one delete**: deleting wipes all cloud data for the account. Data that lives only on the phone stays unless the rider also picks **"erase this phone"**. |
| 7 | **Charts in weekly emails.** Embedded images or a web view? | **Both**: server-rendered chart images in the email, plus a link to a signed-in web view. |
| 8 | **Apple Health bridge.** Should the 30/15 iOS app forward Apple Health weight, sleep, and rides for riders without Garmin or Withings? | Out of v1 by default (mobile app work is paused). |
