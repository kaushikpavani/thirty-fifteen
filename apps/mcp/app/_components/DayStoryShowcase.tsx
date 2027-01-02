'use client';

import { useEffect, useRef, useState } from 'react';

export interface StoryStep {
  id: string;
  shortTime: string;
  statusBarTime: string;
  fullTime: string;
  eyebrow: string;
  headline: string;
  body: string;
  chrome: 'lockscreen' | 'chat' | 'mail';
  videoSrc?: string;
  posterSrc?: string;
  backdropClass: string;
}

const STEPS: StoryStep[] = [
  {
    id: 'dawn-brief',
    shortTime: '6:45 AM',
    statusBarTime: '6:45',
    fullTime: 'Saturday · 6:45 AM',
    eyebrow: 'MORNING CHECK-IN',
    headline: 'Wake up knowing what today holds.',
    body: 'Before you pour coffee, Pedal Crew reads how you recovered overnight and lays out today’s workout, fueling, and sleep target in one clean card.',
    chrome: 'lockscreen',
    videoSrc: '/video/day-story/step1-dawn.mp4',
    posterSrc: '/images/day-story/step1-dawn-poster.jpg',
    backdropClass: 'ds-backdrop-dawn',
  },
  {
    id: 'weekend-picks',
    shortTime: 'Wed 12:30 PM',
    statusBarTime: '12:30',
    fullTime: 'Wednesday · 12:30 PM',
    eyebrow: 'WEEKEND PREVIEW',
    headline: 'Weekend rides, picked for your plan.',
    body: 'Midweek, you get three weekend plans matched to your workout — an organized ride, a club rollout, or a solo loop. Tap one and your chat app handles sign-up.',
    chrome: 'chat',
    videoSrc: '/video/day-story/step2-weekend-group.mp4',
    posterSrc: '/images/day-story/step2-weekend-group-poster.jpg',
    backdropClass: 'ds-backdrop-weekend',
  },
  {
    id: 'night-before',
    shortTime: 'Fri 6:00 PM',
    statusBarTime: '6:00',
    fullTime: 'Friday · 6:00 PM',
    eyebrow: 'PRE-RIDE BRIEFING',
    headline: 'A real briefing the night before.',
    body: 'Distance, climbs, start-to-finish weather, which pace group fits you, and what to eat tonight — sent by email and in chat, with the route pushed to your Garmin.',
    chrome: 'mail',
    videoSrc: '/video/day-story/step3-dusk-computer.mp4',
    posterSrc: '/images/day-story/step3-dusk-computer-poster.jpg',
    backdropClass: 'ds-backdrop-dusk',
  },
  {
    id: 'after-ride',
    shortTime: 'Sat 1:10 PM',
    statusBarTime: '1:10',
    fullTime: 'Saturday · 1:10 PM',
    eyebrow: 'AUTO-SYNCED RIDE',
    headline: 'Ride. It shows up on its own.',
    body: 'No manual logging or spreadsheets. The moment your ride lands on Strava, Pedal Crew pulls it in and tells you in one plain line how you executed.',
    chrome: 'chat',
    videoSrc: '/video/day-story/step4-lakeside-finish.mp4',
    posterSrc: '/images/day-story/step4-lakeside-finish-poster.jpg',
    backdropClass: 'ds-backdrop-lakeside',
  },
  {
    id: 'plan-bends',
    shortTime: 'Mon 7:05 AM',
    statusBarTime: '7:05',
    fullTime: 'Monday · 7:05 AM',
    eyebrow: 'ADAPTS TO REAL LIFE',
    headline: 'Rough night? The plan bends.',
    body: 'Tell your coach you slept badly or feel off. It swaps hard intervals for an easy spin, cancels your midweek group sign-up, and explains why.',
    chrome: 'chat',
    videoSrc: '/video/day-story/step5-rainy-window.mp4',
    posterSrc: '/images/day-story/step5-rainy-window-poster.jpg',
    backdropClass: 'ds-backdrop-rain',
  },
  {
    id: 'weekly-review',
    shortTime: 'Sun 6:00 PM',
    statusBarTime: '6:00',
    fullTime: 'Sunday · 6:00 PM',
    eyebrow: 'WEEK IN REVIEW',
    headline: 'Every week, a little better.',
    body: 'Sunday evening, see the hours you banked, how close you are to your goal, and the single focus for next week — clear, calm, and ready to build on.',
    chrome: 'chat',
    backdropClass: 'ds-backdrop-sunday',
  },
];

