import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { BRAND } from '@pedalcrew/coach-core';

export const metadata: Metadata = {
  title: `${BRAND.name} — Chat-Native Cycling Coach`,
  description: 'Free cycling coach inside Claude, ChatGPT, and Grok Bot. Works with or without a power meter.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: '-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif', background: '#0b1117', color: '#f0f4f8', lineHeight: 1.55 }}>
        <main style={{ maxWidth: 760, margin: '0 auto', padding: '40px 20px' }}>{children}</main>
      </body>
    </html>
  );
}
