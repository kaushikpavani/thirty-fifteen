'use client';

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { BRAND } from '@pedalcrew/coach-core';
import {
  consentReturnUrl,
  readOAuthReturnError,
  type SocialProvider,
  type SocialProviderAvailability,
} from '@/lib/oauth/providers';

interface AuthDetails {
  authorizationId: string;
  clientName: string;
  redirectHost: string;
  loopback: boolean;
  scopes: string[];
}

const COLORS = {
  card: '#131c26',
  border: '#243242',
  inset: '#0b1117',
  text: '#f0f4f8',
  muted: '#94a3b8',
  faint: '#64748b',
  green: '#22c55e',
  red: '#f87171',
};

const cardStyle: CSSProperties = {
  background: COLORS.card,
  border: `1px solid ${COLORS.border}`,
  borderRadius: 16,
  padding: '32px 28px',
  maxWidth: 440,
  margin: '24px auto 0',
};

const eyebrowStyle: CSSProperties = {
  color: COLORS.green,
  fontWeight: 700,
  fontSize: 12,
  letterSpacing: '0.14em',
  textTransform: 'uppercase',
  margin: 0,
};

const providerButtonStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 10,
  width: '100%',
  padding: '13px 18px',
  borderRadius: 10,
  border: '1px solid #d1d5db',
  background: '#ffffff',
  color: '#111827',
  fontSize: 15,
  fontWeight: 600,
  cursor: 'pointer',
};

function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function AppleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="#111827">
      <path d="M16.37 12.78c-.03-2.6 2.12-3.85 2.22-3.91-1.21-1.77-3.09-2.01-3.76-2.04-1.6-.16-3.12.94-3.93.94-.81 0-2.06-.92-3.39-.89-1.74.03-3.35 1.01-4.25 2.57-1.81 3.14-.46 7.79 1.3 10.34.86 1.25 1.89 2.65 3.24 2.6 1.3-.05 1.79-.84 3.36-.84 1.57 0 2.01.84 3.39.81 1.4-.02 2.29-1.27 3.14-2.53.99-1.45 1.4-2.85 1.42-2.92-.03-.01-2.72-1.04-2.74-4.13zM13.8 5.2c.72-.87 1.2-2.08 1.07-3.28-1.03.04-2.28.69-3.02 1.56-.66.77-1.24 2-1.08 3.18 1.15.09 2.32-.58 3.03-1.46z" />
    </svg>
  );
}

function Brand() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
      <span
        aria-hidden="true"
        style={{
          width: 32,
          height: 32,
          borderRadius: 9,
          background: COLORS.green,
          color: '#052e16',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 800,
          fontSize: 15,
        }}
      >
        PC
      </span>
      <p style={eyebrowStyle}>{BRAND.name}</p>
    </div>
  );
}

