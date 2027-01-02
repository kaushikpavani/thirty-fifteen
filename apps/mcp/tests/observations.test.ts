import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { DERIVED_METRICS_VERSION } from '@pedalcrew/coach-core';
import { normalizeObservationsForSource } from '../lib/ingest/adapters';
import { createMemoryStore } from './helpers/memoryStore';
import { runExportMyData, runLogActivity, runLogMeasurement } from '../lib/mcp/tools';
import { buildUserExportZip } from '../lib/dataRights/exportZip';

describe('Observation Data Model, Adapters, Source Priorities & Derived Versioning', () => {
  it('normalizes Whoop sleep session with stages, recovery, HRV, RHR, and strain', () => {
    const items = normalizeObservationsForSource(
      'whoop',
      {
        id: 'whoop-night-20270101',
        device: 'WHOOP 4.0',
        local_date: '2027-01-01',
        sleep: {
          id: 'sleep-99',
          start: '2027-01-01T06:30:00Z',
          end: '2027-01-01T14:15:00Z',
          sleep_efficiency_percentage: 93.4,
          sleep_performance_percentage: 88,
          respiratory_rate: 14.2,
          stage_summary: {
            total_slow_wave_sleep_time_milli: 6_600_000, // 110 min
            total_rem_sleep_time_milli: 5_400_000, // 90 min
            total_light_sleep_time_milli: 14_400_000, // 240 min
            total_awake_time_milli: 1_500_000, // 25 min
          },
        },
        recovery: {
          recovery_score: 84,
          hrv_rmssd_milli: 72.5,
          resting_heart_rate: 48,
          spo2_percentage: 98.1,
        },
        strain: 14.6,
      },
      { defaultLocalDate: '2027-01-01' }
    );

    const byType = new Map(items.map((i) => [i.type_code, i]));
    const sleep = byType.get('sleep_session');
    expect(sleep).toBeDefined();
    expect(sleep?.start_at).toBe('2027-01-01T06:30:00Z');
    expect(sleep?.end_at).toBe('2027-01-01T14:15:00Z');
    expect(sleep?.value_num).toBe(440);
    expect(sleep?.unit).toBe('min');
    expect(sleep?.value_json).toMatchObject({
      total_min: 440,
      deep_min: 110,
      rem_min: 90,
      light_min: 240,
      awake_min: 25,
      efficiency_pct: 93.4,
      score: 88,
    });

    expect(byType.get('sleep_hours')?.value_num).toBeCloseTo(7.33, 2);
    expect(byType.get('recovery_score')?.value_num).toBe(84);
    expect(byType.get('hrv_rmssd')?.value_num).toBe(72.5);
    expect(byType.get('resting_hr')?.value_num).toBe(48);
    expect(byType.get('strain')?.value_num).toBe(14.6);
  });

  it('normalizes Google Health Connect sleep session, resting HR, HRV, weight, steps, and records[]', () => {
    const items = normalizeObservationsForSource(
      'google_health_connect',
      {
        id: 'ghc-20270101',
        device: 'Pixel Watch 3',
        local_date: '2027-01-01',
        sleep: {
          startTime: '2027-01-01T06:30:00Z',
          endTime: '2027-01-01T14:00:00Z',
          deep_min: 95,
          rem_min: 85,
          light_min: 245,
          awake_min: 25,
        },
        restingHeartRate: 51,
        heartRateVariabilityRmssd: 66.2,
        weight: 165,
        weight_unit: 'lb',
        steps: 9420,
        records: [
          { recordType: 'Vo2MaxRecord', value: 52.4, unit: 'ml/kg/min', time: '2027-01-01T15:00:00Z', id: 'vo2-1' },
        ],
      },
      { defaultLocalDate: '2027-01-01' }
    );

    const byType = new Map(items.map((i) => [i.type_code, i]));
    expect(byType.get('sleep_session')?.value_num).toBe(450);
    expect(byType.get('sleep_session')?.value_json).toMatchObject({ deep_min: 95, rem_min: 85 });
    expect(byType.get('resting_hr')?.value_num).toBe(51);
    expect(byType.get('hrv_rmssd')?.value_num).toBe(66.2);
    expect(byType.get('weight')?.value_num).toBeCloseTo(74.84, 1);
    expect(byType.get('weight')?.original_unit).toBe('lb');
    expect(byType.get('steps')?.value_num).toBe(9420);
    expect(byType.get('vo2max')?.value_num).toBe(52.4);
  });

  it('normalizes Apple Health and Oura payloads into canonical observation types', () => {
    const apple = normalizeObservationsForSource(
      'apple_health',
      {
        local_date: '2027-01-01',
        device: 'Apple Watch Ultra 2',
        samples: [
          { type: 'HKQuantityTypeIdentifierBodyMass', value: 168, unit: 'lb', startDate: '2027-01-01T14:00:00Z' },
          { type: 'HKQuantityTypeIdentifierRestingHeartRate', value: 52, unit: 'bpm', startDate: '2027-01-01T14:00:00Z' },
        ],
      },
      { defaultLocalDate: '2027-01-01' }
    );
    const appleByType = new Map(apple.map((i) => [i.type_code, i]));
    expect(appleByType.get('weight')?.value_num).toBeCloseTo(76.2, 1);
    expect(appleByType.get('resting_hr')?.value_num).toBe(52);

    const oura = normalizeObservationsForSource(
      'oura',
      {
        id: 'oura-20270101',
        day: '2027-01-01',
        readiness_score: 86,
        temperature_deviation: 0.1,
        bedtime_start: '2027-01-01T06:00:00Z',
        bedtime_end: '2027-01-01T13:30:00Z',
        deep_sleep_duration: 5400,
        rem_sleep_duration: 4800,
        light_sleep_duration: 15000,
        average_hrv: 68,
        lowest_heart_rate: 47,
      },
      { defaultLocalDate: '2027-01-01' }
    );
    const ouraByType = new Map(oura.map((i) => [i.type_code, i]));
    expect(ouraByType.get('readiness_score')?.value_num).toBe(86);
    expect(ouraByType.get('hrv_rmssd')?.value_num).toBe(68);
    expect(ouraByType.get('resting_hr')?.value_num).toBe(47);
  });

  it('converts manual weight lb -> kg and preserves original_value/original_unit while updating profile', async () => {
    const store = createMemoryStore();
    const res = await runLogMeasurement(store, {
      type_code: 'weight_kg',
      value: 172,
      unit: 'lb',
      local_date: '2027-01-01',
    });

    const obsList = (res.structuredContent as { observations: Array<Record<string, unknown>> }).observations;
    expect(obsList).toHaveLength(1);
    expect(obsList[0].value_num).toBeCloseTo(78.02, 2);
    expect(obsList[0].unit).toBe('kg');
    expect(obsList[0].original_value).toBe(172);
    expect(obsList[0].original_unit).toBe('lb');

    const profile = await store.getProfile();
    expect(profile.weight_kg).toBeCloseTo(78.02, 2);
  });

  it('resolves source priority on overlapping HRV (Whoop > Garmin by default, overridable per user) and dedupes re-ingests', async () => {
    const store = createMemoryStore();

    // 1. Garmin logs HRV first
    await runLogMeasurement(store, {
      source: 'garmin',
      local_date: '2027-01-01',
      payload: {
        id: 'garmin-2027-01-01',
        start_at: '2027-01-01T13:00:00Z',
        lastNightAvg: 64,
        restingHeartRate: 50,
      },
    });

    // 2. Whoop logs HRV for the same night -> Whoop should become primary, Garmin demoted to non-primary
    await runLogMeasurement(store, {
      source: 'whoop',
      local_date: '2027-01-01',
      payload: {
        id: 'whoop-2027-01-01',
        start_at: '2027-01-01T13:30:00Z',
        recovery: { hrv_rmssd_milli: 71, resting_heart_rate: 48 },
      },
    });

    const allHrv = await store.listObservations({ typeCode: 'hrv_rmssd' });
    expect(allHrv).toHaveLength(2);
    const whoopRow = allHrv.find((o) => o.source === 'whoop');
    const garminRow = allHrv.find((o) => o.source === 'garmin');
    expect(whoopRow?.is_primary).toBe(true);
    expect(garminRow?.is_primary).toBe(false);

    // Primary-only view returns only Whoop
    const primaryHrv = await store.listObservations({ typeCode: 'hrv_rmssd', primaryOnly: true });
    expect(primaryHrv).toHaveLength(1);
    expect(primaryHrv[0].source).toBe('whoop');

    // 3. Re-ingesting identical Whoop record dedupes cleanly without creating a 3rd row
    const reingest = await runLogMeasurement(store, {
      source: 'whoop',
      local_date: '2027-01-01',
      payload: {
        id: 'whoop-2027-01-01',
        start_at: '2027-01-01T13:30:00Z',
        recovery: { hrv_rmssd_milli: 73, resting_heart_rate: 48 },
      },
    });
    expect((reingest.structuredContent as { deduped: number }).deduped).toBe(2);
    expect((await store.listObservations({ typeCode: 'hrv_rmssd' })).length).toBe(2);

    // 4. Per-user override puts Garmin ahead of Whoop
    await store.setUserSourcePriority('hrv_rmssd', ['garmin', 'whoop']);
    await runLogMeasurement(store, {
      source: 'garmin',
      local_date: '2027-01-01',
      payload: {
        id: 'garmin-2027-01-01',
        start_at: '2027-01-01T13:00:00Z',
        lastNightAvg: 65,
      },
    });
    const afterOverride = await store.listObservations({ typeCode: 'hrv_rmssd', primaryOnly: true });
    expect(afterOverride).toHaveLength(1);
    expect(afterOverride[0].source).toBe('garmin');
  });

  it('normalizes legacy metric aliases (weight_kg, resting_hr_bpm, hrv_ms, hrv_rmssd_ms) to canonical codes at ingest', () => {
    const items = normalizeObservationsForSource(
      'generic',
      {
        observations: [
          { type_code: 'weight_kg', value: 160, unit: 'lb', start_at: '2027-01-01T15:00:00Z' },
          { type_code: 'resting_hr_bpm', value: 49, unit: 'bpm', start_at: '2027-01-01T15:00:00Z' },
          { type_code: 'hrv_ms', value: 64, unit: 'ms', start_at: '2027-01-01T15:00:00Z' },
          { type_code: 'hrv_rmssd_ms', value: 66, unit: 'ms', start_at: '2027-01-01T16:00:00Z' },
        ],
      },
      { defaultLocalDate: '2027-01-01' }
    );

    expect(items.map((i) => i.type_code)).toEqual(['weight', 'resting_hr', 'hrv_rmssd', 'hrv_rmssd']);
    expect(items[0].value_num).toBeCloseTo(72.57, 1);
    expect(items[0].unit).toBe('kg');
  });

  it('versions and recomputes derived activity metrics and daily training load', async () => {
    const store = createMemoryStore();
    await store.upsertProfile({ ftp_w: 240, max_hr_bpm: 185, resting_hr_bpm: 50 });
    await runLogActivity(store, {
      title: 'Tempo Loop',
      local_date: '2027-01-01',
      duration_min: 60,
      distance: 20,
      distance_unit: 'mi',
      avg_power_w: 200,
      avg_hr_bpm: 152,
    });

    // Simulate an FTP upgrade and recompute derived metrics
    await store.upsertProfile({ ftp_w: 260 });
    const recomputed = await store.recomputeDerivedMetrics();
    expect(recomputed.activitiesUpdated).toBe(1);
    expect(recomputed.loadDaysUpdated).toBe(1);
    expect(recomputed.derivedVersion).toBe(DERIVED_METRICS_VERSION);

    const acts = await store.listActivities();
    expect(acts[0].derived_version).toBe(DERIVED_METRICS_VERSION);
    expect(acts[0].derived_at).toBeTruthy();

    const load = await store.listDailyLoad();
    expect(load).toHaveLength(1);
    expect(load[0].derived_version).toBe(DERIVED_METRICS_VERSION);
  });

  it('exports observations in ZIP (data.json + observations.csv) and deletes them on deleteAccount', async () => {
    const store = createMemoryStore();
    await runLogMeasurement(store, {
      source: 'whoop',
      local_date: '2027-01-01',
      payload: {
        id: 'w-exp-1',
        sleep: { start: '2027-01-01T06:00:00Z', end: '2027-01-01T13:30:00Z', stages: { deep_min: 95, rem_min: 80, light_min: 240, awake_min: 35 } },
      },
    });
    await store.setUserSourcePriority('hrv_rmssd', ['whoop', 'garmin']);

    const exp = await runExportMyData(store);
    const counts = (exp.structuredContent as { counts: Record<string, number> }).counts;
    expect(counts.observations).toBe(2); // sleep_session + sleep_hours

    const bundle = await store.exportAllUserData();
    const unzipped = unzipSync(buildUserExportZip(bundle));
    expect(unzipped['observations.csv']).toBeDefined();
    expect(strFromU8(unzipped['observations.csv'])).toContain('sleep_session');

    await store.deleteAccount();
    expect(await store.listObservations()).toHaveLength(0);
  });

  it('verifies lossless migration SQL, security_invoker compatibility views, and derived versioning columns', () => {
    const sqlPath = resolve(__dirname, '../../../supabase/migrations/20270101230000_observations_and_derived_versioning.sql');
    const sql = readFileSync(sqlPath, 'utf8');
    expect(sql).toMatch(/insert into public\.observations/i);
    expect(sql).toMatch(/from public\.measurements/i);
    expect(sql).toMatch(/'legacy:measurement:' \|\| m\.id::text/i);
    expect(sql).toMatch(/create or replace view public\.measurements\s+with \(security_invoker = true\)/i);
    expect(sql).toMatch(/create or replace view public\.measurement_types\s+with \(security_invoker = true\)/i);
    expect(sql).toMatch(/alter table public\.activities[\s\S]*derived_version/i);
    expect(sql).toMatch(/alter table public\.daily_training_load[\s\S]*derived_version/i);
  });
});
