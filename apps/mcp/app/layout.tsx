import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Inter, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import { BRAND } from '@pedalcrew/coach-core';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#070a0f',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(`https://${BRAND.domain}`),
  title: `${BRAND.name} — Your Cycling Coach Inside Chat`,
  description:
    'Free cycling coach inside Claude, ChatGPT, and Grok Bot. Daily briefs, adaptive weekly plans, local rides, and plain-English answers — with or without a power meter.',
  openGraph: {
    title: `${BRAND.name} — Your Cycling Coach Inside Chat`,
    description:
      'Daily briefs, adaptive weekly plans, local rides, and charts inside your chat app. Free for good, works with or without a power meter.',
    url: `https://${BRAND.domain}`,
    siteName: BRAND.name,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${BRAND.name} — Your Cycling Coach Inside Chat`,
    description:
      'Free cycling coach inside Claude, ChatGPT, and Grok Bot. Works with or without a power meter.',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
