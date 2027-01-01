import { Suspense } from 'react';
import { ConsentClient } from './ConsentClient';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Authorize Chat Assistant — Pedal Crew',
  description: 'Approve or deny a chat app connecting to your Pedal Crew cycling account.',
};

export default function OAuthConsentPage() {
  return (
    <Suspense fallback={<div style={{ color: '#94a3b8' }}>Loading authorization details…</div>}>
      <ConsentClient />
    </Suspense>
  );
}
