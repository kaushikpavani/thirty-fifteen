import { gunzipSync } from 'fflate';
import { Decoder, Stream } from '@garmin/fitsdk';

export type ActivityFileFormat = 'fit' | 'gpx' | 'tcx';

export interface ActivityStreamsPayload {
  time_s?: number[];
  power_w?: Array<number | null>;
  hr_bpm?: Array<number | null>;
  cadence_rpm?: Array<number | null>;
  speed_mps?: Array<number | null>;
  altitude_m?: Array<number | null>;
  lat?: Array<number | null>;
  lng?: Array<number | null>;
}

export interface ParsedActivityFile {
  format: ActivityFileFormat;
  rawBytes: Uint8Array;
  started_at: string;
  local_date: string;
  title?: string;
  sport: string;
  indoor: boolean;
  duration_s: number;
  moving_s: number;
  distance_m: number | null;
  elevation_gain_m: number | null;
  avg_power_w: number | null;
  np_w: number | null;
  max_power_w: number | null;
  avg_hr_bpm: number | null;
  max_hr_bpm: number | null;
  avg_cadence_rpm: number | null;
  calories: number | null;
  has_gps: boolean;
  power_stream: number[] | null;
  hr_stream: number[] | null;
  cadence_stream: number[] | null;
  streams: ActivityStreamsPayload;
  sample_count: number;
}

const MAX_DECOMPRESSED_BYTES = 15 * 1024 * 1024; // 15 MB safety limit
const SEMICIRCLE_TO_DEG = 180 / Math.pow(2, 31);

function isGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

export function decodeBase64ActivityBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const raw = new Uint8Array(Buffer.from(cleaned, 'base64'));
  return maybeDecompressBytes(raw);
}

export function maybeDecompressBytes(bytes: Uint8Array): Uint8Array {
  if (bytes.length > MAX_DECOMPRESSED_BYTES) {
    throw new Error(`Activity file too large (max ${Math.round(MAX_DECOMPRESSED_BYTES / 1024 / 1024)} MB).`);
  }
  if (!isGzip(bytes)) return bytes;
  const out = gunzipSync(bytes);
  if (out.length > MAX_DECOMPRESSED_BYTES) {
    throw new Error(`Decompressed activity file too large (max ${Math.round(MAX_DECOMPRESSED_BYTES / 1024 / 1024)} MB).`);
  }
  return out;
}

export function detectActivityFileFormat(bytes: Uint8Array, hint?: string): ActivityFileFormat {
  if (bytes.length >= 12) {
    const sig = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (sig === '.FIT') return 'fit';
  }
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 512)).toLowerCase();
  if (head.includes('<gpx')) return 'gpx';
  if (head.includes('<trainingcenterdatabase')) return 'tcx';
  if (hint === 'fit' || hint === 'gpx' || hint === 'tcx') return hint;
  throw new Error('Unrecognized activity file format. Supported formats: .fit, .gpx, .tcx (raw or gzipped).');
}

