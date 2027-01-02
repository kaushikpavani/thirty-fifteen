import { describe, it, expect } from 'vitest';
import {
  buildRidePrescription,
  evaluatePrescriptionAdherence,
  generateWeeklyPlan,
  type ActivityRecord,
  type PaceGroup,
  type RiderProfile,
} from '../src';

const CASCADE_PACE_GROUPS: PaceGroup[] = [
  { name: 'Easy', max_mph: 10 },
  { name: 'Leisurely', min_mph: 10, max_mph: 12 },
  { name: 'Steady', min_mph: 12, max_mph: 14 },
  { name: 'Moderate', min_mph: 14, max_mph: 16 },
  { name: 'Brisk', min_mph: 16, max_mph: 18 },
  { name: 'Vigorous', min_mph: 18, max_mph: 20 },
];

function baseProfile(patch: Partial<RiderProfile> = {}): RiderProfile {
  return {
    user_id: 'u1',
    timezone: 'America/Los_Angeles',
    unit_system: 'imperial',
    segment: 'enthusiast',
    philosophy: 'polarized',
    involvement: 'week_by_week',
    weekly_hours_target: 6,
    ...patch,
  };
}

function makeRide(patch: Partial<ActivityRecord> = {}): ActivityRecord {
  return {
    id: 'a1',
    user_id: 'u1',
    source: 'strava',
    started_at: '2027-01-01T16:00:00Z',
    local_date: '2027-01-01',
    sport: 'cycling',
    indoor: false,
    title: 'Lake Sammamish Loop',
    tags: [],
    duration_s: 7200,
    moving_s: 7200,
    distance_m: 49889, // 31 mi -> 15.5 mph
    elevation_gain_m: 350, // ~1150 ft -> ~37 ft/mi (flat)
    has_power: false,
    has_hr: false,
    has_cadence: false,
    has_gps: true,
    has_rpe: false,
    load_method: 'none',
    ...patch,
  };
}

describe('Ride Prescriptions & Adherence', () => {
  it('uses power zones with explicit FTP, or estimated FTP labeled as estimate when power history exists', () => {
    const pExplicit = buildRidePrescription({
      profile: baseProfile({ ftp_w: 250 }),
      workoutType: 'long',
      durationMin: 180,
      optionKind: 'solo',
    });
    expect(pExplicit.metric_basis).toBe('power');
    expect(pExplicit.headline).toContain('145–185 W');
    expect(pExplicit.headline).not.toContain('est.');

    const pEst = buildRidePrescription({
      profile: baseProfile({ ftp_w: null }),
      recentActivities: [makeRide({ has_power: true, peak_20m_w: 250 })],
      workoutType: 'long',
      durationMin: 150,
      optionKind: 'solo',
    });
    expect(pEst.metric_basis).toBe('power_estimated');
    expect(pEst.headline).toContain('est. FTP');
  });

  it('falls back to HR zones (measured or age-estimated) when no power data exists, and RPE + terrain speed when no HR exists', () => {
    const pHr = buildRidePrescription({
      profile: baseProfile({ ftp_w: null, max_hr_bpm: null, age_range: '40_49' }),
      workoutType: 'long',
      durationMin: 120,
      optionKind: 'solo',
    });
    expect(pHr.metric_basis).toBe('hr_estimated');
    expect(pHr.target_range.unit).toBe('bpm');
    expect(pHr.headline).not.toMatch(/watts|FTP/i);

    const pRpe = buildRidePrescription({
      profile: baseProfile({ ftp_w: null, max_hr_bpm: null, age_range: null, unit_system: 'imperial' }),
      recentActivities: [makeRide()],
      workoutType: 'long',
      durationMin: 120,
      optionKind: 'solo',
    });
    expect(pRpe.metric_basis).toBe('rpe_speed');
    expect(pRpe.target_range.unit).toBe('mph');
    expect(pRpe.headline).toContain('RPE');
    expect(pRpe.headline).not.toMatch(/bpm|watts|FTP|sensor/i);
  });

  it('places intervals on the best climb segment for solo routes', () => {
    const p = buildRidePrescription({
      profile: baseProfile({ ftp_w: 240 }),
      workoutType: 'hard',
      durationMin: 90,
      optionKind: 'solo',
      segments: [{ name: 'Zoo Hill', distance_mi: 1.8, elevation_ft: 620, grade_pct: 6.5 }],
    });
    const climbBlock = p.blocks.find((b) => b.segment_name === 'Zoo Hill');
    expect(climbBlock).toBeTruthy();
    expect(climbBlock?.detail).toContain('3×5 min');
    expect(climbBlock?.detail).toContain('W');
  });

  it('recommends a slower Cascade pace group on an easy day even for a faster rider, with guardrails & fueling', () => {
    const pEasy = buildRidePrescription({
      profile: baseProfile({ ftp_w: 240 }),
      recentActivities: [makeRide()], // 15.5 mph flat cruise
      workoutType: 'easy',
      durationMin: 90,
      optionKind: 'organized',
      paceGroups: CASCADE_PACE_GROUPS,
    });
    expect(pEasy.recommended_pace_group?.name).toBe('Steady');
    expect(pEasy.guardrails.some((g) => g.includes('flats'))).toBe(true);
    expect(pEasy.fueling_cue).toContain('carbs/hr');
  });

  it('evaluates post-ride adherence and adapts next week plan after repeated over-cooked Z2 rides', () => {
    const presc = buildRidePrescription({
      profile: baseProfile({ ftp_w: 240 }),
      workoutType: 'long',
      durationMin: 150,
      optionKind: 'organized',
      paceGroups: CASCADE_PACE_GROUPS,
    });

    const hotRide = makeRide({ has_power: true, avg_power_w: 205, np_w: 215, power_zone_seconds: { z1: 300, z2: 2400, z3: 3000, z4: 1500 } });
    const adh = evaluatePrescriptionAdherence(hotRide, presc, 'imperial');
    expect(adh?.status).toBe('over_cooked');
    expect(adh?.line).toContain('ran hot');

    const nextWeek = generateWeeklyPlan(baseProfile({ ftp_w: 240 }), '2027-01-04', [], false, {
      recentAdherence: [
        { plan_date: '2026-12-27', status: 'over_cooked', workout_intent: 'long' },
        { plan_date: '2027-01-02', status: 'over_cooked', workout_intent: 'long' },
      ],
    });
    expect(nextWeek.summary).toContain('calmer Z2 pacing');
    const longDay = nextWeek.days.find((d) => d.workout_type === 'long');
    expect(longDay?.prescription?.adherence_nudge).toBeTruthy();
  });
});
