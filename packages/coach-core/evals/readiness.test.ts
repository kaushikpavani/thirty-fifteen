import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  applyReadinessToPlanDay,
  computeDailyReadiness,
  READINESS_DERIVED_VERSION,
  revertReadinessAdjustment,
  type ObservationRecord,
  type PlanDay,
  type RiderProfile,
} from '../src';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const TODAY = '2027-01-02';

function makeObs(overrides: Partial<ObservationRecord> & { local_date: string; type_code: string; source: string }): ObservationRecord {
  return {
    id: `obs-${overrides.source}-${overrides.type_code}-${overrides.local_date}`,
    user_id: USER_ID,
    start_at: `${overrides.local_date}T07:00:00Z`,
    end_at: null,
    confidence: 0.9,
    is_primary: true,
    dedupe_key: `${overrides.source}:${overrides.type_code}:${overrides.local_date}`,
    ...overrides,
  };
}

function seedBaseline(days: number, source: string, hrv = 65, rhr = 51, sleepH = 7.4): ObservationRecord[] {
  const obs: ObservationRecord[] = [];
  for (let i = 1; i <= days; i++) {
    const d = addCalendarDays(TODAY, -i);
    const jitter = (i % 3) - 1; // -1, 0, +1
    obs.push(
      makeObs({ local_date: d, type_code: 'hrv_rmssd', source, value_num: hrv + jitter * 2, unit: 'ms' }),
      makeObs({ local_date: d, type_code: 'resting_hr', source, value_num: rhr + (i % 2), unit: 'bpm' }),
      makeObs({ local_date: d, type_code: 'sleep_hours', source, value_num: sleepH + jitter * 0.2, unit: 'h' })
    );
  }
  return obs;
}

const HARD_DAY: PlanDay = {
  local_date: TODAY,
  workout_title: '30/15 VO2max Intervals',
  workout_type: 'hard',
  target_duration_min: 75,
  fuel_day_type: 'hard',
  notes: '3 sets of 13x(30s hard / 15s easy)',
};

const PROFILE: RiderProfile = {
  user_id: USER_ID,
  timezone: 'America/Los_Angeles',
  unit_system: 'imperial',
  segment: 'enthusiast',
  philosophy: 'polarized',
  involvement: 'week_by_week',
  ftp_w: 240,
  max_hr_bpm: 185,
  resting_hr_bpm: 51,
};

