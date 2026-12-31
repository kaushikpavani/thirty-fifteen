# Screens — wireframes

Portrait phone. Safe area respected. No tab bar.

Legend: `[ Button ]` = tappable control. `(status)` = non-interactive text.

On Dec 31, 2026 the owner kept the features that had grown past the earlier v1
decisions. This file describes the app as it ships on `main`.

---

## 0. Navigation map

One expo-router `Stack` (`src/app/_layout.tsx`). No tab bar. Start is the only
primary action; every other destination is a secondary link or row.

```mermaid
flowchart TD
  Launch{Welcome seen?} -->|no| Welcome
  Launch -->|yes| Home
  Welcome -->|Get started| Home
  Home -->|Start| Ride[Ride: warm-up]
  Ride --> Done
  Done -->|Done| Home
  Home -->|⚙ Settings| Settings
  Home -->|account badge, when signed in| Settings
  Home -->|Power meter tile| Power[Power meter]
  Home -->|Heart rate tile| Heart[Heart rate]
  Home -->|What can I connect?| Guide[What can I connect?]
  Home -->|Last ride, after first ride| Past[Past rides]
  Home -->|Progress, after first ride| Progress
  Home -->|Why 30/15| Why[Why 30/15 sheet]
  Past --> RideDetail[Ride]
  Progress -->|personal record| RideDetail
  Settings --> Power
  Settings --> Heart
  Settings --> Guide
  Settings --> Fitness
  Settings --> Sound[Sound & haptics]
  Settings --> Past
  Settings --> Progress
  Settings --> Note[Leave a note]
  Settings --> Credits
  Fitness --> Vo2Info[About this chart]
  Guide --> Heart
  Guide --> Power
  SignIn[First sign-in, profile empty] -.-> Onboarding[A couple quick things]
```

- Back is a glass circle with a chevron at the top left; its label is spoken,
  not shown (“Back to Home” on Settings, “Back to Settings” on Sound and
  Fitness, “Back to Past rides” on a ride; sensor screens, Past rides and Progress use the spoken label “Back to Back”, because their label is just “Back”).
  Sensor screens show their title (“Power meter”, “Heart rate”) beside it.
- The ride screen ignores the Android back button and disables the swipe-back
  gesture, so a ride only ends through Pause.
- Profile onboarding (“A couple quick things”: Age, Sex, Weight, with
  “Save & continue” and “Skip for now”) slides up once, right after a rider’s
  first sign-in, only if age, sex and weight are all empty and it has not been
  seen. It is optional and never shown again.

---

## 1. Welcome (first launch only)

```
┌─────────────────────────────┐
│                             │
│     [ full-bleed photo ]    │  ← hero, fades in
│                             │
│                             │
│          30/15              │  large wordmark
│   Micro-intervals that      │
│   build your engine.        │
│                             │
│    [  Get started   ]       │  primary, light
└─────────────────────────────┘
```

- Get started → Home and marks welcome seen. There is no Skip button.
- If no welcome photo is set, the fallback is a dusk wash with the session
  effort trace and a road line.

---

## 2. Home

```
┌─────────────────────────────┐
│ 30/15              (◉)  ⚙   │  wordmark; account badge only
│                             │  when signed in; Settings
│ ┌─────────────────────────┐ │
│ │ (FTP UPDATED notice)    │ │  only after an automatic FTP change
│ └─────────────────────────┘ │
│ ┌─────────────────────────┐ │
│ │ Today’s session · 34 min│ │
│ │ 2 × 13                  │ │  session card
│ │ ▁▃▁▃▁▃ … effort trace   │ │
│ │ 30 s on · 15 s off      │ │
│ └─────────────────────────┘ │
│ ┌──────────┐ ┌──────────┐   │
│ │ ⚡        │ │ ♥        │   │  sensor tiles, tap → sensor screen
│ │ Power    │ │ Heart    │   │
│ │ meter    │ │ rate     │   │
│ │ Connect  │ │ Connect  │   │  connected: Live · value · name
│ └──────────┘ └──────────┘   │
│  Sensors are optional. …    │  nudge unless both are connected
│     What can I connect?     │
│                             │
│ ┌─────────────────────────┐ │
│ │ Last ride            ›  │ │  only after the first ride
│ │ Today · 2 × 13 · 231 W… │ │  → Past rides
│ └─────────────────────────┘ │
│ ┌─────────────────────────┐ │
│ │ Progress             ›  │ │  only after the first ride
│ │ Trends, weekly load …   │ │  signed out: “Sign in to see your trends”
│ └─────────────────────────┘ │
│        ⓘ Why 30/15          │  opens the sheet
│                             │
│ ░░░░░░░░░░░░░░░░░░░░░░░░░░░ │  fade under the floating Start
│    [       Start       ]    │  one primary; never disabled
└─────────────────────────────┘
```

