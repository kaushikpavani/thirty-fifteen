/**
 * HMAC-signed server-rendered trend charts for the Sunday Weekly Insight Email.
 * Renders crisp 2x PNG via @resvg/resvg-js (with clean SVG fallback if native module is unavailable).
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { BRAND } from '@pedalcrew/coach-core';

export interface ChartTokenPayload {
  title: string;
  unit: string;
  labels: string[];
  values: number[];
  coverageNote?: string;
  exp: number; // unix seconds
}

function chartSecret(): string {
  return (
    process.env.CHART_SIGNING_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim() ||
    'pedalcrew-dev-chart-secret'
  );
}

export function signChartToken(payload: Omit<ChartTokenPayload, 'exp'>, ttlDays = 30): string {
  const full: ChartTokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlDays * 86400,
  };
  const body = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = createHmac('sha256', chartSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyChartToken(token: string): ChartTokenPayload | null {
  const clean = token.replace(/\.png$/i, '');
  const parts = clean.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = createHmac('sha256', chartSecret()).update(body).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as ChartTokenPayload;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (!Array.isArray(parsed.labels) || !Array.isArray(parsed.values)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildTrendChartSvg(payload: ChartTokenPayload): string {
  const w = 640;
  const h = 260;
  const padL = 52;
  const padR = 24;
  const padT = 56;
  const padB = 42;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const vals = payload.values.length > 0 ? payload.values : [0];
  const maxVal = Math.max(1, ...vals) * 1.15;
  const barSlot = plotW / Math.max(1, vals.length);
  const barW = Math.max(12, Math.min(48, barSlot * 0.58));

  const bars = vals
    .map((v, i) => {
      const barH = Math.max(2, (v / maxVal) * plotH);
      const x = padL + i * barSlot + (barSlot - barW) / 2;
      const y = padT + plotH - barH;
      const label = payload.labels[i] ?? '';
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="5" fill="#22c55e" />
        <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" font-size="11" fill="#e2e8f0" font-family="sans-serif">${v}</text>
        <text x="${(x + barW / 2).toFixed(1)}" y="${(h - 16).toFixed(1)}" text-anchor="middle" font-size="11" fill="#94a3b8" font-family="sans-serif">${esc(label)}</text>
      `;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" rx="12" fill="#0b1117" />
  <text x="${padL}" y="26" font-size="15" font-weight="700" fill="#f8fafc" font-family="sans-serif">${esc(payload.title)} (${esc(payload.unit)})</text>
  <text x="${w - padR}" y="26" text-anchor="end" font-size="11" font-weight="700" fill="#22c55e" font-family="sans-serif">${esc(BRAND.name.toUpperCase())}</text>
  ${payload.coverageNote ? `<text x="${padL}" y="44" font-size="11" fill="#94a3b8" font-family="sans-serif">${esc(payload.coverageNote)}</text>` : ''}
  <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="#243242" stroke-width="1" />
  ${bars}
</svg>`;
}

export async function renderChartPng(payload: ChartTokenPayload): Promise<{ bytes: Uint8Array; contentType: string }> {
  const svg = buildTrendChartSvg(payload);
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 1280 }, font: { loadSystemFonts: false } });
    const pngData = resvg.render();
    return { bytes: pngData.asPng(), contentType: 'image/png' };
  } catch {
    return { bytes: Buffer.from(svg, 'utf8'), contentType: 'image/svg+xml' };
  }
}
