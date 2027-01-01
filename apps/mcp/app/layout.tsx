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
    'Free cycling coach inside the hosted chat apps you already use. Train for your goals with daily check-ins, weekly plans that adapt, and plain-English answers.',
  openGraph: {
    title: `${BRAND.name} — Your Cycling Coach Inside Chat`,
    description:
      'Daily check-ins, weekly plans that adapt, and charts inside your chat app. Free for good.',
    url: `https://${BRAND.domain}`,
    siteName: BRAND.name,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: `${BRAND.name} — Your Cycling Coach Inside Chat`,
    description:
      'Free cycling coach inside the hosted chat apps you already use.',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
