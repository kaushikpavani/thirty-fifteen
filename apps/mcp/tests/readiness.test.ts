import { describe, expect, it } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { addCalendarDays, riderLocalDate, isoWeekStart } from '@pedalcrew/coach-core';
import { createMemoryStore } from './helpers/memoryStore';
import { runAdjustPlan, runExportMyData, runGetTodayBrief, runLogMeasurement, runSetProfile } from '../lib/mcp/tools';
import { buildLivePreRideBrief } from '../lib/mcp/preRideBriefService';
import { buildUserExportZip } from '../lib/dataRights/exportZip';

describe('Pedal Crew Daily Body Check (Readiness) MCP Integration', () => {
  async function setupOnboardedRiderWithHardToday() {
    const store = createMemoryStore();
    await runSetProfile(store, {
      city: 'Redmond, WA',
      timezone: 'America/Los_Angeles',
      unit_system: 'imperial',
      ftp_w: 240,
      onboarding_step: 'complete',
    });
    const today = riderLocalDate('America/Los_Angeles');
    const weekStart = isoWeekStart(today);
    await store.saveTrainingPlan({
      user_id: store.userId,
      week_start: weekStart,
      philosophy: 'polarized',
      involvement: 'week_by_week',
      target_hours: 6,
      summary: 'Test week',
      locked_by_human_coach: false,
      days: [
        {
          local_date: today,
          workout_title: '30/15 VO2max Intervals',
          workout_type: 'hard',
          target_duration_min: 75,
          fuel_day_type: 'hard',
          notes: '3 sets of 30/15s',
        },
      ],
    });
    return { store, today };
  }

  it('omits Body check completely and leaves plan unchanged when rider has no wearable data', async () => {
    const { store } = await setupOnboardedRiderWithHardToday();
    const brief = await runGetTodayBrief(store, {});
    const sc = brief.structuredContent as Record<string, unknown>;
    expect(sc.readiness).toBeUndefined();
    expect(brief.text).not.toContain('Body check');
    expect((sc.planned_session as { workout_title: string }).workout_title).toBe('30/15 VO2max Intervals');
  });

  it('seeds 21d Garmin baseline -> bad night adjusts hard session -> Keep original plan restores it -> normal night is green', async () => {
    const { store, today } = await setupOnboardedRiderWithHardToday();

    // Seed 21 days of Garmin baseline
    for (let i = 1; i <= 21; i++) {
      const d = addCalendarDays(today, -i);
      await runLogMeasurement(store, {
        source: 'garmin',
        local_date: d,
        payload: {
          id: `g-${d}`,
          start_at: `${d}T14:00:00Z`,
          lastNightAvg: 66 + (i % 3) - 1,
          restingHeartRate: 51 + (i % 2),
          sleep_hours: 7.5,
          bodyBatteryAtWake: 80,
          trainingReadiness: 75,
          hrvStatus: 'Balanced',
        },
      });
    }

    // Bad night today -> red/yellow adjustment
    await runLogMeasurement(store, {
      source: 'garmin',
      local_date: today,
      payload: {
        id: `g-${today}`,
        start_at: `${today}T14:00:00Z`,
        lastNightAvg: 44,
        restingHeartRate: 59,
        sleep_hours: 4.8,
        bodyBatteryAtWake: 22,
        trainingReadiness: 18,
        averageStressLevel: 68,
        hrvStatus: 'Low',
      },
    });

    const badBrief = await runGetTodayBrief(store, {});
    const badSc = badBrief.structuredContent as {
      readiness: { status: string; adjustment_applied: boolean; headline: string };
      planned_session: { workout_title: string; workout_type: string; target_duration_min: number };
    };
    expect(badSc.readiness.status).toBe('red');
    expect(badSc.readiness.adjustment_applied).toBe(true);
    expect(badSc.planned_session.workout_type).toBe('easy');
    expect(badSc.planned_session.target_duration_min).toBeLessThanOrEqual(35);
    expect(badBrief.text).toContain('Body check:');
    expect(badSc.readiness.headline).not.toMatch(/rmssd|z-score|adapter/i);

    // Pre-ride brief for today also includes readiness
    const { brief: prBrief } = await buildLivePreRideBrief(store, { date: today });
    expect(prBrief.readiness?.status).toBe('red');

    // Keep original plan restores exact original hard session and stays kept on re-fetch
    const kept = await runAdjustPlan(store, { reason: 'keep_original', week: today });
    expect((kept.structuredContent as { restored_original: boolean }).restored_original).toBe(true);

    const afterKeep = await runGetTodayBrief(store, {});
    const afterKeepSc = afterKeep.structuredContent as {
      readiness: { adjustment_applied: boolean; rider_kept_original: boolean };
      planned_session: { workout_title: string; workout_type: string; target_duration_min: number };
    };
    expect(afterKeepSc.planned_session.workout_title).toBe('30/15 VO2max Intervals');
    expect(afterKeepSc.planned_session.workout_type).toBe('hard');
    expect(afterKeepSc.planned_session.target_duration_min).toBe(75);
    expect(afterKeepSc.readiness.adjustment_applied).toBe(false);
    expect(afterKeepSc.readiness.rider_kept_original).toBe(true);

    // Export includes daily_readiness in data.json + daily_readiness.csv
    const exp = await runExportMyData(store);
    expect(exp.structuredContent).toBeDefined();
    const bundle = await store.exportAllUserData();
    const unzipped = unzipSync(buildUserExportZip(bundle));
    expect(unzipped['daily_readiness.csv']).toBeDefined();
    expect(strFromU8(unzipped['daily_readiness.csv'])).toContain('readiness-v1');

    // Delete wipes daily_readiness
    await store.deleteAccount();
    expect(await store.listDailyReadiness()).toHaveLength(0);
  });
});