function isoDateInTz(date: Date, timezone = 'America/Los_Angeles'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function toFiniteNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function roundNum(v: number, digits = 2): number {
  const m = Math.pow(10, digits);
  return Math.round(v * m) / m;
}

function buildCompactStreams(samples: Array<{
  time_s: number;
  power_w: number | null;
  hr_bpm: number | null;
  cadence_rpm: number | null;
  speed_mps: number | null;
  altitude_m: number | null;
  lat: number | null;
  lng: number | null;
}>): {
  streams: ActivityStreamsPayload;
  power_stream: number[] | null;
  hr_stream: number[] | null;
  cadence_stream: number[] | null;
  has_gps: boolean;
} {
  if (samples.length === 0) {
    return { streams: {}, power_stream: null, hr_stream: null, cadence_stream: null, has_gps: false };
  }
  const hasPower = samples.some((s) => s.power_w != null && s.power_w > 0);
  const hasHr = samples.some((s) => s.hr_bpm != null && s.hr_bpm > 30);
  const hasCad = samples.some((s) => s.cadence_rpm != null && s.cadence_rpm > 0);
  const hasSpeed = samples.some((s) => s.speed_mps != null && s.speed_mps >= 0);
  const hasAlt = samples.some((s) => s.altitude_m != null);
  const hasGps = samples.some((s) => s.lat != null && s.lng != null);

  const streams: ActivityStreamsPayload = {
    time_s: samples.map((s) => Math.round(s.time_s)),
  };
  if (hasPower) streams.power_w = samples.map((s) => (s.power_w != null ? Math.round(s.power_w) : null));
  if (hasHr) streams.hr_bpm = samples.map((s) => (s.hr_bpm != null ? Math.round(s.hr_bpm) : null));
  if (hasCad) streams.cadence_rpm = samples.map((s) => (s.cadence_rpm != null ? Math.round(s.cadence_rpm) : null));
  if (hasSpeed) streams.speed_mps = samples.map((s) => (s.speed_mps != null ? roundNum(s.speed_mps, 2) : null));
  if (hasAlt) streams.altitude_m = samples.map((s) => (s.altitude_m != null ? roundNum(s.altitude_m, 1) : null));
  if (hasGps) {
    streams.lat = samples.map((s) => (s.lat != null ? roundNum(s.lat, 5) : null));
    streams.lng = samples.map((s) => (s.lng != null ? roundNum(s.lng, 5) : null));
  }

  return {
    streams,
    power_stream: hasPower ? samples.map((s) => (s.power_w != null && s.power_w >= 0 ? s.power_w : 0)) : null,
    hr_stream: hasHr ? samples.map((s) => (s.hr_bpm != null && s.hr_bpm > 30 ? s.hr_bpm : 0)).filter((v) => v > 0) : null,
    cadence_stream: hasCad ? samples.map((s) => (s.cadence_rpm != null && s.cadence_rpm > 0 ? s.cadence_rpm : 0)).filter((v) => v > 0) : null,
    has_gps: hasGps,
  };
}

function parseFitBytes(bytes: Uint8Array, timezone: string): ParsedActivityFile {
  const stream = Stream.fromByteArray(bytes);
  const decoder = new Decoder(stream);
  if (!decoder.isFIT()) {
    throw new Error('Invalid FIT file header.');
  }
  const { messages, errors } = decoder.read({
    applyScaleAndOffset: true,
    expandSubFields: true,
    expandComponents: true,
    convertTypesToStrings: true,
    convertDateTimesToDates: true,
    mergeHeartRates: true,
  });

  if (errors && errors.length > 0 && (!messages.recordMesgs || messages.recordMesgs.length === 0) && (!messages.sessionMesgs || messages.sessionMesgs.length === 0)) {
    throw new Error(`FIT decode failed: ${String(errors[0])}`);
  }

  const sessions = (messages.sessionMesgs ?? []) as Array<Record<string, unknown>>;
  const records = (messages.recordMesgs ?? []) as Array<Record<string, unknown>>;
  const session = sessions[0] ?? {};

  const startRaw = (session.startTime ?? records[0]?.timestamp) as Date | string | undefined;
  const startDate = startRaw instanceof Date ? startRaw : startRaw ? new Date(startRaw) : new Date();
  const validStart = Number.isFinite(startDate.getTime()) ? startDate : new Date();
  const startMs = validStart.getTime();

  const samples: Array<{
    time_s: number;
    power_w: number | null;
    hr_bpm: number | null;
    cadence_rpm: number | null;
    speed_mps: number | null;
    altitude_m: number | null;
    lat: number | null;
    lng: number | null;
  }> = [];

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const ts = r.timestamp instanceof Date ? r.timestamp.getTime() : null;
    const timeS = ts != null && Number.isFinite(ts) ? Math.max(0, (ts - startMs) / 1000) : i;
    const latRaw = toFiniteNumber(r.positionLat);
    const lngRaw = toFiniteNumber(r.positionLong);
    const lat = latRaw != null ? (Math.abs(latRaw) > 180 ? latRaw * SEMICIRCLE_TO_DEG : latRaw) : null;
    const lng = lngRaw != null ? (Math.abs(lngRaw) > 180 ? lngRaw * SEMICIRCLE_TO_DEG : lngRaw) : null;

    samples.push({
      time_s: timeS,
      power_w: toFiniteNumber(r.power),
      hr_bpm: toFiniteNumber(r.heartRate),
      cadence_rpm: toFiniteNumber(r.cadence),
      speed_mps: toFiniteNumber(r.enhancedSpeed ?? r.speed),
      altitude_m: toFiniteNumber(r.enhancedAltitude ?? r.altitude),
      lat: lat != null && Math.abs(lat) <= 90 ? lat : null,
      lng: lng != null && Math.abs(lng) <= 180 ? lng : null,
    });
  }

  const built = buildCompactStreams(samples);

  const sessionTimer = toFiniteNumber(session.totalTimerTime);
  const sessionElapsed = toFiniteNumber(session.totalElapsedTime);
  const streamDuration = samples.length > 1 ? Math.round(samples[samples.length - 1].time_s - samples[0].time_s) : samples.length;
  const durationS = Math.max(60, Math.round(sessionTimer ?? sessionElapsed ?? streamDuration ?? 60));
  const movingS = Math.max(60, Math.round(sessionTimer ?? durationS));

  const distanceM = toFiniteNumber(session.totalDistance) ?? (() => {
    const lastDist = records.length > 0 ? toFiniteNumber(records[records.length - 1].distance) : null;
    return lastDist;
  })();

  const elevGainM = toFiniteNumber(session.totalAscent) ?? computeElevationGain(samples.map((s) => s.altitude_m));

  const sportRaw = String(session.sport ?? 'cycling').toLowerCase();
  const subSportRaw = String(session.subSport ?? '').toLowerCase();
  const indoor = subSportRaw.includes('indoor') || subSportRaw.includes('virtual') || (!built.has_gps && distanceM == null);

  return {
    format: 'fit',
    rawBytes: bytes,
    started_at: validStart.toISOString(),
    local_date: isoDateInTz(validStart, timezone),
    sport: sportRaw.includes('cycl') || sportRaw.includes('bik') ? 'cycling' : sportRaw,
    indoor,
    duration_s: durationS,
    moving_s: movingS,
    distance_m: distanceM != null ? roundNum(distanceM, 1) : null,
    elevation_gain_m: elevGainM != null ? roundNum(elevGainM, 1) : null,
    avg_power_w: toFiniteNumber(session.avgPower),
    np_w: toFiniteNumber(session.normalizedPower),
    max_power_w: toFiniteNumber(session.maxPower),
    avg_hr_bpm: toFiniteNumber(session.avgHeartRate),
    max_hr_bpm: toFiniteNumber(session.maxHeartRate),
    avg_cadence_rpm: toFiniteNumber(session.avgCadence),
    calories: toFiniteNumber(session.totalCalories),
    has_gps: built.has_gps,
    power_stream: built.power_stream,
    hr_stream: built.hr_stream,
    cadence_stream: built.cadence_stream,
    streams: built.streams,
    sample_count: samples.length,
  };
}

