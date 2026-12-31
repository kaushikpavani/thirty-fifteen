import { describe, expect, it } from 'vitest';
import {
  compileQueryToSql,
  executeQueryData,
  formatWeeklyHoursCopy,
} from '../src/index';
import type { ActivityRecord, MeasurementRecord } from '../src/index';

function makeAct(overrides: Partial<ActivityRecord> & { id: string; local_date: string }): ActivityRecord {
  return {
    user_id: 'u1',
    source: 'intervals_icu',
    is_primary: true,
    started_at: `${overrides.local_date}T16:00:00Z`,
    sport: 'cycling',
    indoor: false,
    tags: [],
    duration_s: 3600,
    distance_m: 32000,
    has_power: false,
    has_hr: false,
    has_cadence: false,
    has_gps: true,
    has_rpe: false,
    load_method: 'none',
    ...overrides,
  };
}

// Fixture A — Power + HR rider
const fixtureAActivities: ActivityRecord[] = [
  // 6 rides with peak_20m_w >= 250, 2 on the same day (2026-08-10) -> 5 distinct days
  makeAct({ id: 'p1', local_date: '2026-06-05', has_power: true, has_hr: true, avg_power_w: 225, peak_20m_w: 255, avg_hr_bpm: 158, distance_m: 90000 }),
  makeAct({ id: 'p2', local_date: '2026-07-12', has_power: true, has_hr: true, avg_power_w: 230, peak_20m_w: 266, avg_hr_bpm: 162, distance_m: 85000 }),
  makeAct({ id: 'p3', local_date: '2026-08-10', has_power: true, has_hr: true, avg_power_w: 220, peak_20m_w: 252, avg_hr_bpm: 155 }),
  makeAct({ id: 'p4', local_date: '2026-08-10', has_power: true, has_hr: true, avg_power_w: 228, peak_20m_w: 258, avg_hr_bpm: 160 }),
  makeAct({ id: 'p5', local_date: '2026-09-18', has_power: true, has_hr: true, avg_power_w: 235, peak_20m_w: 261, avg_hr_bpm: 161 }),
  makeAct({ id: 'p6', local_date: '2026-10-04', has_power: true, has_hr: true, avg_power_w: 224, peak_20m_w: 251, avg_hr_bpm: 156 }),
  // 2025 best 20m = 248W
  makeAct({ id: 'p2025', local_date: '2025-07-20', has_power: true, has_hr: true, avg_power_w: 215, peak_20m_w: 248, avg_hr_bpm: 154 }),
  // Mixed November rides > 2h: 3 with power (190, 200, 204 -> avg 198), 2 outdoor without power
  makeAct({ id: 'nov1', local_date: '2026-11-02', duration_s: 8000, has_power: true, has_hr: true, avg_power_w: 190, peak_20m_w: 220, avg_hr_bpm: 145 }),
  makeAct({ id: 'nov2', local_date: '2026-11-08', duration_s: 9000, has_power: true, has_hr: true, avg_power_w: 200, peak_20m_w: 230, avg_hr_bpm: 148 }),
  makeAct({ id: 'nov3', local_date: '2026-11-15', duration_s: 8500, has_power: true, has_hr: true, avg_power_w: 204, peak_20m_w: 235, avg_hr_bpm: 150 }),
  makeAct({ id: 'nov4', local_date: '2026-11-21', duration_s: 7800, has_power: false, has_hr: true, avg_hr_bpm: 142 }),
  makeAct({ id: 'nov5', local_date: '2026-11-28', duration_s: 8200, has_power: false, has_hr: true, avg_hr_bpm: 144 }),
  // 10 30/15 sessions, 8 with HR (avg 164 bpm), 2 without HR
  ...Array.from({ length: 8 }, (_, i) =>
    makeAct({
      id: `tf-${i}`,
      local_date: `2026-10-${String(10 + i).padStart(2, '0')}`,
      source: 'thirty_fifteen',
      indoor: true,
      tags: ['30_15', 'indoor'],
      has_power: true,
      has_hr: true,
      avg_power_w: 215,
      avg_hr_bpm: 164,
    })
  ),
  makeAct({ id: 'tf-8', local_date: '2026-10-20', source: 'thirty_fifteen', indoor: true, tags: ['30_15', 'indoor'], has_power: true, has_hr: false, avg_power_w: 210 }),
  makeAct({ id: 'tf-9', local_date: '2026-10-22', source: 'thirty_fifteen', indoor: true, tags: ['30_15', 'indoor'], has_power: true, has_hr: false, avg_power_w: 212 }),
];