function StatusIcons() {
  return (
    <div className="ios-status-right" aria-hidden="true">
      {/* Crisp 4-bar cellular signal */}
      <svg width="16" height="11" viewBox="0 0 16 11" fill="none" className="ios-signal-svg">
        <rect x="0.5" y="7.5" width="2.5" height="3" rx="0.7" fill="currentColor" />
        <rect x="4.5" y="5.5" width="2.5" height="5" rx="0.7" fill="currentColor" />
        <rect x="8.5" y="3" width="2.5" height="7.5" rx="0.7" fill="currentColor" />
        <rect x="12.5" y="0.5" width="2.5" height="10" rx="0.7" fill="currentColor" />
      </svg>
      <span className="ios-5g">5G</span>
      {/* Crisp iOS battery icon */}
      <svg width="24" height="12" viewBox="0 0 24 12" fill="none" className="ios-battery-svg">
        <rect x="0.75" y="1" width="19.5" height="10" rx="2.8" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
        <rect x="2.4" y="2.6" width="15.2" height="6.8" rx="1.4" fill="currentColor" />
        <path d="M21.8 4.2V7.8C22.6 7.5 23 6.8 23 6C23 5.2 22.6 4.5 21.8 4.2Z" fill="currentColor" fillOpacity="0.48" />
      </svg>
    </div>
  );
}

function AppIconBadge({ size = 28 }: { size?: number }) {
  return (
    <span className="ios-app-badge" style={{ width: size, height: size }} aria-hidden="true">
      <img src="/logo.png" width={Math.round(size * 0.72)} height={Math.round(size * 0.72)} alt="" />
    </span>
  );
}

function CardHeader({ badge }: { badge: string }) {
  return (
    <div className="pc-card-head">
      <div className="pc-card-brand">
        <img src="/logo.png" width={17} height={17} alt="" aria-hidden="true" />
        <span>Pedal Crew</span>
      </div>
      <span className="pc-card-pill">{badge}</span>
    </div>
  );
}

