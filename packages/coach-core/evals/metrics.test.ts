import { describe, expect, it } from 'vitest';
import {
  buildFitFile,
  computeActivityMetrics,
  computeDailyTrainingLoad,
  computeNormalizedPower,
  computePowerCurve,
  detectGoalConflicts,
  findDuplicateActivity,
  generateWeeklyPlan,
  mergeActivityChannels,
  verifyFitFile,
} from '../src/index';
import type { ActivityRecord, GoalRecord, RiderProfile } from '../src/index';

describe('computeActivityMetrics — graceful degradation ladder', () => {
  it('Tier 1 (Power + HR streams): computes NP, TSS, PDC, eFTP, EF, decoupling, zones', () => {
    const n = 1800; // 30 minutes
    const powerStream = Array.from({ length: n }, (_, i) => (i < 1200 ? 260 : 200));
    const hrStream = Array.from({ length: n }, (_, i) => (i < 900 ? 155 : 162));
    const res = computeActivityMetrics(
      { duration_s: n, distance_m: 18000, power_stream: powerStream, hr_stream: hrStream },
      { ftp_w: 250, lthr_bpm: 170, max_hr_bpm: 190, resting_hr_bpm: 52 }
    );
    expect(res.has_power).toBe(true);
    expect(res.has_hr).toBe(true);
    expect(res.np_w).toBeGreaterThan(240);
    expect(res.tss).toBeGreaterThan(35);
    expect(res.load_method).toBe('tss');
    expect(res.primary_load).toBe(res.tss);
    expect(res.peak_20m_w).toBe(260);
    expect(res.eftp_w).toBe(Math.round(260 * 0.95));
    expect(res.efficiency_factor).toBeGreaterThan(1.4);
    expect(res.aerobic_decoupling_pct).not.toBeNull();
    expect(res.power_curve.find((p) => p.duration_s === 1200)?.watts).toBe(260);
    expect(res.power_zone_seconds).not.toBeNull();
    expect(res.hr_zone_seconds).not.toBeNull();
  });

  it('Tier 3 (No-power Garmin Edge with HR + GPS): never fabricates power/FTP/TSS', () => {
    const res = computeActivityMetrics(
      { duration_s: 9000, distance_m: 68000, avg_hr_bpm: 148, max_hr_bpm: 176, has_gps: true },
      { lthr_bpm: 170, max_hr_bpm: 188, resting_hr_bpm: 55 }
    );
    expect(res.has_power).toBe(false);
    expect(res.has_hr).toBe(true);
    expect(res.has_gps).toBe(true);
    expect(res.avg_power_w).toBeNull();
    expect(res.np_w).toBeNull();
    expect(res.tss).toBeNull();
    expect(res.eftp_w).toBeNull();
    expect(res.power_curve).toEqual([]);
    expect(res.load_method).toBe('hrtss');
    expect(res.primary_load).toBeGreaterThan(100);
  });

  it('Tier 4 (Manual-only with RPE, no sensors): computes session RPE load', () => {
    const res = computeActivityMetrics({ duration_s: 5400, distance_m: 42000, rpe: 7 });
    expect(res.has_power).toBe(false);
    expect(res.has_hr).toBe(false);
    expect(res.has_rpe).toBe(true);
    expect(res.session_rpe_load).toBe(630);
    expect(res.load_method).toBe('srpe');
    expect(res.primary_load).toBe(630);
  });

  it('computes NP and PDC accurately on synthetic streams', () => {
    const stream = Array(60).fill(300);
    expect(computeNormalizedPower(stream)).toBe(300);
    const curve = computePowerCurve(stream);
    expect(curve.find((c) => c.duration_s === 60)?.watts).toBe(300);
  });

  it('computes daily training load CTL/ATL/TSB', () => {
    const rows = computeDailyTrainingLoad('u1', [
      { local_date: '2026-12-01', duration_s: 3600, distance_m: 30000, primary_load: 80, load_method: 'tss' },
      { local_date: '2026-12-02', duration_s: 5400, distance_m: 45000, primary_load: 100, load_method: 'tss' },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[1].atl).toBeGreaterThan(rows[1].ctl);
    expect(rows[1].tsb).toBeLessThan(0);
  });
});

describe('FIT binary file builder & validator', () => {
  it('generates a valid .fit file with valid header, signature, and both CRCs', () => {
    const bytes = buildFitFile({
      started_at: '2026-12-30T16:00:00Z',
      duration_s: 2520,
      distance_m: 22000,
      avg_power_w: 218,
      avg_hr_bpm: 158,
      max_hr_bpm: 181,
      avg_cadence_rpm: 92,
      indoor: true,
    });
    const check = verifyFitFile(bytes);
    expect(check.valid).toBe(true);
    expect(check.signature).toBe('.FIT');
    expect(check.headerCrcValid).toBe(true);
    expect(check.fileCrcValid).toBe(true);
    expect(bytes.length).toBeGreaterThan(200);
  });
});

describe('deduplication & plan generation', () => {
  it('detects duplicates within ±5 min and ±5% duration and merges channels', () => {
    const existing: ActivityRecord = {
      id: 'a1',
      user_id: 'u1',
      source: 'thirty_fifteen',
      started_at: '2026-12-30T16:00:00Z',
      local_date: '2026-12-30',
      sport: 'cycling',
      indoor: true,
      tags: ['30_15', 'indoor'],
      duration_s: 2520,
      has_power: true,
      has_hr: false,
      has_cadence: false,
      has_gps: false,
      has_rpe: false,
      avg_power_w: 218,
      load_method: 'tss',
      tss: 58,
      primary_load: 58,
    };
    const match = findDuplicateActivity(
      { started_at: '2026-12-30T16:02:30Z', duration_s: 2550, source: 'intervals_icu' },
      [existing]
    );
    expect(match?.id).toBe('a1');
    const merged = mergeActivityChannels(existing, { has_hr: true, avg_hr_bpm: 162, tags: ['vo2'] });
    expect(merged.has_power).toBe(true);
    expect(merged.has_hr).toBe(true);
    expect(merged.avg_hr_bpm).toBe(162);
    expect(merged.tags).toContain('30_15');
    expect(merged.tags).toContain('vo2');
  });

  it('generates weekly plan with automatic pre-event taper day and detects goal conflicts', () => {
    const profile: RiderProfile = {
      user_id: 'u1',
      timezone: 'America/Los_Angeles',
      unit_system: 'imperial',
      segment: 'enthusiast',
      philosophy: 'polarized',
      involvement: 'week_by_week',
      weekly_hours_target: 7,
    };
    const plan = generateWeeklyPlan(profile, '2026-05-04', [
      {
        id: 'ev1',
        user_id: 'u1',
        title: 'Saturday Eastside 52',
        event_date: '2026-05-09',
        distance_m: 83686,
        priority: 'B',
        status: 'planned',
      },
    ]);
    expect(plan.days).toHaveLength(7);
    expect(plan.days[5].workout_type).toBe('event');
    expect(plan.days[4].workout_title).toContain('Openers');

    const goals: GoalRecord[] = [
      { id: 'g1', user_id: 'u1', title: 'Lose 10 lb', measure: 'weight_kg', baseline: 82, target: 77, priority: 1, status: 'active' },
      { id: 'g2', user_id: 'u1', title: 'Hit 270W FTP', measure: 'ftp_w', baseline: 250, target: 270, priority: 2, status: 'active' },
    ];
    const conflicts = detectGoalConflicts(goals);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].severity).toBe('warning');
  });
});
