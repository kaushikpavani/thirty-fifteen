import type { AuditActor, ObservationRecord } from '@pedalcrew/coach-core';

export interface CanonicalObservationInput {
  type_code: string;
  start_at: string; // ISO-8601 timestamptz
  end_at?: string | null;
  local_date: string; // YYYY-MM-DD in rider timezone
  value_num?: number | null;
  value_json?: Record<string, unknown> | null;
  value_text?: string | null;
  value_bool?: boolean | null;
  unit?: string | null;
  original_value?: number | null;
  original_unit?: string | null;
  source: string;
  source_record_id?: string | null;
  device?: string | null;
  confidence: number; // 0..1
  dedupe_key: string;
  raw_payload?: Record<string, unknown> | null;
  raw_file_path?: string | null;
  metadata?: Record<string, unknown>;
  actor?: AuditActor;
  schema_version?: number;
}

export interface AdapterContext {
  defaultLocalDate: string; // YYYY-MM-DD
  defaultStartAt?: string; // ISO-8601
  actor?: AuditActor;
  device?: string | null;
  rawFilePath?: string | null;
}

export interface ObservationAdapter {
  source: string;
  normalize(payload: Record<string, unknown>, ctx: AdapterContext): CanonicalObservationInput[];
}

export interface UnitConversionRule {
  canonical_unit: string;
  units: Record<string, { scale: number; offset?: number }>;
  decimals?: number;
}

export const UNIT_CONVERSIONS: Record<string, UnitConversionRule> = {
  weight: {
    canonical_unit: 'kg',
    units: { kg: { scale: 1 }, lb: { scale: 0.45359237 }, lbs: { scale: 0.45359237 }, g: { scale: 0.001 } },
    decimals: 2,
  },
  weight_kg: {
    canonical_unit: 'kg',
    units: { kg: { scale: 1 }, lb: { scale: 0.45359237 }, lbs: { scale: 0.45359237 }, g: { scale: 0.001 } },
    decimals: 2,
  },
  lean_mass: {
    canonical_unit: 'kg',
    units: { kg: { scale: 1 }, lb: { scale: 0.45359237 }, lbs: { scale: 0.45359237 }, g: { scale: 0.001 } },
    decimals: 2,
  },
  body_fat_pct: {
    canonical_unit: '%',
    units: { '%': { scale: 1 }, pct: { scale: 1 } },
    decimals: 2,
  },
  hrv_rmssd: {
    canonical_unit: 'ms',
    units: { ms: { scale: 1 } },
    decimals: 1,
  },
  hrv_rmssd_ms: {
    canonical_unit: 'ms',
    units: { ms: { scale: 1 } },
    decimals: 1,
  },
  hrv_ms: {
    canonical_unit: 'ms',
    units: { ms: { scale: 1 } },
    decimals: 1,
  },
  resting_hr: {
    canonical_unit: 'bpm',
    units: { bpm: { scale: 1 } },
    decimals: 1,
  },
  resting_hr_bpm: {
    canonical_unit: 'bpm',
    units: { bpm: { scale: 1 } },
    decimals: 1,
  },
  sleep_hours: {
    canonical_unit: 'h',
    units: { h: { scale: 1 }, hr: { scale: 1 }, min: { scale: 1 / 60 }, s: { scale: 1 / 3600 } },
    decimals: 2,
  },
  sleep_session: {
    canonical_unit: 'min',
    units: { min: { scale: 1 }, h: { scale: 60 }, hr: { scale: 60 }, s: { scale: 1 / 60 } },
    decimals: 1,
  },
  glucose: {
    canonical_unit: 'mg/dL',
    units: { 'mg/dL': { scale: 1 }, 'mg/dl': { scale: 1 }, 'mmol/L': { scale: 18.0182 }, 'mmol/l': { scale: 18.0182 } },
    decimals: 1,
  },
  hydration_ml: {
    canonical_unit: 'ml',
    units: { ml: { scale: 1 }, L: { scale: 1000 }, l: { scale: 1000 }, oz: { scale: 29.5735 }, fl_oz: { scale: 29.5735 } },
    decimals: 0,
  },
  calories_kcal: {
    canonical_unit: 'kcal',
    units: { kcal: { scale: 1 }, cal: { scale: 1 }, kJ: { scale: 0.239006 } },
    decimals: 0,
  },
  carbs_g: {
    canonical_unit: 'g',
    units: { g: { scale: 1 }, oz: { scale: 28.3495 } },
    decimals: 1,
  },
  protein_g: {
    canonical_unit: 'g',
    units: { g: { scale: 1 }, oz: { scale: 28.3495 } },
    decimals: 1,
  },
  fat_g: {
    canonical_unit: 'g',
    units: { g: { scale: 1 }, oz: { scale: 28.3495 } },
    decimals: 1,
  },
  skin_temp_delta_c: {
    canonical_unit: 'C',
    units: { C: { scale: 1 }, F: { scale: 5 / 9 } },
    decimals: 2,
  },
};