function StepScene({ index, animate }: { index: number; animate: boolean }) {
  const anim = animate ? 'pc-anim' : 'pc-static';

  if (index === 0) {
    return (
      <div className={`pc-scene pc-scene-lock ${anim}`} key="scene-0">
        {/* Genuine iOS Lock Screen clock */}
        <div className="ios-lock-clock pc-stagger-1" aria-hidden="true">
          <span className="ios-lock-date">Saturday, May 16</span>
          <strong className="ios-lock-time">6:45</strong>
        </div>

        {/* Frosted-glass iOS notification banner */}
        <div className="ios-notif pc-stagger-2">
          <AppIconBadge size={30} />
          <div className="ios-notif-body">
            <div className="ios-notif-row">
              <strong className="ios-notif-title">Pedal Crew</strong>
              <span className="ios-notif-time">now</span>
            </div>
            <p className="ios-notif-text">
              Recovered well: HRV balanced, resting HR 52. Intervals are on.
            </p>
          </div>
        </div>

        {/* Morning brief card revealed underneath */}
        <div className="pc-card pc-card-glass pc-stagger-3">
          <CardHeader badge="Morning brief" />
          <div className="pc-hero-box pc-hero-box-accent">
            <span className="pc-kicker">TODAY’S SESSION</span>
            <strong className="pc-session-title">30/15 Intervals</strong>
            <div className="pc-chip-row">
              <span className="pc-chip pc-chip-green">60 min</span>
              <span className="pc-chip">Hard</span>
              <span className="pc-chip pc-chip-gold">Fuel: High</span>
            </div>
            <p className="pc-session-desc">
              3 sets of 13×(30s hard / 15s easy) with 5 min easy spin between sets.
            </p>
          </div>
          <div className="pc-sub-box">
            <span className="pc-kicker-muted">FUEL &amp; SLEEP CUE</span>
            <p className="pc-sub-line">60–75 g carbs/hr on the bike + carb-forward breakfast.</p>
            <p className="pc-sub-muted">Aim for 7.5–8 h tonight to lock in the gains.</p>
          </div>
        </div>
      </div>
    );
  }

  if (index === 1) {
    return (
      <div className={`pc-scene ${anim}`} key="scene-1">
        <span className="chat-timestamp">Wed 12:30 PM</span>
        <p className="chat-agent-msg pc-stagger-1">
          Found three road options that fit Saturday’s block:
        </p>
        <div className="pc-card pc-stagger-2">
          <CardHeader badge="Road · 3 plans" />
          <span className="pc-kicker">WEEKEND PREVIEW</span>
          <strong className="pc-session-title">3 plans matched to your week</strong>

          <div className="pc-option pc-option-picked pc-stagger-2">
            <div className="pc-option-top">
              <strong>Valley Steady Loop</strong>
              <span className="pc-tag pc-tag-gold">ORGANIZED</span>
            </div>
            <p className="pc-option-meta">Sat 8:30 AM · 42 mi · +2,100 ft · Regional Club</p>
            <div className="pc-action-bar pc-action-tactile">
              <span className="pc-action-before">Pick this plan</span>
              <span className="pc-action-after">You’re signed up · Added to Saturday ✓</span>
            </div>
          </div>

          <div className="pc-option pc-stagger-3">
            <div className="pc-option-top">
              <strong>Saturday Group Rollout</strong>
              <span className="pc-tag pc-tag-blue">CLUB</span>
            </div>
            <p className="pc-option-meta">Sat 8:00 AM · 45 mi · +1,850 ft · Local Crew</p>
          </div>

          <div className="pc-option pc-stagger-3">
            <div className="pc-option-top">
              <strong>Lake &amp; Hills Solo Loop</strong>
              <span className="pc-tag">SOLO</span>
            </div>
            <p className="pc-option-meta">Sat · 40 mi · +2,200 ft · Steady Zone 2</p>
          </div>
        </div>
      </div>
    );
  }

  if (index === 2) {
    return (
      <div className={`pc-scene gmail-scene ${anim}`} key="scene-2">
        {/* Authentic Mobile Gmail Subject + Inbox Badge + Star */}
        <div className="gmail-subject-row pc-stagger-1">
          <div className="gmail-subject-wrap">
            <strong className="gmail-subject">Tomorrow’s ride brief: Valley Steady Loop</strong>
            <span className="gmail-inbox-badge">Inbox</span>
          </div>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" className="gmail-star-icon" aria-hidden="true">
            <path d="M10 2.5L12.3 7.1L17.4 7.8L13.7 11.4L14.6 16.5L10 14.1L5.4 16.5L6.3 11.4L2.6 7.8L7.7 7.1L10 2.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
        </div>

        {/* Authentic Gmail Sender Row */}
        <div className="gmail-sender-row pc-stagger-1">
          <span className="gmail-avatar" aria-hidden="true">
            <img src="/logo.png" width={20} height={20} alt="" />
          </span>
          <div className="gmail-sender-meta">
            <div className="gmail-sender-line">
              <strong>Pedal Crew Coach</strong>
              <span>6:00 PM</span>
            </div>
            <span className="gmail-to-line">to me ⌄</span>
          </div>
          <div className="gmail-sender-actions" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 18 18" fill="none">
              <path d="M7.5 5.2L3.2 9L7.5 12.8M3.8 9H11.5C13.3 9 14.8 10.3 14.8 12.2V13.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <svg width="14" height="14" viewBox="0 0 18 18" fill="none">
              <circle cx="9" cy="4" r="1.2" fill="currentColor" />
              <circle cx="9" cy="9" r="1.2" fill="currentColor" />
              <circle cx="9" cy="14" r="1.2" fill="currentColor" />
            </svg>
          </div>
        </div>

        {/* Clean Light-Mode HTML Email Body */}
        <div className="gmail-email-card pc-stagger-2">
          <div className="gmail-email-top">
            <span className="gmail-kicker">ROLLOUT 8:30 AM</span>
            <span className="gmail-dist">42.0 mi · +2,100 ft</span>
          </div>

          <div className="gmail-map-box" aria-hidden="true">
            <svg viewBox="0 0 260 66" fill="none" className="gmail-map-svg">
              <path d="M0 18H260M0 44H260M64 0V66M144 0V66M212 0V66" stroke="rgba(15,23,42,0.06)" strokeWidth="1" />
              <path
                d="M34 50 C56 22, 96 12, 138 16 C178 20, 218 14, 226 33 C234 50, 186 56, 136 52 C94 48, 62 58, 34 50 Z"
                stroke="#059669"
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="rgba(5,150,105,0.09)"
              />
              <circle cx="34" cy="50" r="4.5" fill="#059669" />
              <circle cx="226" cy="33" r="3.8" fill="#d97706" />
            </svg>
            <span className="gmail-map-caption">Park → Valley Rd → River Climb → Park</span>
          </div>

          <div className="gmail-weather-grid">
            <div className="gmail-weather-cell">
              <span className="gmail-weather-lbl">START</span>
              <strong>41°F</strong>
              <span>3 mph · 2%</span>
            </div>
            <div className="gmail-weather-cell">
              <span className="gmail-weather-lbl">MID</span>
              <strong>44°F</strong>
              <span>6 mph · 1%</span>
            </div>
            <div className="gmail-weather-cell">
              <span className="gmail-weather-lbl">FINISH</span>
              <strong>45°F</strong>
              <span>7 mph · 1%</span>
            </div>
          </div>

          <div className="gmail-prep-box">
            <div className="gmail-chip-row">
              <span className="gmail-chip gmail-chip-amber">Steady 12–14 mph</span>
              <span className="gmail-chip gmail-chip-emerald">Hold Zone 2</span>
            </div>
            <p className="gmail-prep-text">
              Tonight: carb-forward dinner, stage 2 bottles, and quick tire check.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (index === 3) {
    return (
      <div className={`pc-scene ${anim}`} key="scene-3">
        <span className="chat-timestamp">Sat 1:10 PM</span>
        <p className="chat-agent-msg pc-stagger-1">
          Pulled your Lake Sammamish loop from Strava:
        </p>

        <div className="pc-card pc-stagger-2">
          <CardHeader badge="Ride logged" />
          <span className="pc-kicker">SATURDAY ENDURANCE</span>
          <strong className="pc-session-title">Lakeside Endurance Loop</strong>

          <div className="pc-metrics-grid">
            <div className="pc-metric-tile">
              <span className="pc-metric-lbl">DISTANCE</span>
              <strong>33.0 mi</strong>
            </div>
            <div className="pc-metric-tile">
              <span className="pc-metric-lbl">DURATION</span>
              <strong>2h 39m</strong>
            </div>
            <div className="pc-metric-tile">
              <span className="pc-metric-lbl">AVG POWER</span>
              <strong>162 W</strong>
            </div>
            <div className="pc-metric-tile">
              <span className="pc-metric-lbl">AVG HR</span>
              <strong>139 bpm</strong>
            </div>
          </div>

          <div className="pc-hero-box pc-hero-box-accent pc-stagger-3">
            <span className="pc-kicker">POST-RIDE NOTE</span>
            <p className="pc-note-lead">On target, stayed in Zone 2.</p>
            <p className="pc-session-desc">
              Steady aerobic deposit with zero late fade. Refuel within 45 min and take Sunday easy.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (index === 4) {
    return (
      <div className={`pc-scene ${anim}`} key="scene-4">
        <span className="chat-timestamp">Mon 7:05 AM</span>
        <div className="ios-user-bubble pc-stagger-1">
          Slept badly and feel off today.
        </div>
        <p className="chat-agent-msg pc-stagger-2">
          Got it — dialed Monday back and cancelled Wednesday’s signup:
        </p>

        {/* Coach reply + adjusted plan card */}
        <div className="pc-card pc-stagger-2">
          <CardHeader badge="Plan updated" />
          <span className="pc-kicker pc-kicker-gold">ADJUSTED FOR RECOVERY</span>
          <strong className="pc-session-title">Lighter week, goal untouched</strong>

          <div className="pc-change-list">
            <div className="pc-change-row">
              <span className="pc-change-day">MON</span>
              <div>
                <p className="pc-change-old">30/15 Intervals · 60 min</p>
                <p className="pc-change-new">Easy Recovery Spin · 35 min</p>
              </div>
            </div>
            <div className="pc-change-row">
              <span className="pc-change-day">WED</span>
              <div>
                <p className="pc-change-new">Group ride sign-up cancelled ✓</p>
                <p className="pc-sub-muted">Replaced with optional 45 min steady spin</p>
              </div>
            </div>
          </div>

          <div className="pc-sub-box pc-stagger-3">
            <span className="pc-kicker-muted">WHY</span>
            <p className="pc-sub-muted">
              5h sleep + resting HR up 5 bpm. Protecting Thursday’s key ride keeps your week on track.
            </p>
          </div>

          <div className="pc-dual-actions pc-stagger-3">
            <span className="pc-btn-ghost-sm">Keep original plan</span>
            <span className="pc-btn-solid-sm">Swapped ✓</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`pc-scene ${anim}`} key="scene-5">
      <span className="chat-timestamp">Sun 6:00 PM</span>
      <p className="chat-agent-msg pc-stagger-1">
        Solid week. Here’s where you stand:
      </p>
      <div className="pc-card pc-stagger-2">
        <CardHeader badge="Week 4" />
        <span className="pc-kicker">WEEKLY REVIEW</span>
        <strong className="pc-session-title">Consistent week in the bank</strong>

        <div className="pc-metrics-grid pc-metrics-3">
          <div className="pc-metric-tile">
            <span className="pc-metric-lbl">TIME</span>
            <strong>5h 40m</strong>
          </div>
          <div className="pc-metric-tile">
            <span className="pc-metric-lbl">RIDES</span>
            <strong>4 of 4</strong>
          </div>
          <div className="pc-metric-tile">
            <span className="pc-metric-lbl">DISTANCE</span>
            <strong>112 mi</strong>
          </div>
        </div>

        <div className="pc-sub-box pc-stagger-2">
          <div className="pc-goal-row">
            <span className="pc-kicker-muted">GOAL · FIRST CENTURY (100 MI)</span>
            <strong className="pc-goal-pct">68%</strong>
          </div>
          <div className="pc-progress-track">
            <div className="pc-progress-fill" style={{ width: '68%' }} />
          </div>
          <p className="pc-sub-muted">Longest ride up from 31 mi to 48 mi in four weeks.</p>
        </div>

        <div className="pc-hero-box pc-hero-box-accent pc-stagger-3">
          <span className="pc-kicker">NEXT WEEK’S FOCUS</span>
          <p className="pc-session-desc">
            Add 15 minutes to Saturday’s endurance ride and keep Tuesday’s intervals crisp.
          </p>
        </div>
      </div>
    </div>
  );
}

function AtmosphericBackdrop({
  step,
  active,
  reducedMotion,
}: {
  step: StoryStep;
  active: boolean;
  reducedMotion: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (active && !reducedMotion) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [active, reducedMotion]);

  return (
    <div
      className={`ds-backdrop-layer ${step.backdropClass} ${active ? 'ds-backdrop-active' : ''}`}
      aria-hidden="true"
    >
      {step.videoSrc && !reducedMotion ? (
        <video
          ref={videoRef}
          className="ds-backdrop-video"
          muted
          loop
          playsInline
          preload="none"
          poster={step.posterSrc}
        >
          <source src={step.videoSrc} type="video/mp4" />
        </video>
      ) : step.posterSrc ? (
        <img src={step.posterSrc} alt="" className="ds-backdrop-video" loading="lazy" />
      ) : null}
      <div className="ds-backdrop-scrim" />
    </div>
  );
}

function PhoneFrame({
  step,
  stepIndex,
  animate,
}: {
  step: StoryStep;
  stepIndex: number;
  animate: boolean;
}) {
  const isLock = step.chrome === 'lockscreen';
  const isMail = step.chrome === 'mail';

  return (
    <div className="iphone-shell" role="img" aria-label={`${step.fullTime}: ${step.headline}`}>
      {/* Realistic titanium side hardware buttons */}
      <span className="iphone-btn iphone-btn-action" aria-hidden="true" />
      <span className="iphone-btn iphone-btn-vol-up" aria-hidden="true" />
      <span className="iphone-btn iphone-btn-vol-down" aria-hidden="true" />
      <span className="iphone-btn iphone-btn-power" aria-hidden="true" />

      {/* Inner OLED display */}
      <div className={`iphone-screen ${isLock ? 'iphone-screen-lock' : ''} ${isMail ? 'iphone-screen-gmail' : ''}`}>
        {isLock && (
          <div className="ios-lock-wallpaper" aria-hidden="true">
            <img src="/images/day-story/step1-dawn-poster.jpg" alt="" />
            <div className="ios-lock-wallpaper-scrim" />
          </div>
        )}

        {/* iOS Status Bar + Dynamic Island with camera lens reflection */}
        <div className={`ios-statusbar ${isMail ? 'ios-statusbar-light' : ''}`} aria-hidden="true">
          <span className="ios-status-time">{step.statusBarTime}</span>
          <div className="ios-dynamic-island">
            <span className="ios-island-lens" />
          </div>
          <StatusIcons />
        </div>

        {/* Floating iOS Liquid Glass Garmin Connect notification sliding down over Gmail */}
        {isMail && (
          <div className={`gmail-garmin-banner ${animate ? 'gmail-garmin-anim' : ''}`} aria-hidden="true">
            <span className="ios-garmin-badge">▲</span>
            <div className="ios-notif-body">
              <div className="ios-notif-row">
                <strong className="ios-notif-title">Garmin Connect</strong>
                <span className="ios-notif-time">now</span>
              </div>
              <p className="ios-notif-text">Route sent to Edge 840 ✓</p>
            </div>
          </div>
        )}

        {/* Context-accurate App Bar: Light Gmail Toolbar vs Modern AI Agent Chat Bar */}
        {isMail ? (
          <div className="gmail-topbar" aria-hidden="true">
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none">
              <path d="M15.5 10H4.5M4.5 10L9.5 5M4.5 10L9.5 15" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <div className="gmail-topbar-right">
              {/* Archive */}
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
                <rect x="2.5" y="3.5" width="13" height="3.2" rx="0.8" stroke="currentColor" strokeWidth="1.4" />
                <path d="M4 6.7V13.5C4 14.1 4.4 14.5 5 14.5H13C13.6 14.5 14 14.1 14 13.5V6.7M7.2 10H10.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
              {/* Trash */}
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
                <path d="M3.5 5.5H14.5M7 5.5V3.5H11V5.5M5 5.5L5.7 14.5H12.3L13 5.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {/* Mark unread envelope */}
              <svg width="16" height="16" viewBox="0 0 18 18" fill="none">
                <rect x="2.5" y="4.5" width="13" height="9" rx="1.4" stroke="currentColor" strokeWidth="1.4" />
                <path d="M3.2 5.4L9 9.8L14.8 5.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {/* Three dots */}
              <svg width="15" height="15" viewBox="0 0 18 18" fill="none">
                <circle cx="9" cy="4" r="1.25" fill="currentColor" />
                <circle cx="9" cy="9" r="1.25" fill="currentColor" />
                <circle cx="9" cy="14" r="1.25" fill="currentColor" />
              </svg>
            </div>
          </div>
        ) : !isLock ? (
          <div className="ios-chat-bar" aria-hidden="true">
            <span className="ios-chat-icon-btn">
              <svg width="15" height="15" viewBox="0 0 18 18" fill="none">
                <path d="M3 6H15M3 12H11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
              </svg>
            </span>
            <div className="ios-chat-pill">
              <span className="ios-chat-dot" />
              <span className="ios-chat-title">Pedal Crew</span>
            </div>
            <span className="ios-chat-icon-btn ios-chat-icon-right">
              <svg width="15" height="15" viewBox="0 0 18 18" fill="none">
                <path d="M10.5 3.5H4.5C3.9 3.5 3.5 3.9 3.5 4.5V13.5C3.5 14.1 3.9 14.5 4.5 14.5H13.5C14.1 14.5 14.5 14.1 14.5 13.5V7.5M13.8 3.2L14.8 4.2L9.2 9.8L7.4 10.2L7.8 8.4L13.8 3.2Z" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </div>
        ) : null}

        {/* Screen content */}
        <div className={`iphone-body ${isMail ? 'iphone-body-gmail' : ''}`}>
          <StepScene index={stepIndex} animate={animate} />
        </div>

        {/* Authentic bottom chrome per screen type */}
        {step.chrome === 'chat' && (
          <div className="ios-composer" aria-hidden="true">
            <span className="ios-composer-plus">+</span>
            <span className="ios-composer-input">Message your coach…</span>
            <span className="ios-composer-mic">
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                <rect x="5.8" y="2" width="4.4" height="7.2" rx="2.2" stroke="currentColor" strokeWidth="1.4" />
                <path d="M3.5 7.5C3.5 10 5.5 11.8 8 11.8C10.5 11.8 12.5 10 12.5 7.5M8 11.8V14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </span>
            <span className="ios-composer-send">↑</span>
          </div>
        )}

        {step.chrome === 'mail' && (
          <div className="gmail-bottom-actions" aria-hidden="true">
            <span className="gmail-pill-btn">
              <svg width="13" height="13" viewBox="0 0 18 18" fill="none">
                <path d="M7.5 5.2L3.2 9L7.5 12.8M3.8 9H11.5C13.3 9 14.8 10.3 14.8 12.2V13.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Reply
            </span>
            <span className="gmail-pill-btn">
              <svg width="13" height="13" viewBox="0 0 18 18" fill="none">
                <path d="M10.5 5.2L14.8 9L10.5 12.8M14.2 9H6.5C4.7 9 3.2 10.3 3.2 12.2V13.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Forward
            </span>
          </div>
        )}

        {step.chrome === 'lockscreen' && (
          <div className="ios-lock-bottom-actions" aria-hidden="true">
            <span className="ios-lock-circle-btn">
              <svg width="14" height="16" viewBox="0 0 14 18" fill="none">
                <path d="M4.5 2H9.5L10.5 5.5L9 7.2V15.5C9 16.1 8.6 16.5 8 16.5H6C5.4 16.5 5 16.1 5 15.5V7.2L3.5 5.5L4.5 2Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                <circle cx="7" cy="10.2" r="0.9" fill="currentColor" />
              </svg>
            </span>
            <span className="ios-lock-circle-btn">
              <svg width="16" height="14" viewBox="0 0 18 15" fill="none">
                <path d="M2.5 5C2.5 4.2 3.2 3.5 4 3.5H5.6L6.7 2H11.3L12.4 3.5H14C14.8 3.5 15.5 4.2 15.5 5V12C15.5 12.8 14.8 13.5 14 13.5H4C3.2 13.5 2.5 12.8 2.5 12V5Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
                <circle cx="9" cy="8.5" r="2.6" stroke="currentColor" strokeWidth="1.3" />
              </svg>
            </span>
          </div>
        )}

        <div className="ios-home-bar-wrap" aria-hidden="true">
          <span className={`ios-home-bar ${isMail ? 'ios-home-bar-dark' : ''}`} />
        </div>
      </div>
    </div>
  );
}

export function DayStoryShowcase() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [mobileActiveIndex, setMobileActiveIndex] = useState(0);
  const [mobileRevealed, setMobileRevealed] = useState<Record<number, boolean>>({ 0: true });
  const [reducedMotion, setReducedMotion] = useState(false);
  const stepRefs = useRef<Array<HTMLElement | null>>([]);
  const mobileStepRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const nodes = stepRefs.current.filter((n): n is HTMLElement => Boolean(n));
    if (!nodes.length) return;

    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idx = Number(entry.target.getAttribute('data-step-index'));
          if (!Number.isNaN(idx)) {
            ratios.set(idx, entry.isIntersecting ? entry.intersectionRatio : 0);
          }
        }
        let bestIdx = -1;
        let bestScore = 0;
        for (const [idx, r] of ratios.entries()) {
          if (r > bestScore) {
            bestScore = r;
            bestIdx = idx;
          }
        }
        if (bestIdx >= 0) {
          setActiveIndex(bestIdx);
        }
      },
      {
        rootMargin: '-28% 0px -36% 0px',
        threshold: [0, 0.2, 0.45, 0.7, 1],
      }
    );

    for (const n of nodes) observer.observe(n);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const nodes = mobileStepRefs.current.filter((n): n is HTMLElement => Boolean(n));
    if (!nodes.length) return;

    const ratios = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const idx = Number(entry.target.getAttribute('data-mobile-step-index'));
          if (!Number.isNaN(idx)) {
            ratios.set(idx, entry.isIntersecting ? entry.intersectionRatio : 0);
            if (entry.isIntersecting && entry.intersectionRatio >= 0.18) {
              setMobileRevealed((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
            }
          }
        }
        let bestIdx = -1;
        let bestScore = 0;
        for (const [idx, r] of ratios.entries()) {
          if (r > bestScore) {
            bestScore = r;
            bestIdx = idx;
          }
        }
        if (bestIdx >= 0) {
          setMobileActiveIndex(bestIdx);
        }
      },
      {
        rootMargin: '-12% 0px -18% 0px',
        threshold: [0, 0.18, 0.4, 0.7],
      }
    );

    for (const n of nodes) observer.observe(n);
    return () => observer.disconnect();
  }, []);

  const jumpToStep = (idx: number) => {
    const target = stepRefs.current[idx];
    if (!target) return;
    target.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
    setActiveIndex(idx);
  };

  const activeStep = STEPS[activeIndex] ?? STEPS[0];

  return (
    <section id="day-story" className="ds-section" aria-label="A week with Pedal Crew">
      <div className="container">
        <div className="ds-intro">
          <span className="eyebrow">A WEEK WITH PEDAL CREW</span>
          <h2 className="section-title">From morning check-in to Sunday review — all inside chat.</h2>
          <p className="section-lead">
            Scroll through how Pedal Crew coaches your week, picks weekend rides, syncs your Strava, and bends when life happens.
          </p>
        </div>

        {/* Desktop scroll-driven sticky layout */}
        <div className="ds-desktop-grid">
          {/* Far-left sticky timeline rail */}
          <aside className="ds-rail-col" aria-label="Timeline moments">
            <ol className="ds-rail">
              {STEPS.map((step, i) => {
                const isActive = i === activeIndex;
                return (
                  <li key={step.id} className="ds-rail-item">
                    <button
                      type="button"
                      className={`ds-rail-btn ${isActive ? 'ds-rail-btn-active' : ''}`}
                      aria-current={isActive ? 'step' : undefined}
                      onClick={() => jumpToStep(i)}
                    >
                      <span className="ds-rail-dot" aria-hidden="true" />
                      <span className="ds-rail-time">{step.shortTime}</span>
                    </button>
                    {i < STEPS.length - 1 && (
                      <span className="ds-rail-ticks" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </aside>

          {/* Center-left scrolling story blocks */}
          <div className="ds-steps-col">
            {STEPS.map((step, i) => {
              const isActive = i === activeIndex;
              return (
                <article
                  key={step.id}
                  data-step-index={i}
                  ref={(el) => {
                    stepRefs.current[i] = el;
                  }}
                  className={`ds-step ${isActive ? 'ds-step-active' : ''}`}
                >
                  <span className="ds-step-time font-mono">{step.fullTime}</span>
                  <h3 className="ds-step-headline font-display">{step.headline}</h3>
                  <p className="ds-step-body">{step.body}</p>
                </article>
              );
            })}
          </div>

          {/* Right sticky stage: atmospheric backdrop + realistic iPhone 16 Pro */}
          <div className="ds-stage-col">
            <div className="ds-stage">
              <div className="ds-stage-backdrop">
                {STEPS.map((step, i) => (
                  <AtmosphericBackdrop
                    key={step.id}
                    step={step}
                    active={i === activeIndex}
                    reducedMotion={reducedMotion}
                  />
                ))}
              </div>
              <div className="ds-stage-phone-wrap">
                <PhoneFrame
                  step={activeStep}
                  stepIndex={activeIndex}
                  animate={!reducedMotion}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Mobile & tablet stacked layout (<= 1024px): text FIRST, bigger phone BELOW */}
        <div className="ds-mobile-list">
          {STEPS.map((step, i) => {
            const isRevealed = reducedMotion || Boolean(mobileRevealed[i]);
            const isMobileActive = i === mobileActiveIndex;
            return (
              <article
                key={step.id}
                data-mobile-step-index={i}
                ref={(el) => {
                  mobileStepRefs.current[i] = el;
                }}
                className={`ds-mobile-step ${isRevealed ? 'ds-mobile-step-visible' : ''}`}
              >
                <div className="ds-mobile-copy">
                  <span className="ds-step-time font-mono">{step.fullTime}</span>
                  <h3 className="ds-step-headline font-display">{step.headline}</h3>
                  <p className="ds-step-body">{step.body}</p>
                </div>
                <div className="ds-mobile-stage">
                  <AtmosphericBackdrop
                    step={step}
                    active={isMobileActive || isRevealed}
                    reducedMotion={reducedMotion}
                  />
                  <div className="ds-mobile-phone-wrap">
                    <PhoneFrame
                      step={step}
                      stepIndex={i}
                      animate={!reducedMotion && isRevealed}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
