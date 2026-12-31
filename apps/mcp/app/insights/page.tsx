import { BRAND } from '@pedalcrew/coach-core';

export default function InsightsPage() {
  return (
    <div>
      <p style={{ color: '#22c55e', fontWeight: 700, fontSize: 12, textTransform: 'uppercase' }}>{BRAND.name} · Insights</p>
      <h1>Training &amp; Goal Insights</h1>
      <p style={{ color: '#94a3b8' }}>
        Sign in with your {BRAND.name} / 30/15 Coach account to inspect interactive weekly duration, distance, heart-rate load, and power trends linked from your Sunday Insight Email.
      </p>
      <p style={{ color: '#cbd5e1', fontSize: 14 }}>
        Tip: You can also ask any analytic question directly in Claude, ChatGPT, or Grok Bot — like &ldquo;What&apos;s my average weekly ride length over the last 5 weeks?&rdquo; or &ldquo;How many days did I hit 250 W for 20 minutes?&rdquo;
      </p>
    </div>
  );
}
