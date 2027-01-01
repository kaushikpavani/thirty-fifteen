import { ImageResponse } from 'next/og';

export const runtime = 'edge';
export const alt = 'Pedal Crew — Your cycling coach inside chat.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 72px',
          background: 'linear-gradient(135deg, #05080d 0%, #0d1624 60%, #071d18 100%)',
          color: '#f8fafc',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              border: '3px solid #00f19f',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#00f19f',
              fontSize: 22,
              fontWeight: 800,
            }}
          >
            P
          </div>
          <span style={{ fontSize: 26, fontWeight: 700, letterSpacing: '-0.02em' }}>Pedal Crew</span>
          <span
            style={{
              marginLeft: 16,
              padding: '6px 14px',
              borderRadius: 999,
              background: 'rgba(0, 241, 159, 0.14)',
              border: '1px solid rgba(0, 241, 159, 0.4)',
              color: '#00f19f',
              fontSize: 16,
              fontWeight: 700,
              letterSpacing: '0.08em',
            }}
          >
            FREE CYCLING COACH · MCP
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ fontSize: 72, fontWeight: 800, lineHeight: 1.04, letterSpacing: '-0.03em', maxWidth: 900 }}>
            Your cycling coach inside chat.
          </div>
          <div style={{ fontSize: 28, color: '#cbd5e1', maxWidth: 880, lineHeight: 1.4 }}>
            Daily briefs, adaptive weekly plans, local rides, and trend charts inside Claude, ChatGPT, and Grok Bot. Works with or without a power meter.
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 22, color: '#94a3b8' }}>
          <span style={{ color: '#00f19f', fontWeight: 700 }}>heypedalcrew.com</span>
          <span>Free for good · Zero dark patterns</span>
        </div>
      </div>
    ),
    size
  );
}