function computeElevationGain(altitudes: Array<number | null>): number | null {
  let gain = 0;
  let prev: number | null = null;
  let seen = 0;
  for (const a of altitudes) {
    if (a == null) continue;
    seen++;
    if (prev != null && a - prev > 0.3) {
      gain += a - prev;
    }
    prev = a;
  }
  return seen >= 2 ? roundNum(gain, 1) : null;
}

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function extractTagNumber(block: string, tagPattern: string): number | null {
  const re = new RegExp(`<(?:[a-z0-9_]+:)?${tagPattern}[^>]*>([^<]+)</`, 'i');
  const m = re.exec(block);
  return m ? toFiniteNumber(m[1].trim()) : null;
}

function extractTagText(block: string, tagPattern: string): string | null {
  const re = new RegExp(`<(?:[a-z0-9_]+:)?${tagPattern}[^>]*>([^<]+)</`, 'i');
  const m = re.exec(block);
  return m ? m[1].trim() : null;
}

function parseGpxBytes(bytes: Uint8Array, timezone: string): ParsedActivityFile {
  const xml = new TextDecoder('utf-8').decode(bytes);
  const name = extractTagText(xml, 'name') ?? undefined;
  const trkptRe = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi;

  const samples: Array<{
    time_s: number;
    power_w: number | null;
    hr_bpm: number | null;
    cadence_rpm: number | null;
    speed_mps: number | null;
    altitude_m: number | null;
    lat: number | null;
    lng: number | null;
  }> = [];

  let firstMs: number | null = null;
  let lastMs: number | null = null;
  let prevLat: number | null = null;
  let prevLng: number | null = null;
  let prevMs: number | null = null;
  let totalDist = 0;

  let m: RegExpExecArray | null;
  while ((m = trkptRe.exec(xml)) !== null) {
    const attrs = m[1];
    const body = m[2];
    const latM = /lat=["']([^"']+)["']/i.exec(attrs);
    const lonM = /lon=["']([^"']+)["']/i.exec(attrs);
    const lat = latM ? toFiniteNumber(latM[1]) : null;
    const lng = lonM ? toFiniteNumber(lonM[1]) : null;
    const timeText = extractTagText(body, 'time');
    const ms = timeText ? Date.parse(timeText) : NaN;
    if (Number.isFinite(ms)) {
      if (firstMs == null) firstMs = ms;
      lastMs = ms;
    }
    let speedMps: number | null = null;
    if (lat != null && lng != null && prevLat != null && prevLng != null) {
      const seg = haversineM(prevLat, prevLng, lat, lng);
      totalDist += seg;
      if (Number.isFinite(ms) && prevMs != null && ms > prevMs) {
        speedMps = seg / ((ms - prevMs) / 1000);
      }
    }
    if (lat != null && lng != null) {
      prevLat = lat;
      prevLng = lng;
    }
    if (Number.isFinite(ms)) prevMs = ms;

    samples.push({
      time_s: firstMs != null && Number.isFinite(ms) ? Math.max(0, (ms - firstMs) / 1000) : samples.length,
      power_w: extractTagNumber(body, '(?:power|watts)'),
      hr_bpm: extractTagNumber(body, 'hr'),
      cadence_rpm: extractTagNumber(body, 'cad'),
      speed_mps: speedMps,
      altitude_m: extractTagNumber(body, 'ele'),
      lat,
      lng,
    });
  }

  const startDate = firstMs != null ? new Date(firstMs) : new Date();
  const durationS = Math.max(
    60,
    firstMs != null && lastMs != null && lastMs > firstMs ? Math.round((lastMs - firstMs) / 1000) : samples.length
  );
  const built = buildCompactStreams(samples);

  return {
    format: 'gpx',
    rawBytes: bytes,
    started_at: startDate.toISOString(),
    local_date: isoDateInTz(startDate, timezone),
    title: name,
    sport: 'cycling',
    indoor: !built.has_gps,
    duration_s: durationS,
    moving_s: durationS,
    distance_m: totalDist > 0 ? roundNum(totalDist, 1) : null,
    elevation_gain_m: computeElevationGain(samples.map((s) => s.altitude_m)),
    avg_power_w: null,
    np_w: null,
    max_power_w: null,
    avg_hr_bpm: null,
    max_hr_bpm: null,
    avg_cadence_rpm: null,
    calories: null,
    has_gps: built.has_gps,
    power_stream: built.power_stream,
    hr_stream: built.hr_stream,
    cadence_stream: built.cadence_stream,
    streams: built.streams,
    sample_count: samples.length,
  };
}

