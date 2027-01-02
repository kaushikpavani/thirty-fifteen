/**
 * HMAC-signed server-rendered static route map PNG (@resvg/resvg-js, zero external tile servers)
 * and signed GPX 1.1 download generator for Garmin Connect Courses / email "Download GPX".
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { BRAND, type RoutePoint } from '@pedalcrew/coach-core';

export interface RouteMapPayload {
  title: string;
  points: Array<[number, number]>; // [lat, lon] rounded to 4 decimals, max 60 pts
  climbs?: Array<{ name: string; lat?: number; lon?: number }>;
  distanceLabel?: string;
  elevationLabel?: string;
  whereItGoes?: string;
  exp: number;
}

export interface RouteGpxPayload {
  title: string;
  points: Array<[number, number, number?]>; // [lat, lon, ele_m?]
  exp: number;
}

function routeSecret(): string {
  return (
    process.env.CHART_SIGNING_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim() ||
    'pedalcrew-dev-chart-secret'
  );
}

function signPayload(obj: unknown): string {
  const body = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
  const sig = createHmac('sha256', routeSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyPayload<T extends { exp: number }>(token: string, extRegex: RegExp): T | null {
  const clean = token.replace(extRegex, '');
  const parts = clean.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = createHmac('sha256', routeSecret()).update(body).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function downsamplePoints(points: RoutePoint[], maxPoints = 60): RoutePoint[] {
  if (points.length <= maxPoints) return points;
  const step = (points.length - 1) / (maxPoints - 1);
  const out: RoutePoint[] = [];
  for (let i = 0; i < maxPoints; i++) {
    out.push(points[Math.round(i * step)]);
  }
  return out;
}

export function signRouteMapToken(
  input: {
    title: string;
    points: RoutePoint[];
    climbs?: Array<{ name: string }>;
    distanceLabel?: string;
    elevationLabel?: string;
    whereItGoes?: string;
  },
  ttlDays = 14
): string {
  const sampled = downsamplePoints(input.points, 55);
  const payload: RouteMapPayload = {
    title: input.title.slice(0, 80),
    points: sampled.map((p) => [Math.round(p.lat * 10000) / 10000, Math.round(p.lon * 10000) / 10000]),
    ...(input.climbs?.length ? { climbs: input.climbs.slice(0, 4) } : {}),
    ...(input.distanceLabel ? { distanceLabel: input.distanceLabel } : {}),
    ...(input.elevationLabel ? { elevationLabel: input.elevationLabel } : {}),
    ...(input.whereItGoes ? { whereItGoes: input.whereItGoes.slice(0, 90) } : {}),
    exp: Math.floor(Date.now() / 1000) + ttlDays * 86400,
  };
  return signPayload(payload);
}

export function verifyRouteMapToken(token: string): RouteMapPayload | null {
  const p = verifyPayload<RouteMapPayload>(token, /\.png$/i);
  if (!p || !Array.isArray(p.points) || p.points.length === 0) return null;
  return p;
}

export function signRouteGpxToken(
  input: { title: string; points: RoutePoint[] },
  ttlDays = 14
): string {
  const sampled = downsamplePoints(input.points, 120);
  const payload: RouteGpxPayload = {
    title: input.title.slice(0, 80),
    points: sampled.map((p) =>
      p.ele_m != null
        ? [Math.round(p.lat * 100000) / 100000, Math.round(p.lon * 100000) / 100000, Math.round(p.ele_m)]
        : [Math.round(p.lat * 100000) / 100000, Math.round(p.lon * 100000) / 100000]
    ),
    exp: Math.floor(Date.now() / 1000) + ttlDays * 86400,
  };
  return signPayload(payload);
}

export function verifyRouteGpxToken(token: string): RouteGpxPayload | null {
  const p = verifyPayload<RouteGpxPayload>(token, /\.gpx$/i);
  if (!p || !Array.isArray(p.points) || p.points.length === 0) return null;
  return p;
}

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildGpxXml(payload: RouteGpxPayload): string {
  const trkpts = payload.points
    .map(([lat, lon, ele]) =>
      ele != null
        ? `      <trkpt lat="${lat}" lon="${lon}"><ele>${ele}</ele></trkpt>`
        : `      <trkpt lat="${lat}" lon="${lon}"/>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="${escXml(BRAND.name)}" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escXml(payload.title)}</name>
  </metadata>
  <trk>
    <name>${escXml(payload.title)}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>
`;
}

/** Lightweight GPX parser: extracts track/route points plus total distance (m) and elevation gain (m). */
export function parseGpxXml(xml: string): {
  points: RoutePoint[];
  distance_m: number;
  elevation_gain_m: number;
  name?: string;
} {
  const points: RoutePoint[] = [];
  const nameMatch = /<name>([^<]+)<\/name>/i.exec(xml);
  const ptRegex = /<(?:trkpt|rtept)\s+[^>]*lat=["']([^"']+)["'][^>]*lon=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:trkpt|rtept)>|<(?:trkpt|rtept)\s+[^>]*lat=["']([^"']+)["'][^>]*lon=["']([^"']+)["'][^>]*\/>/gi;

  let m: RegExpExecArray | null;
  while ((m = ptRegex.exec(xml)) !== null) {
    const lat = Number(m[1] ?? m[4]);
    const lon = Number(m[2] ?? m[5]);
    const inner = m[3] ?? '';
    const eleMatch = /<ele>([^<]+)<\/ele>/i.exec(inner);
    const ele = eleMatch ? Number(eleMatch[1]) : null;
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      points.push({ lat, lon, ...(ele != null && Number.isFinite(ele) ? { ele_m: ele } : {}) });
    }
  }

  let distM = 0;
  let gainM = 0;
  const toRad = (d: number) => (d * Math.PI) / 180;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const h =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
    distM += 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
    if (a.ele_m != null && b.ele_m != null && b.ele_m > a.ele_m) {
      gainM += b.ele_m - a.ele_m;
    }
  }

  return {
    points,
    distance_m: Math.round(distM),
    elevation_gain_m: Math.round(gainM),
    ...(nameMatch ? { name: nameMatch[1].trim() } : {}),
  };
}

