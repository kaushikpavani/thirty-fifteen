import Image from 'next/image';
import { BRAND } from '@pedalcrew/coach-core';
import { ConnectSection } from './_components/ConnectSection';
import { HeroBackground } from './_components/HeroBackground';
import { JourneyIllustration } from './_components/JourneyIllustration';
import { Reveal } from './_components/Reveal';
import { StoryboardShowcase } from './_components/StoryboardShowcase';

function BrandMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#0d1520" stroke="rgba(0,241,159,0.45)" strokeWidth="2.5" />
      <circle cx="32" cy="32" r="19" stroke="#00F19F" strokeWidth="4" />
      <circle cx="32" cy="32" r="4.5" fill="#00F19F" />
      <path
        d="M32 13V27.5M32 36.5V51M13 32H27.5M36.5 32H51M18.6 18.6L28.8 28.8M35.2 35.2L45.4 45.4M45.4 18.6L35.2 28.8M28.8 35.2L18.6 45.4"
        stroke="#00F19F"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.72"
      />
    </svg>
  );
}

export default function HomePage() {
  return (
    <div>
      {/* Sticky Glass Navigation — no Insights, Settings, or Health links */}
      <header className="site-nav">
        <div className="site-nav-inner">
          <a href="#" className="brand-lockup">
            <BrandMark />
            <span>{BRAND.name}</span>
          </a>

          <nav className="nav-links" aria-label="Primary">
            <a href="#journey">The Journey</a>
            <a href="#built-for-riders">Why Pedal Crew</a>
            <a href="#snapshots">Inside Chat</a>
            <a href="#connect">Connect</a>
          </nav>

          <a href="#connect" className="btn-primary btn-primary-sm">
            Connect Free
          </a>
        </div>
      </header>

      <main>
        {/* 1. Full-Bleed Cinematic Hero */}
        <section className="hero">
          <HeroBackground />
          <div className="hero-scrim" aria-hidden="true" />

          <div className="container hero-content">
            <span className="eyebrow-pill">
              <span className="eyebrow-dot" aria-hidden="true" />
              FREE CYCLING COACH · CLAUDE · CHATGPT · GROK BOT
            </span>

            <h1 className="hero-title">Your cycling coach inside chat.</h1>

            <p className="hero-sub">
              Daily briefs, adaptive weekly plans, local rides, and plain-English answers — built for every rider from first century to crit season, with or without a power meter.
            </p>

            <div className="hero-actions">
              <a href="#connect" className="btn-primary">
                Connect in 60 seconds
                <span aria-hidden="true">→</span>
              </a>
              <a href="#snapshots" className="btn-ghost">
                See inside chat
              </a>
            </div>

            <div className="telemetry-strip" aria-label="Core capabilities">
              <div className="telemetry-item">
                <span className="telemetry-value">Under 3 min</span>
                <span className="telemetry-label">From first connect to Week 1 plan</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-value">No power meter?</span>
                <span className="telemetry-label">Works with RPE, HR, or full watts</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-value">15 tools · 11 cards</span>
                <span className="telemetry-label">Visual charts rendered right in chat</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-value">Free for good</span>
                <span className="telemetry-label">Zero subscriptions, zero dark patterns</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Day 1 -> Daily Coaching -> Goal Day Journey */}
        <section id="journey" className="section">
          <div className="container">
            <Reveal>
              <div className="section-header">
                <span className="eyebrow">DAY 1 TO GOAL DAY</span>
                <h2 className="section-title">Start today. Get coached every morning. Arrive ready on time.</h2>
                <p className="section-lead">
                  Most training plans break the first time work runs late or legs feel flat. Pedal Crew adapts around real life every single day so you keep moving toward your event, FTP, or distance goal.
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={80}>
              <div className="journey-card">
                <JourneyIllustration />
              </div>
            </Reveal>

            <Reveal delayMs={140}>
              <div className="journey-grid">
                <article className="milestone-card">
                  <span className="milestone-num">01 · DAY 1</span>
                  <h3 className="milestone-title">Set your real goals</h3>
                  <p className="milestone-desc">
                    Combine your A-event (like a 206-mile charity ride or local crit) with supporting goals — FTP, weight, or weekend consistency — in one unified plan.
                  </p>
                </article>
                <article className="milestone-card">
                  <span className="milestone-num">02 · EVERY MORNING</span>
                  <h3 className="milestone-title">Brief, workout &amp; fuel</h3>
                  <p className="milestone-desc">
                    Get a crisp morning check-in: today&apos;s session, carbs and protein scaled to the ride&apos;s load, and sleep or recovery cues — never diet-shaming.
                  </p>
                </article>
                <article className="milestone-card">
                  <span className="milestone-num">03 · EVERY RIDE</span>
                  <h3 className="milestone-title">Log in plain English</h3>
                  <p className="milestone-desc">
                    Say &ldquo;did 42 miles on the trail, legs felt heavy&rdquo; or sync automatically via Intervals.icu and the 30/15 Coach app. Missed a day? Calm adjustment, zero guilt.
                  </p>
                </article>
                <article className="milestone-card">
                  <span className="milestone-num">04 · GOAL DAY</span>
                  <h3 className="milestone-title">Tapered &amp; dialed in</h3>
                  <p className="milestone-desc">
                    Fresh legs through race week plus a personal day-before brief with local forecast, bottle plan, and pacing so you roll to the start line calm and ready.
                  </p>
                </article>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 3. Whoop-Style Full-Bleed Visual Editorial Cards */}
        <section id="built-for-riders" className="section section-alt">
          <div className="container">
            <Reveal>
              <div className="section-header">
                <span className="eyebrow">BUILT FOR EVERY RIDER</span>
                <h2 className="section-title">No rigid dogma. No $200/year paywall. Just better riding.</h2>
                <p className="section-lead">
                  Whether you ride an entry-level road bike by feel or race Cat 3 with dual-sided power, Pedal Crew meets you at your exact setup.
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={100}>
              <div className="photo-bento">
                <article className="photo-card">
                  <Image
                    src="/images/speed-motion.jpg"
                    alt="Road cyclist leaning into speed on an open mountain road"
                    fill
                    sizes="(max-width: 960px) 100vw, 33vw"
                    style={{ objectFit: 'cover', objectPosition: 'center' }}
                  />
                  <div className="photo-card-scrim" aria-hidden="true" />
                  <div className="photo-card-body">
                    <span className="photo-card-tag">ANY GEAR · ANY SENSOR</span>
                    <h3 className="photo-card-title">Works with or without a power meter</h3>
                    <p className="photo-card-copy">
                      Ask &ldquo;How many days did I hit 250 W?&rdquo; or &ldquo;What&apos;s my weekly ride length?&rdquo; Full watt analytics when you have them, honest HR and effort coaching when you don&apos;t.
                    </p>
                  </div>
                </article>

                <article className="photo-card">
                  <Image
                    src="/images/sunrise-riders.jpg"
                    alt="Road cyclists silhouetted in golden sunrise light"
                    fill
                    sizes="(max-width: 960px) 100vw, 33vw"
                    style={{ objectFit: 'cover', objectPosition: 'center 25%' }}
                  />
                  <div className="photo-card-scrim" aria-hidden="true" />
                  <div className="photo-card-body">
                    <span className="photo-card-tag">DAILY LOOP + EMAIL REPLY</span>
                    <h3 className="photo-card-title">Daily nudges you can reply to by email</h3>
                    <p className="photo-card-copy">
                      Morning briefs, day-before event notes, and Sunday chart digests arrive automatically. Reply &ldquo;42 miles today, 172 lb&rdquo; from your inbox to log in seconds.
                    </p>
                  </div>
                </article>

                <article className="photo-card">
                  <Image
                    src="/images/alpine-group.jpg"
                    alt="Group of cyclists riding together up a forested alpine road"
                    fill
                    sizes="(max-width: 960px) 100vw, 33vw"
                    style={{ objectFit: 'cover', objectPosition: 'center 65%' }}
                  />
                  <div className="photo-card-scrim" aria-hidden="true" />
                  <div className="photo-card-body">
                    <span className="photo-card-tag">YOUR TRAINING STYLE</span>
                    <h3 className="photo-card-title">Polarized, sweet spot, 30/15, or local group rides</h3>
                    <p className="photo-card-copy">
                      Choose your philosophy — or ask Pedal Crew to recommend one. Add club rides near your city and watch the surrounding week adjust automatically.
                    </p>
                  </div>
                </article>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 4. Interactive Storyboard Snapshots */}
        <section id="snapshots" className="section">
          <div className="container">
            <Reveal>
              <div className="section-header">
                <span className="eyebrow">INSIDE THE CHAT EXPERIENCE</span>
                <h2 className="section-title">Real coaching cards, charts, and emails — right where you already talk.</h2>
                <p className="section-lead">
                  Explore five scenes from the Pedal Crew experience: onboarding, morning briefs, live trend charts, local rides, and the Sunday insight email.
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={80}>
              <StoryboardShowcase />
            </Reveal>
          </div>
        </section>

        {/* 5. Full-Bleed Goal Day / Trust Banner */}
        <section className="banner-section">
          <div className="hero-bg" aria-hidden="true">
            <Image
              src="/images/goal-custom.webp"
              alt=""
              fill
              sizes="100vw"
              style={{ objectFit: 'cover', objectPosition: 'center 42%' }}
            />
          </div>
          <div className="banner-scrim" aria-hidden="true" />

          <div className="container" style={{ position: 'relative', zIndex: 2 }}>
            <Reveal>
              <span className="eyebrow">PRINCIPLES &amp; PRIVACY</span>
              <h2 className="section-title" style={{ maxWidth: '18ch' }}>
                Free for good. Private by default.
              </h2>
              <p className="section-lead" style={{ maxWidth: '58ch', color: '#dbe4ef' }}>
                Built to help riders actually get better — not to trap you in subscriptions, sell your training logs, or ask for your Garmin or Strava password.
              </p>

              <div className="trust-grid">
                <div className="trust-pill">
                  <h3>Never asks for passwords</h3>
                  <p>Connects via standard OAuth and read-only sync. Outside event links use clean handoffs — never stored logins.</p>
                </div>
                <div className="trust-pill">
                  <h3>Your data stays yours</h3>
                  <p>Download a complete ZIP export (JSON + CSV) or permanently delete your account anytime right from chat.</p>
                </div>
                <div className="trust-pill">
                  <h3>Zero guilt or streak traps</h3>
                  <p>Sick week or travel? Pedal Crew counts progress honestly and rebuilds your week calmly without resetting you to zero.</p>
                </div>
                <div className="trust-pill">
                  <h3>Educational, never medical</h3>
                  <p>Grounded in sports-science and fueling principles — never medical diagnoses or extreme diet advice.</p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 6. Super Easy 3-Step Connect Section */}
        <section id="connect" className="section">
          <div className="container">
            <Reveal>
              <div className="section-header">
                <span className="eyebrow">CONNECT IN 60 SECONDS</span>
                <h2 className="section-title">Three steps to your first week.</h2>
                <p className="section-lead">
                  Copy the server URL, sign in with Google, and say &ldquo;Set me up as a rider&rdquo; in Claude, ChatGPT, or Grok Bot.
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={80}>
              <ConnectSection />
            </Reveal>
          </div>
        </section>
      </main>

      {/* Minimal Footer — support & privacy emails only */}
      <footer className="site-footer">
        <div className="container footer-inner">
          <div>
            <div className="brand-lockup" style={{ fontSize: 16, marginBottom: 6 }}>
              <BrandMark />
              <span>{BRAND.name}</span>
            </div>
            <p style={{ margin: 0, maxWidth: '46ch' }}>
              Your cycling coach inside chat. Free for good, built for every rider.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left' }}>
            <div>
              Support:{' '}
              <a href={`mailto:${BRAND.supportEmail}`} style={{ color: '#e2e8f0' }}>
                {BRAND.supportEmail}
              </a>
            </div>
            <div>
              Privacy:{' '}
              <a href={`mailto:${BRAND.privacyEmail}`} style={{ color: '#e2e8f0' }}>
                {BRAND.privacyEmail}
              </a>
            </div>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>
              Editorial photos via Pexels (ubeyonroad &amp; Pexels contributors, Pexels License); custom cycling artwork created for Pedal Crew.
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
