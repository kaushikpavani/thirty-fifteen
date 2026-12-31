# Sound — say less, say it on time

Every cue owns a moment. Nothing talks over anything else.

Settings › Sound & haptics (`src/screens/SoundScreen.tsx`) has three groups:
**Coach** (Language, then the coaches), **Music** (On / Off, then a style), and
**Cues** (Spoken count-in, Count-in ticks, Haptics).

## Music

- Built-in music is **On** by default. The default style is **Electronic**.
- Styles that ship today: Electronic, Dance, EDM, Opera, Classical, Indian,
  Chinese. Each style has two instrumental tracks: a driving one (`high`) for
  every HARD rep, and a calmer one (`low`) for EASY, warm-up, set rest and
  cool-down. Each track carries on from where it left off. Tapping a style plays
  a few seconds of it.
- **Pulse** (the synthesized 128 BPM bed, 16 bars per 30 s HARD and 8 per 15 s
  EASY, phrase-locked so the drop lands on Go) is used only when no generated
  style is installed. Its picture (“HARD · 16 bars / EASY · 8 bars”) shows only
  when Pulse is the chosen style. Rendered by `scripts/gen-pulse.py`.
- The bed dips 12 dB under the voice and ticks. It never drops to silence.
- Music **Off**: no built-in music. Anything the rider is already playing
  (Spotify / Apple Music) carries on and dips under the coach.
- The Settings › Sound row reads “Pulse” whenever built-in music is on, even
  when another style is chosen (current code behavior).

## Coach voices

Each language has two coaches, one female and one male. English ships today:
**Sarah** (default) and **Chris**.

| Choice | Detail shown |
| --- | --- |
| Sarah (female) | Female coach. Confident and warm. |
| Chris (male) | Male coach. Natural and down-to-earth. |
| Off | Ticks and haptics only. |

- Tapping a coach plays a preview.
- At most one line per rep; some reps are quiet. Milestones: Halfway, Three to go, Last one.
- Spoken count-in (default on, hidden when the coach is Off): “Three, two, one, Go!” into every HARD.
- With a power meter connected, the coach may nudge when watts stay under the
  HARD target (see [voice-script.md](voice-script.md)).
- Clips live in `assets/voice/<lang>/<coach>/`. If the recorded voice fails to
  load, the phone’s own voice is used and the screen says so.

## Ticks and haptics

| Moment | Sound | Haptic |
| --- | --- | --- |
| T−3, T−2, T−1 into HARD | rising wood ticks A5 → C♯6 → E6 | light |
| HARD starts | bright bell chord + low thump | heavy double knock |
| EASY starts | soft falling release tone | light |
| Set done | two-note rising chime | medium |
| Finish | warm chord bloom | — |

The iPhone silent switch never mutes a ride.
