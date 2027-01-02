'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import type { SocialProviderAvailability } from '@/lib/oauth/providers';

const cardStyle: CSSProperties = {
  background: '#131c26',
  border: '1px solid #243242',
  borderRadius: 16,
  padding: '28px 24px',
  maxWidth: 460,
  margin: '24px auto 0',
};

const btnPrimary: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  padding: '13px 18px',
  borderRadius: 10,
  border: 'none',
  background: '#00f19f',
  color: '#04120c',
  fontSize: 15,
  fontWeight: 700,
  cursor: 'pointer',
};

const btnSecondary: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  padding: '12px 18px',
  borderRadius: 10,
  border: '1px solid #334155',
  background: 'transparent',
  color: '#e2e8f0',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
};

export function ConnectIntervalsClient({
  configured,
  providers,
}: {
  configured: boolean;
  providers: SocialProviderAvailability;
}) {
  const searchParams = useSearchParams();
  const connectedParam = searchParams.get('connected') === '1';
  const errorParam = searchParams.get('error');

  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://fcunibywhitwynpfxvuu.supabase.co';
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    return createClient(url, anon);
  }, []);

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(connectedParam);
  const [athleteName, setAthleteName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(
    connectedParam
      ? 'Intervals.icu is connected! New rides will sync automatically and trigger a post-ride note.'
      : errorParam
        ? `Connection did not complete (${errorParam}).`
        : null
  );

  useEffect(() => {
    let active = true;
    async function load() {
      const { data } = await supabase.auth.getSession();
      const sess = data.session;
      if (!active || !sess) return;
      setAccessToken(sess.access_token);
      setUserEmail(sess.user.email ?? null);
      const { data: conn } = await supabase
        .from('external_connections')
        .select('status, external_athlete_name')
        .eq('provider', 'intervals_icu')
        .maybeSingle();
      if (active && conn) {
        setIsConnected(conn.status === 'connected');
        setAthleteName((conn.external_athlete_name as string | null) ?? null);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [supabase]);

  async function signInWith(provider: 'google' | 'apple') {
    setBusy(true);
    const redirectTo = `${window.location.origin}/connect/intervals`;
    await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
    setBusy(false);
  }

  async function handleConnect() {
    if (!accessToken) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const resp = await fetch('/api/intervals/start', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const body = (await resp.json()) as { authorize_url?: string; error?: string };
      if (!resp.ok || !body.authorize_url) {
        setStatusMsg(body.error || 'Could not start Intervals.icu connection.');
        setBusy(false);
        return;
      }
      window.location.href = body.authorize_url;
    } catch {
      setStatusMsg('Network error starting connection.');
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    if (!accessToken) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const resp = await fetch('/api/intervals/disconnect', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (resp.ok) {
        setIsConnected(false);
        setAthleteName(null);
        setStatusMsg('Disconnected Intervals.icu and revoked access.');
      } else {
        setStatusMsg('Could not disconnect right now.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={cardStyle}>
      <p style={{ color: '#00f19f', fontWeight: 700, fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', margin: '0 0 8px' }}>
        Pedal Crew · Instant Ride Pickup
      </p>
      <h1 style={{ fontSize: 22, margin: '0 0 10px', color: '#ffffff' }}>Connect Intervals.icu</h1>
      <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: '0 0 18px' }}>
        Optional free upgrade for instant post-ride notes. Connect Garmin to Intervals.icu, then link Intervals.icu here once.
        Pedal Crew stores only a revocable OAuth token — never your password.
      </p>

      {statusMsg && (
        <div
          style={{
            background: '#0b1117',
            border: '1px solid #243242',
            borderRadius: 10,
            padding: '12px 14px',
            marginBottom: 16,
            fontSize: 13.5,
            color: '#e2e8f0',
          }}
        >
          {statusMsg}
        </div>
      )}

      {!configured ? (
        <div style={{ background: '#0b1117', border: '1px solid #243242', borderRadius: 10, padding: '14px 16px', fontSize: 13.5, color: '#94a3b8', lineHeight: 1.5 }}>
          Intervals.icu OAuth is not enabled on this deployment yet. In the meantime, your chat app’s daily evening Strava ride check works out of the box with zero setup here.
        </div>
      ) : !accessToken ? (
        <div style={{ display: 'grid', gap: 10 }}>
          <p style={{ fontSize: 13, color: '#94a3b8', margin: '0 0 4px' }}>Sign in to your Pedal Crew account first:</p>
          {providers.google && (
            <button type="button" style={btnPrimary} disabled={busy} onClick={() => void signInWith('google')}>
              Continue with Google
            </button>
          )}
          {providers.apple && (
            <button type="button" style={btnSecondary} disabled={busy} onClick={() => void signInWith('apple')}>
              Continue with Apple
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
            Signed in as <strong style={{ color: '#e2e8f0' }}>{userEmail || 'your Pedal Crew account'}</strong>
            {isConnected && athleteName ? ` · Linked to ${athleteName}` : ''}
          </p>
          {!isConnected ? (
            <button type="button" style={btnPrimary} disabled={busy} onClick={() => void handleConnect()}>
              {busy ? 'Redirecting to Intervals.icu…' : 'Connect Intervals.icu'}
            </button>
          ) : (
            <button type="button" style={btnSecondary} disabled={busy} onClick={() => void handleDisconnect()}>
              {busy ? 'Disconnecting…' : 'Disconnect Intervals.icu'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
