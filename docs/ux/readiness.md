# Pedal Crew — Daily Body Check (Readiness) UX & Coaching Spec

## 1. Big Picture

Training plans are built on Sunday, but your body lives one morning at a time. A night of poor sleep, a rising resting heart rate, or a dip in overnight HRV tells you far more about what your legs can absorb today than a static calendar does.

Pedal Crew's **Daily Body Check** turns wearable data (Garmin Connect, Whoop, Oura, Apple Health) and rider feel ("I feel tired") into a calm, one-line readiness signal at the top of today's brief and pre-ride brief — and automatically scales today's workout down when recovery is off, with one-tap reversibility.

Three design rules govern the entire experience:

1. **Silent when absent.** If a rider has no wearable data for today (or no wearable at all), there is **no** Body check line, no nagging prompt, and no mention of missing sensors. The plan stays untouched.
2. **Conservative and evidence-based.** We protect the rider from digging a hole on bad days, and we **never** make a workout harder because of a single good night. An optional small add-on appears only after multiple consecutive green days when training balance (TSB) allows it.
3. **Transparent and one-tap reversible.** Whenever readiness scales down today's workout, the card states why in plain English (comparing today's numbers to the rider's own usual range) and offers an inline **Keep original plan** button that restores the exact original session immediately.

---

## 2. How Morning Ingest Works (Zero-Credential)

Before calling `get_today_brief`, the rider's morning routine checks their configured wearable source (from `ride_account_statuses`, defaulting to Garmin Connect when connected, or Whoop / Oura / Apple Health if that's what they use):

1. Open the wearable dashboard in the chat app's signed-in browser (e.g. Garmin Connect Health Stats / My Day).
2. Read last night's available numbers: resting HR, overnight HRV average & HRV status, sleep duration / score / stages, Body Battery at wake, average stress, and Training Readiness score.
3. Send them to Pedal Crew via `log_measurement` using the matching source adapter (`garmin`, `whoop`, `oura`, or `apple_health`).
4. If the rider isn't signed in or no numbers are available, skip quietly without mentioning it and proceed straight to `get_today_brief`.

Riders can also log subjective feel anytime in chat (e.g. *"I feel tired today"* or *"feeling sick"*), which saves a `subjective_readiness` observation and immediately feeds the same readiness engine.

---

## 3. Personal Baseline & Readiness Decision Rules

Readiness is evaluated in `packages/coach-core/src/readiness.ts` (`READINESS_DERIVED_VERSION = 'readiness-v1'`):

### Personal Baseline
- **Per-source + per-metric baseline window:** 28–42 days strictly prior to today (primary observations from the **same** device source only). Apple Health HRV is SDNN while Garmin, WHOOP, and Oura report RMSSD, so baselines never mix sources; switching devices automatically starts a fresh baseline.
- **Device-native vocabulary:** All rider-facing text uses the rider's own device language — Garmin ("HRV status: Balanced", "Body Battery 78", "Training Readiness 65"), WHOOP ("Recovery 64%", "Strain"), Oura ("Readiness 82"), Apple Health ("Heart rate variability", "Resting heart rate", "Sleep") — never internal jargon like "rmssd", "z-score", or "adapter".
- **Rolling trend:** 7-day average vs 28–42-day mean & standard deviation for HRV (higher is better) and Resting HR (lower is better), plus sleep duration vs the rider's typical night.
- **Per-signal z-scores:** computed with safe SD floors (HRV ≥ 3 ms, RHR ≥ 1.5 bpm, sleep ≥ 0.5 h) so tiny day-to-day noise never triggers false alarms.
- **Confidence tiers:**
  - `high`: ≥ 14 baseline days
  - `medium`: 7–13 baseline days
  - `low`: < 7 baseline days → uses population-safe conservative thresholds (only clearly off values or subjective fatigue trigger yellow/red; never recommends add-ons).

### Status & Workout Adjustment Rules

| Status | Trigger Conditions | Action on Today's Workout |
|---|---|---|
| **Red** | Illness-like signature (RHR ≥ +7 bpm above usual **and** HRV well below baseline / low status), subjective `sick`, or ≥ 2 strong red signals (HRV z ≤ −1.5, RHR ≥ +6 bpm or z ≥ 1.8, sleep < 5 h, Body Battery < 25, Training Readiness < 20, stress ≥ 65). | Convert hard, long, or endurance rides into a **Recovery Spin (≤ 35 min) or Rest** (`recovery_or_rest`). |
| **Yellow** | Moderate dip on any signal: HRV z ≤ −1.0 (or `unbalanced`/`low` status), RHR ≥ +4 bpm or z ≥ 1.2, sleep < 6 h or z ≤ −1.2, Body Battery < 45, Training Readiness < 40, stress ≥ 50, or subjective `tired`/`sore`. | Downgrade hard sessions (intervals / threshold / tempo) to **Zone 2 Endurance (≤ 60 min)** (`downgrade_z2`); shorten long rides by ~25% (`shorten`). Already-easy rides stay as planned. |
| **Green** | Signals within or above normal personal range. | **As planned** (`as_planned`). Only after ≥ 3 consecutive green days with `confidence !== 'low'` and TSB ≥ −10 may an optional small add-on (`optional_addon`, e.g. optional +15 min Z2) be noted — never forced, and never from a single good night. |

---

## 4. Card, Email & Pre-Ride Brief Presentation

- **Today Brief card (`today-brief`):** A compact one-line **Body check** banner appears at the top of the card with a color-coded status dot (green / amber / red) and plain-English headline, e.g.:
  - Green: *"Recovered well: HRV 68 ms (usual 65), resting HR 51 (usual 51). Intervals are on."*
  - Yellow: *"Body check: HRV down (52 vs usual 66 ms) and sleep 5.4 h. Swapped intervals to 60 min Zone 2."*
  - Red: *"Recovery day: resting HR +8 bpm (59 vs usual 51) and HRV low (44 ms). Scaled to easy recovery spin or rest."*
- **Reversibility:** Whenever yellow or red adjusts today's workout, an inline **Keep original plan** button sits right inside the Body check bar (and calls `adjust_plan({ reason: 'keep_original', week: date })` via `tools/call`), restoring the exact original title, type, duration, fuel day, notes, and prescription and marking `kept_original: true` so the adjustment is not re-applied today.
- **Morning email & Pre-ride brief:** The same one-line `Body check: ...` appears at the top of the morning fallback email and the pre-ride brief (when the pre-ride brief is for today).
- **No-card hosts:** `get_today_brief` includes the `Body check: ...` line directly in its plain-text summary so scheduled routines and text-only chat hosts relay the exact same guidance.
