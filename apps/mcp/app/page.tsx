import Image from 'next/image';
import { BRAND } from '@pedalcrew/coach-core';
import { ConnectSection } from './_components/ConnectSection';
import { HeroBackground } from './_components/HeroBackground';
import { JourneyIllustration } from './_components/JourneyIllustration';
import { MobileSectionNav } from './_components/MobileSectionNav';
import { Reveal } from './_components/Reveal';
import { StoryboardShowcase } from './_components/StoryboardShowcase';

function BrandMark() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/logo.png" width={34} height={34} alt="" aria-hidden="true" style={{ display: 'block' }} />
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
        <MobileSectionNav />
      </header>

      <main>
        {/* 1. Full-Bleed Cinematic Hero */}
        <section className="hero">
          <HeroBackground />
          <div className="hero-scrim" aria-hidden="true" />

          <div className="container hero-content">
            <span className="eyebrow-pill">
              <span className="eyebrow-dot" aria-hidden="true" />
              FREE CYCLING COACH · IN YOUR CHAT APP
            </span>

            <h1 className="hero-title">Your cycling coach inside chat.</h1>

            <p className="hero-sub">
              Train for your first 50-mile ride, your first century, or your next race. Pedal Crew plans your week, checks in every morning, and adapts when life gets in the way — right inside the chat app you already use.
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
                <span className="telemetry-label">First connect to Week 1 plan</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-value">Adapts daily</span>
                <span className="telemetry-label">Missed rides &amp; travel auto-adjust</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-value">Free for good</span>
                <span className="telemetry-label">No subscriptions or paywalls</span>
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
                  Most training plans break the first time work runs late or legs feel flat. Pedal Crew adapts around real life every day so you keep moving toward your event, FTP, or distance goal.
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
                    Combine your A-event (like a 50-mile ride, century, or local crit) with supporting goals — FTP, weight, or weekend consistency — in one unified plan.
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
                    Just say &ldquo;42 miles, legs felt heavy&rdquo; or sync automatically. Missed rides and travel reshuffle your week calmly without losing momentum.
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
                  Whether you ride an entry-level road bike by feel or race Cat 3, Pedal Crew meets you at your exact setup.
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={100}>
              <div className="photo-bento" role="region" aria-label="Pedal Crew highlights">
                <article className="photo-card">
                  <Image
                    src="/images/speed-motion.jpg"
                    alt="Road cyclist leaning into speed on an open mountain road"
                    fill
                    sizes="(max-width: 768px) 84vw, 33vw"
                    style={{ objectFit: 'cover', objectPosition: 'center' }}
                  />
                  <div className="photo-card-scrim" aria-hidden="true" />
                  <div className="photo-card-body">
                    <span className="photo-card-tag">PLAIN-ENGLISH ANSWERS</span>
                    <h3 className="photo-card-title">Ask anything about your riding</h3>
                    <p className="photo-card-copy">
                      Ask &ldquo;Am I on track for my century?&rdquo; or &ldquo;What&apos;s my weekly ride length?&rdquo; and get a clear answer from your own rides, with charts right in chat.
                    </p>
                  </div>
                </article>

                <article className="photo-card">
                  <Image
                    src="/images/sunrise-riders.jpg"
                    alt="Road cyclists silhouetted in golden sunrise light"
                    fill
                    sizes="(max-width: 768px) 84vw, 33vw"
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
                    sizes="(max-width: 768px) 84vw, 33vw"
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
              <p className="swipe-hint font-mono" aria-hidden="true">
                SWIPE FOR MORE →
              </p>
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
                  Tap a scene to see onboarding, morning briefs, live trend charts, local rides, and the Sunday insight email.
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
                  <p>Connects via standard OAuth and read-only sync. Never stored third-party logins.</p>
                </div>
                <div className="trust-pill">
                  <h3>Your data stays yours</h3>
                  <p>Export everything as a ZIP or permanently delete your account anytime from chat.</p>
                </div>
                <div className="trust-pill">
                  <h3>Zero guilt or streak traps</h3>
                  <p>Sick week or travel? Pedal Crew rebuilds your week calmly without resetting you to zero.</p>
                </div>
                <div className="trust-pill">
                  <h3>Educational, never medical</h3>
                  <p>Grounded in sports-science and fueling principles — never extreme diet advice.</p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 6. Your ride accounts stay with your assistant */}
        <section id="your-accounts" className="section section-alt">
          <div className="container">
            <Reveal>
              <div className="accounts-layout">
                <div className="section-header" style={{ marginBottom: 0 }}>
                  <span className="eyebrow">YOUR RIDE ACCOUNTS</span>
                  <h2 className="section-title">Your Strava and Garmin logins stay with your assistant.</h2>
                  <p className="section-lead">
                    Pedal Crew never asks for your Strava, Garmin, or other ride-account passwords. Your own chat assistant handles those logins on its side — Pedal Crew only sees the ride details you choose to share, and you sign in with Google or Apple.
                  </p>
                </div>

                <div className="accounts-flow-card" aria-label="How ride account privacy works">
                  <div className="accounts-node">
                    <span className="font-mono accounts-node-tag">YOUR SERVICES</span>
                    <strong>Strava · Garmin · Intervals.icu</strong>
                  </div>
                  <div className="accounts-arrow" aria-hidden="true">↓</div>
                  <div className="accounts-node accounts-node-mid">
                    <span className="font-mono accounts-node-tag">YOUR HOSTED CHAT APP</span>
                    <strong>Keeps your credentials private</strong>
                  </div>
                  <div className="accounts-arrow" aria-hidden="true">↓</div>
                  <div className="accounts-node accounts-node-pc">
                    <span className="font-mono accounts-node-tag">PEDAL CREW</span>
                    <strong>Zero passwords · Rides only</strong>
                  </div>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 7. Super Easy 3-Step Connect Section */}
        <section id="connect" className="section">
          <div className="container">
            <Reveal>
              <div className="section-header">
                <span className="eyebrow">CONNECT IN 60 SECONDS</span>
                <h2 className="section-title">Three steps to your first week.</h2>
                <p className="section-lead">
                  Copy the server URL, sign in with Google or Apple, and say &ldquo;Set me up as a rider&rdquo; in Claude, ChatGPT, Grok, Le Chat, or Perplexity.
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={80}>
              <ConnectSection />
            </Reveal>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <p className="footer-feedback">
            Feedback:{' '}
            <a href="mailto:hello@heypedalcrew.com" className="footer-link">
              hello@heypedalcrew.com
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
