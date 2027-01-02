import { riderLocalDate } from './dates';
import { z } from 'zod';
import type {
  ActivityLap,
  ActivityRecord,
  DailyTrainingLoad,
  EventRecord,
  GoalRecord,
  MeasurementRecord,
  PowerCurvePoint,
  UnitSystem,
} from './types';
import { missingPowerCopy, partialCoverageCopy, round1, round2 } from './copy';

export const QueryEntitySchema = z.enum([
  'activities',
  'activity_laps',
  'power_curve',
  'measurements',
  'goals',
  'events',
  'daily_load',
]);

export const QueryAggSchema = z.enum([
  'count',
  'count_distinct_days',
  'sum',
  'avg',
  'min',
  'max',
  'p50',
  'p90',
  'latest',
  'first',
]);

export const DatePresetSchema = z.enum([
  'last_7d',
  'last_30d',
  'last_5w',
  'last_12w',
  'this_year',
  'last_year',
  'all_time',
]);

export const DateRangeSchema = z.union([
  z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ preset: DatePresetSchema }),
]);

export const WhereOpSchema = z.enum(['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'contains_tag']);

export const WhereClauseSchema = z.object({
  field: z.string().min(1).max(64),
  op: WhereOpSchema,
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number()]))]),
});

export const MetricSpecSchema = z.object({
  field: z.string().min(1).max(64),
  agg: QueryAggSchema,
});

export const GroupBySchema = z.enum(['none', 'day', 'week', 'month', 'year', 'source', 'tag', 'duration_s']);

export const QueryDataInputSchema = z.object({
  entity: QueryEntitySchema,
  metrics: z.array(MetricSpecSchema).min(1).max(6),
  filters: z
    .object({
      date_range: DateRangeSchema.optional(),
      where: z.array(WhereClauseSchema).max(12).optional(),
    })
    .optional(),
  group_by: GroupBySchema.optional().default('none'),
  fill_empty_buckets: z.boolean().optional(),
  compare_to: DateRangeSchema.optional(),
  sort: z.object({ field: z.string(), dir: z.enum(['asc', 'desc']).default('desc') }).optional(),
  limit: z.number().int().min(1).max(100).optional().default(50),
  cursor: z.string().optional(),
});

export type QueryDataInput = z.input<typeof QueryDataInputSchema>;
export type ParsedQueryDataInput = z.output<typeof QueryDataInputSchema>;

export interface CoverageReport {
  matched_records: number;
  records_with_metric: number;
  missing_metric: number;
  coverage_pct: number;
  available_channels: {
    power: number;
    hr: number;
    cadence: number;
    gps: number;
    rpe: number;
  };
}

export interface BucketStats {
  bucket_count: number;
  non_empty_buckets: number;
  avg_per_bucket: number;
  min_bucket: number;
  max_bucket: number;
  stddev: number;
  cv: number;
  consistency: 'consistent' | 'moderate' | 'variable' | 'insufficient';
  trend: 'up' | 'down' | 'flat' | 'insufficient';
}

export interface QuerySeriesPoint {
  bucket: string;
  values: Record<string, number | string | null>;
  count: number;
}

export interface QueryDataResult {
  status: 'ok' | 'partial_data' | 'no_data';
  no_data_reason: 'no_power_data' | 'no_hr_data' | 'no_cadence_data' | 'no_records' | null;
  coverage: CoverageReport;
  available_fallbacks: string[];
  coach_hint: string | null;
  summary: Record<string, number | string | null>;
  bucket_stats: BucketStats | null;
  series: QuerySeriesPoint[];
  comparison: {
    range: { from: string; to: string };
    summary: Record<string, number | string | null>;
    delta: Record<string, number | null>;
    pct_change: Record<string, number | null>;
  } | null;
  date_range_resolved: { from: string; to: string } | null;
}

export interface QueryDataset {
  activities?: ActivityRecord[];
  activity_laps?: ActivityLap[];
  power_curve?: PowerCurvePoint[];
  measurements?: MeasurementRecord[];
  goals?: GoalRecord[];
  events?: EventRecord[];
  daily_load?: DailyTrainingLoad[];
}

