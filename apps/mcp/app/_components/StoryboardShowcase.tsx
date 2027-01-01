'use client';

import { useState } from 'react';

type SceneId = 'onboarding' | 'brief' | 'charts' | 'local' | 'email';

const SCENES: { id: SceneId; label: string; tag: string; title: string; summary: string; highlights: string[] }[] = [
  {
    id: 'onboarding',
    label: 'Onboarding',
    tag: 'SCENE 02 · UNDER 3 MINUTES',
    title: 'Multi-goal setup in plain English',
    summary:
      'No 20-screen intake forms. Tell Pedal Crew your event, fitness goal, available hours, and whether you own a power meter — it builds your week immediately.',
    highlights: [
      'Primary A-event + supporting goals (FTP, weight, consistency) in one plan',
      'Recommends a training style or follows the one you already prefer',
      'Works with zero sensors, heart rate only, or full power data',
    ],
  },
  {
    id: 'brief',
    label: "Today's Brief",
    tag: 'SCENE 04 · MORNING CHECK-IN',
    title: 'Three lines, one workout, fuel for the day',
    summary:
      'Every morning your chat app or email delivers a calm brief: yesterday’s recap, today’s session, and carbohydrate + protein targets scaled to your ride load.',
    highlights: [
      'Day-type fueling: higher carbs on long rides, steady protein every day',
      'One-line swap when work or sleep disrupts your schedule',
      'Zero guilt and zero resetting streaks if you miss a day',
    ],
  },
  {
    id: 'charts',
    label: 'Charts & Analytics',
    tag: 'SCENE 09 · VISUAL CARDS IN CHAT',
    title: 'Ask anything, get real charts back',
    summary:
      'Ask “What’s my average weekly ride length?” or “How many days did I hit 250 W for 20 min?” Pedal Crew computes the answer and renders crisp trend cards right in chat.',
    highlights: [
      '11 interactive MCP Apps views rendered inline in supported chat apps',
      'Honest fallbacks when a rider does not have power data yet',
      'Automatic sync from Intervals.icu and the 30/15 Coach app',
    ],
  },
  {
    id: 'local',
    label: 'Local Rides',
    tag: 'SCENE 06 · CLUB RIDES & EVENTS',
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
    tag: 'SCENE 11 · REPLY-BY-EMAIL LOOP',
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
        <div>
          <span className="eyebrow">{scene.tag}</span>
          <h3
            className="font-display"
            style={{ fontSize: 'clamp(24px, 3vw, 34px)', lineHeight: 1.12, margin: '12px 0 14px', letterSpacing: '-0.025em' }}
          >
            {scene.title}
          </h3>
          <p style={{ color: '#cbd5e1', fontSize: 15.5, margin: '0 0 22px', lineHeight: 1.6 }}>{scene.summary}</p>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {scene.highlights.map((h) => (
              <li key={h} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 14, color: '#e2e8f0' }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 999,
                    background: 'rgba(0, 241, 159, 0.16)',
                    color: '#00f19f',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                    fontWeight: 800,
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  ✓
                </span>
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="mock-device">
          <div className="mock-topbar">
            <div className="mock-dots" aria-hidden="true">
              <span />
              <span />
              <span />
            </div>
            <span className="font-mono" style={{ fontSize: 11 }}>
              {active === 'email' ? 'Inbox · Sunday Insight Email' : 'Pedal Crew · Connected via MCP'}
            </span>
            <span style={{ color: '#00f19f', fontSize: 11, fontWeight: 700 }}>LIVE CARD</span>
          </div>

          <div className="mock-body">
            {active === 'onboarding' && (
              <>
                <div className="chat-bubble-user">
                  Set me up as a rider. Targeting a 206-mile 2-day ride in July, want to drop 5 lb, and I have 6 hours a week. No power meter outdoors.
                </div>
                <div className="chat-bubble-coach">
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                    <span className="font-mono" style={{ fontSize: 11, color: '#00f19f', fontWeight: 700 }}>
                      PROFILE SAVED · WEEK 1 READY
                    </span>
                    <span className="font-mono" style={{ fontSize: 11, color: '#f5c451' }}>
                      POLARIZED · 6 HR/WK
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
                    <div style={{ padding: 10, borderRadius: 10, background: '#141e2c' }}>
                      <div style={{ fontSize: 10, color: '#94a3b8' }}>A-EVENT</div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>206 mi · Jul 18</div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 10, background: '#141e2c' }}>
                      <div style={{ fontSize: 10, color: '#94a3b8' }}>WEIGHT GOAL</div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>-5 lb steady</div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 10, background: '#141e2c' }}>
                      <div style={{ fontSize: 10, color: '#94a3b8' }}>SENSORS</div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>HR + RPE</div>
                    </div>
                  </div>
                  <div style={{ fontSize: 13, color: '#cbd5e1' }}>
                    Plan built: 2 crisp midweek sessions (45–60 min) + 1 weekend endurance anchor. Easy days carry the mild calorie deficit; long rides stay fully fueled.
                  </div>
                </div>
              </>
            )}

            {active === 'brief' && (
              <div className="chat-bubble-coach" style={{ borderColor: 'rgba(0, 241, 159, 0.32)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <div>
                    <div className="font-mono" style={{ fontSize: 11, color: '#00f19f', fontWeight: 700 }}>
                      TODAY&apos;S BRIEF · THU
                    </div>
                    <div className="font-display" style={{ fontSize: 19, fontWeight: 700, marginTop: 2 }}>
                      30/15 VO2 Intervals · 42 min
                    </div>
                  </div>
                  <span
                    className="font-mono"
                    style={{
                      padding: '4px 10px',
                      borderRadius: 999,
                      background: 'rgba(0, 241, 159, 0.14)',
                      color: '#00f19f',
                      fontSize: 11,
                      fontWeight: 700,
                    }}
                  >
                    KEY DAY
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
                  <div style={{ padding: 10, borderRadius: 10, background: '#141e2c' }}>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>SESSION</div>
                    <div style={{ fontSize: 13.5, fontWeight: 700 }}>3 × 9 min (30/15)</div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: '#141e2c' }}>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>CARBS TODAY</div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#f5c451' }}>6–7 g/kg · High</div>
                  </div>
                  <div style={{ padding: 10, borderRadius: 10, background: '#141e2c' }}>
                    <div style={{ fontSize: 10, color: '#94a3b8' }}>PROTEIN</div>
                    <div style={{ fontSize: 13.5, fontWeight: 700 }}>1.6 g/kg steady</div>
                  </div>
                </div>
                <div style={{ fontSize: 13, color: '#cbd5e1' }}>
                  Yesterday: 45 min easy spin logged. Sleep was solid (7h 40m). Fuel 40g carbs 45 min before rolling — short on time? Say &ldquo;only have 30 min&rdquo; and I&apos;ll trim to 2 blocks.
                </div>
              </div>
            )}

            {active === 'charts' && (
              <>
                <div className="chat-bubble-user">How am I trending toward July? Show weekly hours and FTP.</div>
                <div className="chat-bubble-coach">
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className="font-mono" style={{ fontSize: 11, color: '#00f19f', fontWeight: 700 }}>
                      6-WEEK PROGRESS · ON TRACK
                    </span>
                    <span className="font-mono" style={{ fontSize: 11, color: '#f5c451' }}>
                      TARGET: 210 W
                    </span>
                  </div>
                  <svg viewBox="0 0 420 128" style={{ width: '100%', height: 'auto', display: 'block' }} aria-label="Sample 6-week FTP trend chart">
                    <line x1="30" y1="24" x2="405" y2="24" stroke="#f5c451" strokeWidth="1.2" strokeDasharray="4 4" />
                    <text x="405" y="18" fill="#f5c451" fontSize="9.5" textAnchor="end" fontFamily="monospace">210 W target</text>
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
                        <text x={Number(cx)} y="122" fill="#94a3b8" fontSize="9.5" textAnchor="middle" fontFamily="monospace">
                          {lbl}
                        </text>
                      </g>
                    ))}
                  </svg>
                  <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 8 }}>
                    Average weekly ride time is up to <strong style={{ color: '#ffffff' }}>6h 18m</strong> (+18% over 5 weeks), and 3 of 5 long rides (50+ mi) are already banked.
                  </div>
                </div>
              </>
            )}

            {active === 'local' && (
              <>
                <div className="chat-bubble-user">Find a 55–70 mile group ride near Redmond next Saturday and fit it into my plan.</div>
                <div className="chat-bubble-coach">
                  <div className="font-mono" style={{ fontSize: 11, color: '#00f19f', fontWeight: 700, marginBottom: 10 }}>
                    LOCAL RIDE ADDED · PLAN ADJUSTED
                  </div>
                  <div style={{ padding: 12, borderRadius: 12, background: '#141e2c', border: '1px solid rgba(255,255,255,0.08)', marginBottom: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 14.5 }}>Eastside Rolling 62 mi</strong>
                      <span className="font-mono" style={{ fontSize: 11, color: '#00f19f' }}>94% PLAN FIT</span>
                    </div>
                    <div style={{ fontSize: 12.5, color: '#94a3b8', marginTop: 4 }}>
                      Sat 8:00 AM · 62 mi · 3,400 ft · Moderate group pace
                    </div>
                  </div>
                  <div style={{ fontSize: 13, color: '#cbd5e1' }}>
                    Moved Friday to a 30-min flush spin so your legs start fresh. I&apos;ll send your Friday evening brief with local forecast, bottle count, and carbs/hour.
                  </div>
                </div>
              </>
            )}

            {active === 'email' && (
              <div className="chat-bubble-coach" style={{ background: '#0c131d' }}>
                <div style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: 10, marginBottom: 12 }}>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>From: Pedal Crew &lt;noreply@mail.heypedalcrew.com&gt;</div>
                  <div style={{ fontSize: 14.5, fontWeight: 700, marginTop: 2 }}>Your Sunday Ride Digest · 6h 25m logged</div>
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
                      <span className="font-mono" style={{ fontSize: 10, color: '#94a3b8' }}>{b.d}</span>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: 13, color: '#cbd5e1', marginBottom: 10 }}>
                  Strong build week. Saturday&apos;s 62-miler kept your heart rate steady in Z2 through mile 50.
                </div>
                <div
                  className="font-mono"
                  style={{
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(0, 241, 159, 0.08)',
                    border: '1px dashed rgba(0, 241, 159, 0.3)',
                    fontSize: 11.5,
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