### Rules

- **No** FTP, hard W, or easy W controls on Home. The session card only shows
  the planned sets × reps, length and on/off seconds.
- Tiles show “Connect”, “Searching”, “Connecting”, or, when connected, a green
  “Live” dot with the live value (or “—” when there is no reading) and the
  device name. Tapping a tile opens that sensor screen.
- Unless both sensors are connected, a short note says sensors are optional and
  what each one adds, with the link “What can I connect?”.
- Start is always enabled and floats at the bottom. Missing sensors → dashes on
  the ride, not a block. Start never needs an account or network.
- Last ride and Progress appear only once at least one ride is saved.
  Last ride opens Past rides. Progress opens Progress (which asks signed-out
  riders to sign in).
- The account badge (signed in only) opens Settings.
- “FTP UPDATED” notice: after an automatic FTP change, shows “Raised/Eased from
  X to Y W”, the reason, the next HARD/EASY watts, and **Undo** / **Got it**.
- Why 30/15 opens the science sheet (§7).

---

## 3. Ride — warm-up / HARD / EASY (running)

```
┌─────────────────────────────┐
│ HARD              7 of 13   │  phase word + context
│ ▮▮▮▮▮▮▯▯▯▯▯▯▯              │  rep rail (warm-up: one progress bar)
│ Set 1 of 2      21:40 to go │  captions
│                             │
│        ╭───────────╮        │
│      ╱   2 4 7      ╲  231  │  analog gauge: LIVE WATTS largest,
│      ╲     W        ╱       │  target notch with its number
│        ╰───────────╯        │
│                             │
│      ♥ 152 bpm              │  only a real reading; else a dash bar
│                             │
│     [ line-art bike ]       │  faint, wheels at phase pace
│                             │
│           0:18              │  countdown — secondary
│                             │
│        (  Pause  )          │  ONLY control while the main set runs
└─────────────────────────────┘
```

Warm-up only, while warm-up time is left:

```
│   (Halve)     ( Pause )     (Skip)   │
```

Count-in, the last 3 s before every HARD: the countdown is replaced by a big
digit under “HARD n IN”, and the gauge target becomes the next HARD watts.

### Hierarchy (locked)

1. Live watts (top, biggest), inside the gauge.
2. BPM under watts (same column).
3. Countdown below.
4. Pause only (plus Halve / Skip in warm-up).

- Phase words: WARM-UP, SURGE (warm-up accelerations), HARD, EASY, SET REST,
  COOL-DOWN.
- Never invent watts or BPM. No power reading → the gauge shows no number; no
  heart-rate reading → a short dash bar instead of digits.
- Halve cuts what is left of the warm-up in half. Skip lands 8 s before the
  first HARD so the count-in still plays. The main set is never skippable.

---

## 4. Ride — paused

```
┌─────────────────────────────┐
│ PAUSED                      │
│ HARD · 7 of 13              │
│ ▮▮▮▮▮▮▯▯▯▯▯▯▯              │  dimmed rail
│                             │
│          0:18               │  frozen countdown, dimmed
│     left in this rep        │  or “left in this part”
│                             │
│  231 W   │  152  │  18:04   │
│ hard avg │  bpm  │ elapsed  │
│                             │
│      [    ▶ Resume    ]     │  primary
│      [   Hold to end  ]     │  press and hold, fills over 1.2 s
│  You can save or delete the │
│  ride after ending.         │
└─────────────────────────────┘
```

Ending by hand (`src/logic/endRide.ts`):

- Under 5 s ridden: nothing is saved.
- After the last hard rep (cool-down): the ride is saved and Home returns.
- Before that: ask.

```
┌─────────────────────────────┐
│      Save this ride?        │
│ You stopped before the sets │
│ were finished. Keep what    │
│ you rode, or delete it …    │
│      [    Save ride   ]     │
│        Delete ride          │
│        Keep riding          │  resumes
└─────────────────────────────┘
```

---

## 5. Done

