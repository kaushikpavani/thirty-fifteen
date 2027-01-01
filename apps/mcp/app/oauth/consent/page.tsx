import { Suspense } from 'react';
import { ConsentClient } from './ConsentClient';
import { socialProviderAvailability } from '@/lib/oauth/providers';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Connect a chat app — Pedal Crew',
  description: 'Sign in and approve a chat app connecting to your Pedal Crew cycling account.',
};

export default async function OAuthConsentPage() {
  const providers = await socialProviderAvailability();
  return (
    <Suspense fallback={<div style={{ color: '#94a3b8' }}>Loading…</div>}>
      <ConsentClient providers={providers} />
    </Suspense>
  );
}