describe('Daily Readiness Engine (coach-core)', () => {
  it('returns null quietly when there are no wearable or subjective observations for today', () => {
    const res = computeDailyReadiness({
      userId: USER_ID,
      localDate: TODAY,
      observations: seedBaseline(21, 'garmin'),
      todayPlan: HARD_DAY,
    });
    expect(res).toBeNull();
  });

  it('computes green status with Garmin vocabulary and never makes a single good night harder', () => {
    const obs = [
      ...seedBaseline(21, 'garmin', 65, 51, 7.4).filter((o) => !(o.local_date === addCalendarDays(TODAY, -1) && o.type_code === 'hrv_rmssd')),
      // Make yesterday below baseline so streak < 3
      makeObs({ local_date: addCalendarDays(TODAY, -1), type_code: 'hrv_rmssd', source: 'garmin', value_num: 55, unit: 'ms' }),
      makeObs({ local_date: TODAY, type_code: 'hrv_rmssd', source: 'garmin', value_num: 74, unit: 'ms' }),
      makeObs({ local_date: TODAY, type_code: 'hrv_status', source: 'garmin', value_text: 'Balanced' }),
      makeObs({ local_date: TODAY, type_code: 'resting_hr', source: 'garmin', value_num: 50, unit: 'bpm' }),
      makeObs({ local_date: TODAY, type_code: 'body_battery', source: 'garmin', value_num: 82, unit: 'score' }),
      makeObs({ local_date: TODAY, type_code: 'training_readiness', source: 'garmin', value_num: 76, unit: 'score' }),
      makeObs({ local_date: TODAY, type_code: 'sleep_hours', source: 'garmin', value_num: 7.8, unit: 'h' }),
    ];

    const res = computeDailyReadiness({ userId: USER_ID, localDate: TODAY, observations: obs, todayPlan: HARD_DAY });
    expect(res).not.toBeNull();
    expect(res!.status).toBe('green');
    expect(res!.confidence).toBe('high');
    expect(res!.baseline_days).toBe(21);
    expect(res!.recommended_action).toBe('as_planned'); // Single good night never increases load
    expect(res!.headline).toContain('HRV status: Balanced');
    expect(res!.headline).not.toMatch(/rmssd|z-score|adapter|converter/i);
  });

  it('offers optional small add-on only after >=3 consecutive green days with OK TSB', () => {
    const obs = [
      ...seedBaseline(21, 'whoop', 65, 51, 7.4),
      makeObs({ local_date: TODAY, type_code: 'hrv_rmssd', source: 'whoop', value_num: 70, unit: 'ms' }),
      makeObs({ local_date: TODAY, type_code: 'resting_hr', source: 'whoop', value_num: 50, unit: 'bpm' }),
      makeObs({ local_date: TODAY, type_code: 'recovery_score', source: 'whoop', value_num: 88, unit: 'score' }),
    ];

    const res = computeDailyReadiness({
      userId: USER_ID,
      localDate: TODAY,
      observations: obs,
      todayPlan: HARD_DAY,
      dailyLoad: [{ user_id: USER_ID, local_date: TODAY, total_duration_s: 3600, total_distance_m: 30000, primary_load: 60, load_method: 'tss', ctl: 55, atl: 52, tsb: 3 }],
    });
    expect(res!.status).toBe('green');
    expect(res!.recommended_action).toBe('optional_addon');
    expect(res!.headline).toContain('Recovery 88%');
  });

  it('triggers yellow on moderate dip and downgrades hard session to Zone 2 reversibly', () => {
    const obs = [
      ...seedBaseline(21, 'garmin', 66, 51, 7.5),
      makeObs({ local_date: TODAY, type_code: 'hrv_rmssd', source: 'garmin', value_num: 60, unit: 'ms' }),
      makeObs({ local_date: TODAY, type_code: 'resting_hr', source: 'garmin', value_num: 54, unit: 'bpm' }),
      makeObs({ local_date: TODAY, type_code: 'sleep_hours', source: 'garmin', value_num: 6.2, unit: 'h' }),
    ];

    const res = computeDailyReadiness({ userId: USER_ID, localDate: TODAY, observations: obs, todayPlan: HARD_DAY });
    expect(res!.status).toBe('yellow');
    expect(res!.recommended_action).toBe('downgrade_z2');

    const { day: adjusted, adjusted: didAdj } = applyReadinessToPlanDay(HARD_DAY, res!, PROFILE, []);
    expect(didAdj).toBe(true);
    expect(adjusted.workout_type).toBe('easy');
    expect(adjusted.target_duration_min).toBeLessThanOrEqual(60);
    expect(adjusted.readiness_adjustment?.applied).toBe(true);
    expect(adjusted.readiness_adjustment?.derived_version).toBe(READINESS_DERIVED_VERSION);

    const { day: restored, reverted } = revertReadinessAdjustment(adjusted);
    expect(reverted).toBe(true);
    expect(restored.workout_title).toBe(HARD_DAY.workout_title);
    expect(restored.workout_type).toBe('hard');
    expect(restored.target_duration_min).toBe(75);
    expect(restored.readiness_adjustment?.kept_original).toBe(true);
  });

  it('triggers red on illness-like signature (RHR >= +7 and HRV low) and scales to recovery/rest', () => {
    const obs = [
      ...seedBaseline(21, 'garmin', 66, 51, 7.5),
      makeObs({ local_date: TODAY, type_code: 'hrv_rmssd', source: 'garmin', value_num: 42, unit: 'ms' }),
      makeObs({ local_date: TODAY, type_code: 'resting_hr', source: 'garmin', value_num: 59, unit: 'bpm' }),
      makeObs({ local_date: TODAY, type_code: 'body_battery', source: 'garmin', value_num: 22, unit: 'score' }),
    ];

    const res = computeDailyReadiness({ userId: USER_ID, localDate: TODAY, observations: obs, todayPlan: HARD_DAY });
    expect(res!.status).toBe('red');
    expect(res!.recommended_action).toBe('recovery_or_rest');

    const { day: adjusted } = applyReadinessToPlanDay(HARD_DAY, res!, PROFILE, []);
    expect(adjusted.workout_title).toContain('Recovery');
    expect(adjusted.target_duration_min).toBeLessThanOrEqual(35);
  });

  it('keeps baselines strictly per-source+metric (switching Garmin -> Apple Health starts fresh baseline & uses Apple Health labels)', () => {
    const obs = [
      ...seedBaseline(21, 'garmin', 66, 51, 7.5),
      // Rider switches to Apple Health today (SDNN, different metric scale)
      makeObs({ local_date: TODAY, type_code: 'hrv_rmssd', source: 'apple_health', value_num: 48, unit: 'ms' }),
      makeObs({ local_date: TODAY, type_code: 'resting_hr', source: 'apple_health', value_num: 52, unit: 'bpm' }),
      makeObs({ local_date: TODAY, type_code: 'sleep_hours', source: 'apple_health', value_num: 7.3, unit: 'h' }),
    ];

    const res = computeDailyReadiness({ userId: USER_ID, localDate: TODAY, observations: obs, todayPlan: HARD_DAY });
    expect(res).not.toBeNull();
    expect(res!.baseline_days).toBe(0);
    expect(res!.confidence).toBe('low');
    expect(res!.status).toBe('green'); // Not falsely flagged yellow against Garmin's 66 ms RMSSD!
    expect(res!.headline).toContain('Heart rate variability');
    expect(res!.headline).toContain('Resting heart rate');
    expect(res!.headline).not.toMatch(/rmssd|z-score/i);
  });

  it('uses subjective tired/sick input even without wearable signals', () => {
    const tired = computeDailyReadiness({
      userId: USER_ID,
      localDate: TODAY,
      observations: [makeObs({ local_date: TODAY, type_code: 'subjective_readiness', source: 'manual', value_text: 'tired' })],
      todayPlan: HARD_DAY,
    });
    expect(tired!.status).toBe('yellow');
    expect(tired!.recommended_action).toBe('downgrade_z2');

    const sick = computeDailyReadiness({
      userId: USER_ID,
      localDate: TODAY,
      observations: [makeObs({ local_date: TODAY, type_code: 'subjective_readiness', source: 'manual', value_text: 'sick' })],
      todayPlan: HARD_DAY,
    });
    expect(sick!.status).toBe('red');
    expect(sick!.recommended_action).toBe('recovery_or_rest');
  });
});