export function buildRouteMapSvg(payload: RouteMapPayload): string {
  const w = 640;
  const h = 300;
  const padX = 48;
  const padTop = 52;
  const padBot = 46;
  const plotW = w - padX * 2;
  const plotH = h - padTop - padBot;

  const lats = payload.points.map((p) => p[0]);
  const lons = payload.points.map((p) => p[1]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);

  const midLat = (minLat + maxLat) / 2;
  const cosLat = Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
  const spanLon = Math.max(0.01, (maxLon - minLon) * cosLat);
  const spanLat = Math.max(0.01, maxLat - minLat);
  const scale = Math.min(plotW / spanLon, plotH / spanLat) * 0.88;
  const cx = padX + plotW / 2;
  const cy = padTop + plotH / 2;
  const midLon = (minLon + maxLon) / 2;

  const project = (lat: number, lon: number): [number, number] => [
    cx + (lon - midLon) * cosLat * scale,
    cy - (lat - midLat) * scale,
  ];

  const projected = payload.points.map(([lat, lon]) => project(lat, lon));
  const polyPoints = projected.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const startPt = projected[0];
  const endPt = projected[projected.length - 1];
  const midPt = projected[Math.floor(projected.length / 2)];

  // Subtle background grid
  const gridLines: string[] = [];
  for (let i = 1; i <= 3; i++) {
    const gy = padTop + (plotH * i) / 4;
    gridLines.push(`<line x1="24" y1="${gy.toFixed(1)}" x2="${w - 24}" y2="${gy.toFixed(1)}" stroke="#1b2633" stroke-width="1" stroke-dasharray="4 6" />`);
  }
  for (let i = 1; i <= 5; i++) {
    const gx = 24 + ((w - 48) * i) / 6;
    gridLines.push(`<line x1="${gx.toFixed(1)}" y1="${padTop}" x2="${gx.toFixed(1)}" y2="${h - padBot}" stroke="#1b2633" stroke-width="1" stroke-dasharray="4 6" />`);
  }

  const metaBits = [payload.distanceLabel, payload.elevationLabel].filter(Boolean).join(' · ');
  const footerText = payload.whereItGoes || (payload.climbs?.length ? `Key climb: ${payload.climbs[0].name}` : 'Route overview');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" rx="14" fill="#0b1117" />
  ${gridLines.join('\n  ')}
  <text x="24" y="28" font-size="14" font-weight="700" fill="#f8fafc" font-family="sans-serif">${escXml(payload.title)}</text>
  <text x="${w - 24}" y="28" text-anchor="end" font-size="11" font-weight="700" fill="#22c55e" font-family="sans-serif">${escXml(metaBits || BRAND.name.toUpperCase())}</text>
  ${
    projected.length >= 2
      ? `<polyline fill="none" stroke="#22c55e" stroke-opacity="0.22" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" points="${polyPoints}" />
  <polyline fill="none" stroke="#22c55e" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" points="${polyPoints}" />`
      : ''
  }
  ${projected.length >= 3 ? `<circle cx="${midPt[0].toFixed(1)}" cy="${midPt[1].toFixed(1)}" r="4.5" fill="#0b1117" stroke="#38bdf8" stroke-width="2.5" />` : ''}
  <circle cx="${endPt[0].toFixed(1)}" cy="${endPt[1].toFixed(1)}" r="6" fill="#0b1117" stroke="#f59e0b" stroke-width="2.5" />
  <circle cx="${startPt[0].toFixed(1)}" cy="${startPt[1].toFixed(1)}" r="6.5" fill="#22c55e" stroke="#0b1117" stroke-width="2" />
  <text x="${(startPt[0] + 10).toFixed(1)}" y="${(startPt[1] + 4).toFixed(1)}" font-size="10" font-weight="700" fill="#dcfce7" font-family="sans-serif">START</text>
  <text x="24" y="${h - 18}" font-size="11" fill="#94a3b8" font-family="sans-serif">${escXml(footerText)}</text>
  <text x="${w - 24}" y="${h - 18}" text-anchor="end" font-size="10" fill="#64748b" font-family="sans-serif">${escXml(BRAND.name)} · N ↑</text>
</svg>`;
}

export async function renderRouteMapPng(payload: RouteMapPayload): Promise<{ bytes: Uint8Array; contentType: string }> {
  const svg = buildRouteMapSvg(payload);
  try {
    const { Resvg } = await import('@resvg/resvg-js');
    const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 1280 }, font: { loadSystemFonts: false } });
    return { bytes: resvg.render().asPng(), contentType: 'image/png' };
  } catch {
    return { bytes: Buffer.from(svg, 'utf8'), contentType: 'image/svg+xml' };
  }
}