```
┌─────────────────────────────┐
│     [ finish photo ]        │  top of screen, fades to black
│ THURSDAY · 2 × 13 COMPLETE  │  kicker; “COMPLETE” only if all sets done
│                             │
│        You did it.          │  springs in
│  Great focus. Strong work.  │
│                             │
│ ┌─────────────────────────┐ │
│ │ TIME NEAR VO₂MAX        │ │  zone card
│ │ 7:10      [Goal reached]│ │
│ │ ▬▬▬▬▬▬▬▬░░  Goal 6:30   │ │
│ │ explanation + footnote  │ │
│ └─────────────────────────┘ │
│ ┌─────────────────────────┐ │
│ │ Power & heart rate,     │ │  only if power per rep exists
│ │ rep by rep  ┄ Target W  │ │  “Power, rep by rep” without HR
│ │ ▂▅▆▅▇▆  bars + HR line  │ │
│ └─────────────────────────┘ │
│ ┌─────────────────────────┐ │
│ │ Hard avg │ Easy avg│Work│ │
│ │ 236 W    │ 71 W    │142 │ │  stats grid, 3 per row
│ │ Avg heart│ Max heart│Time│ │
│ │ 151 bpm  │ 172 bpm │34:1│ │
│ └─────────────────────────┘ │
│ ┌─────────────────────────┐ │
│ │ Efficiency & recovery   │ │  only when both sensors gave data
│ │ Efficiency factor 1.6   │ │
│ │ HR:Power drift   +3.2 % │ │
│ └─────────────────────────┘ │
│ ┌─────────────────────────┐ │
│ │ FTP UPDATED … Undo/Got it│ │  auto mode, after a change
│ │ FTP CHECK  … Raise/Lower│ │  manual mode, when rides suggest it
│ └─────────────────────────┘ │
│      ✓ Saved on this iPhone │
│   [ ↗ Share ] [ ✉ Email ]   │  Email only when signed in
│      [       Done      ]    │  light; back to Home
└─────────────────────────────┘
```

### Rules

- The ride is saved on the phone before this screen matters; signed-in riders
  also sync in the background. Nothing here waits on the network.
- **Zone card** (`src/logic/zone.ts`):
  - With heart rate: “TIME NEAR VO₂MAX”, the time at or above 90% of max heart
    rate, a verdict (Goal reached / Nearly there / You touched it / Not this
    time), progress toward a goal of one third of the interval time, and a
    footnote that heart rate stands in for oxygen uptake, “a guide, not a lab
    measurement”.
  - Power only: “DID YOU PUSH?”, “n of m” hard reps at or above target.
  - No sensor: “DID YOU REACH THE ZONE?”, “—”, “No sensor on this ride”, and
    the link “What can I connect?”.
- **Stats grid** (`doneStats`): Hard avg, Easy avg, Work (kJ), Avg heart, Max
  heart, each only when present; “In HARD” time when there is no hard-rep
  power; Time always.
- **Efficiency & recovery**: Efficiency factor (W/bpm) and HR:Power drift (%),
  each with a one-line explanation, only when computed (needs both sensors).
- **FTP cards**: “FTP UPDATED” notice when automatic adjustment changed FTP;
  “FTP CHECK” card in manual mode when recent rides suggest a change, with
  “Raise/Lower to N W” and “Not now”. Nothing changes without a tap in manual
  mode.
- **Share** builds a one-page PDF ride card on the phone and opens the system
  share sheet. The card includes peak power when it was recorded. A signed-out
  rider gets the alert “Sign in to share” with Cancel and the sign-in options;
  nothing is shared until they sign in.
- **Email** (signed in only) opens the mail composer with the ride summary.
- **Done** returns Home.

---

## 6. Settings (iOS inset grouped)

```
┌─────────────────────────────┐
│ (‹)                         │  glass back button
│ Settings                    │
│                             │
│ SENSORS                     │
│ │ ⚡ Power meter   status › │ │
│ │ ♥ Heart rate     status › │ │
│ │ What can I connect?    › │ │
│                             │
│ FITNESS                     │
│ │ ◎ VO₂max estimate      › │ │
│                             │
│ WORKOUT                     │
│ │ Sets                 2 −+│ │  1–6
│ │ Reps per set        13 −+│ │  4–20
│ │ Hard rep           30 s −+│ │
│ │ Easy rep           15 s −+│ │
│ │ Warm-up            …min −+│ │
│ │ Rest between sets  …min −+│ │
│ │ Cool-down          …min −+│ │
│ Each set is 13 reps of …    │
│                             │
│ TARGETS                     │
│ │ FTP              120 W › │ │  sheet with stepper
│ │ Adjust FTP automatically ⊙│ │  toggle
│ │ (Suggested FTP: … W   ›) │ │  manual mode, when suggested
│ │ ● Hard     120% · 144 W ›│ │
│ │ ● Easy      50% ·  60 W ›│ │
│                             │
│ SOUND                       │
│ │ ∿ Sound & haptics  …   › │ │  voice · music
│                             │
│ LIBRARY                     │
│ │ Past rides             › │ │
│ │ Progress               › │ │
│ │ Leave a note           › │ │
│ │ Credits                › │ │
│                             │
│ ACCOUNT                     │
│ │  Continue with Apple     │ │  signed out (Apple on iOS)
│ │  Continue with Google    │ │
│ │  (signed in: name,       │ │
│ │   provider · email,      │ │
│ │   Sign out)              │ │
│                             │
│ YOUR DATA                   │
│ │ Delete ride history      │ │
│ │ Clear queued notes and   │ │
│ │   analytics              │ │
│ │ Erase data on this iPhone│ │
│ │ Delete account and cloud │ │  signed in only
│ │   data                   │ │
│ │ Reset to defaults        │ │
│ (result note, or where     │
│  rides live)               │
│                             │
│     30/15 is free. Forever. │
└─────────────────────────────┘
```