export const DEFAULT_SOURCE_PRIORITIES: Record<string, { source_order: string[]; overlap_window_minutes: number }> = {
  hrv_rmssd: { source_order: ['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], overlap_window_minutes: 720 },
  hrv_rmssd_ms: { source_order: ['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], overlap_window_minutes: 720 },
  hrv_ms: { source_order: ['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], overlap_window_minutes: 720 },
  resting_hr: { source_order: ['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], overlap_window_minutes: 720 },
  resting_hr_bpm: { source_order: ['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], overlap_window_minutes: 720 },
  sleep_session: { source_order: ['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], overlap_window_minutes: 720 },
  sleep_hours: { source_order: ['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], overlap_window_minutes: 720 },
  sleep_score: { source_order: ['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], overlap_window_minutes: 720 },
  recovery_score: { source_order: ['whoop', 'oura', 'garmin', 'intervals_icu', 'manual'], overlap_window_minutes: 720 },
  readiness_score: { source_order: ['oura', 'whoop', 'garmin', 'intervals_icu', 'manual'], overlap_window_minutes: 720 },
  strain: { source_order: ['whoop', 'garmin', 'apple_health', 'manual'], overlap_window_minutes: 1440 },
  dexa_scan: { source_order: ['dexa', 'dexa_upload', 'manual'], overlap_window_minutes: 1440 },
  body_fat_pct: { source_order: ['dexa', 'dexa_upload', 'withings', 'garmin', 'apple_health', 'manual'], overlap_window_minutes: 1440 },
  lean_mass: { source_order: ['dexa', 'dexa_upload', 'withings', 'garmin', 'apple_health', 'manual'], overlap_window_minutes: 1440 },
  weight: { source_order: ['withings', 'dexa', 'dexa_upload', 'garmin', 'apple_health', 'manual'], overlap_window_minutes: 720 },
  weight_kg: { source_order: ['withings', 'dexa', 'dexa_upload', 'garmin', 'apple_health', 'manual'], overlap_window_minutes: 720 },
  glucose: { source_order: ['cgm', 'dexcom', 'libre', 'blood_lab', 'apple_health', 'manual'], overlap_window_minutes: 60 },
  blood_panel: { source_order: ['blood_lab', 'manual'], overlap_window_minutes: 1440 },
  steps: { source_order: ['garmin', 'apple_health', 'oura', 'whoop', 'manual'], overlap_window_minutes: 1440 },
  vo2max: { source_order: ['garmin', 'apple_health', 'intervals_icu', 'manual'], overlap_window_minutes: 1440 },
  body_battery: { source_order: ['garmin', 'manual'], overlap_window_minutes: 720 },
  stress_avg: { source_order: ['garmin', 'oura', 'whoop', 'manual'], overlap_window_minutes: 1440 },
  training_readiness: { source_order: ['garmin', 'oura', 'whoop', 'manual'], overlap_window_minutes: 720 },
  hrv_status: { source_order: ['garmin', 'whoop', 'oura', 'manual'], overlap_window_minutes: 720 },
  subjective_readiness: { source_order: ['manual'], overlap_window_minutes: 720 },
};

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function convertToCanonicalUnit(
  typeCode: string,
  value: number | null | undefined,
  unit?: string | null
): { value_num: number | null; unit: string | null; original_value: number | null; original_unit: string | null } {
  if (value == null || !Number.isFinite(value)) {
    return { value_num: null, unit: unit ?? null, original_value: null, original_unit: unit ?? null };
  }
  const rule = UNIT_CONVERSIONS[typeCode];
  if (!rule) {
    return { value_num: value, unit: unit ?? null, original_value: value, original_unit: unit ?? null };
  }
  const rawUnit = unit?.trim() || rule.canonical_unit;
  const factor = rule.units[rawUnit] ?? rule.units[rawUnit.toLowerCase()];
  if (!factor) {
    return { value_num: value, unit: rawUnit, original_value: value, original_unit: rawUnit };
  }
  const converted = value * factor.scale + (factor.offset ?? 0);
  const rounded = rule.decimals != null ? roundTo(converted, rule.decimals) : converted;
  return {
    value_num: rounded,
    unit: rule.canonical_unit,
    original_value: value,
    original_unit: rawUnit,
  };
}

export function sanitizeSource(raw?: string | null): string {
  const cleaned = (raw ?? 'manual').toLowerCase().trim().replace(/[^a-z0-9_]/g, '_');
  if (cleaned.length < 2) return 'manual';
  return cleaned.slice(0, 40);
}

export function normalizeConfidence(raw?: number | string | null, fallback = 0.8): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.min(1, raw));
  }
  if (typeof raw === 'string') {
    const k = raw.toLowerCase().trim();
    if (k === 'clinical') return 1.0;
    if (k === 'measured' || k === 'high') return 0.9;
    if (k === 'estimated' || k === 'medium') return 0.6;
    if (k === 'self_reported' || k === 'low') return 0.5;
  }
  return fallback;
}

export function deriveLocalDate(startAt: string, fallbackLocalDate: string): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(startAt)) {
    return startAt.slice(0, 10);
  }
  return fallbackLocalDate;
}

export function buildObservationDedupeKey(input: {
  source: string;
  type_code: string;
  source_record_id?: string | null;
  start_at: string;
  end_at?: string | null;
  local_date: string;
}): string {
  const src = sanitizeSource(input.source);
  if (input.source_record_id && input.source_record_id.trim()) {
    return `${src}:${input.type_code}:rec:${input.source_record_id.trim()}`;
  }
  const endPart = input.end_at ? `:${input.end_at}` : '';
  return `${src}:${input.type_code}:at:${input.local_date}:${input.start_at}${endPart}`;
}

export function observationsOverlap(
  a: Pick<ObservationRecord, 'start_at' | 'end_at' | 'local_date'>,
  b: Pick<ObservationRecord, 'start_at' | 'end_at' | 'local_date'>,
  overlapWindowMinutes = 720
): boolean {
  const aStart = Date.parse(a.start_at);
  const bStart = Date.parse(b.start_at);
  const aEnd = a.end_at ? Date.parse(a.end_at) : null;
  const bEnd = b.end_at ? Date.parse(b.end_at) : null;

  if (aEnd != null && bEnd != null && Number.isFinite(aStart) && Number.isFinite(bStart) && Number.isFinite(aEnd) && Number.isFinite(bEnd)) {
    return aStart < bEnd && bStart < aEnd;
  }
  if (a.local_date === b.local_date) return true;
  if (Number.isFinite(aStart) && Number.isFinite(bStart)) {
    return Math.abs(aStart - bStart) <= overlapWindowMinutes * 60_000;
  }
  return false;
}

/**
 * Given a set of overlapping observations of the same type_code, returns the id of the
 * single winner that should have is_primary = true.
 */
export function pickPrimaryObservationId(
  candidates: Array<Pick<ObservationRecord, 'id' | 'source' | 'confidence' | 'ingested_at' | 'start_at'>>,
  sourceOrder: string[]
): string | null {
  if (candidates.length === 0) return null;
  const rankOf = (source: string): number => {
    const idx = sourceOrder.indexOf(source);
    return idx >= 0 ? idx : Number.MAX_SAFE_INTEGER;
  };
  const sorted = [...candidates].sort((a, b) => {
    const rDiff = rankOf(a.source) - rankOf(b.source);
    if (rDiff !== 0) return rDiff;
    const cDiff = (b.confidence ?? 0) - (a.confidence ?? 0);
    if (cDiff !== 0) return cDiff;
    const aTime = Date.parse(a.ingested_at ?? a.start_at) || 0;
    const bTime = Date.parse(b.ingested_at ?? b.start_at) || 0;
    return bTime - aTime;
  });
  return sorted[0].id;
}

export function asNum(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

export function asStr(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}
