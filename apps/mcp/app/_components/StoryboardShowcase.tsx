'use client';

import { useState } from 'react';

type SceneId = 'onboarding' | 'brief' | 'charts' | 'local' | 'email';

const SCENES: { id: SceneId; label: string; tag: string; title: string; summary: string; highlights: string[] }[] = [
  {
    id: 'onboarding',
    label: 'Onboarding',
    tag: 'UNDER 3 MINUTES',
    title: 'Multi-goal setup in plain English',
    summary:
      'No 20-screen intake forms. Tell Pedal Crew your event, fitness goal, and weekly hours — it builds your week immediately.',
    highlights: [
      'Primary A-event + supporting goals (FTP, weight, consistency) in one plan',
      'Recommends a training style or follows the one you already prefer',
      'Works with whatever ride data you have, from phone logs to sensors',
    ],
  },
  {
    id: 'brief',
    label: "Today's Brief",
    tag: 'MORNING CHECK-IN',
    title: 'Three lines, one workout, fuel for the day',
    summary:
      'Every morning your chat app or email delivers a calm brief: yesterday’s recap, today’s session, and fueling scaled to your ride load.',
    highlights: [
      'Day-type fueling: higher carbs on long rides, steady protein every day',
      'One-line swap when work or sleep disrupts your schedule',
      'Zero guilt and zero resetting streaks if you miss a day',
    ],
  },
  {
    id: 'charts',
    label: 'Charts & Analytics',
    tag: 'VISUAL CARDS IN CHAT',
    title: 'Ask anything, get real charts back',
    summary:
      'Ask “What’s my average weekly ride length?” or “Am I on track for July?” Pedal Crew computes the answer and renders crisp trend cards right in chat.',
    highlights: [
      'Interactive cards and trend charts rendered inline in supported chat apps',
      'Clear answers from whatever rides and metrics you track',
      'Automatic sync from Intervals.icu and the 30/15 Coach app',
    ],
  },
  {
    id: 'local',
    label: 'Local Rides',
    tag: 'CLUB RIDES & EVENTS',
    title: 'Weave real group rides into your taper',
    summary:
      'Ask for rides near your city, pick one that fits your build, and Pedal Crew lightens the days before it and sends a day-before weather and pacing brief.',
    highlights: [
      'Uses your city only — never asks for a home street address',
      'Hands off the event link cleanly without ever storing third-party passwords',
      'Adjusts your surrounding week automatically around big weekend miles',
    ],
  },
  {
    id: 'email',
    label: 'Sunday Email',
    tag: 'REPLY-BY-EMAIL LOOP',
    title: 'Weekly insight charts you can reply to',
    summary:
      'Even on weeks you barely open chat, Sunday’s email brings your trend charts to your inbox. Reply “did 42 miles today, 172 lb” and Pedal Crew logs it automatically.',
    highlights: [
      'Sent from mail.heypedalcrew.com with real rendered weekly charts',
      'Plain-English email replies log rides and weight in seconds',
      'Pause anytime for travel or recovery weeks',
    ],
  },
];