export function ConsentClient({ providers }: { providers: SocialProviderAvailability }) {
  const params = useSearchParams();
  const authorizationId = (params.get('authorization_id') ?? '').trim();

  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    if (!url || !key) return null;
    return createClient(url, key);
  }, []);

  const [loading, setLoading] = useState(true);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [details, setDetails] = useState<AuthDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const loadConsentState = useCallback(async () => {
    if (!supabase) {
      setError('Sign-in is not configured on this deploy, so chat apps cannot be connected.');
      setLoading(false);
      return;
    }
    if (!authorizationId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data: sessData } = await supabase.auth.getSession();
    const session = sessData.session;
    // A cached session can belong to a user that no longer exists (e.g. after
    // the rider deleted their account). Verify it with the server and drop it
    // if it's stale, so the rider sees the sign-in buttons instead of an error.
    let validSession = !!session?.user;
    if (validSession) {
      const { data: userData, error: userErr } = await supabase.auth.getUser();
      if (userErr || !userData?.user) {
        await supabase.auth.signOut({ scope: 'local' });
        validSession = false;
      }
    }
    if (!session?.user || !validSession) {
      setSignedIn(false);
      setUserEmail(null);
      setAccessToken(null);
      setDetails(null);
      setLoading(false);
      return;
    }

    setSignedIn(true);
    setUserEmail(session.user.email ?? null);
    setAccessToken(session.access_token);

    const { data, error: oauthErr } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (oauthErr || !data) {
      setError('This connection request is missing or has expired. Start again from the chat app.');
      setLoading(false);
      return;
    }

    if ('redirect_url' in data && typeof data.redirect_url === 'string' && !('client' in data)) {
      window.location.assign(data.redirect_url);
      return;
    }

    const clientObj = 'client' in data && data.client ? data.client : null;
    const redirectUri = 'redirect_uri' in data && typeof data.redirect_uri === 'string' ? data.redirect_uri : '';
    let redirectHost = redirectUri;
    let loopback = false;
    try {
      const u = new URL(redirectUri);
      redirectHost = u.host;
      loopback = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    } catch {
      // keep raw
    }
    const rawScope = 'scope' in data && typeof data.scope === 'string' ? data.scope : '';

    setDetails({
      authorizationId,
      clientName: clientObj?.name || 'your chat app',
      redirectHost,
      loopback,
      scopes: rawScope ? rawScope.split(/\s+/).filter(Boolean) : ['openid', 'profile', 'email'],
    });
    setLoading(false);
  }, [authorizationId, supabase]);

  useEffect(() => {
    const returnError = readOAuthReturnError(window.location.search, window.location.hash);
    if (returnError) setError(returnError);
    void loadConsentState();
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') void loadConsentState();
    });
    return () => sub.subscription.unsubscribe();
  }, [loadConsentState, supabase]);

  async function continueWith(provider: SocialProvider) {
    if (!supabase) return;
    setBusy(provider);
    setError(null);
    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: consentReturnUrl(window.location.origin, authorizationId),
        ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}),
      },
    });
    if (oauthErr) {
      setBusy(null);
      setError(`${provider === 'apple' ? 'Apple' : 'Google'} sign-in could not start. Please try again.`);
    }
  }

  async function switchAccount() {
    if (!supabase) return;
    setBusy('switch');
    await supabase.auth.signOut();
    setBusy(null);
    setDetails(null);
    setError(null);
    await loadConsentState();
  }

  async function decide(decision: 'approve' | 'deny') {
    if (!supabase || !details) return;
    setBusy(decision);
    setError(null);
    const res =
      decision === 'approve'
        ? await supabase.auth.oauth.approveAuthorization(details.authorizationId, { skipBrowserRedirect: true })
        : await supabase.auth.oauth.denyAuthorization(details.authorizationId, { skipBrowserRedirect: true });

    if (res.error || !res.data?.redirect_url) {
      setBusy(null);
      setError(res.error?.message || 'Could not complete authorization.');
      return;
    }

    if (decision === 'approve' && accessToken) {
      void fetch('/api/mcp/connection-notice', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ clientName: details.clientName }),
        keepalive: true,
      }).catch(() => undefined);
    }

    window.location.assign(res.data.redirect_url);
  }

  if (!authorizationId) {
    return (
      <div style={cardStyle}>
        <Brand />
        <h1 style={{ margin: '0 0 10px', fontSize: 26 }}>Connect your chat app</h1>
        <p style={{ color: COLORS.muted, margin: 0 }}>
          This link is missing its connection request. Start the connection from Claude Duet, OpenAI Dots, Meta Muse, or Grok Bot using{' '}
          <code>https://{BRAND.domain}/api/mcp</code>.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div style={cardStyle}>
        <Brand />
        <p style={{ color: COLORS.muted, margin: 0 }}>Loading…</p>
      </div>
    );
  }

  if (!signedIn) {
    const anyProvider = providers.google || providers.apple;
    return (
      <div style={cardStyle}>
        <Brand />
        <h1 style={{ margin: '0 0 10px', fontSize: 28 }}>Sign in to connect</h1>
        <p style={{ color: COLORS.muted, margin: '0 0 24px', fontSize: 15 }}>
          Sign in to {BRAND.name} so you can allow this chat app to coach you. You&apos;ll come right back here. New here?
          Your account is created automatically.
        </p>
        {error ? <p style={{ color: COLORS.red, fontSize: 14 }}>{error}</p> : null}
        {anyProvider ? (
          <div style={{ display: 'grid', gap: 12 }}>
            {providers.google ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void continueWith('google')}
                style={providerButtonStyle}
                data-testid="auth-google"
              >
                <GoogleG />
                {busy === 'google' ? 'Opening Google…' : 'Continue with Google'}
              </button>
            ) : null}
            {providers.apple ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void continueWith('apple')}
                style={providerButtonStyle}
                data-testid="auth-apple"
              >
                <AppleLogo />
                {busy === 'apple' ? 'Opening Apple…' : 'Continue with Apple'}
              </button>
            ) : null}
          </div>
        ) : (
          <p style={{ color: COLORS.red, fontSize: 14 }}>
            Sign-in is temporarily unavailable. Please try again in a few minutes, or contact {BRAND.supportEmail}.
          </p>
        )}
        {providers.google && !providers.apple ? (
          <p style={{ color: COLORS.faint, fontSize: 13, marginTop: 16, marginBottom: 0 }}>
            Continue with Apple is coming soon.
          </p>
        ) : null}
        <p style={{ color: COLORS.faint, fontSize: 12, marginTop: 24, marginBottom: 0 }}>
          {BRAND.name} is free and never asks for your Google, Apple, or chat app password.
        </p>
      </div>
    );
  }

  if (!details) {
    return (
      <div style={cardStyle}>
        <Brand />
        <h1 style={{ margin: '0 0 10px', fontSize: 26 }}>Couldn&apos;t open this connection</h1>
        <p style={{ color: COLORS.muted, margin: 0 }}>
          {error ?? 'This connection request is missing or has expired. Start again from the chat app.'}
        </p>
      </div>
    );
  }

  const appName = details.clientName;
  return (
    <div style={cardStyle}>
      <Brand />
      <h1 style={{ margin: '0 0 10px', fontSize: 26 }}>Allow {appName} to use your {BRAND.name} account?</h1>
      <p style={{ color: COLORS.muted, margin: '0 0 20px', fontSize: 15 }}>
        A chat app is asking to connect to your {BRAND.name} account.
      </p>

      <div style={{ background: COLORS.inset, border: `1px solid ${COLORS.border}`, borderRadius: 10, padding: 16, fontSize: 14, color: '#cbd5e1' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 14px' }}>
          <strong style={{ color: COLORS.text }}>App</strong>
          <span>{appName}</span>
          {details.redirectHost ? (
            <>
              <strong style={{ color: COLORS.text }}>Returns to</strong>
              <span>{details.redirectHost}</span>
            </>
          ) : null}
          <strong style={{ color: COLORS.text }}>Signed in as</strong>
          <span>{userEmail ?? 'your account'}</span>
        </div>
        {details.loopback ? (
          <p style={{ margin: '10px 0 0', color: COLORS.muted, fontSize: 13 }}>
            This app returns to a program on this computer. Only continue if you started the connection yourself.
          </p>
        ) : null}
      </div>

      <div style={{ marginTop: 18, fontSize: 14, color: '#cbd5e1' }}>
        <p style={{ margin: '0 0 8px', color: COLORS.text, fontWeight: 600 }}>If you allow it, {appName} can:</p>
        <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
          <li>See your rider profile, rides, goals, events, and training plans</li>
          <li>Log rides and wellness, and update your goals and plan for you</li>
          <li>Stay connected until you disconnect it in Settings</li>
        </ul>
      </div>

      {error ? <p style={{ color: COLORS.red, fontSize: 14 }}>{error}</p> : null}

      <div style={{ display: 'grid', gap: 10, marginTop: 22 }}>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void decide('approve')}
          style={{ padding: '13px 20px', borderRadius: 10, border: 'none', background: COLORS.green, color: '#052e16', fontSize: 15, fontWeight: 700, cursor: 'pointer' }}
        >
          {busy === 'approve' ? 'Allowing…' : 'Allow access'}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void decide('deny')}
          style={{ padding: '13px 20px', borderRadius: 10, border: `1px solid #475569`, background: 'transparent', color: '#e2e8f0', fontSize: 15, cursor: 'pointer' }}
        >
          {busy === 'deny' ? 'Denying…' : 'Deny'}
        </button>
      </div>

      <p style={{ color: COLORS.faint, fontSize: 12, marginTop: 18, marginBottom: 0 }}>
        Not you?{' '}
        <button
          type="button"
          onClick={() => void switchAccount()}
          disabled={busy !== null}
          style={{ background: 'none', border: 'none', padding: 0, color: COLORS.green, cursor: 'pointer', fontSize: 12 }}
        >
          Use a different account
        </button>
        . You can disconnect {appName} anytime in your chat app’s connector settings.
      </p>
    </div>
  );
}