function parseTcxBytes(bytes: Uint8Array, timezone: string): ParsedActivityFile {
  const xml = new TextDecoder('utf-8').decode(bytes);
  const tpRe = /<Trackpoint\b[^>]*>([\s\S]*?)<\/Trackpoint>/gi;

  const samples: Array<{
    time_s: number;
    power_w: number | null;
    hr_bpm: number | null;
    cadence_rpm: number | null;
    speed_mps: number | null;
    altitude_m: number | null;
    lat: number | null;
    lng: number | null;
  }> = [];

  let firstMs: number | null = null;
  let lastMs: number | null = null;
  let maxDist: number | null = null;

  let m: RegExpExecArray | null;
  while ((m = tpRe.exec(xml)) !== null) {
    const body = m[1];
    const timeText = extractTagText(body, 'Time');
    const ms = timeText ? Date.parse(timeText) : NaN;
    if (Number.isFinite(ms)) {
      if (firstMs == null) firstMs = ms;
      lastMs = ms;
    }
    const dist = extractTagNumber(body, 'DistanceMeters');
    if (dist != null) maxDist = dist;
    const hrBlock = /<HeartRateBpm[^>]*>([\s\S]*?)<\/HeartRateBpm>/i.exec(body);
    const hr = hrBlock ? extractTagNumber(hrBlock[1], 'Value') : null;

    samples.push({
      time_s: firstMs != null && Number.isFinite(ms) ? Math.max(0, (ms - firstMs) / 1000) : samples.length,
      power_w: extractTagNumber(body, 'Watts'),
      hr_bpm: hr,
      cadence_rpm: extractTagNumber(body, 'Cadence'),
      speed_mps: extractTagNumber(body, 'Speed'),
      altitude_m: extractTagNumber(body, 'AltitudeMeters'),
      lat: extractTagNumber(body, 'LatitudeDegrees'),
      lng: extractTagNumber(body, 'LongitudeDegrees'),
    });
  }

  const startDate = firstMs != null ? new Date(firstMs) : new Date();
  const durationS = Math.max(
    60,
    firstMs != null && lastMs != null && lastMs > firstMs ? Math.round((lastMs - firstMs) / 1000) : samples.length
  );
  const calories = extractTagNumber(xml, 'Calories');
  const built = buildCompactStreams(samples);

  return {
    format: 'tcx',
    rawBytes: bytes,
    started_at: startDate.toISOString(),
    local_date: isoDateInTz(startDate, timezone),
    sport: 'cycling',
    indoor: !built.has_gps,
    duration_s: durationS,
    moving_s: durationS,
    distance_m: maxDist != null ? roundNum(maxDist, 1) : null,
    elevation_gain_m: computeElevationGain(samples.map((s) => s.altitude_m)),
    avg_power_w: null,
    np_w: null,
    max_power_w: null,
    avg_hr_bpm: null,
    max_hr_bpm: null,
    avg_cadence_rpm: null,
    calories: calories != null ? Math.round(calories) : null,
    has_gps: built.has_gps,
    power_stream: built.power_stream,
    hr_stream: built.hr_stream,
    cadence_stream: built.cadence_stream,
    streams: built.streams,
    sample_count: samples.length,
  };
}

