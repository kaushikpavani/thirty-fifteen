'use client';

import { useState } from 'react';

type PlatformId = 'claude-duet' | 'openai-dots' | 'meta-muse' | 'grok-bot';

const MCP_URL = 'https://heypedalcrew.com/api/mcp';

const PLATFORMS: { id: PlatformId; name: string; steps: string[]; note: string }[] = [
  {
    id: 'claude-duet',
    name: 'Claude Duet',
    steps: [
      'Open Claude Duet → Settings → Connectors → Add custom connector.',
      'Paste https://heypedalcrew.com/api/mcp and click Add.',
      'Click Connect, sign in with Google or Apple on heypedalcrew.com, and approve.',
      'Start a chat and say: “Set me up as a rider.”',
    ],
    note: 'Runs morning briefs, evening ride checks, and weekend sign-ups automatically on its own cloud computer.',
  },
  {
    id: 'openai-dots',
    name: 'OpenAI Dots',
    steps: [
      'Open OpenAI Dots → Settings → Connectors → Add custom MCP connector.',
      'Paste https://heypedalcrew.com/api/mcp as the server URL.',
      'Sign in with Google or Apple on heypedalcrew.com and approve access.',
      'Say “Set me up as a rider” to build your first adaptive week.',
    ],
    note: 'Always-on cloud agent — handles scheduled daily check-ins, Strava syncs, and route briefings in the background.',
  },
  {
    id: 'meta-muse',
    name: 'Meta Muse',
    steps: [
      'Open Meta Muse → Connectors → Add custom MCP server.',
      'Enter https://heypedalcrew.com/api/mcp and choose OAuth sign-in.',
      'Sign in with Google or Apple on heypedalcrew.com and approve.',
      'Start a chat and say: “Set me up as a rider.”',
    ],
    note: 'Hosted cloud agent with scheduled tasks for morning check-ins, pre-ride briefings, and weekend ride picks.',
  },
  {
    id: 'grok-bot',
    name: 'Grok Bot',
    steps: [
      'Open Grok Bot → Connectors → Add custom MCP connector.',
      'Paste https://heypedalcrew.com/api/mcp as the server URL.',
      'Sign in with Google or Apple on heypedalcrew.com and approve.',
      'Say “Set me up as a rider” — daily briefs and ride checks turn on automatically.',
    ],
    note: 'Always-on hosted agent on its own cloud computer — runs your morning brief, evening check, and ride syncs automatically.',
  },
];

export function ConnectSection() {
  const [copied, setCopied] = useState(false);
  const [platform, setPlatform] = useState<PlatformId>('claude-duet');
  const current = PLATFORMS.find((p) => p.id === platform) ?? PLATFORMS[0];

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(MCP_URL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div>
      <div className="url-copy-box">
        <div className="url-copy-meta">
          <div className="font-mono url-copy-label">SERVER URL</div>
          <code className="url-copy-code">{MCP_URL}</code>
        </div>
        <button type="button" className="btn-primary url-copy-btn" onClick={handleCopy} aria-live="polite">
          {copied ? 'Copied URL ✓' : 'Copy URL'}
        </button>
      </div>

      <div className="steps-grid">
        <div className="step-card">
          <div className="step-badge">01</div>
          <div className="step-body">
            <h3 className="font-display step-title">Add the connector URL</h3>
            <p className="step-desc">
              Paste <code className="inline-code">https://heypedalcrew.com/api/mcp</code> into your agent app&apos;s custom connector settings.
            </p>
          </div>
        </div>
        <div className="step-card">
          <div className="step-badge">02</div>
          <div className="step-body">
            <h3 className="font-display step-title">Sign in with Google or Apple</h3>
            <p className="step-desc">
              Approve access on <code className="inline-code">heypedalcrew.com</code> with one tap. We never ask for third-party cycling passwords.
            </p>
          </div>
        </div>
        <div className="step-card">
          <div className="step-badge">03</div>
          <div className="step-body">
            <h3 className="font-display step-title">Say &ldquo;Set me up as a rider&rdquo;</h3>
            <p className="step-desc">
              Share your goal, weekly hours, and gear in plain English. Your first adaptive week is ready in under 3 minutes.
            </p>
          </div>
        </div>
      </div>

      <p className="platform-intro">
        Pedal Crew works with always-on hosted agent apps that have their own cloud computer and scheduled tasks — not a developer tool you install. Pick your app for the steps.
      </p>

      <div className="platform-box">
        <div className="platform-header">
          <span className="font-mono platform-eyebrow">QUICK SETUP BY AGENT APP</span>
          <div className="platform-tabs" role="tablist" aria-label="Agent app instructions">
            {PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={p.id === platform}
                className={`tab-btn tab-btn-compact ${p.id === platform ? 'tab-btn-active' : ''}`}
                onClick={() => setPlatform(p.id)}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>
        <ol className="platform-steps">
          {current.steps.map((st) => (
            <li key={st}>{st}</li>
          ))}
        </ol>
        <p className="platform-note">{current.note}</p>
      </div>
    </div>
  );
}
