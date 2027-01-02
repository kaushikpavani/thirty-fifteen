import { BRAND } from '@pedalcrew/coach-core';
import { ConnectSection } from './_components/ConnectSection';
import { DayStoryShowcase } from './_components/DayStoryShowcase';
import { HeroBackground } from './_components/HeroBackground';
import { MobileSectionNav } from './_components/MobileSectionNav';
import { Reveal } from './_components/Reveal';

function BrandMark() {
  return (
    <img src="/logo.png" width={34} height={34} alt="" aria-hidden="true" style={{ display: 'block' }} />
  );
}

const DATA_SOURCES = [
  { name: 'Strava', detail: 'Automatic ride sync' },
  { name: 'Garmin Connect', detail: 'Routes & morning body check' },
  { name: 'Ride with GPS', detail: 'Club & event routes' },
  { name: 'Intervals.icu', detail: 'Power & ride history' },
  { name: 'Apple Health', detail: 'Sleep & recovery' },
] as const;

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
            <a href="#day-story">A Week With It</a>
            <a href="#works-with">Works With</a>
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
              <a href="#day-story" className="btn-ghost">
                See a week with it
              </a>
            </div>

            <div className="telemetry-strip" aria-label="Core promises">
              <div className="telemetry-item">
                <span className="telemetry-value">Under 3 min</span>
                <span className="telemetry-label">First connect to Week 1 plan</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-value">Adapts daily</span>
                <span className="telemetry-label">Rough nights &amp; travel auto-adjust</span>
              </div>
              <div className="telemetry-item">
                <span className="telemetry-value">Free for good</span>
                <span className="telemetry-label">No subscriptions or paywalls</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Scroll-Driven Day-in-the-Life Story */}
        <DayStoryShowcase />

        {/* 3. Works With What You Already Use */}
        <section id="works-with" className="section works-with-section">
          <div className="container">
            <Reveal>
              <div className="section-header">
                <span className="eyebrow">WORKS WITH WHAT YOU ALREADY USE</span>
                <h2 className="section-title">Your rides and recovery stay connected — without handing over passwords.</h2>
                <p className="section-lead">
                  Your chat app reads your rides, routes, and overnight recovery straight from the accounts you already use. Pedal Crew never stores your passwords.
                </p>
              </div>
            </Reveal>

            <Reveal delayMs={60}>
              <ul className="sources-strip" aria-label="Supported cycling and health sources">
                {DATA_SOURCES.map((source) => (
                  <li key={source.name} className="source-pill">
                    <span className="source-dot" aria-hidden="true" />
                    <div className="source-meta">
                      <strong className="source-name">{source.name}</strong>
                      <span className="source-detail">{source.detail}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </section>

        {/* 4. Super Easy 3-Step Connect Section (Hosted Chat Apps) */}
        <section id="connect" className="section">
          <div className="container">
            <Reveal>
              <div className="section-header">
                <span className="eyebrow">CONNECT IN 60 SECONDS</span>
                <h2 className="section-title">Three steps to your first week.</h2>
                <p className="section-lead">
                  Copy the server URL, sign in with Google or Apple, and say &ldquo;Set me up as a rider&rdquo; in Claude Duet, OpenAI Dots, Meta Muse, or Grok Bot.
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