export function parseActivityFileBytes(
  rawOrGzippedBytes: Uint8Array,
  options: { formatHint?: string; timezone?: string } = {}
): ParsedActivityFile {
  const bytes = maybeDecompressBytes(rawOrGzippedBytes);
  const format = detectActivityFileFormat(bytes, options.formatHint);
  const tz = options.timezone ?? 'America/Los_Angeles';
  if (format === 'fit') return parseFitBytes(bytes, tz);
  if (format === 'gpx') return parseGpxBytes(bytes, tz);
  return parseTcxBytes(bytes, tz);
}

/**
 * Silent fallback effort estimate when neither power, HR, nor RPE exists.
 * Uses duration, average speed, and climbing rate so riders without sensors still get a useful
 * training-load signal without ever being prompted about missing sensors.
 */
export function estimateSilentEffortFromGeometry(input: {
  duration_s: number;
  distance_m?: number | null;
  elevation_gain_m?: number | null;
}): { estimated_rpe: number; session_rpe_load: number } | null {
  if (!Number.isFinite(input.duration_s) || input.duration_s < 300) return null;
  const hours = input.duration_s / 3600;
  let rpe = 5; // moderate aerobic default
  if (input.distance_m && input.distance_m > 0) {
    const kph = (input.distance_m / 1000) / hours;
    if (kph >= 32) rpe = 7;
    else if (kph >= 27) rpe = 6;
    else if (kph <= 18) rpe = 4;
  }
  if (input.elevation_gain_m && input.elevation_gain_m > 0) {
    const vamPerHour = input.elevation_gain_m / hours;
    if (vamPerHour >= 600) rpe = Math.min(8, rpe + 2);
    else if (vamPerHour >= 300) rpe = Math.min(8, rpe + 1);
  }
  const load = Math.round((input.duration_s / 60) * rpe * 10) / 10;
  return { estimated_rpe: rpe, session_rpe_load: load };
}
