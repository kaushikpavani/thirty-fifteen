import { BRAND } from '@pedalcrew/coach-core';

export default function OAuthConsentPage() {
  return (
    <div style={{ background: '#131c26', border: '1px solid #243242', borderRadius: 12, padding: 24 }}>
      <p style={{ color: '#22c55e', fontWeight: 700, fontSize: 12, textTransform: 'uppercase' }}>{BRAND.name} OAuth 2.1</p>
      <h1 style={{ marginTop: 6 }}>Authorize your chat assistant</h1>
      <p style={{ color: '#cbd5e1' }}>
        Your chat app is requesting access to your {BRAND.name} cycling profile, rides, goals, events, and plans.
        Every tool runs through Postgres Row Level Security scoped strictly to your account.
      </p>
      <p style={{ color: '#94a3b8', fontSize: 13 }}>
        You can revoke any connected chat client anytime in <a href="/settings" style={{ color: '#22c55e' }}>Settings</a>.
        {BRAND.name} never asks for or stores passwords for Strava, Cascade, or any outside site.
      </p>
    </div>
  );
}