const fixtureAMeasurements: MeasurementRecord[] = [
  { id: 'm1', user_id: 'u1', local_date: '2026-09-15', recorded_at: '2026-09-15T14:00:00Z', type_code: 'weight_kg', value: 78.2, unit: 'kg', source: 'manual' },
  { id: 'm2', user_id: 'u1', local_date: '2026-10-14', recorded_at: '2026-10-14T14:00:00Z', type_code: 'weight_kg', value: 76.84, unit: 'kg', source: 'manual' }, // 169.4 lb
  { id: 'm3', user_id: 'u1', local_date: '2026-11-20', recorded_at: '2026-11-20T14:00:00Z', type_code: 'weight_kg', value: 77.6, unit: 'kg', source: 'manual' },
];

// Fixture B — No-power Garmin Edge rider (5 weekly rides over last 5 weeks: avg 2.5h = 9000s)
const fixtureBActivities: ActivityRecord[] = [
  makeAct({ id: 'b1', local_date: '2026-12-02', duration_s: 8100, distance_m: 60000, has_power: false, has_hr: true, avg_hr_bpm: 146, avg_speed_mps: 7.4 }), // 2h15m
  makeAct({ id: 'b2', local_date: '2026-12-09', duration_s: 9000, distance_m: 67000, has_power: false, has_hr: true, avg_hr_bpm: 148, avg_speed_mps: 7.44 }), // 2h30m
  makeAct({ id: 'b3', local_date: '2026-12-16', duration_s: 8700, distance_m: 64000, has_power: false, has_hr: true, avg_hr_bpm: 145, avg_speed_mps: 7.36 }), // 2h25m
  makeAct({ id: 'b4', local_date: '2026-12-23', duration_s: 9600, distance_m: 71000, has_power: false, has_hr: true, avg_hr_bpm: 150, avg_speed_mps: 7.4 }), // 2h40m
  makeAct({ id: 'b5', local_date: '2026-12-30', duration_s: 9000, distance_m: 66000, has_power: false, has_hr: true, avg_hr_bpm: 147, avg_speed_mps: 7.33 }), // 2h30m
];

// Fixture C — Manual-only rider (RPE, no sensors)
const fixtureCActivities: ActivityRecord[] = [
  makeAct({ id: 'c1', local_date: '2026-12-03', source: 'manual', duration_s: 3600, distance_m: 28000, rpe: 6, has_rpe: true, session_rpe_load: 360, primary_load: 360, load_method: 'srpe' }),
  makeAct({ id: 'c2', local_date: '2026-12-10', source: 'manual', duration_s: 4500, distance_m: 34000, rpe: 7, has_rpe: true, session_rpe_load: 525, primary_load: 525, load_method: 'srpe' }),
  makeAct({ id: 'c3', local_date: '2026-12-16', source: 'manual', duration_s: 5400, distance_m: 42000, rpe: 7, has_rpe: true, session_rpe_load: 630, primary_load: 630, load_method: 'srpe' }),
  makeAct({ id: 'c4', local_date: '2026-12-22', source: 'manual', duration_s: 4800, distance_m: 38000, rpe: 8, has_rpe: true, session_rpe_load: 640, primary_load: 640, load_method: 'srpe' }),
  makeAct({ id: 'c5', local_date: '2026-12-25', source: 'manual', duration_s: 3600, distance_m: 30000, rpe: 6, has_rpe: true, session_rpe_load: 360, primary_load: 360, load_method: 'srpe' }),
  makeAct({ id: 'c6', local_date: '2026-12-29', source: 'manual', duration_s: 6000, distance_m: 48000, rpe: 8, has_rpe: true, session_rpe_load: 800, primary_load: 800, load_method: 'srpe' }),
];

