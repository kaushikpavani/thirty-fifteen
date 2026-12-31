# Cycling Coaching Market Research

*Last updated: December 31, 2026*

This document synthesizes market, training-science, platform, and API research to guide the evolution of **30/15 Coach** into a chat-native cycling coach (delivered via MCP to Claude, ChatGPT, and Grok Bot). It is written from the big picture inward: starting with the market and the people who ride, moving through training philosophies, coaching styles, nutrition/sleep, data integrations, and engagement loops, and finishing with product implications and detailed reference tables.

For the full deep dive on fueling, weight management, supplements, and sleep/recovery, see the companion document: **[Nutrition and Sleep for Cyclists](./nutrition-and-sleep.md)**.

## Table of Contents

1. [Executive Summary & The Big Picture](#1-executive-summary--the-big-picture)
2. [Rider Segments & Goals](#2-rider-segments--goals)
3. [How Cyclists Prepare & Training Philosophies](#3-how-cyclists-prepare--training-philosophies)
4. [Coaching Involvement Levels & Onboarding](#4-coaching-involvement-levels--onboarding)
5. [Nutrition & Sleep (Summary)](#5-nutrition--sleep-summary)
6. [Data & Integration Landscape (2026)](#6-data--integration-landscape-2026)
7. [Engagement: Daily Briefs, Insight Emails & Morning Digest Feasibility](#7-engagement-daily-briefs-insight-emails--morning-digest-feasibility)
8. [Implications for Our Coach](#8-implications-for-our-coach)
9. [Reference Tables & Detailed Appendices](#9-reference-tables--detailed-appendices)

---

## 1. Executive Summary & The Big Picture

Cycling coaching in late 2026 is crowded with subscription apps, yet remarkably underserved at the intersection of **real life, multiple goals, and plain conversation**.

Dedicated AI training apps cost **$100 to $300 per year** in the US—ranging from Xert ($99.95/yr) and JOIN ($109.99/yr) to TrainerRoad ($209.99/yr) and Zwift Plus ($299.99/yr) ([Velosurance, Dec 2026](https://velosurance.com/blog/ai-cycling-coach-apps/)). At the high end, human coaches typically charge **$150 to $500+ per month** on top of platforms like TrainingPeaks ($19.95/mo athlete Premium; [Position Is Everything, Oct 2026](https://www.positioniseverything.net/tools/trainingpeaks/pricing/)). Meanwhile, Garmin acquired TrainingPeaks in July 2026, Zwift launched its own AI coach in October 2026, and both Garmin Connect+ ($69.99/yr) and Strava ($79.99/yr) added AI workout summaries ([Velosurance, Dec 2026](https://velosurance.com/blog/ai-cycling-coach-apps/)).

Despite all that tooling, riders across Reddit (`r/cycling`, `r/Velo`, `r/trainerroad`) and tech reviews voice the same recurring frustrations:

- **Most apps are built for one narrow persona**—usually a power-meter-equipped racer chasing a single event or FTP number. Everyday riders complain that structured platforms feel like *"a spreadsheet with a power meter"* designed for people who *"do Gran Fondos on their vacation"* ([r/cycling, Mar 2026](https://www.reddit.com/r/cycling/comments/1rjlfuf/anyone_else_tired_of_these_training_apps_for/)).
- **Generic AI summaries feel hollow.** Reviewers and athletes widely pan Strava Athlete Intelligence, Whoop Coach, and Oura Advisor for delivering *"a regurgitated book report"* that restates metrics the rider can already see without changing what happens tomorrow ([The Verge, Jun 2025](https://www.theverge.com/fitness-trackers/694140/ai-summaries-fitness-apps-strava-oura-whoop-wearables)).
- **Rigid plans break on contact with life.** Work travel, family schedules, illness, and bad weather derail fixed calendars, triggering missed-workout guilt and premature dropout ([r/Velo](https://www.reddit.com/r/Velo/comments/1ip6n6m/should_i_stick_with_my_coach_switch_to); [Vekta, Nov 2026](https://joinvekta.com/blog/long-term-development-burnout-cycling)).
- **Data access shifted sharply in 2026.** Strava barred third-party apps from feeding Strava API data into AI models ([The Verge, Nov 2024](https://www.theverge.com/2024/11/19/24301056/strava-api-ai-data-sharing-policy-change-fitness-tracking)) and launched its own subscriber-only MCP connector with Anthropic ([Strava Support, Sep 2026](https://support.strava.com/hc/en-us/articles/46297163108493-Strava-API-and-MCP-FAQ)). At the same time, Strava, WHOOP, and Oura shut out shared API aggregators in favor of one developer app per product ([Sahha, Dec 2026](https://sahha.ai/blog/wearable-platforms-shut-out-aggregator-apps/)), while Garmin revamped and re-opened its Connect Developer API with accessible Personal and Startup tiers ([DC Rainmaker, Oct 2026](https://www.dcrainmaker.com/2026/10/garmin-connect-api-revamps-connect-developer.html)).

**The opportunity for our coach:** A **free-for-good, philosophy-neutral, chat-native coach** (via MCP in Claude, ChatGPT, and Grok Bot) that adapts to *who the rider is*—from a 46-year-old working parent preparing for the 206-mile Seattle-to-Portland (STP) ride while losing 5 lb, to a Cat 3 crit racer managing a multi-peak season, to an elite rider using chat as a quick debrief and fueling co-pilot alongside their human coach. Because it lives in chat, it can juggle multiple interacting goals, accept messy real-world context (*"slept 5 hours, knee feels tight, only have 45 minutes"*), stay calm with zero streak shaming, and pull automatic device data wherever the rider already tracks rides.

---

## 2. Rider Segments & Goals

### Five Rider Segments

Cyclists are not a monolith. A generic coach that serves everyone well has to recognize which segment a rider sits in—and allow riders to move between segments across the year.

| Segment | Typical Profile | Primary Drivers | Typical Weekly Volume | Primary Tools Today |
| :--- | :--- | :--- | :--- | :--- |
| **1. Beginner / General Fitness** | New or returning riders; often no power meter; indoor spin bike or hybrid/road bike | Enjoyment, basic aerobic fitness, habit building, comfort on the saddle | 2–4 hrs/wk (2–3 rides) | Apple Watch, Strava Free, Peloton, Zwift |
| **2. Weight-Loss & Health** | Busy adults (often 35–60+) balancing family, desk jobs, and cardiometabolic health | Sustainable fat loss, energy, blood pressure/HR improvements, maintaining muscle | 3–6 hrs/wk + optional strength | Smart scales (Withings), Apple Health, Strava, WHOOP/Oura |
| **3. Long-Distance & Event Riders** | Recreational endurance riders targeting centuries, gran fondos, bikepacking, or multi-day rides (e.g., 206-mile [STP](https://cascade.org/rides-events/seattle-portland-2026/training-stp)) | Finishing strong and comfortably, saddle/pacing readiness, fueling without bonking | 5–10 hrs/wk (weekend long ride anchor) | Garmin/Wahoo head units, Strava, Ride with GPS, club plans (e.g., Cascade) |
| **4. Amateur & Masters Racers** | Cat 5 to Cat 1 and masters age-group racers across road, crit, gravel, MTB, CX, TT, and track | Category upgrade points ([USA Cycling Policy VIII](https://usacycling.org/about-us/governance/policy-viii)), podiums, FTP/W/kg gains, race-specific repeatability | 7–15 hrs/wk | Power meter, TrainerRoad, JOIN, Xert, Intervals.icu, TrainingPeaks |
| **5. Elite / Pro & Team Riders** | Cat 1/Pro, domestic/UCI teams, national-level masters; often have a human coach, DS, and nutritionist | Marginal gains, durability (late-race kJ), multi-peak peaking, team domestique/leader roles | 15–30+ hrs/wk | Human coach, WKO5, TrainingPeaks, Vekta, Intervals.icu, blood/lab testing |

### What Goals Cyclists Set

Across coaching blogs, forums, and benchmark reports, cycling goals cluster into seven categories ([CycleCoach, Jan 2026](https://www.cyclecoach.com/blog/2026/1/26/how-to-set-realistic-cycling-goals-and-actually-hit-them-in-2026); [Roadman Cycling Benchmarks, 2026](https://roadmancycling.com/benchmarks)):

1. **Event / Distance Goals:** Finish a first metric century (100 km) or imperial century (100 mi), complete a two-day or one-day STP (206 mi), ride a hilly gran fondo, or finish a multi-day gravel/bikepacking trip.
2. **Performance / Power Goals:** Raise Functional Threshold Power (FTP, e.g., 180 W -> 210 W), cross a watts-per-kilogram milestone (e.g., 3.0 W/kg fit recreational or 4.0 W/kg competitive Cat 3; [Roadman Cycling, 2026](https://roadmancycling.com/benchmarks)), improve 5-minute VO2max power, or set a Strava segment or TT PR.
3. **Race Outcome & Upgrade Goals:** Earn USA Cycling upgrade points (Cat 5 -> 4 -> 3 -> 2 -> 1, tracked over a 36-month window; [USA Cycling Policy VIII](https://usacycling.org/about-us/governance/policy-viii)), finish in the main pack of a local crit, podium in a masters age group, or peak for a regional gravel or cyclocross championship.
4. **Body Composition Goals:** Lose 5–15 lb (2–7 kg) without losing riding strength, reduce waist size, or gain/preserve lean muscle mass—especially common among riders over 40.
5. **Consistency & Volume Goals:** Ride 3 times a week, complete 5 long rides in 5 weeks, or hit a monthly/annual mileage target (e.g., 2,500 miles in a year).
6. **Skills & Comfort Goals:** Ride safely in a paceline/group ([Cascade Bicycle Club](https://cascade.org/rides-events/seattle-portland-2026/training-stp)), corner confidently in crits, handle technical MTB/CX terrain, climb without stopping, or sit comfortably in the saddle for 4+ hours.
7. **Health & Longevity Goals:** Lower resting heart rate, improve sleep regularity, raise cardiorespiratory fitness (VO2max), and stay injury-free.

### How Goals Are Framed (and Why Single-Goal Apps Fall Short)

Experienced coaches organize goals along two axes:

- **A / B / C Event Hierarchy:** **A-events** (1–2 per year) get a full peak and taper; **B-events** are important rehearsals with a mini-taper (2–3 days); **C-events** are trained through as hard workouts or skills practice.
- **Outcome vs. Process Goals (SMART):** Outcome goals (*"finish STP in two days"*, *"upgrade to Cat 3"*) give direction, while process goals (*"complete one 60+ mile weekend ride four out of the next five weeks"*) drive daily behavior ([CycleCoach, Jan 2026](https://www.cyclecoach.com/blog/2026/1/26/how-to-set-realistic-cycling-goals-and-actually-hit-them-in-2026)).

Crucially, **real riders almost always hold multiple goals at once**—for example, *"finish STP in July, lose 5 lb, and keep lifting twice a week."* Those goals can conflict (an aggressive calorie deficit during peak volume impairs recovery and power). A useful coach tracks all of them under one unified goal model, designates one primary focus per block, and flags trade-offs early.

---

## 3. How Cyclists Prepare & Training Philosophies

### Periodization, Metrics & Discipline Demands

Most structured cycling plans organize the year into four macro-phases popularized by Joe Friel (*The Cyclist's Training Bible*) and Andrew Coggan: **Base** (aerobic foundation, durability, technique), **Build** (race- or event-specific intensity), **Peak** (sharpening race-pace efforts while trimming volume), and **Taper** (reducing volume 40–60% for 7–14 days while keeping brief intensity touches so freshness rises without losing fitness). Racers often run **multi-peak seasons** (e.g., spring road/crit peak, summer mid-season break, autumn cyclocross or gravel peak).

To quantify load and fitness, cyclists rely on two complementary frameworks:

- **Coggan 7-Zone Power Model & Performance Management Chart (PMC):** Zones anchored to FTP, with daily Training Stress Score (TSS), Chronic Training Load (CTL, ~42-day rolling "fitness"), Acute Training Load (ATL, ~7-day "fatigue"), and Training Stress Balance (TSB = CTL - ATL, "form") ([TrainingLoad.ai](https://www.trainingload.ai/power-zones-calculator); [GoldenCheetah Wiki](https://github.com/GoldenCheetah/GoldenCheetah/wiki/FAQ-METRICS)).
- **Power-Duration Profiling & Durability (Racers):** Advanced racers and coaches using WKO5 or Intervals.icu look beyond single-number FTP to the full **Power-Duration Curve**—5-second neuromuscular power (Pmax), 1-minute anaerobic capacity (FRC), 5-minute VO2max, modeled FTP (mFTP), Time to Exhaustion (TTE) ([TrainingPeaks WKO Protocol](https://www.trainingpeaks.com/training-plans/cycling/tp-104891); [Paincave Review, 2026](https://www.paincave.io/reviews/best-cycling-power-analysis))—plus **durability**, the ability to produce high power *after* burning 1,500–3,000+ kilojoules late in a road or gravel race ([Rydecruz](https://rydecruz.com/blogs/pedal-press/cycling-durability-why-your-power-fades-after-three-hours)).

Preparation also varies markedly by discipline ([ProCyclingCoaching, Dec 2026](https://www.procyclingcoaching.com/post/gravel-vs-road-vs-mtb-how-to-adjust-your-training-for-each-discipline); [TrainerRoad Discipline Guide](https://support.trainerroad.com/hc/trainerroad-support/articles/46538001951643-choosing-the-right-discipline-for-your-events)):

- **Multi-day Endurance / Centuries (e.g., STP):** Progressive weekend long rides, steady aerobic pacing (avoiding the common rookie mistake of riding hard every outing), group-riding skills, bike fit, and practiced on-bike fueling ([Cascade Bicycle Club](https://cascade.org/rides-events/seattle-portland-2026/training-stp)).
- **Criteriums:** 45–75 minutes of high-repeatability surges (microbursts, 30/30s, over-unders), cornering efficiency, and final-lap sprinting.
- **Road Racing & Gravel:** 3–8 hours of aerobic durability, threshold climbing, and late-race fatigued intervals; gravel adds bike handling, tire/equipment prep, and sustained sub-threshold torque.
- **MTB (XCO/XCM) & Cyclocross:** 45–90 minute (CX/XCO) or 3–5 hour (XCM) efforts dominated by repeated anaerobic starts, punchy VO2max climbs, and technical skill under high heart rate.
- **Time Trial & Track:** Sustained aero-position threshold/TT power (TT) or maximal anaerobic/sprint/pursuit specialization (track).

### Training Philosophies (Philosophy-Neutral Overview)

Because cyclists have strong—and evidence-backed—preferences for different training styles, **our coach does not promote a single training philosophy**. Instead, it understands the eight major approaches riders actually follow and matches the plan to the rider's hours, goals, and personality.

1. **Polarized Training (80/20):** Popularized by Dr. Stephen Seiler using a 3-zone ventilatory model (~80% of sessions/time easy below VT1, minimal moderate "grey zone", ~20% hard above VT2). In the landmark 9-week trial by Stöggl & Sperlich (2014) on 48 well-trained endurance athletes, polarized training produced the largest gains in VO2max and time-to-exhaustion compared with threshold, HIIT-only, and high-volume low-intensity groups ([Paincave, Mar 2026](https://www.paincave.io/blog/polarized-vs-pyramidal)). *Best for:* Riders with **8+ hours/week**, masters riders who need high recovery margins, and athletes prone to burnout from constant moderate intensity.
2. **Pyramidal Training:** 70–80% easy endurance, 15–20% tempo/sweet spot/threshold, and 5–10% high-intensity VO2max+. Systematic reviews show most elite and high-volume amateur endurance cyclists naturally train pyramidally, often shifting from pyramidal in base toward more polarized or race-specific in build ([Paincave, Mar 2026](https://www.paincave.io/blog/polarized-vs-pyramidal); [IJSPP Systematic Review, 2023](https://journals.humankinetics.com/view/journals/ijspp/18/2/article-p112.xml)). *Best for:* Balanced all-rounders, gran fondo/gravel riders, and stage/road racers (6–15+ hrs/wk).
3. **Sweet Spot / Threshold-Focused:** Emphasizes 88–94% FTP ("sweet spot") and 95–105% FTP threshold work to maximize aerobic stimulus per hour. Popularized by TrainerRoad and Frank Overton's FasCat plans ([Paincave, Mar 2026](https://www.paincave.io/blog/polarized-vs-pyramidal)). *Best for:* **Time-crunched riders (4–7 hrs/wk)** building sustained climbing/TT/century fitness—though overusing it year-round without easy days is a common driver of stagnation and fatigue.
4. **HIIT-Heavy / Time-Crunched (including Rønnestad 30/15s):** Built around 2–3 focused high-intensity sessions per week when total weekly time is 3–6 hours (popularized by Chris Carmichael's *The Time-Crunched Cyclist*). Short-interval VO2max work like **Bent Rønnestad's 30/15s** (3 sets of 13x 30s at ~120–125% FTP / 15s easy) keeps oxygen uptake elevated while feeling mentally manageable; in Rønnestad et al.'s 2020 3-week study on elite cyclists, 30/15s improved peak aerobic power (+3.7%) and 20-minute power (+4.7%) more than matched 4x5 min intervals, though sample sizes were small and the block was short ([Polarized.cc](https://polarized.cc/workouts/ronnestad-30-15-intervals/); [Spare Cycles](https://sparecycles.blog/2019/03/13/comparing-30-15-vo2max-intervals/)). *Best for:* Very busy riders (3–5 hrs/wk) or any rider doing a focused 3–6 week VO2max boost—and the direct bridge to the existing 30/15 Coach app.
5. **Traditional Base Miles (High-Volume Low Intensity):** Long, steady Zone 2 endurance rides for 8–12+ weeks before introducing intensity, classic in Friel's traditional periodization ([Roadman Cycling / Friel Guide](https://roadmancycling.com/blog/joe-friel-perfect-cycling-training-week)). *Best for:* Riders with **10–15+ hrs/wk**, retirees/students, or long-distance event riders building tendon, saddle, and metabolic durability.
6. **Hard/Easy Alternation (Simple Polarity):** No rigid 12-week macrocycle—simply alternate 1–2 hard days per week (intervals, group ride, or Zwift race) with easy spins or full rest days. *Best for:* Beginners, masters riders prioritizing enjoyment, and riders with unpredictable work/family calendars.
7. **Weekend-Warrior:** Two or three short (30–60 min) weekday sessions (often indoor trainer or strength) paired with one or two longer outdoor rides on Saturday/Sunday. *Best for:* Full-time workers and parents preparing for centuries, STP, or gravel events on 5–8 hrs/wk.
8. **Block Periodization:** Concentrating a single physiological target (e.g., 5 HIT sessions in one shock week followed by 3 weeks of low-intensity maintenance with 1 HIT touch). In Rønnestad et al.'s 12-week trial on well-trained cyclists, block periodization produced larger VO2max and power gains than traditional even-distribution training ([Rønnestad et al., 2014](https://doi.org/10.1111/j.1600-0838.2012.01485.x); [IJSPP Systematic Review, 2023](https://journals.humankinetics.com/view/journals/ijspp/18/2/article-p112.xml)). *Best for:* Experienced racers (Cat 3+ / elite) who have plateaued and have high recovery capacity—**not** beginners.

### Strength Training, Recovery & Indoor vs. Outdoor

- **Strength training:** 2x/week heavy-ish resistance training in the off-season/base (dropping to 1x/week maintenance in-season) improves cycling economy, sprint power, bone density, and muscle preservation—particularly valuable for riders over 40 ([Cycling Archives, 2026](https://cyclingarchives.com/cycling-recovery-2026-complete-how-to-guide-sleep-hrv-active-recovery-nutrition-deload-weeks/)).
- **Recovery & deloads:** Most riders do best with a 3:1 (three weeks build, one week recovery) or, for masters riders 45+, a **2:1** load-to-recovery rhythm, because adaptation happens during rest, not during the ride ([Bicycling, Mar 2026](https://www.bicycling.com/health-nutrition/a70722504/riding-streaks-avoid-burnout/)).
- **Indoor vs. outdoor:** Indoor smart trainers maximize time efficiency and interval precision (especially in Pacific Northwest winters), while outdoor rides build bike handling, pacing, group skills, and mental joy. Most successful amateurs blend weekday indoor sessions with weekend outdoor rides.

---

## 4. Coaching Involvement Levels & Onboarding

### Four Levels of Coaching Involvement

Just as riders differ in training philosophy, they differ widely in **how much structure and hand-holding they want**:

| Involvement Level | What the Rider Wants | Who It Fits Best | Existing Products Serving This Tier |
| :--- | :--- | :--- | :--- |
| **1. Full Structured Plan** | Week-by-week calendar with exact daily workouts, zones, progression, and taper leading to an A-event | Goal-driven event riders, Cat 5–2 racers, disciplined indoor riders | TrainerRoad, Wahoo SYSTM/Pro, TrainingPeaks plans, HumanGO |
| **2. Dynamic / Adaptive Day-by-Day** | A flexible target for the week that reshuffles automatically when work, weather, or fatigue intervenes | Busy parents/professionals, unpredictable schedules, multi-goal riders | JOIN, Xert, Garmin Daily Suggested Workouts, AI Endurance |
| **3. Light Check-Ins & Gentle Pings** | No rigid calendar—just a weekly or weekend-only nudge (*"aim for one 50-mile ride and one short interval session this week"*), progress tracking, and encouragement | Beginners, weight-loss/health riders, unstructured outdoor riders, off-season riders | Strava clubs, casual group rides, lightweight habit apps (underserved in cycling) |
| **4. Analytics & Co-Pilot Mode** | Rider already has a human coach or writes their own plan; wants fast chat debriefs, fueling/travel checklists, HRV/sleep sanity checks, and second-opinion Q&A | Cat 1/Pro, team riders, self-coached data nerds | Intervals.icu + custom MCP servers, RestOrTrain, Vekta |

### Concrete Onboarding Questionnaire Design

Borrowing the low-friction conversational pattern proven in BioAge (short initial basics, followed by smart defaults the rider can confirm or tweak in one reply), onboarding should take **under 3 minutes in chat** and never feel like a 40-field web form.

**Step 1 — The Basics (Always Asked First):**
1. *What are you riding toward right now?* (Open text—can list multiple goals, e.g., "finish STP in July, lose 5 lb, raise FTP" or "upgrade to Cat 3 in crits this spring.")
2. *Which best describes you as a rider today?* (Beginner/fitness · Health & weight · Long-distance/event · Amateur/masters racer · Elite/team with a human coach)
3. *How many days and hours can you realistically ride in a normal week?* (Plus which days are best for longer rides, and indoor vs. outdoor access.)
4. *What gear and data sources do you use?* (Smart trainer, power meter, HR monitor, Garmin/Wahoo, Strava, WHOOP/Oura, smart scale, Apple Health—or "none, just feel / RPE.")

**Step 2 — Philosophy & Involvement Preferences (Pick or Let the Coach Recommend):**
5. *How hands-on do you want me to be?*
   - **Full week-by-week plan** (specific workouts on specific days)
   - **Flexible weekly guide** (adapts day-by-day as life happens)
   - **Light check-ins** (weekly or weekend-only nudges, no rigid calendar)
   - **Co-pilot only** (I have my own plan or human coach; just track, debrief, and help with fueling/recovery)
6. *Do you already have a training style you like, or should I recommend one from your answers?*
   - Options: *Recommend for me (default)* · *Polarized (mostly easy + few hard)* · *Pyramidal (balanced)* · *Sweet Spot / time-crunched* · *HIIT / 30/15-focused* · *Traditional base miles* · *Simple hard/easy* · *Weekend-warrior* · *Block periodization (advanced)*
7. *How should we handle reminders and updates?* (Daily morning brief in chat, email backup if you don't open chat, weekly insight email with charts, optional morning cycling news/video digest—and quiet hours/timezone.)

**Step 3 — Optional Baseline (Can Be Skipped & Learned Over Time):**
8. *Optional:* Current FTP or rough fitness level, current weight (only if body-comp or W/kg is a stated goal), any injuries/constraints, and dietary/sleep constraints.

**Recommendation Logic When the Rider Picks "Recommend for Me":**
- **<= 4 hrs/wk:** HIIT-heavy / Time-Crunched or Simple Hard/Easy (2 quality sessions + easy spin).
- **5–7 hrs/wk + event goal:** Weekend-Warrior or Sweet Spot / Pyramidal blend (weekday 45–60 min sessions + weekend progressive long ride).
- **8–12+ hrs/wk or masters 45+ prioritizing recovery:** Polarized or Pyramidal.
- **Experienced Cat 3+ racer who has plateaued:** Pyramidal with optional 3–4 week Block Periodization mesocycles.
- **Has a human coach:** Default to Co-Pilot mode—never contradict the human coach's prescribed workouts; focus on debriefs, sleep/fueling execution, and logistics.

---

## 5. Nutrition & Sleep (Summary)

Training is only the stimulus; **food and sleep are where fitness actually happens**. Because these topics are deep enough to warrant their own evidence base, the full analysis—along with five locally archived CC BY 4.0 peer-reviewed papers—lives in **[Nutrition and Sleep for Cyclists](./nutrition-and-sleep.md)**. Key takeaways that directly shape the coach:

- **Periodize carbs to the day ("Fuel for the Work Required"):** High-intensity interval days and long rides demand higher carbohydrate availability (6–10 g/kg/day depending on duration), while rest and easy recovery days require far less (3–5 g/kg/day), keeping protein steady ([Impey et al., 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC5889771/); [ACSM/AND/DC, 2016](https://pubmed.ncbi.nlm.nih.gov/26891166/)).
- **Fuel the ride, trim off the bike:** Riders aiming to lose weight should keep a modest deficit (roughly 300–500 kcal/day) primarily on easy/rest days while still fueling hard sessions and long rides—avoiding Low Energy Availability and Relative Energy Deficiency in Sport (RED-S), which crush hormones, immunity, bone health, and power ([IOC REDs Consensus, 2023](https://bjsm.bmj.com/content/57/17/1073.abstract); [The Reset](https://thereset.cc/blogs/off-season-body-composition-cyclists/)).
- **On-bike carbs scale with duration:** 30–60 g/h for 1–2.5 hr rides, 60–90 g/h (using glucose:fructose blends) for 2.5+ hr rides and multi-day events like STP, practiced beforehand via gut training ([Jeukendrup / MySportScience, 2024](https://www.mysportscience.com/post/the-optimal-ratio-of-carbohydrates)).
- **Protein for masters & muscle gain:** Active cyclists need ~1.4–2.0 g/kg/day of protein distributed across meals; masters athletes respond well to the same or slightly higher per-meal protein doses (~0.3–0.4 g/kg/meal) paired with resistance training ([Jäger et al., 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5477153/); [Moore, 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC8566396/)).
- **Sleep and HRV beat fancy supplements:** Athletes need ~7–9+ hours of sleep; naps (20–30 min) help bridge sleep debt ([Walsh et al., 2021](https://pubmed.ncbi.nlm.nih.gov/33144349/)). Caffeine (3–6 mg/kg) is well-supported for performance but disrupts sleep if taken late ([Guest et al., 2021](https://pmc.ncbi.nlm.nih.gov/articles/PMC7777221/)); alcohol suppresses muscle protein synthesis and degrades sleep/HRV ([Lakićević, 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC7739274/)). Wearable readiness scores (WHOOP, Oura, Garmin) are useful *relative-to-baseline trends*, not medical diagnoses ([Chutex, Oct 2026](https://chutex-innovation.com/en-us/guides/readiness-score-explained/)).

---

## 6. Data & Integration Landscape (2026)

The fitness-data ecosystem underwent major policy shifts between late 2024 and late 2026. Designing our integration architecture around these current rules avoids costly rewrites:

1. **Strava API — Strict AI Restrictions + Official Anthropic MCP:**
   - Since November 2024, Strava's API agreement explicitly prohibits third-party apps from using Strava API data in AI/ML models and restricts displaying a user's Strava data to that specific user ([The Verge, Nov 2024](https://www.theverge.com/2024/11/19/24301056/strava-api-ai-data-sharing-policy-change-fitness-tracking)).
   - Default API rate limits are **200 requests / 15 min (2,000/day) overall** and **100 requests / 15 min (1,000/day) for non-upload reads** ([Strava Developers](https://developers.strava.com/docs/rate-limits/)).
   - In September 2026, Strava launched its own **subscriber-only MCP connector with Anthropic (Claude)** while tightening review against low-quality AI apps and banning shared API intermediaries ([Strava Support, Sep 2026](https://support.strava.com/hc/en-us/articles/46297163108493-Strava-API-and-MCP-FAQ); [Sahha, Dec 2026](https://sahha.ai/blog/wearable-platforms-shut-out-aggregator-apps/)).
   - *Implication:* Do **not** build an AI coaching backend that ingests Strava API data into LLM prompts on our servers. Instead, pull rides directly from **Garmin Connect**, **Intervals.icu**, or the **30/15 app**, or let the user's own chat client (e.g., Claude with Strava's official MCP) supply ride summaries into the conversation. Uploading 30/15 rides *to* Strava via `POST /uploads` remains a separate, standard write integration if users want it.
2. **Garmin Connect API — Newly Opened in October 2026:**
   - After closing new applications for 7 months due to a flood of AI-generated apps, Garmin revamped its Connect Developer API in October 2026 into three tiers: **Personal** (instant key for 1 user, full `.FIT` files + health JSON), **Startup** (up to 1,000 users, fast approval, adds Courses & Training/Workouts APIs to *push* structured workouts to Garmin devices), and **Enterprise** (paid, adds historical backfill) ([DC Rainmaker, Oct 2026](https://www.dcrainmaker.com/2026/10/garmin-connect-api-revamps-connect-developer.html)).
   - *Implication:* **Garmin Connect Startup tier is our highest-value direct integration**—it reaches the majority of serious cyclists, delivers `.FIT` files and sleep/HRV/health metrics, and lets our coach push structured workouts straight to bike computers.
3. **Intervals.icu — The Free Open Hub:**
   - Free forever ($4/mo optional Supporter tier), syncs with Garmin, Wahoo, Hammerhead, COROS, Zwift, and Strava, computes CTL/ATL/TSB and power curves, and has a clean developer API ([Apps for Strava, Jun 2026](https://appsforstrava.com/blog/intervals-icu-vs-trainingpeaks)). Several open-source MCP servers already target it (see Appendix E).
4. **Wearables & Smart Scales (WHOOP, Oura, Withings, Apple Health):**
   - **Shared API aggregators (e.g., Terra/Sahha/Vital) lost ground in 2026:** Strava (June 2026), Oura (June 2026), and WHOOP (October 2026) now require **one approved developer app per customer**, forbidding shared aggregator credentials ([Sahha, Dec 2026](https://sahha.ai/blog/wearable-platforms-shut-out-aggregator-apps/)). Plan to register our own OAuth apps directly.
   - **WHOOP & Oura:** Both offer public OAuth v2 cloud APIs (WHOOP: 100 req/min, 10,000/day; Oura: 5,000 req/5 min, 10-user dev cap until approved; [Sahha Rate Limits, Dec 2026](https://sahha.ai/blog/wearable-api-rate-limits-compared/); [Anpheros](https://developers.anpheros.com/guides/wearable-apis)).
   - **Withings:** Offers a public cloud API for smart-scale weight/body-comp, plus its own AI connector ecosystem; note that in October 2026 Withings moved Apple Health sync behind Withings+ for new users ([Gadgets & Wearables, Oct 2026](https://gadgetsandwearables.com/2026/10/13/withings-apple-health-sync-withings-plus/)).
   - **Apple Health:** Has **no web/cloud API**—data lives on-device in HealthKit and can only be read by a native iOS app ([Sahha](https://sahha.ai/blog/can-a-web-app-read-apple-health/)). Because we already own the 30/15 Expo/React Native iOS app, it can serve as an optional Apple Health bridge later if needed.
5. **Existing Open-Source Fitness MCP Servers (GitHub):**
   - Early open-source projects confirm strong demand for querying fitness data from Claude/LLMs, including [`athletedata-health/mcp`](https://github.com/athletedata-health/mcp) (multi-app aggregator), [`imshuffling/fitness-dashboard`](https://github.com/imshuffling/fitness-dashboard) (Next.js + Strava/Garmin/Intervals.icu MCP), [`santibacat/intervals-mcp`](https://github.com/santibacat/intervals-mcp), [`methylone/Intervals-MCP-Server-with-STRYD`](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/tree/main), and [`kavakoss/mcp-garmin-connect`](https://github.com/kavakoss/mcp-garmin-connect). Almost all of them are **read-only data query tools**, not stateful, multi-goal coaches with daily briefs and periodized planning—leaving the coaching layer wide open.

---

## 7. Engagement: Daily Briefs, Insight Emails & Morning Digest Feasibility

### What Motivates Everyday Cyclists—and What Drives Them Away

- **What retains riders:** Visible, non-judgmental progress toward a meaningful personal goal; workouts that fit the day they actually have; feeling understood when life gets chaotic; and community/social connection (group rides, shared events).
- **What drives riders away:**
  - **Streak shaming & guilt:** Forced daily riding streaks lead to overtraining and injury because rest days are where adaptation occurs ([Bicycling, Mar 2026](https://www.bicycling.com/health-nutrition/a70722504/riding-streaks-avoid-burnout/)). Counting *"4 of 5 long rides done"* motivates without resetting a counter to zero.
  - **Unending structure:** Year-round rigid interval blocks cause mental burnout and dropout ([Vekta, Nov 2026](https://joinvekta.com/blog/long-term-development-burnout-cycling); [TrainCraft, Dec 2025](https://traincraft.app/blog/winter-training-mistakes)).
  - **Obvious AI fluff:** Multi-paragraph recaps that merely parrot back *"Great job riding 25 miles at 145 bpm!"* quickly get muted ([The Verge, Jun 2025](https://www.theverge.com/fitness-trackers/694140/ai-summaries-fitness-apps-strava-oura-whoop-wearables)).

### Three Complementary Engagement Surfaces

1. **Daily Brief / Nudge (Chat + Email Fallback):**
   - Because MCP servers cannot initiate a chat turn on their own, the user's chat app scheduler calls `get_today_brief` each morning; if no chat client fetches it within ~12 hours, a server cron sends a concise fallback email (the exact pattern already proven in BioAge).
   - Keep it to **3–5 crisp lines**: yesterday's key signal, today's suggested focus (scaled to the user's involvement level), one short fueling/sleep cue for today's day-type, and countdown/progress toward their primary goal.
2. **Periodic Insight Emails with Charts (From a Generic Product Address):**
   - Weekly or bi-weekly digest emails sent via Resend from a clean, generic address (e.g., `coach@<domain>`, not a personal email) give riders something chat text alone does poorly: **visual trend clarity**.
   - High-value charts to embed as static PNG/SVG images: (a) weekly riding hours/volume vs. target, (b) goal trajectory (e.g., longest ride progression toward STP, or FTP/weight trend), and (c) load vs. recovery balance. Always opt-in, one-click unsubscribe, and never guilt-ridden if the rider had a zero-ride week.
3. **Morning Digest Feasibility: Combining Progress with Cycling World News & Videos (Research Only):**
   - *Concept:* An optional section appended to the morning brief or morning email that pairs the rider's personal status with 2–3 curated items from the cycling world—a relevant news story or training tip, and one notable new YouTube video.
   - *Technical sourcing (all feasible with low cost):*
     - **Cycling News RSS Feeds:** Major outlets—including Cyclingnews, Velo, BikeRadar, road.cc, Escape Collective, and discipline-specific sites (Pinkbike for MTB, Cyclocross Magazine for CX)—publish standard RSS/Atom feeds ([Feedspot Cycling RSS](https://rss.feedspot.com/cycling_news_rss_feeds/)).
     - **YouTube Channels (Zero-Quota RSS + Selective API):** YouTube's Data API v3 has a **10,000 units/day** default quota, where `search.list` costs 100 units—meaning polling search burns quota fast. However, every public YouTube channel publishes a free Atom RSS feed (`https://www.youtube.com/feeds/videos.xml?channel_id=...`), cutting API quota usage by ~99% and reserving `videos.list` (1 unit) only for duration/Shorts filtering ([Zenn / Harness, May 2026](https://zenn.dev/harness/articles/youtube-data-api-rss-quota-reduction?locale=en); [InDraft, 2026](https://indraft.pub/blog/youtube-channel-rss-feed)). High-signal coaching/cycling channels include Dylan Johnson, GCN, TrainerRoad (*Ask a Cycling Coach*), Empirical Cycling, NorCal Cycling, Lantern Rouge, and Dialed Health.
     - **Race Calendars, Podcasts & Community:** UCI/ProCyclingStats calendars for pro races, BikeReg/Cascade calendars for local events, podcast RSS feeds (*Ask a Cycling Coach*, *Fast Talk*, *Empirical Cycling*, *Marginal Gains*), and Reddit JSON/RSS (`r/cycling`, `r/Velo`, `r/peloton`)—noting Reddit's commercial API terms require review before commercial use.
   - *Licensing & Terms Boundaries (Critical):*
     - **Summarize and link; never republish.** Show the headline, 1–2 original sentences explaining *why it matters to this rider*, and a direct outbound link to the publisher or YouTube video. Never scrape or reproduce paywalled articles (e.g., Escape Collective member pieces) or full article bodies.
     - **YouTube API Terms:** Attribute the channel, link directly to YouTube, do not download/re-host video or audio, and respect caching limits.
   - *How existing digests work & how to personalize:* Newsletters like Cyclingnews Daily, Escape Collective's daily/weekly roundups, and *The GCN Show* succeed by curating 3–5 items with a clear voice rather than dumping 30 links. Our advantage is **segment-and-goal filtering**: an STP rider gets endurance fueling, PNW/gran fondo prep, and bike-fit videos; a Cat 3 crit racer gets crit tactics, aerodynamics, and race recaps; a beginner/weight-loss rider gets approachable skills and comfort tips with zero pro-peloton jargon. Keep it strictly **opt-in** so minimalists can stick to a 3-line personal brief.

---

## 8. Implications for Our Coach

### 1. Unified Multi-Goal Model
Represent every goal—regardless of category—with one generic schema:
- `title` (plain English), `category` (event / performance / race / body / consistency / skill / health), `metric` (e.g., `longest_ride_mi`, `ftp_w`, `weight_lb`, `rides_per_week`, `usac_points`), `baseline`, `target`, `target_date`, `priority` (`primary` | `supporting`), `why`, and `preferred_sources` (ordered list of automatic connectors + manual fallback).
- **Conflict detection:** Automatically spot competing goals (e.g., aggressive weight loss during a peak build or heavy strength gain alongside a hill-climb W/kg peak) and propose phasing (e.g., trim weight gently in base, prioritize fueling in build/peak).

### 2. Philosophy-Neutral & Involvement-Adaptive Core
- Never force one ideology. Store `training_philosophy` (including `auto_recommended`) and `involvement_level` (`full_plan` | `adaptive_weekly` | `light_checkins` | `copilot`) in the rider profile, and let the rider change either in one sentence (*"work is crazy this month, switch me to light check-ins"*).
- Treat **30/15 VO2max intervals** as a first-class, well-tested workout option when VO2max or time-crunched HIIT fits the rider's philosophy and phase—not as the only tool in the box.

### 3. Tailored Recommendations by Rider Segment

| Segment | Onboarding Focus | Default Involvement & Philosophy | Daily Brief & Email Emphasis | Key Guardrails |
| :--- | :--- | :--- | :--- | :--- |
| **Beginner / Fitness** | Comfort, bike setup, 2–3 doable days/wk; no FTP jargon required | Light check-ins · Hard/Easy or Time-Crunched | Simple time-on-bike encouragement, basic comfort/hydration tips | Zero power-meter pressure, zero streak shaming |
| **Weight-Loss & Health** | Modest deficit, off-bike habits, strength + riding balance, smart scale | Adaptive weekly or Light check-ins · Pyramidal or Hard/Easy | "Fuel the ride, trim off the bike," protein & sleep cues, weekly trend charts (not daily scale noise) | No diet shaming, no extreme deficits, no medical claims |
| **Long-Distance / Event (e.g., STP)** | Target date, longest ride baseline, weekend availability, group-ride comfort | Adaptive weekly or Full plan · Weekend-Warrior or Pyramidal | Weeks to event, weekend long-ride build, on-bike carbs/hr & gut training | Prevent "ride hard every day" rookie mistake; build saddle time gradually |
| **Amateur & Masters Racers** | Discipline (crit/road/gravel/MTB/CX/TT/track), A/B/C races, upgrade goals, power profile | Full plan or Adaptive weekly · Polarized, Pyramidal, Sweet Spot, or Block | Discipline-specific sessions, durability/kJ, 2:1 recovery for masters 45+, tapering | Respect multi-peak seasons; avoid year-round sweet-spot staleness |
| **Elite / Pro & Team** | Existing coach/DS workflow, race calendar, fueling/travel logistics | Co-pilot mode · Defers to human coach's philosophy | Fast post-ride debriefs, carb/hydration math, sleep/HRV trend checks, race-week logistics | Never override or contradict a human coach's prescribed workouts |

### 4. Integration Priority Roadmap
- **Phase 1 (Immediate, Low Friction):** Manual conversational logging (*"rode 42 mi, felt strong"*, *"182 lb"*) + **30/15 app** sync (shared Supabase) + **Intervals.icu** API (instant multi-device hub for Garmin/Wahoo/Hammerhead/Zwift) + chat-client-supplied context (e.g., user's own Strava MCP in Claude).
- **Phase 2 (Direct Device Reach):** **Garmin Connect Startup tier** (activities `.FIT`, sleep/HRV, and pushing structured workouts to head units) + **Withings** OAuth (smart scale weight/body-comp).
- **Phase 3 (Recovery Wearables & iOS Bridge):** Direct **WHOOP** and **Oura** OAuth apps (registered under our own app identity per 2026 rules) + optional **Apple Health** bridge inside the existing 30/15 iOS app.
- **Strava Compliance Rule:** Never feed Strava API data into server-side LLM prompts; if we add a Strava connector, limit it to optional user-initiated upload of completed 30/15 rides (`POST /uploads`) unless Strava's developer terms explicitly permit AI coaching.

### 5. What to Avoid (Hard Product Guardrails)
- **No streak shaming or guilt counters** (use *"4 of 5 done"* completion ratios, never resetting streaks).
- **No "regurgitated book report" AI summaries**—every brief must answer *"so what should I do today?"*
- **No medical claims or diagnoses** (never diagnose RED-S, overtraining syndrome, heart conditions, or prescribe clinical treatments; prompt riders to consult a physician or registered sports dietitian when red flags appear).
- **No diet shaming or aggressive weight-loss pushes.**
- **No dark patterns or paywalls**—keep the core promise: free for good, offline-friendly where possible, plain and transparent about when a number is an estimate.

---

## 9. Reference Tables & Detailed Appendices

### Appendix A: Competitor Landscape (Late 2026)

| Product | US Pricing (2026) | Personalization & Philosophy | Key Strengths | Common User Complaints |
| :--- | :--- | :--- | :--- | :--- |
| **TrainerRoad** | $21.99/mo or $209.99/yr ([Velosurance](https://velosurance.com/blog/ai-cycling-coach-apps/)) | Adaptive Training ML + AI FTP Detection; historically sweet-spot heavy, now offers polarized/masters options | Best-in-class structured indoor workout progression; huge workout library; no trial (30-day refund) | Feels like *"a spreadsheet with a power meter"*; rigid schedules; indoor-centric ([r/cycling](https://www.reddit.com/r/cycling/comments/1rjlfuf/anyone_else_tired_of_these_training_apps_for/)) |
| **Zwift / Zwift Plus** | $19.99/mo ($199.99/yr); Zwift Plus w/ AI Coach: $29.99/mo or $299.99/yr ([Velosurance](https://velosurance.com/blog/ai-cycling-coach-apps/)) | Virtual world + racing; AI Coach added Oct 29, 2026 via Zwift Companion | Unmatched social/gamified indoor riding & racing; fun reduces indoor boredom | Standard plans historically non-adaptive and overly hard; pricey when adding Plus |
| **Wahoo SYSTM / Pro** | $17.99/mo or $179.99/yr (web) ([Velosurance](https://velosurance.com/blog/ai-cycling-coach-apps/)) | 4DP (4-Dimensional Power) rider profile; adaptive recs in Pro tier; includes strength/yoga/mental | Engaging video workouts; holistic multi-sport & strength integration | No direct Garmin link; smaller community than Zwift/TR |
| **TrainingPeaks** *(acquired by Garmin, Jul 2026)* | Basic free; Athlete Premium $19.95/mo; Coach $21.99/mo+ ([Position Is Everything](https://www.positioniseverything.net/tools/trainingpeaks/pricing/)) | Delivery platform for human coaches & static/bought plans (not an AI coach itself) | Industry standard for human coaches, PMC (CTL/ATL/TSB), and race-calendar planning | Dated UX; requires paying extra for plans or a human coach; free tier is very limited |
| **Intervals.icu** | **$0 forever** (Supporter $4/mo) ([Apps for Strava](https://appsforstrava.com/blog/intervals-icu-vs-trainingpeaks)) | Self-coached analytics, calendar, workout builder, custom charts, AI connector (Supporter) | Shockingly deep analytics for free; connects Garmin/Wahoo/Hammerhead/COROS/Zwift | Steep learning curve for beginners; doesn't actively coach or nudge you |
| **JOIN Cycling** | From $11.99/mo or $109.99/yr ([Velosurance](https://velosurance.com/blog/ai-cycling-coach-apps/)) | Highly dynamic daily plan builder based on availability & RPE/HR/power | Loved by riders with unpredictable weeks; handles outdoor rides and HR-only riders well | Less polished indoor player; some find daily shuffling confusing |
| **Xert** | $14.99/mo or $99.95/yr ([Velosurance](https://velosurance.com/blog/ai-cycling-coach-apps/)) | Continuous fitness signature (TP, HIE, PP) & "Magic Buckets" for outdoor rides | Lowest-cost adaptive engine; great for data-heavy riders who hate rigid indoor ERG ([r/cycling](https://www.reddit.com/r/cycling/comments/1mj45ry/ai_training_apps_xert_vs_athletica_vs_the/)) | Infamously steep jargon/UI learning curve |
| **HumanGO** | Essential $16.99/mo ($155.99/yr); Premium $28.99/mo ($264.99/yr) ([Velosurance](https://velosurance.com/blog/ai-cycling-coach-apps/)) | AI multisport/cycling plan engine (Hugo AI) using HR, power, and recovery | Strong for triathletes & multi-sport; works without a power meter | Pricier at Premium tier; less cycling-specific depth than TR/Xert |
| **RestOrTrain** | Free tier (limited chat) or $14.99/mo ($134.99/yr) ([Velosurance](https://velosurance.com/blog/ai-cycling-coach-apps/)) | Conversational AI coach integrated with Garmin/Wahoo/Intervals.icu/Apple Health | Directly validates chat-based coaching; pulls from Intervals.icu & Apple Health | Newer entrant; paid subscription for regular chat |
| **Garmin Connect / Connect+** | Garmin Coach free; Connect+ $6.99/mo or $69.99/yr ([Velosurance](https://velosurance.com/blog/ai-cycling-coach-apps/)) | Free Daily Suggested Workouts & Garmin Coach; Connect+ adds Active Intelligence summaries | Free for Garmin hardware owners; tight integration with sleep/HRV/Body Battery | Connect+ AI summaries widely criticized as obvious/thin; locked to Garmin devices |
| **Strava** | Free; Subscription $11.99/mo or $79.99/yr ([Velosurance](https://velosurance.com/blog/ai-cycling-coach-apps/)) | Social network + segments + Athlete Intelligence summaries + Anthropic MCP (subscribers) | Universal cycling social graph & activity log | Athlete Intelligence seen as generic; does not build adaptive training plans |
| **WHOOP / Oura** | Hardware + subscription (~$200–$360/yr WHOOP; ring + ~$6/mo Oura) | WHOOP Coach & Oura Advisor chat summaries focused on sleep, HRV, and strain | Best-in-class passive recovery & sleep tracking | Not cycling-plan engines; chat insights often feel like *"regurgitated book reports"* ([The Verge](https://www.theverge.com/fitness-trackers/694140/ai-summaries-fitness-apps-strava-oura-whoop-wearables)) |
| **Human Coach** | ~$150–$500+/mo (varies widely by tier/credentials) | Fully bespoke; combines physiology, tactics, psychology, and life context | Unmatched accountability, race tactics, and nuance for serious racers | Expensive for everyday cyclists; quality varies wildly |
| **Open-Source (GoldenCheetah, Domestique)** | Free / Open Source ([GoldenCheetah](https://github.com/GoldenCheetah/GoldenCheetah); [Domestique](https://www.reddit.com/r/cycling/comments/1u5hsmg/domestique_a_free_open_source_science_based/)) | Desktop power analytics (GoldenCheetah) or open-source goal-based plans (Domestique) | Zero cost, full privacy, deep scientific models (CP, W'bal, PMC) | Dated desktop UI (GoldenCheetah) or early-stage community tooling |

### Appendix B: Training Philosophies Matrix

| Philosophy | Typical Intensity Split (3-Zone) | Ideal Weekly Hours | Best-Fit Segments | Evidence Summary | Watch-Outs |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Polarized (80/20)** | ~80% Z1 · ~0–5% Z2 · ~15–20% Z3 | 8–15+ hrs | Masters, high-volume amateurs, racers | Strong trial support (e.g., Stöggl & Sperlich 2014; [Paincave](https://www.paincave.io/blog/polarized-vs-pyramidal)) | Hard to execute on <5 hrs/wk; easy rides must stay truly easy |
| **Pyramidal** | ~70–80% Z1 · ~15–20% Z2 · ~5–10% Z3 | 6–15+ hrs | All-rounders, event riders, road/gravel racers | Most common real-world elite distribution ([IJSPP, 2023](https://journals.humankinetics.com/view/journals/ijspp/18/2/article-p112.xml)) | Can drift into too much moderate fatigue if easy days creep up |
| **Sweet Spot / Threshold** | ~45–55% Z2 (88–105% FTP), rest Z1 | 4–8 hrs | Time-crunched riders, TT/climbers, indoor riders | Time-efficient aerobic gains ([Paincave](https://www.paincave.io/blog/polarized-vs-pyramidal)) | High burnout/plateau risk if run year-round without recovery |
| **HIIT-Heavy / Time-Crunched (incl. 30/15s)** | 2–3 focused HIT sessions + short easy spins | 3–6 hrs | Very busy riders, short VO2max boost blocks | Rapid VO2max/power gains (e.g., [Rønnestad 30/15s](https://polarized.cc/workouts/ronnestad-30-15-intervals/)) | Gains plateau after ~6–10 weeks without aerobic base |
| **Traditional Base Miles** | 85–95% Z1 steady endurance | 10–20+ hrs | High-time event riders, off-season racers | Builds capillary/mitochondrial & saddle durability ([Friel Guide](https://roadmancycling.com/blog/joe-friel-perfect-cycling-training-week)) | Too slow for riders with <6 hrs/wk |
| **Hard/Easy Alternation** | 1–2 hard days/wk + easy/rest days | 3–8 hrs | Beginners, health riders, erratic schedules | Pragmatic adherence & recovery balance | Less structured peaking for A-races |
| **Weekend-Warrior** | Short weekday intensity + long weekend Z1/Z2 | 5–9 hrs | Working adults targeting centuries/STP/gravel | Matches real-world calendars; builds endurance safely | High weekend load jump can cause injury if midweek is zero |
| **Block Periodization** | Concentrated HIT shock week + 3 recovery/LIT wks | 8–15+ hrs | Experienced Cat 3+ / elite racers | Outperformed even distribution in trained cyclists ([Rønnestad, 2014](https://doi.org/10.1111/j.1600-0838.2012.01485.x)) | Too stressful for novices or stressed masters riders |

### Appendix C: Amateur Cycling Benchmarks & Discipline Demands

**Actively-Training Amateur Male FTP & W/kg Percentiles** ([Roadman Cycling 2026 Report](https://roadmancycling.com/benchmarks); note: female benchmarks are lower in absolute watts and slightly lower in W/kg, and untrained recreational beginners start below the 25th percentile):

| Age Group | 25th Pct FTP (W/kg) | 50th Median FTP (W/kg) | 75th Pct FTP (W/kg) | 90th Pct FTP (W/kg) |
| :--- | :--- | :--- | :--- | :--- |
| **18–24** | 195 W (2.6) | 240 W (3.2) | 290 W (3.9) | 340 W (4.6) |
| **25–34** | 200 W (2.7) | 245 W (3.3) | 295 W (4.0) | 345 W (4.7) |
| **35–44** | 195 W (2.5) | 235 W (3.1) | 285 W (3.8) | 335 W (4.5) |
| **45–54** | 180 W (2.3) | 220 W (2.9) | 270 W (3.5) | 315 W (4.2) |
| **55–64** | 165 W (2.1) | 200 W (2.6) | 245 W (3.2) | 285 W (3.8) |
| **65+** | 145 W (1.9) | 175 W (2.3) | 215 W (2.8) | 250 W (3.3) |

**Discipline Demands Summary** ([ProCyclingCoaching, Dec 2026](https://www.procyclingcoaching.com/post/gravel-vs-road-vs-mtb-how-to-adjust-your-training-for-each-discipline); [Cascade Bicycle Club](https://cascade.org/rides-events/seattle-portland-2026/training-stp)):

| Discipline | Typical Duration | Primary Physiological Limiter | Signature Workout Types |
| :--- | :--- | :--- | :--- |
| **Multi-Day / Century (STP)** | 5–12+ hrs/day | Aerobic durability, saddle comfort, fueling | Progressive weekend long rides, steady Z2/tempo, group rides |
| **Road Race** | 2–6 hrs | Threshold + late-race durability (kJ) + surges | Long endurance w/ late threshold/VO2max efforts |
| **Criterium** | 45–75 min | Anaerobic repeatability, VO2max, sprint | 30/15s, 30/30s, over-unders, sprint-out-of-corners |
| **Gravel** | 3–10+ hrs | Sustained sub-threshold torque + durability | Long Z2/tempo on rough terrain, sweet spot, fueling practice |
| **MTB (XCO/XCM)** | 1–4 hrs | Punchy VO2max/anaerobic + technical skill | Short steep hill repeats, microbursts, technical trail rides |
| **Cyclocross** | 45–60 min | Hard starts, repeated anaerobic/VO2max, running | Full-gas starts into threshold, 30/15s, skills/dismounts |
| **Time Trial / Track** | 1 min–1.5 hrs | Aero threshold (TT) or maximal anaerobic/sprint (Track) | Aero-position threshold blocks (TT); standing starts/flying 200s (Track) |

### Appendix D: Wearable & Fitness API Landscape (Late 2026)

| Platform | Public Cloud API | Access & Tiers (2026) | Rate Limits | AI & Aggregator Constraints (2026) |
| :--- | :--- | :--- | :--- | :--- |
| **Garmin Connect** | Yes | Revamped Oct 2026: **Personal** (instant, 1 user), **Startup** (up to 1,000 users, fast approval, includes Courses/Workouts push), **Enterprise** (paid, backfill) ([DC Rainmaker](https://www.dcrainmaker.com/2026/10/garmin-connect-api-revamps-connect-developer.html)) | Tier-dependent | Direct OAuth app recommended; delivers `.FIT` files + health JSON |
| **Strava** | Yes + Anthropic MCP | Developer OAuth app; official MCP is subscriber-only via Claude ([Strava Support](https://support.strava.com/hc/en-us/articles/46297163108493-Strava-API-and-MCP-FAQ)) | 200 req/15m, 2,000/day overall; 100/15m, 1,000/day reads ([Strava Docs](https://developers.strava.com/docs/rate-limits/)) | **Bars third-party AI model use** ([The Verge](https://www.theverge.com/2024/11/19/24301056/strava-api-ai-data-sharing-policy-change-fitness-tracking)); banned shared aggregators Jun 2026 ([Sahha](https://sahha.ai/blog/wearable-platforms-shut-out-aggregator-apps/)) |
| **Intervals.icu** | Yes | Free developer API & OAuth; bridges Garmin, Wahoo, Hammerhead, COROS, Zwift ([Apps for Strava](https://appsforstrava.com/blog/intervals-icu-vs-trainingpeaks)) | Generous for personal/small apps | Friendly to personal AI/MCP workflows |
| **WHOOP** | Yes (v2) | OAuth developer app ([Anpheros](https://developers.anpheros.com/guides/wearable-apis)) | 100 req/min, 10,000/day ([Sahha](https://sahha.ai/blog/wearable-api-rate-limits-compared/)) | Barred shared aggregator credentials Oct 2026; requires own app ([Sahha](https://sahha.ai/blog/wearable-platforms-shut-out-aggregator-apps/)) |
| **Oura** | Yes (v2) | Open dev registration (10 users until approved); users need Oura membership ([Anpheros](https://developers.anpheros.com/guides/wearable-apis)) | 5,000 req/5 min ([Sahha](https://sahha.ai/blog/wearable-api-rate-limits-compared/)) | Requires separate approved registration per customer since Jun 2026 ([Sahha](https://sahha.ai/blog/wearable-platforms-shut-out-aggregator-apps/)) |
| **Withings** | Yes | OAuth cloud API for scales/BP/sleep; also has Withings+ AI connectors ([Withings Support](https://support.withings.com/hc/en-us/articles/51863118412049-Withings-Withings-AI-Connector-Apps)) | Standard OAuth limits | Apple Health sync moved behind Withings+ for new users in Oct 2026 ([Gadgets & Wearables](https://gadgetsandwearables.com/2026/10/13/withings-apple-health-sync-withings-plus/)) |
| **Apple Health** | **No** (on-device only) | Native iOS HealthKit SDK only ([Sahha](https://sahha.ai/blog/can-a-web-app-read-apple-health/)) | On-device | Cannot be read by a web server; requires a native iOS app bridge (e.g., our 30/15 iOS app) |

### Appendix E: Open-Source & Free Resources

- **Free Event Training Plans:** [Cascade Bicycle Club — Training for STP](https://cascade.org/rides-events/seattle-portland-2026/training-stp) (free 1-day and 2-day STP plans + tracking sheet + Cascade Training Series group rides).
- **Public Coaching Frameworks:** Coggan 7-Zone Power & PMC ([TrainingLoad.ai](https://www.trainingload.ai/power-zones-calculator)), Seiler 3-Zone Polarized Model ([Paincave](https://www.paincave.io/blog/polarized-vs-pyramidal)), Joe Friel's periodization ([Roadman Cycling / Friel](https://roadmancycling.com/blog/joe-friel-perfect-cycling-training-week)), and Rønnestad 30/15 micro-interval research ([Polarized.cc](https://polarized.cc/workouts/ronnestad-30-15-intervals/)).
- **Open-Source Cycling Tools:** [GoldenCheetah](https://github.com/GoldenCheetah/GoldenCheetah) (desktop power & Critical Power analytics), [Intervals.icu](https://www.intervals.icu/pricing/) (free web analytics hub), and [Domestique](https://www.reddit.com/r/cycling/comments/1u5hsmg/domestique_a_free_open_source_science_based/) (open-source science-based cycling training app).
- **Open-Source Fitness MCP Servers (Reference Implementations):** [`athletedata-health/mcp`](https://github.com/athletedata-health/mcp), [`imshuffling/fitness-dashboard`](https://github.com/imshuffling/fitness-dashboard), [`santibacat/intervals-mcp`](https://github.com/santibacat/intervals-mcp), [`methylone/Intervals-MCP-Server-with-STRYD`](https://github.com/methylone/Intervals-MCP-Server-with-STRYD/tree/main), and [`kavakoss/mcp-garmin-connect`](https://github.com/kavakoss/mcp-garmin-connect).