export function StoryboardShowcase() {
  const [active, setActive] = useState<SceneId>('onboarding');
  const scene = SCENES.find((s) => s.id === active) ?? SCENES[0];

  return (
    <div>
      <div className="tab-bar" role="tablist" aria-label="Storyboard scenes">
        {SCENES.map((s) => {
          const isSelected = s.id === active;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className={`tab-btn ${isSelected ? 'tab-btn-active' : ''}`}
              onClick={() => setActive(s.id)}
            >
              {s.label}
            </button>
          );
        })}
      </div>

      <div className="showcase-grid" role="tabpanel">
        <div className="showcase-copy">
          <span className="eyebrow">{scene.tag}</span>
          <h3 className="font-display showcase-title">{scene.title}</h3>
          <p className="showcase-summary">{scene.summary}</p>
          <ul className="showcase-highlights">
            {scene.highlights.map((item) => (
              <li key={item}>
                <span className="showcase-dot" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mock-device showcase-visual">
          <div className="mock-topbar">
            <div className="mock-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <span className="font-mono" style={{ fontSize: 12 }}>
              Pedal Crew · Inside Chat
            </span>
            <span className="font-mono" style={{ fontSize: 12, color: '#00f19f' }}>
              LIVE
            </span>
          </div>

          <div className="mock-body">
            {active === 'onboarding' && (
              <>
                <div className="chat-bubble-user">
                  Set me up as a rider. Targeting a 100-mile ride in July, want to drop 5 lb, and I have 6 hours a week.
                </div>
                <div className="chat-bubble-coach">
                  <div className="mock-card-header">
                    <span className="font-mono mock-tag-accent">WEEK 1 PLAN · READY</span>
                    <span className="font-mono mock-tag-gold">POLARIZED · 6 HR/WK</span>
                  </div>
                  <div className="mock-metrics-row">
                    <div className="mock-metric-tile">
                      <div className="mock-metric-label">A-EVENT</div>
                      <div className="mock-metric-val">100 mi · Jul 18</div>
                    </div>
                    <div className="mock-metric-tile">
                      <div className="mock-metric-label">WEIGHT GOAL</div>
                      <div className="mock-metric-val">-5 lb steady</div>
                    </div>
                    <div className="mock-metric-tile">
                      <div className="mock-metric-label">CADENCE</div>
                      <div className="mock-metric-val">3 rides / wk</div>
                    </div>
                  </div>
                  <div className="mock-card-note">
                    Plan built: 2 crisp midweek sessions (45–60 min) + 1 weekend endurance anchor. Easy days carry the mild deficit; long rides stay fully fueled.
                  </div>
                </div>
              </>
            )}

            {active === 'brief' && (
              <div className="chat-bubble-coach" style={{ borderColor: 'rgba(0, 241, 159, 0.32)' }}>
                <div className="mock-card-header" style={{ alignItems: 'center' }}>
                  <div>
                    <div className="font-mono mock-tag-accent">TODAY&apos;S BRIEF · THU</div>
                    <div className="font-display" style={{ fontSize: 18, fontWeight: 700, marginTop: 2, color: '#ffffff' }}>
                      30/15 VO2 Intervals · 42 min
                    </div>
                  </div>
                  <span className="mock-pill-accent">KEY DAY</span>
                </div>
                <div className="mock-metrics-row">
                  <div className="mock-metric-tile">
                    <div className="mock-metric-label">SESSION</div>
                    <div className="mock-metric-val">3 × 9 min</div>
                  </div>
                  <div className="mock-metric-tile">
                    <div className="mock-metric-label">CARBS TODAY</div>
                    <div className="mock-metric-val" style={{ color: '#f5c451' }}>6–7 g/kg</div>
                  </div>
                  <div className="mock-metric-tile">
                    <div className="mock-metric-label">PROTEIN</div>
                    <div className="mock-metric-val">1.6 g/kg</div>
                  </div>
                </div>
                <div className="mock-card-note">
                  Yesterday: 45 min easy spin logged. Sleep was solid (7h 40m). Fuel 40g carbs 45 min before rolling — short on time? Say &ldquo;only have 30 min&rdquo; and I&apos;ll trim to 2 blocks.
                </div>
              </div>
            )}

            {active === 'charts' && (
              <>
                <div className="chat-bubble-user">How am I trending toward July? Show weekly hours and progress.</div>
                <div className="chat-bubble-coach">
                  <div className="mock-card-header">
                    <span className="font-mono mock-tag-accent">6-WEEK PROGRESS · ON TRACK</span>
                    <span className="font-mono mock-tag-gold">TARGET: 210 W</span>
                  </div>
                  <svg viewBox="0 0 420 128" style={{ width: '100%', height: 'auto', display: 'block' }} aria-label="Sample 6-week progress trend chart">
                    <line x1="30" y1="24" x2="405" y2="24" stroke="#f5c451" strokeWidth="1.2" strokeDasharray="4 4" />
                    <text x="405" y="18" fill="#f5c451" fontSize="11" textAnchor="end" fontFamily="monospace">210 W target</text>
                    {[52, 80, 108].map((y) => (
                      <line key={y} x1="30" y1={y} x2="405" y2={y} stroke="rgba(255,255,255,0.07)" />
                    ))}
                    <polyline
                      points="42,100 112,92 182,78 252,66 322,52 392,38"
                      fill="none"
                      stroke="#00f19f"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {[
                      [42, 100, 'W1'],
                      [112, 92, 'W2'],
                      [182, 78, 'W3'],
                      [252, 66, 'W4'],
                      [322, 52, 'W5'],
                      [392, 38, 'W6'],
                    ].map(([cx, cy, lbl]) => (
                      <g key={String(lbl)}>
                        <circle cx={Number(cx)} cy={Number(cy)} r="4" fill="#00f19f" />
                        <text x={Number(cx)} y="122" fill="#94a3b8" fontSize="11" textAnchor="middle" fontFamily="monospace">
                          {lbl}
                        </text>
                      </g>
                    ))}
                  </svg>
                  <div className="mock-card-note" style={{ marginTop: 8 }}>
                    Average weekly ride time is up to <strong style={{ color: '#ffffff' }}>6h 18m</strong> (+18% over 5 weeks), and 3 of 5 long rides (50+ mi) are already banked.
                  </div>
                </div>
              </>
            )}

            {active === 'local' && (
              <>
                <div className="chat-bubble-user">Find a 55–70 mile group ride near my city next Saturday and fit it into my plan.</div>
                <div className="chat-bubble-coach">
                  <div className="font-mono mock-tag-accent" style={{ marginBottom: 10 }}>
                    LOCAL RIDE ADDED · PLAN ADJUSTED
                  </div>
                  <div style={{ padding: 12, borderRadius: 12, background: '#141e2c', border: '1px solid rgba(255,255,255,0.08)', marginBottom: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15 }}>Eastside Rolling 62 mi</strong>
                      <span className="font-mono mock-tag-accent">94% PLAN FIT</span>
                    </div>
                    <div style={{ fontSize: 13.5, color: '#94a3b8', marginTop: 4 }}>
                      Sat 8:00 AM · 62 mi · 3,400 ft · Moderate group pace
                    </div>
                  </div>
                  <div className="mock-card-note">
                    Moved Friday to a 30-min flush spin so your legs start fresh. I&apos;ll send your Friday evening brief with local forecast, bottle count, and carbs/hour.
                  </div>
                </div>
              </>
            )}

            {active === 'email' && (
              <div className="chat-bubble-coach" style={{ background: '#0c131d' }}>
                <div style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 10, marginBottom: 12 }}>
                  <div style={{ fontSize: 12, color: '#94a3b8' }}>From: Pedal Crew &lt;coach@mail.heypedalcrew.com&gt;</div>
                  <div style={{ fontSize: 15, fontWeight: 700, marginTop: 3, color: '#ffffff' }}>Your Sunday Ride Digest · 6h 25m logged</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 68, padding: '8px 6px 2px', marginBottom: 10 }}>
                  {[
                    { d: 'M', h: 18 },
                    { d: 'T', h: 40 },
                    { d: 'W', h: 12 },
                    { d: 'T', h: 46 },
                    { d: 'F', h: 20 },
                    { d: 'S', h: 64 },
                    { d: 'S', h: 32 },
                  ].map((b, idx) => (
                    <div key={idx} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                      <div
                        style={{
                          width: '100%',
                          height: b.h,
                          borderRadius: '6px 6px 2px 2px',
                          background: idx === 5 ? '#00f19f' : 'rgba(0, 241, 159, 0.32)',
                        }}
                      />
                      <span className="font-mono" style={{ fontSize: 12, color: '#94a3b8' }}>{b.d}</span>
                    </div>
                  ))}
                </div>
                <div className="mock-card-note" style={{ marginBottom: 10 }}>
                  Strong build week. Saturday&apos;s 62-miler kept your heart rate steady in Z2 through mile 50.
                </div>
                <div
                  className="font-mono"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'rgba(0, 241, 159, 0.08)',
                    border: '1px dashed rgba(0, 241, 159, 0.3)',
                    fontSize: 12.5,
                    color: '#00f19f',
                  }}
                >
                  Reply to this email: &ldquo;did 42 miles today, 172 lb&rdquo; → logged automatically
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