const POWER_FIELDS = new Set([
  'avg_power_w',
  'np_w',
  'if_ratio',
  'tss',
  'peak_5s_w',
  'peak_1m_w',
  'peak_5m_w',
  'peak_20m_w',
  'peak_60m_w',
  'eftp_w',
  'efficiency_factor',
  'aerobic_decoupling_pct',
  'watts',
]);

const HR_FIELDS = new Set(['avg_hr_bpm', 'max_hr_bpm', 'hr_tss', 'trimp']);
const CADENCE_FIELDS = new Set(['avg_cadence_rpm']);

const ALLOWED_COLUMNS: Record<z.infer<typeof QueryEntitySchema>, Set<string>> = {
  activities: new Set([
    'id', 'source', 'started_at', 'local_date', 'sport', 'indoor', 'title', 'tags',
    'duration_s', 'moving_s', 'distance_m', 'elevation_gain_m', 'avg_speed_mps', 'rpe',
    'has_power', 'has_hr', 'has_cadence', 'has_gps', 'has_rpe',
    'avg_power_w', 'np_w', 'if_ratio', 'tss',
    'peak_5s_w', 'peak_1m_w', 'peak_5m_w', 'peak_20m_w', 'peak_60m_w', 'eftp_w',
    'avg_hr_bpm', 'max_hr_bpm', 'hr_tss', 'trimp', 'avg_cadence_rpm',
    'efficiency_factor', 'aerobic_decoupling_pct', 'session_rpe_load', 'primary_load', 'load_method',
  ]),
  activity_laps: new Set(['id', 'activity_id', 'lap_index', 'duration_s', 'distance_m', 'avg_power_w', 'avg_hr_bpm', 'avg_cadence_rpm', 'lap_type']),
  power_curve: new Set(['activity_id', 'duration_s', 'watts']),
  measurements: new Set(['id', 'local_date', 'recorded_at', 'type_code', 'value', 'unit', 'text_value', 'source']),
  goals: new Set(['id', 'title', 'measure', 'baseline', 'target', 'deadline', 'priority', 'status']),
  events: new Set(['id', 'title', 'event_date', 'distance_m', 'elevation_gain_m', 'priority', 'status']),
  daily_load: new Set(['local_date', 'total_duration_s', 'total_distance_m', 'primary_load', 'load_method', 'ctl', 'atl', 'tsb']),
};

const TABLE_NAMES: Record<z.infer<typeof QueryEntitySchema>, string> = {
  activities: 'public.activities',
  activity_laps: 'public.activity_laps',
  power_curve: 'public.activity_power_curve',
  measurements: 'public.measurements',
  goals: 'public.goals',
  events: 'public.events',
  daily_load: 'public.daily_training_load',
};

const DATE_COL: Record<z.infer<typeof QueryEntitySchema>, string | null> = {
  activities: 'local_date',
  activity_laps: null,
  power_curve: null,
  measurements: 'local_date',
  goals: 'deadline',
  events: 'event_date',
  daily_load: 'local_date',
};

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ISO week Monday YYYY-MM-DD for a given YYYY-MM-DD date. */
export function isoWeekStart(isoDate: string): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function resolveDateRange(
  range: z.infer<typeof DateRangeSchema> | undefined,
  nowDate: string
): { from: string; to: string } | null {
  if (!range) return null;
  if ('from' in range) return { from: range.from, to: range.to };
  const year = Number(nowDate.slice(0, 4));
  switch (range.preset) {
    case 'last_7d':
      return { from: addDaysIso(nowDate, -6), to: nowDate };
    case 'last_30d':
      return { from: addDaysIso(nowDate, -29), to: nowDate };
    case 'last_5w': {
      // 5 complete ISO weeks ending in the week of nowDate
      const thisWeekStart = isoWeekStart(nowDate);
      return { from: addDaysIso(thisWeekStart, -28), to: nowDate };
    }
    case 'last_12w': {
      const thisWeekStart = isoWeekStart(nowDate);
      return { from: addDaysIso(thisWeekStart, -77), to: nowDate };
    }
    case 'this_year':
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    case 'last_year':
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
    case 'all_time':
      return null;
  }
}

