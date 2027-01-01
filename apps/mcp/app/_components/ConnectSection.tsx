'use client';

import { useState } from 'react';

type PlatformId = 'claude' | 'chatgpt' | 'grok' | 'lechat' | 'perplexity';

const MCP_URL = 'https://heypedalcrew.com/api/mcp';

const PLATFORMS: { id: PlatformId; name: string; steps: string[]; note: string }[] = [
  {
    id: 'claude',
    name: 'Claude',
    steps: [
      'Open Claude → Settings → Connectors → Add custom connector.',
      'Paste https://heypedalcrew.com/api/mcp and click Add.',
      'Click Connect, sign in with Google or Apple on heypedalcrew.com, and approve.',
      'Start a new chat and say: “Set me up as a rider.”',
    ],
    note: 'Works on the Claude website, desktop, and mobile apps. Free plans can add one custom connector.',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    steps: [
      'Open ChatGPT settings where custom MCP apps or connectors are enabled for your account.',
      'Add https://heypedalcrew.com/api/mcp as the server URL.',
      'Complete the Google or Apple sign-in and approval prompt on heypedalcrew.com.',
      'Ask: “Set me up as a rider” to build your first week.',
    ],
    note: 'Custom MCP connector availability in ChatGPT depends on your plan and app version.',
  },
  {
    id: 'grok',
    name: 'Grok Bot',
    steps: [
      'Add a custom MCP connector pointing to https://heypedalcrew.com/api/mcp.',
      'Approve the sign-in screen with Google or Apple on heypedalcrew.com.',
      'Say “Set me up as a rider” — you can also schedule your 7 AM morning brief.',
    ],
    note: 'Works with automated daily brief check-ins and plain-English ride logging.',
  },
  {
    id: 'lechat',
    name: 'Le Chat',
    steps: [
      'In Mistral Le Chat, open the Connectors directory and choose to add a custom MCP connector.',
      'Paste https://heypedalcrew.com/api/mcp as the server URL.',
      'Sign in with Google or Apple on heypedalcrew.com and approve.',
      'Start a chat and say: “Set me up as a rider.”',
    ],
    note: 'Mistral offers custom MCP connectors on Le Chat, including the free plan.',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    steps: [
      'In Perplexity, open Plugins (connectors) and choose Add custom connector.',
      'Paste https://heypedalcrew.com/api/mcp as the server URL and choose OAuth sign-in.',
      'Sign in with Google or Apple on heypedalcrew.com and approve.',
      'Ask: “Set me up as a rider.”',
    ],
    note: 'Custom connectors are available on Perplexity plans that allow them; on team accounts an admin may need to enable them.',
  },
];

export function ConnectSection() {
  const [copied, setCopied] = useState(false);
  const [platform, setPlatform] = useState<PlatformId>('claude');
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
              Paste <code className="inline-code">https://heypedalcrew.com/api/mcp</code> into your chat app&apos;s custom connector settings.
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
        Pedal Crew runs inside hosted chat apps that let you add your own connectors — not a developer tool you install. Pick your chat app for the steps.
      </p>

      <div className="platform-box">
        <div className="platform-header">
          <span className="font-mono platform-eyebrow">QUICK SETUP BY CHAT APP</span>
          <div className="platform-tabs" role="tablist" aria-label="Chat app instructions">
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
