# Pedal Crew — Brainstorm Notes

*Status: Brainstorming · Last updated: December 31, 2026*  
*Product name: **Pedal Crew** (renamed Dec 31, 2026 from PedalBuddy due to US trademark reg. 6630209; domain `heypedalcrew.com`)*

These notes record what we decide while brainstorming Pedal Crew, the free-for-good cycling coach that lives inside Claude, Grok Bot, and ChatGPT. Each topic starts with the rider's need, then the decision, then the details and the ideas we set aside. The [storyboard](../storyboard/README.md) shows how each decision looks in chat, and the [research library](../research/README.md) holds the evidence behind it.

Related documents: [Implementation plan](../plan/README.md) · [Product storyboard](../storyboard/README.md) · [Market research](../research/cycling-coaching-market-research.md) · [Nutrition and sleep](../research/nutrition-and-sleep.md)

---

## Table of Contents

1. [Where the brainstorm stands](#1-where-the-brainstorm-stands)
2. [Local rides: city, events on the plan, and finding rides](#2-local-rides-city-events-on-the-plan-and-finding-rides)
3. [Decisions log](#3-decisions-log)

---

## 1. Where the brainstorm stands

Pedal Crew's job is to help the rider get better. It is free for good, works offline-first where it can, and avoids dark patterns. The storyboard walks three riders through the whole experience, and on December 31, 2026 Kaushik confirmed seven product decisions (listed in the [decisions log](#3-decisions-log)).

The first topic added after those decisions is **local rides**: how Pedal Crew uses where a rider lives, how rides the rider chooses to do get onto the plan, and how a rider can find rides nearby when they ask.

---

## 2. Local rides: city, events on the plan, and finding rides

*Decided in conversation on December 31, 2026, after first-principles pushback.*

### 2.1 The big picture

Most of a rider's riding happens close to home: the weekend long ride, a club ride, a solo century. Pedal Crew should help with those rides in three ways, and no more:

1. **Know the rider's city**, so briefs can use local weather, daylight, and time zone.
2. **Put any ride the rider names onto the plan**, fit the days around it, brief the rider the day before, and credit the ride afterward.
3. **Find rides near the rider when they ask**, using the chat app's own web search.

Everything here works in any city without code for any particular club. Pedal Crew never stores third-party logins or copies of club calendars. Instead, it hands off the event URL via `next_actions` so a hosted chat assistant with its own cloud computer and vault can register or cancel at the rider's request—or the rider can tap the link directly.

### 2.2 The rider's city

Onboarding asks for the rider's **city only**, never a street address, for privacy.

The city is used for three things:

- **Weather and daylight** in the day-before brief: wind, rain, heat, and when it gets dark.
- **Time zone** for nudges and briefs.
- **Local context**, such as which area to search when the rider asks for rides nearby.

### 2.3 Events on the plan (general, v1)

Any ride the rider names can go on the plan: a Cascade Bicycle Club ride, another club's ride, or a solo century. The rider can paste a link or describe the ride in words. The chat app reads the page when there is a link.

Pedal Crew needs **one general tool** that takes the ride's date, start time, distance, climbing, and start location. From there it:

- **Fits the ride into the plan**, with lighter days before it.
- **Sends a day-before brief** personal to the rider:
  - target pace,
  - fueling based on the rider's weight and the ride's length (60–90 g of carbs per hour for rides over 2.5 hours),
  - dinner the night before,
  - the forecast.
- **Logs and credits the ride afterward**, for example "4 of 5 long rides done".

Because the tool is general, it works in any city with no code per club.

### 2.4 "Find rides near me" (search on request)

The rider asks, for example, *"find rides near me this weekend."* The chat app searches the web for that city, reads club and event pages, and returns a few ride cards with the date, distance, pace, start point, and a link to the source page. The cards are ranked by fit with the rider's plan, for example *"this 50-miler fits your long ride."*

**How it starts:** with the chat app's own web search. Pedal Crew provides the city, goals, and plan context. A Pedal Crew `find_rides` tool backed by a paid search service is added only if results turn out uneven across apps. Cost per query matters for a free app.

**Limits, stated plainly to the rider:**

- Results are only as good as each club's page, so the rider confirms details on the linked page.
- Coverage is strong in big cities and thin in small towns.
- Pedal Crew itself stays read-only (never stores club passwords); registration/cancellation uses the Action Handoff (`next_actions`) to the rider's hosted assistant or direct link.
- No per-club scrapers, no stored copies of club calendars, and no logins.

### 2.5 Ideas set aside, and why

| Idea | Outcome | Why |
| :--- | :--- | :--- |
| Cascade-specific integration | Rejected | No public API, fragile, possible terms violations, and it helps only one club. |
| Generic packing lists | Rejected | Already everywhere; only the personal fueling numbers matter. |
| An "uplifting feed" | Rejected | Drifts toward engagement for its own sake, against the no-dark-patterns rule. Real progress is uplifting enough. |
| Ride-leader group reminders | Rejected | Clubs already use email and Meetup, and it would make Pedal Crew a tool for messaging other people. |
| Ongoing crawling of local club sites | Rejected | Upkeep and terms risk for little gain. |
| Discovery from calendar feeds that clubs publish (iCal, Ride with GPS club events) | Shelved for later | Could come later if riders ask. |

### 2.6 Where this shows up in the storyboard

- [Scene 1](../storyboard/README.md#scene-1--first-connect--one-tap-oauth-consent) and [Scene 2](../storyboard/README.md#scene-2--under-3-minute-onboarding-prefilled-sets--philosophy-choice): onboarding asks for the city.
- [Scene 6](../storyboard/README.md#scene-6--local-rides-find-rides-near-me-add-one-to-the-plan--day-before-brief): Kaushik asks "find rides near me this Saturday", gets ride cards, adds one to his plan, and gets the day-before brief. The same scene shows adding a ride from a pasted link.
- Appendices A–C: the provisional `add_event` tool, `find_rides` as optional later, the ride-cards and event-brief views, and the `events` entity and saved city.

---

## 3. Decisions log

| Date | Topic | Decision |
| :--- | :--- | :--- |
| Dec 31, 2026 | Product name | **Pedal Crew** (web trademark search found no marks or apps; domain `heypedalcrew.com`, $11.81/yr at Porkbun, not bought yet). |
| Dec 31, 2026 | First chat app | Claude first, then Grok Bot, then ChatGPT. |
| Dec 31, 2026 | First automatic ride integration | Intervals.icu first; apply to the Garmin partner program in parallel. |
| Dec 31, 2026 | Strava & Action Handoff | No Strava API integration (no paid accounts). Outside-site actions (Strava `.FIT` upload, club ride registration/cancellation) are handed off via signed links + `next_actions` to a hosted chat assistant with its own cloud computer and vault, or to the rider via link. |
| Dec 31, 2026 | Cycling-world digest | Weekly, folded into the Sunday insight email. |
| Dec 31, 2026 | Account and deletion | One account, one delete wipes all cloud data; phone-only data stays unless the rider picks "erase this phone". |
| Dec 31, 2026 | Charts in weekly emails | Server-rendered chart images plus a link to a signed-in web view. |
| Dec 31, 2026 | Apple Health bridge | Out of v1 by default while mobile app work is paused. |
| Dec 31, 2026 | Email, domain & AI tier | Domain `heypedalcrew.com` ($11.81/yr at Porkbun, not bought yet; `*.vercel.app` until then); Resend free plan (3,000/mo, 100/day UTC sent+received) with priority quota guard; Vercel AI Gateway free tier ($5/30d credit, free-tier model eval first); strict sender match + signed `Reply-To` default. |
| Dec 31, 2026 | Local rides | City only at onboarding; general events on the plan with a day-before brief; "find rides near me" on request through the chat app's web search. See [section 2](#2-local-rides-city-events-on-the-plan-and-finding-rides). |

### Future idea (not committed for v1)

- **Friend groups ("crews") sharing progress:** The name **Pedal Crew** leaves room for a possible future feature where a small group of riding friends shares rides, milestones, or weekly progress together. This is noted as a future option only—not committed for v1.
