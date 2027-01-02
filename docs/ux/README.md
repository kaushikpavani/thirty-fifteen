# 30/15 UX source of truth

**Agents and humans: read this folder before changing UI.**

PNG mocks are reference only. They are easy for cloud agents to miss or misread.
These markdown wireframes are the contract. If a pixel mock and this text disagree,
**this text wins**.

These specs describe the app as it ships on `main`. On Dec 31, 2026 the owner
accepted the features that had grown past the earlier v1 decisions (Home links to
sensors, Past rides and Progress; the Done screen's zone card, charts, insights,
FTP check, Share and Email; the separate "Your data" rows in Settings), so the
specs now include them.

## Files

| File | Purpose |
| --- | --- |
| [NORTH_STAR.md](NORTH_STAR.md) | Product spirit, Apple HIG bar, keep/kill list |
| [tokens.md](tokens.md) | Type, color, spacing, hit targets |
| [screens.md](screens.md) | Navigation map, Welcome, Home, Ride, Pause, Done, Settings, Why, and the secondary screens |
| [sensors.md](sensors.md) | Power + heart-rate connect / scan lists (iOS list cells) |
| [sound.md](sound.md) | Built-in music, coach voices, count-in, ticks, haptics |
| [voice-script.md](voice-script.md) | Every spoken line, for re-recording with a human voice |
| [chat-cards.md](chat-cards.md) | Pedal Crew hosted-chat onboarding flow and MCP App card specs (`ui://pedalcrew/*`) |
| [ride-options.md](ride-options.md) | Plan-matched ride options, ride prescriptions, and post-ride adherence |
| [pre-ride-brief.md](pre-ride-brief.md) | Pull + push pre-ride briefings, Open-Meteo weather, static route map PNG, and Garmin GPX push |
| [ride-accounts.md](ride-accounts.md) | Zero-credential chat-app ride account automation (`get_account_setup`, `report_account_status`) |

Design canvas (mockups, Sept 2026 redesign “Carbon & Ember”): see the shared Claude artifact
“30/15 — Redesign”. Code in `src/theme/tokens.ts` is the living source for values.

## How to use when changing UI

1. Open every file in `docs/ux/` first.
2. Implement hierarchy and copy from the ASCII frames, not from memory of old PNGs.
3. Do not invent gym-HIIT chrome (tab bars, ROUND/EXERCISE labels, streak Finish, remind-tomorrow).
4. Never use the h-word for candor (or its noun and adverb forms) in UI, store, or docs.

## Product locks (do not regress)

- Forever free. No Pro, paywall, or entitlement UI.
- Offline-first. Start and Done never wait on network or sync.
- Start never gated on power meter, heart rate, or login.
- One expo-router Stack, no tab bar. Start is the only primary action on Home.
- Live watts on top during warm-up / HARD / EASY, inside the analog power gauge; countdown secondary below.
- The gauge shows the target as a notch with its number (no words). Under target: dashed, pulsing gap. On target (±3%): green arc + check.
- BPM under watts only while a watch is sending beats; dash when empty; never invent values.
- Default workout **2 × 13**. FTP default **120 W** (a placeholder until the rider sets it). FTP and hard/easy targets live in Settings, not Home.
- Pause is the only control while the main set runs. In warm-up only: Halve (cuts what is left in half) and Skip (lands 8 s before the first HARD so the count-in still plays).
- After pause: Resume + press-and-hold to End (“Hold to end”).
- Done always persists on phone; signed-in also syncs `summary` to this app’s Supabase.
- Share and Email on Done are optional and rider-initiated. Share asks a signed-out rider to sign in; Email appears only when signed in. Neither blocks Done or changes the ride.
- Every destructive data action in Settings confirms first, except the two that only clear local queues or reset settings (see [screens.md](screens.md) §6).
