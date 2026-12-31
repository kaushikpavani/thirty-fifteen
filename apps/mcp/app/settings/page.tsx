import { BRAND } from '@pedalcrew/coach-core';

export default function SettingsPage() {
  return (
    <div>
      <p style={{ color: '#22c55e', fontWeight: 700, fontSize: 12, textTransform: 'uppercase' }}>{BRAND.name} · Settings</p>
      <h1>Connections, Email &amp; Data Rights</h1>
      <ul style={{ color: '#cbd5e1', lineHeight: 1.8 }}>
        <li><strong>Automatic sync:</strong> Connect Intervals.icu (read-only API key encrypted at rest). 30/15 Coach phone workouts sync automatically.</li>
        <li><strong>Email &amp; reply aliases:</strong> Manage daily brief timing, Sunday insight email, pause dates, and verified reply-by-email aliases.</li>
        <li><strong>Data export &amp; deletion:</strong> Export a 24-hour ZIP archive (JSON + CSVs) or permanently delete your cloud account at any time.</li>
      </ul>
      <p style={{ color: '#94a3b8', fontSize: 13 }}>
        Need help? Contact {BRAND.supportEmail}.
      </p>
    </div>
  );
}
