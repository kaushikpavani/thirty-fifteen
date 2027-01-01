'use client';

import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { BRAND } from '@pedalcrew/coach-core';

interface AuthDetails {
  authorizationId: string;
  clientName: string;
  redirectHost: string;
  scopes: string[];
}

export function ConsentClient() {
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
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [details, setDetails] = useState<AuthDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  // Inline sign-in state
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [magicSent, setMagicSent] = useState(false);

  async function loadConsentState() {
    if (!supabase) {
      setError('Supabase client is not configured.');
      setLoading(false);
      return;
    }
    if (!authorizationId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const { data: sessData } = await supabase.auth.getSession();
    const session = sessData.session;
    if (!session?.user) {
      setUserEmail(null);
      setAccessToken(null);
      setDetails(null);
      setLoading(false);
      return;
    }

    setUserEmail(session.user.email ?? null);
    setAccessToken(session.access_token);

    const { data, error: oauthErr } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (oauthErr || !data) {
      setError(oauthErr?.message || 'Could not load authorization request. It may have expired.');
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
    try {
      redirectHost = new URL(redirectUri).host;
    } catch {
      // keep raw
    }
    const rawScope = 'scope' in data && typeof data.scope === 'string' ? data.scope : '';

    setDetails({
      authorizationId,
      clientName: clientObj?.name || 'Chat Assistant',
      redirectHost,
      scopes: rawScope ? rawScope.split(/\s+/).filter(Boolean) : ['openid', 'profile', 'email'],
    });
    setLoading(false);
  }

  useEffect(() => {
    void loadConsentState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorizationId, supabase]);

  async function handlePasswordSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy('signin');
    setError(null);
    const { error: signErr } = await supabase.auth.signInWithPassword({
      email: emailInput.trim(),
      password: passwordInput,
    });
    setBusy(null);
    if (signErr) {
      setError(signErr.message);
      return;
    }
    await loadConsentState();
  }

  async function handleMagicLink() {
    if (!supabase || !emailInput.trim()) return;
    setBusy('magic');
    setError(null);
    const { error: otpErr } = await supabase.auth.signInWithOtp({
      email: emailInput.trim(),
      options: { emailRedirectTo: window.location.href },
    });
    setBusy(null);
    if (otpErr) {
      setError(otpErr.message);
      return;
    }
    setMagicSent(true);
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

  const cardStyle = {
    background: '#131c26',
    border: '1px solid #243242',
    borderRadius: 12,
    padding: 24,
  };

  if (!authorizationId) {
    return (
      <div style={cardStyle}>
        <p style={{ color: '#22c55e', fontWeight: 700, fontSize: 12, textTransform: 'uppercase' }}>{BRAND.name} OAuth 2.1</p>
        <h1 style={{ marginTop: 6 }}>Connect your chat assistant</h1>
        <p style={{ color: '#94a3b8' }}>
          No authorization request ID was found in this link. Start the connection from Claude, ChatGPT, or Grok Bot using{' '}
          <code>https://{BRAND.domain}/api/mcp</code>.
        </p>
      </div>
    );
  }

  if (loading) {
    return <div style={cardStyle}>Loading authorization details…</div>;
  }

  if (!userEmail) {
    return (
      <div style={cardStyle}>
        <p style={{ color: '#22c55e', fontWeight: 700, fontSize: 12, textTransform: 'uppercase' }}>{BRAND.name} OAuth 2.1</p>
        <h1 style={{ marginTop: 6 }}>Sign in to connect</h1>
        <p style={{ color: '#94a3b8', fontSize: 14 }}>
          Sign in with your {BRAND.name} / 30/15 Coach account to review and approve this chat connection.
        </p>
        {error ? <p style={{ color: '#f87171', fontSize: 13 }}>{error}</p> : null}
        {magicSent ? (
          <p style={{ color: '#22c55e', fontSize: 14 }}>Check your email for a sign-in link — it will bring you right back here.</p>
        ) : (
          <form onSubmit={handlePasswordSignIn} style={{ display: 'grid', gap: 12, marginTop: 16 }}>
            <input
              type="email"
              required
              placeholder="you@example.com"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              style={{ padding: 10, borderRadius: 8, border: '1px solid #334155', background: '#0b1117', color: '#f0f4f8' }}
            />
            <input
              type="password"
              placeholder="Password (or use Magic Link below)"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              style={{ padding: 10, borderRadius: 8, border: '1px solid #334155', background: '#0b1117', color: '#f0f4f8' }}
            />
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="submit"
                disabled={busy !== null}
                style={{ padding: '10px 18px', borderRadius: 8, border: 'none', background: '#22c55e', color: '#052e16', fontWeight: 700, cursor: 'pointer' }}
              >
                {busy === 'signin' ? 'Signing in…' : 'Sign in'}
              </button>
              <button
                type="button"
                disabled={busy !== null || !emailInput.trim()}
                onClick={() => void handleMagicLink()}
                style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #334155', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
              >
                {busy === 'magic' ? 'Sending…' : 'Email me a sign-in link'}
              </button>
            </div>
          </form>
        )}
      </div>
    );
  }

  return (
    <div style={cardStyle}>
      <p style={{ color: '#22c55e', fontWeight: 700, fontSize: 12, textTransform: 'uppercase' }}>{BRAND.name} OAuth 2.1</p>
      <h1 style={{ marginTop: 6 }}>Allow {details?.clientName ?? 'chat assistant'}?</h1>
      <p style={{ color: '#cbd5e1', fontSize: 14 }}>
        This assistant wants to access your {BRAND.name} profile, rides, goals, events, and training plans via Postgres Row Level Security scoped strictly to your account.
      </p>
      <div style={{ background: '#0b1117', border: '1px solid #243242', borderRadius: 8, padding: 14, margin: '16px 0', fontSize: 13, color: '#cbd5e1' }}>
        <div><strong>Client:</strong> {details?.clientName}</div>
        <div><strong>Redirect host:</strong> {details?.redirectHost}</div>
        <div><strong>Account:</strong> {userEmail}</div>
        <div><strong>Scopes:</strong> {details?.scopes.join(', ')}</div>
      </div>
      {error ? <p style={{ color: '#f87171', fontSize: 13 }}>{error}</p> : null}
      <div style={{ display: 'flex', gap: 12, marginTop: 18 }}>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void decide('approve')}
          style={{ padding: '10px 20px', borderRadius: 8, border: 'none', background: '#22c55e', color: '#052e16', fontWeight: 700, cursor: 'pointer' }}
        >
          {busy === 'approve' ? 'Approving…' : 'Approve access'}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void decide('deny')}
          style={{ padding: '10px 20px', borderRadius: 8, border: '1px solid #475569', background: 'transparent', color: '#e2e8f0', cursor: 'pointer' }}
        >
          {busy === 'deny' ? 'Denying…' : 'Deny'}
        </button>
      </div>
      <p style={{ color: '#64748b', fontSize: 12, marginTop: 16 }}>
        Revoke access anytime in <a href="/settings" style={{ color: '#22c55e' }}>Settings</a>. {BRAND.name} never asks for or stores third-party passwords.
      </p>
    </div>
  );
}
