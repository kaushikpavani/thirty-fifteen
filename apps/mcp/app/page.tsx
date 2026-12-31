import { BRAND } from '@pedalcrew/coach-core';

export default function HomePage() {
  return (
    <div>
      <p style={{ color: '#22c55e', fontWeight: 700, fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
        {BRAND.name} · MCP Cycling Coach
      </p>
      <h1 style={{ fontSize: 34, marginTop: 8, marginBottom: 12 }}>Your cycling coach inside chat.</h1>
      <p style={{ color: '#94a3b8', fontSize: 16 }}>
        Connect {BRAND.name} to Claude, ChatGPT, or Grok Bot. Works for every rider — beginner through racer, with or without a power meter. Free for good, zero dark patterns, never asks for third-party passwords.
      </p>
      <div style={{ marginTop: 24, padding: 16, background: '#131c26', border: '1px solid #243242', borderRadius: 12 }}>
        <h2 style={{ marginTop: 0, fontSize: 16 }}>Connect via MCP</h2>
        <p style={{ margin: '6px 0', color: '#cbd5e1', fontSize: 14 }}>
          MCP Server URL: <code>https://{BRAND.domain}/api/mcp</code>
        </p>
        <p style={{ margin: '6px 0', color: '#94a3b8', fontSize: 13 }}>
          Supports OAuth 2.1 with Dynamic Client Registration, 15 coaching &amp; analytic tools, and 11 interactive MCP Apps views.
        </p>
      </div>
      <nav style={{ marginTop: 24, display: 'flex', gap: 16, fontSize: 14 }}>
        <a href="/insights" style={{ color: '#22c55e' }}>Insights</a>
        <a href="/settings" style={{ color: '#22c55e' }}>Settings</a>
        <a href="/api/health" style={{ color: '#94a3b8' }}>Health</a>
      </nav>
      <footer style={{ marginTop: 48, color: '#64748b', fontSize: 12 }}>
        Questions or privacy requests: {BRAND.supportEmail} · {BRAND.privacyEmail}
      </footer>
    </div>
  );
}
