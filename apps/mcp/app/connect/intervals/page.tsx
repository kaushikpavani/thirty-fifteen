import { Suspense } from 'react';
import { ConnectIntervalsClient } from './ConnectIntervalsClient';
import { isIntervalsOAuthConfigured } from '@/lib/ingest/intervalsOAuth';
import { socialProviderAvailability } from '@/lib/oauth/providers';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Connect Intervals.icu — Pedal Crew',
  description: 'Optional one-tap Intervals.icu connection for instant Garmin ride pickup and post-ride notes.',
};

export default async function ConnectIntervalsPage() {
  const [providers, configured] = await Promise.all([
    socialProviderAvailability(),
    Promise.resolve(isIntervalsOAuthConfigured()),
  ]);
  return (
    <main style={{ minHeight: '100vh', background: '#070a0f', color: '#f0f4f8', padding: '32px 16px' }}>
      <Suspense fallback={<div style={{ color: '#94a3b8', textAlign: 'center' }}>Loading…</div>}>
        <ConnectIntervalsClient configured={configured} providers={providers} />
      </Suspense>
    </main>
  );
}