describe('Analytic Eval Suite (EV-01..EV-08 + Appendix B)', () => {
  it('EV-01: On how many days did I hit 250 W for 20 minutes? -> 5 distinct days', () => {
    const res = executeQueryData(
      {
        entity: 'activities',
        metrics: [{ field: 'local_date', agg: 'count_distinct_days' }],
        filters: { where: [{ field: 'peak_20m_w', op: 'gte', value: 250 }] },
      },
      { activities: fixtureAActivities },
      { nowDate: '2026-12-31' }
    );
    expect(res.status).toBe('partial_data'); // because fixtureA also has 2 unpowered Nov rides in pool
    expect(res.summary.count_distinct_days_local_date).toBe(5);
  });

  it('EV-02: Average power on rides over 2 hours in November? -> 198 W, partial_data 3/5 (60%)', () => {
    const res = executeQueryData(
      {
        entity: 'activities',
        metrics: [{ field: 'avg_power_w', agg: 'avg' }, { field: 'id', agg: 'count' }],
        filters: {
          date_range: { from: '2026-11-01', to: '2026-11-30' },
          where: [{ field: 'duration_s', op: 'gt', value: 7200 }],
        },
      },
      { activities: fixtureAActivities },
      { nowDate: '2026-12-31' }
    );
    expect(res.status).toBe('partial_data');
    expect(res.summary.avg_avg_power_w).toBe(198);
    expect(res.coverage.matched_records).toBe(5);
    expect(res.coverage.records_with_metric).toBe(3);
    expect(res.coverage.coverage_pct).toBe(60);
    expect(res.coach_hint).toContain('3 of 5');
  });

  it('EV-03: Best 20-minute power this year vs last year? -> 266 W vs 248 W (+18 W, +7.3%)', () => {
    const res = executeQueryData(
      {
        entity: 'activities',
        metrics: [{ field: 'peak_20m_w', agg: 'max' }],
        filters: { date_range: { preset: 'this_year' } },
        compare_to: { preset: 'last_year' },
      },
      { activities: fixtureAActivities },
      { nowDate: '2026-12-31' }
    );
    expect(res.summary.max_peak_20m_w).toBe(266);
    expect(res.comparison?.summary.max_peak_20m_w).toBe(248);
    expect(res.comparison?.delta.max_peak_20m_w).toBe(18);
    expect(res.comparison?.pct_change.max_peak_20m_w).toBe(7.3);
  });

  it('EV-04: Average heart rate on 30/15 sessions? -> 164 bpm, coverage 8/10', () => {
    const res = executeQueryData(
      {
        entity: 'activities',
        metrics: [{ field: 'avg_hr_bpm', agg: 'avg' }],
        filters: { where: [{ field: 'tags', op: 'contains_tag', value: '30_15' }] },
      },
      { activities: fixtureAActivities },
      { nowDate: '2026-12-31' }
    );
    expect(res.summary.avg_avg_hr_bpm).toBe(164);
    expect(res.coverage.matched_records).toBe(10);
    expect(res.coverage.records_with_metric).toBe(8);
    expect(res.status).toBe('partial_data');
  });

  it('EV-05: When did I last weigh under 170 lb? -> 2026-10-14 (76.84 kg = 169.4 lb)', () => {
    const res = executeQueryData(
      {
        entity: 'measurements',
        metrics: [{ field: 'local_date', agg: 'latest' }, { field: 'value', agg: 'latest' }],
        filters: {
          where: [
            { field: 'type_code', op: 'eq', value: 'weight_kg' },
            { field: 'value', op: 'lt', value: 77.11 },
          ],
        },
        limit: 1,
      },
      { measurements: fixtureAMeasurements },
      { nowDate: '2026-12-31' }
    );
    expect(res.summary.latest_local_date).toBe('2026-10-14');
    expect(res.summary.latest_value).toBe(76.84);
  });

  it('EV-06: No-power Garmin Edge rider weekly ride length -> ~2.5 hours/wk, consistent', () => {
    const res = executeQueryData(
      {
        entity: 'activities',
        metrics: [{ field: 'duration_s', agg: 'sum' }, { field: 'id', agg: 'count' }],
        filters: { date_range: { preset: 'last_5w' } },
        group_by: 'week',
        fill_empty_buckets: true,
      },
      { activities: fixtureBActivities },
      { nowDate: '2026-12-31' }
    );
    expect(res.status).toBe('ok');
    expect(res.bucket_stats?.bucket_count).toBe(5);
    expect(res.bucket_stats?.non_empty_buckets).toBe(5);
    expect(res.bucket_stats?.avg_per_bucket).toBeCloseTo(8880, -1); // 2.47h -> rounds to 2.5h
    expect(res.bucket_stats?.consistency).toBe('consistent');
    const copy = formatWeeklyHoursCopy(res.bucket_stats!.avg_per_bucket, 5, res.bucket_stats!.consistency);
    expect(copy).toContain('2.5 hours a week for the last 5 weeks');
    expect(copy).toContain('pretty consistent');
  });

  it('EV-07: No-power rider asks peak 250 W days -> no_data (no_power_data) + friendly suggestion', () => {
    const res = executeQueryData(
      {
        entity: 'activities',
        metrics: [{ field: 'local_date', agg: 'count_distinct_days' }],
        filters: { where: [{ field: 'peak_20m_w', op: 'gte', value: 250 }] },
      },
      { activities: fixtureBActivities },
      { nowDate: '2026-12-31' }
    );
    expect(res.status).toBe('no_data');
    expect(res.no_data_reason).toBe('no_power_data');
    expect(res.available_fallbacks).toContain('avg_hr_bpm');
    expect(res.available_fallbacks).toContain('duration_s');
    expect(res.coach_hint).toContain('power meter');
  });

  it('EV-08: Manual-only rider training load trend -> session_rpe_load trending up', () => {
    const res = executeQueryData(
      {
        entity: 'activities',
        metrics: [{ field: 'session_rpe_load', agg: 'sum' }, { field: 'duration_s', agg: 'sum' }],
        filters: { date_range: { from: '2026-12-01', to: '2026-12-31' } },
        group_by: 'week',
        fill_empty_buckets: true,
      },
      { activities: fixtureCActivities },
      { nowDate: '2026-12-31' }
    );
    expect(res.status).toBe('ok');
    expect(res.summary.sum_session_rpe_load).toBe(3315);
    expect(res.bucket_stats?.trend).toBe('up');
  });

  it('Appendix B #5 & #9: Rides over 50 miles + no-power FTP trend', () => {
    const over50 = executeQueryData(
      {
        entity: 'activities',
        metrics: [{ field: 'id', agg: 'count' }],
        filters: {
          date_range: { preset: 'this_year' },
          where: [{ field: 'distance_m', op: 'gte', value: 80467 }],
        },
      },
      { activities: fixtureAActivities },
      { nowDate: '2026-12-31' }
    );
    expect(over50.summary.count_id).toBe(2);

    const noPowerFtp = executeQueryData(
      {
        entity: 'activities',
        metrics: [{ field: 'eftp_w', agg: 'max' }],
        filters: { date_range: { preset: 'last_12w' } },
        group_by: 'week',
      },
      { activities: fixtureBActivities },
      { nowDate: '2026-12-31' }
    );
    expect(noPowerFtp.status).toBe('no_data');
    expect(noPowerFtp.no_data_reason).toBe('no_power_data');
  });

  it('compileQueryToSql rejects unknown columns and emits parameterized SQL', () => {
    const compiled = compileQueryToSql(
      {
        entity: 'activities',
        metrics: [{ field: 'avg_power_w', agg: 'avg' }],
        filters: { where: [{ field: 'duration_s', op: 'gt', value: 7200 }] },
      },
      'user-123',
      '2026-12-31'
    );
    expect(compiled.sql).toContain('user_id = $1');
    expect(compiled.sql).toContain('duration_s > $2');
    expect(compiled.params).toEqual(['user-123', 7200]);

    expect(() =>
      compileQueryToSql(
        {
          entity: 'activities',
          metrics: [{ field: '1; drop table activities;--', agg: 'avg' }],
        },
        'user-123',
        '2026-12-31'
      )
    ).toThrow(/Invalid metric field/);
  });
});