### Your data

Each row reports its result in the footer under the group.

| Row | Confirmation | Result |
| --- | --- | --- |
| Delete ride history | Alert “Delete ride history?” with the ride count; Cancel / Delete rides | “History cleared on this phone.” Signed in: “… and in the cloud.”, or “… The cloud copy is still there and will be deleted on a later try.” |
| Clear queued notes and analytics | None; runs on tap | “Queued notes and analytics on this phone were cleared. Notes already delivered stay in the cloud until you delete the account.” |
| Erase data on this iPhone | Alert “Erase this iPhone?”; Cancel / Erase | Forgets sensors, clears rides, resets settings. Reports the history result plus “This phone was erased.” (and the cloud install row, removed or queued) |
| Delete account and cloud data | Alert “Delete account?”; Cancel / Delete account / Delete account and iPhone data | Cloud only, or cloud plus this phone. Success: “Cloud account data was deleted. You are signed out. …” If the cloud delete did not finish: “You are still signed in. The cloud delete did not finish. Cloud data is still there until a later try.” |
| Reset to defaults | None; runs on tap | “Settings on this phone are back to the defaults.” |

Queued cloud deletes are retried later and the note says so plainly; the phone
copy is removed immediately.

---

## 7. Why 30/15

A page sheet opened from Home, with a grabber, the title “Why 30/15” and
**Done** at the top right.

```
┌─────────────────────────────┐
│            ▬▬               │
│ Why 30/15             Done  │
│ ┌─────────────────────────┐ │
│ │ Oxygen uptake during    │ │
│ │ one set        ≈ 10 min │ │  30/15 vs long intervals
│ └─────────────────────────┘ │
│ More time where it counts   │
│ Backed by research          │  Rønnestad et al., 2015
│ A sharpener, not a base     │
│ How it should feel          │
│ Your targets                │
│ A coaching timer, not a     │
│ medical device. …           │
└─────────────────────────────┘
```

Calm typography; one dismiss (Done). No paywall language.

---

## 8. Secondary screens

- **Past rides** (`/history`): rides grouped by day, newest first. Each row
  shows the start time, “Finished” or “Ended early”, and a detail line (sets,
  time, minutes near VO₂max when heart rate was recorded, hard watts). Tap opens
  the ride; press and hold asks “Delete this ride?”. Empty: “No rides yet”.
- **Ride** (`/history/[id]`): the same zone card, rep-by-rep chart, stats grid
  and Efficiency & recovery as Done, then “Share this ride” (same sign-in gate),
  “Email this ride” (signed in only), and “Delete this ride” with confirmation.
- **Progress** (`/progress`): signed out → “See how you’re improving” with
  sign-in buttons (free with an account). Signed in with rides → period picker
  (4W / 3M / 1Y / All), tiles for Time near VO₂max, Hard-rep power, Efficiency
  factor, HR:Power drift, FTP and Hard-rep heart rate, a trend chart, weekly
  time in HARD with a week streak, and personal records that open the ride.
- **Fitness** (`/fitness`): Estimated VO₂max with what it used, a comparison
  chart (or a prompt to add age and sex), and “About you”: Age, Sex, Weight,
  Resting heart rate. Links to “About this chart”.
- **Sound & haptics** (`/sound`): see [sound.md](sound.md).
- **Power meter / Heart rate** (`/power`, `/heart`): see [sensors.md](sensors.md).
- **What can I connect?** (`/sensors`): what each sensor adds, supported
  heart-rate monitors and power meters, troubleshooting, and buttons to connect
  heart rate or a power meter.
- **Leave a note** (`/feedback`): free-text note, no account needed.
- **Credits** (`/credits`): attributions.