/**
 * Compiles a validated QueryDataInput into a safe, parameterized SQL query scoped to userId.
 * Never interpolates user values or unvalidated identifiers.
 */
export function compileQueryToSql(
  rawInput: QueryDataInput,
  userId: string,
  nowDate: string
): { sql: string; params: unknown[] } {
  const input = QueryDataInputSchema.parse(rawInput);
  const allowed = ALLOWED_COLUMNS[input.entity];
  const table = TABLE_NAMES[input.entity];
  const dateCol = DATE_COL[input.entity];

  for (const m of input.metrics) {
    if (!allowed.has(m.field)) {
      throw new Error(`Invalid metric field "${m.field}" for entity "${input.entity}"`);
    }
  }
  for (const w of input.filters?.where ?? []) {
    if (!allowed.has(w.field)) {
      throw new Error(`Invalid filter field "${w.field}" for entity "${input.entity}"`);
    }
  }

  const params: unknown[] = [userId];
  const clauses: string[] = ['user_id = $1'];

  if (input.entity === 'activities') {
    clauses.push('is_primary = true');
  }

  const resolvedRange = resolveDateRange(input.filters?.date_range, nowDate);
  if (resolvedRange && dateCol) {
    params.push(resolvedRange.from, resolvedRange.to);
    clauses.push(`${dateCol} >= $${params.length - 1} and ${dateCol} <= $${params.length}`);
  }

  for (const w of input.filters?.where ?? []) {
    if (w.op === 'contains_tag') {
      params.push(String(w.value));
      clauses.push(`$${params.length} = any(${w.field})`);
    } else if (w.op === 'in') {
      params.push(Array.isArray(w.value) ? w.value : [w.value]);
      clauses.push(`${w.field} = any($${params.length})`);
    } else {
      const sqlOp =
        w.op === 'eq' ? '=' :
        w.op === 'neq' ? '!=' :
        w.op === 'gt' ? '>' :
        w.op === 'gte' ? '>=' :
        w.op === 'lt' ? '<' : '<=';
      params.push(w.value);
      clauses.push(`${w.field} ${sqlOp} $${params.length}`);
    }
  }

  const orderCol = dateCol ?? 'id';
  const sql = `select * from ${table} where ${clauses.join(' and ')} order by ${orderCol} desc limit 1000`;
  return { sql, params };
}

function matchesWhere(row: Record<string, unknown>, w: z.infer<typeof WhereClauseSchema>): boolean {
  const val = row[w.field];
  if (w.op === 'contains_tag') {
    return Array.isArray(val) && val.includes(String(w.value));
  }
  if (w.op === 'in') {
    const arr = Array.isArray(w.value) ? w.value : [w.value];
    return arr.includes(val as string | number);
  }
  if (val === null || val === undefined) return false;
  switch (w.op) {
    case 'eq':
      return val === w.value;
    case 'neq':
      return val !== w.value;
    case 'gt':
      return Number(val) > Number(w.value);
    case 'gte':
      return Number(val) >= Number(w.value);
    case 'lt':
      return Number(val) < Number(w.value);
    case 'lte':
      return Number(val) <= Number(w.value);
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

function computeAgg(rows: Record<string, unknown>[], spec: z.infer<typeof MetricSpecSchema>, dateCol: string | null): number | string | null {
  if (spec.agg === 'count') return rows.length;
  if (spec.agg === 'count_distinct_days') {
    const days = new Set<string>();
    for (const r of rows) {
      const v = r[spec.field] ?? (dateCol ? r[dateCol] : null);
      if (typeof v === 'string' && v.length >= 10) days.add(v.slice(0, 10));
    }
    return days.size;
  }

  const sortedByDate = dateCol
    ? [...rows].sort((a, b) => String(a[dateCol] ?? '').localeCompare(String(b[dateCol] ?? '')))
    : rows;

  if (spec.agg === 'latest') {
    for (let i = sortedByDate.length - 1; i >= 0; i--) {
      const v = sortedByDate[i][spec.field];
      if (v !== null && v !== undefined) return v as number | string;
    }
    return null;
  }
  if (spec.agg === 'first') {
    for (let i = 0; i < sortedByDate.length; i++) {
      const v = sortedByDate[i][spec.field];
      if (v !== null && v !== undefined) return v as number | string;
    }
    return null;
  }

  const nums = rows
    .map((r) => r[spec.field])
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  if (nums.length === 0) return null;
  switch (spec.agg) {
    case 'sum':
      return round2(nums.reduce((a, b) => a + b, 0));
    case 'avg':
      return round2(nums.reduce((a, b) => a + b, 0) / nums.length);
    case 'min':
      return round2(Math.min(...nums));
    case 'max':
      return round2(Math.max(...nums));
    case 'p50':
      return round2(percentile([...nums].sort((a, b) => a - b), 0.5));
    case 'p90':
      return round2(percentile([...nums].sort((a, b) => a - b), 0.9));
  }
}

function generateEmptyBuckets(
  groupBy: z.infer<typeof GroupBySchema>,
  range: { from: string; to: string }
): string[] {
  const buckets: string[] = [];
  if (groupBy === 'week') {
    let cur = isoWeekStart(range.from);
    const end = isoWeekStart(range.to);
    let guard = 0;
    while (cur <= end && guard < 200) {
      buckets.push(cur);
      cur = addDaysIso(cur, 7);
      guard++;
    }
  } else if (groupBy === 'month') {
    let y = Number(range.from.slice(0, 4));
    let m = Number(range.from.slice(5, 7));
    const endYm = range.to.slice(0, 7);
    let guard = 0;
    while (`${y}-${String(m).padStart(2, '0')}` <= endYm && guard < 120) {
      buckets.push(`${y}-${String(m).padStart(2, '0')}`);
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
      guard++;
    }
  } else if (groupBy === 'day') {
    let cur = range.from;
    let guard = 0;
    while (cur <= range.to && guard < 366) {
      buckets.push(cur);
      cur = addDaysIso(cur, 1);
      guard++;
    }
  }
  return buckets;
}

function bucketKeyForRow(row: Record<string, unknown>, groupBy: z.infer<typeof GroupBySchema>, dateCol: string | null): string[] {
  if (groupBy === 'none') return ['all'];
  if (groupBy === 'source') return [String(row.source ?? 'unknown')];
  if (groupBy === 'duration_s') return [String(row.duration_s ?? '0')];
  if (groupBy === 'tag') {
    const tags = Array.isArray(row.tags) && row.tags.length > 0 ? row.tags.map(String) : ['untagged'];
    return tags;
  }
  const d = dateCol ? String(row[dateCol] ?? '') : '';
  if (!d || d.length < 10) return ['unknown'];
  if (groupBy === 'day') return [d.slice(0, 10)];
  if (groupBy === 'week') return [isoWeekStart(d.slice(0, 10))];
  if (groupBy === 'month') return [d.slice(0, 7)];
  if (groupBy === 'year') return [d.slice(0, 4)];
  return ['all'];
}

function computeBucketStats(series: QuerySeriesPoint[], primaryKey: string): BucketStats | null {
  if (series.length === 0) return null;
  const vals = series.map((s) => {
    const v = s.values[primaryKey];
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  });
  const n = vals.length;
  const nonEmpty = series.filter((s) => s.count > 0).length;
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  const variance = vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
  const stddev = Math.sqrt(variance);
  const cv = mean > 0 ? stddev / mean : 0;

  let consistency: BucketStats['consistency'] = 'insufficient';
  if (n >= 3 && nonEmpty >= 2) {
    if (cv <= 0.2) consistency = 'consistent';
    else if (cv <= 0.4) consistency = 'moderate';
    else consistency = 'variable';
  }

  let trend: BucketStats['trend'] = 'insufficient';
  if (n >= 3) {
    const half = Math.floor(n / 2);
    const firstAvg = vals.slice(0, half).reduce((a, b) => a + b, 0) / half;
    const secondAvg = vals.slice(n - half).reduce((a, b) => a + b, 0) / half;
    const rel = firstAvg > 0 ? (secondAvg - firstAvg) / firstAvg : secondAvg > 0 ? 1 : 0;
    if (rel > 0.08) trend = 'up';
    else if (rel < -0.08) trend = 'down';
    else trend = 'flat';
  }

  return {
    bucket_count: n,
    non_empty_buckets: nonEmpty,
    avg_per_bucket: round1(mean),
    min_bucket: round1(Math.min(...vals)),
    max_bucket: round1(Math.max(...vals)),
    stddev: round1(stddev),
    cv: round2(cv),
    consistency,
    trend,
  };
}

export interface ExecuteQueryOptions {
  nowDate?: string;
  unitSystem?: UnitSystem;
}

/**
 * Executes a validated query_data request against loaded user rows with full
 * coverage reporting, empty-bucket filling, period comparisons, and graceful no-power handling.
 */
export function executeQueryData(
  rawInput: QueryDataInput,
  dataset: QueryDataset,
  options: ExecuteQueryOptions = {}
): QueryDataResult {
  const input = QueryDataInputSchema.parse(rawInput);
  const nowDate = options.nowDate ?? riderLocalDate();
  const dateCol = DATE_COL[input.entity];

  const allEntityRows = ((dataset[input.entity] ?? []) as unknown as Record<string, unknown>[]).filter((r) =>
    input.entity === 'activities' ? r.is_primary !== false : true
  );

  // Validate columns
  const allowed = ALLOWED_COLUMNS[input.entity];
  for (const m of input.metrics) {
    if (!allowed.has(m.field)) {
      throw new Error(`Invalid metric field "${m.field}" for entity "${input.entity}"`);
    }
  }
  for (const w of input.filters?.where ?? []) {
    if (!allowed.has(w.field)) {
      throw new Error(`Invalid filter field "${w.field}" for entity "${input.entity}"`);
    }
  }

  const resolvedRange = resolveDateRange(input.filters?.date_range, nowDate);
  const whereClauses = input.filters?.where ?? [];

  // Separate channel-specific where clauses (like peak_20m_w >= 250) from non-channel filters
  // so we can distinguish "no power data at all" from "0 rides reached 250W".
  const primaryMetricField = input.metrics[0].field;
  const asksForPower =
    POWER_FIELDS.has(primaryMetricField) ||
    input.entity === 'power_curve' ||
    whereClauses.some((w) => POWER_FIELDS.has(w.field));
  const asksForHr =
    HR_FIELDS.has(primaryMetricField) || whereClauses.some((w) => HR_FIELDS.has(w.field));
  const asksForCadence =
    CADENCE_FIELDS.has(primaryMetricField) || whereClauses.some((w) => CADENCE_FIELDS.has(w.field));

  const filterByRange = (rows: Record<string, unknown>[], range: { from: string; to: string } | null) => {
    if (!range || !dateCol) return rows;
    return rows.filter((r) => {
      const d = String(r[dateCol] ?? '').slice(0, 10);
      return d >= range.from && d <= range.to;
    });
  };

  const rangeRows = filterByRange(allEntityRows, resolvedRange);
  const nonChannelWhere = whereClauses.filter(
    (w) => !POWER_FIELDS.has(w.field) && !HR_FIELDS.has(w.field) && !CADENCE_FIELDS.has(w.field)
  );
  const baseMatchedRows = rangeRows.filter((r) => nonChannelWhere.every((w) => matchesWhere(r, w)));
  const matchedRows = rangeRows.filter((r) => whereClauses.every((w) => matchesWhere(r, w)));

  // Channel availability across baseMatchedRows (or activities when entity is activities)
  const channelPool = input.entity === 'activities' ? baseMatchedRows : ((dataset.activities ?? []) as unknown as Record<string, unknown>[]);
  const availableChannels = {
    power: channelPool.filter((r) => r.has_power === true || (typeof r.avg_power_w === 'number' && r.avg_power_w > 0)).length,
    hr: channelPool.filter((r) => r.has_hr === true || (typeof r.avg_hr_bpm === 'number' && r.avg_hr_bpm > 0)).length,
    cadence: channelPool.filter((r) => r.has_cadence === true || (typeof r.avg_cadence_rpm === 'number' && r.avg_cadence_rpm > 0)).length,
    gps: channelPool.filter((r) => r.has_gps === true || (typeof r.distance_m === 'number' && r.distance_m > 0)).length,
    rpe: channelPool.filter((r) => r.has_rpe === true || (typeof r.rpe === 'number' && r.rpe > 0)).length,
  };

  const availableFallbacks: string[] = [];
  if (channelPool.length > 0) {
    availableFallbacks.push('duration_s');
    if (availableChannels.gps > 0) availableFallbacks.push('distance_m', 'avg_speed_mps');
    if (availableChannels.hr > 0) availableFallbacks.push('avg_hr_bpm');
    if (availableChannels.rpe > 0) availableFallbacks.push('rpe', 'session_rpe_load');
  }

  // Determine how many records actually have the requested metric
  const hasMetricValue = (r: Record<string, unknown>) => {
    if (asksForPower && input.entity === 'activities') {
      return r.has_power === true || (r[primaryMetricField] != null && Number(r[primaryMetricField]) > 0);
    }
    if (asksForHr && input.entity === 'activities') {
      return r.has_hr === true || (r[primaryMetricField] != null && Number(r[primaryMetricField]) > 0);
    }
    if (input.metrics[0].agg === 'count' || input.metrics[0].agg === 'count_distinct_days') {
      return true;
    }
    return r[primaryMetricField] !== null && r[primaryMetricField] !== undefined;
  };

  const recordsWithMetric = baseMatchedRows.filter(hasMetricValue).length;
  const totalMatched = baseMatchedRows.length;
  const missingMetric = Math.max(0, totalMatched - recordsWithMetric);
  const coveragePct = totalMatched > 0 ? Math.round((recordsWithMetric / totalMatched) * 100) : 0;

  const coverage: CoverageReport = {
    matched_records: totalMatched,
    records_with_metric: recordsWithMetric,
    missing_metric: missingMetric,
    coverage_pct: coveragePct,
    available_channels: availableChannels,
  };

  // Detect no_data vs partial_data vs ok
  if (asksForPower && availableChannels.power === 0 && channelPool.length > 0) {
    return {
      status: 'no_data',
      no_data_reason: 'no_power_data',
      coverage,
      available_fallbacks: availableFallbacks,
      coach_hint: missingPowerCopy(availableFallbacks),
      summary: {},
      bucket_stats: null,
      series: [],
      comparison: null,
      date_range_resolved: resolvedRange,
    };
  }
  if (asksForHr && availableChannels.hr === 0 && channelPool.length > 0) {
    return {
      status: 'no_data',
      no_data_reason: 'no_hr_data',
      coverage,
      available_fallbacks: availableFallbacks,
      coach_hint: 'No heart-rate data is recorded for these rides yet. You can still look at ride time, distance, or perceived effort.',
      summary: {},
      bucket_stats: null,
      series: [],
      comparison: null,
      date_range_resolved: resolvedRange,
    };
  }
  if (asksForCadence && availableChannels.cadence === 0 && channelPool.length > 0) {
    return {
      status: 'no_data',
      no_data_reason: 'no_cadence_data',
      coverage,
      available_fallbacks: availableFallbacks,
      coach_hint: 'No cadence data is recorded for these rides yet.',
      summary: {},
      bucket_stats: null,
      series: [],
      comparison: null,
      date_range_resolved: resolvedRange,
    };
  }
  if (totalMatched === 0) {
    return {
      status: 'no_data',
      no_data_reason: 'no_records',
      coverage,
      available_fallbacks: availableFallbacks,
      coach_hint: 'No matching records found in this date range.',
      summary: {},
      bucket_stats: null,
      series: [],
      comparison: null,
      date_range_resolved: resolvedRange,
    };
  }

  // Compute summary metrics over matchedRows
  const summary: Record<string, number | string | null> = {};
  for (const m of input.metrics) {
    const key = `${m.agg}_${m.field}`;
    summary[key] = computeAgg(matchedRows, m, dateCol);
  }

  // Compute grouped series
  const series: QuerySeriesPoint[] = [];
  let bucketStats: BucketStats | null = null;
  const fillEmpty =
    input.fill_empty_buckets ?? (input.group_by === 'week' || input.group_by === 'month');

  if (input.group_by !== 'none') {
    const grouped = new Map<string, Record<string, unknown>[]>();
    if (fillEmpty && resolvedRange && (input.group_by === 'week' || input.group_by === 'month' || input.group_by === 'day')) {
      for (const b of generateEmptyBuckets(input.group_by, resolvedRange)) {
        grouped.set(b, []);
      }
    }
    for (const r of matchedRows) {
      for (const key of bucketKeyForRow(r, input.group_by, dateCol)) {
        const list = grouped.get(key) ?? [];
        list.push(r);
        grouped.set(key, list);
      }
    }
    const keys = [...grouped.keys()].sort();
    for (const bucket of keys.slice(0, input.limit)) {
      const bRows = grouped.get(bucket) ?? [];
      const values: Record<string, number | string | null> = {};
      for (const m of input.metrics) {
        const key = `${m.agg}_${m.field}`;
        const v = computeAgg(bRows, m, dateCol);
        values[key] = v === null && (m.agg === 'sum' || m.agg === 'count' || m.agg === 'count_distinct_days') ? 0 : v;
      }
      series.push({ bucket, values, count: bRows.length });
    }
    const primaryKey = `${input.metrics[0].agg}_${input.metrics[0].field}`;
    bucketStats = computeBucketStats(series, primaryKey);
  }

  // Period comparison
  let comparison: QueryDataResult['comparison'] = null;
  if (input.compare_to) {
    const cmpRange = resolveDateRange(input.compare_to, nowDate);
    if (cmpRange) {
      const cmpRows = filterByRange(allEntityRows, cmpRange).filter((r) =>
        whereClauses.every((w) => matchesWhere(r, w))
      );
      const cmpSummary: Record<string, number | string | null> = {};
      const delta: Record<string, number | null> = {};
      const pctChange: Record<string, number | null> = {};
      for (const m of input.metrics) {
        const key = `${m.agg}_${m.field}`;
        const prev = computeAgg(cmpRows, m, dateCol);
        const cur = summary[key];
        cmpSummary[key] = prev;
        if (typeof cur === 'number' && typeof prev === 'number') {
          delta[key] = round2(cur - prev);
          pctChange[key] = prev !== 0 ? round1(((cur - prev) / prev) * 100) : null;
        } else {
          delta[key] = null;
          pctChange[key] = null;
        }
      }
      comparison = { range: cmpRange, summary: cmpSummary, delta, pct_change: pctChange };
    }
  }

  const isPartial = totalMatched > 0 && recordsWithMetric > 0 && recordsWithMetric < totalMatched;
  const metricLabel = asksForPower ? 'power' : asksForHr ? 'heart rate' : primaryMetricField;
  const coachHint = isPartial ? partialCoverageCopy(recordsWithMetric, totalMatched, metricLabel) : null;

  return {
    status: isPartial ? 'partial_data' : 'ok',
    no_data_reason: null,
    coverage,
    available_fallbacks: availableFallbacks,
    coach_hint: coachHint,
    summary,
    bucket_stats: bucketStats,
    series,
    comparison,
    date_range_resolved: resolvedRange,
  };
}
