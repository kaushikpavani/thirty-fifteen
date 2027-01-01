import { describe, expect, it } from 'vitest';
import { applyPlanAdjustment, generateWeeklyPlan } from '../src/plan';
import type { RiderProfile } from '../src/types';

function makeProfile(overrides: Partial<RiderProfile> = {}): RiderProfile {
  return {
    user_id: 'u-test',
    timezone: 'America/Los_Angeles',
    unit_system: 'imperial',
    segment: 'enthusiast',
    philosophy: 'polarized',
    involvement: 'week_by_week',
    weekly_hours_target: 5,
    ...overrides,
  };
}

describe('applyPlanAdjustment', () => {
  const weekStart = '2026-12-28'; // Mon Dec 28, 2026 .. Sun Jan 3, 2027
  const today = '2026-12-31'; // Thu Dec 31, 2026

  it('repro case: makes Sunday a rest day while keeping Saturday long ride (structured op)', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart);
    expect(plan.target_hours).toBe(5.1);
    const satBefore = plan.days[5];
    const sunBefore = plan.days[6];
    expect(satBefore.workout_type).toBe('long');
    expect(satBefore.target_duration_min).toBe(100);
    expect(sunBefore.target_duration_min).toBe(50);

    const res = applyPlanAdjustment(plan, {
      reason: 'schedule',
      changes: [{ weekday: 'sun', action: 'rest' }],
      note: 'Make Sunday a rest day and keep Saturday long ride',
      today,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.days[6].workout_type).toBe('rest');
    expect(res.plan.days[6].target_duration_min).toBe(0);
    expect(res.plan.days[5]).toEqual(satBefore);
    expect(res.delta_min).toBe(-50);
    expect(res.new_hours).toBe(4.3);
    expect(res.plan.target_hours).toBe(4.3);
    expect(res.plan.summary).toMatch(/^4\.3h/);
    expect(res.changed_days).toHaveLength(1);
    expect(res.changed_days[0].local_date).toBe('2027-01-03');
  });

  it('repro case: makes Sunday a rest day via high-level intent while protecting Saturday long ride', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart);
    const satBefore = { ...plan.days[5] };

    const res = applyPlanAdjustment(plan, {
      reason: 'schedule',
      intent: "make Sunday a rest day and keep Saturday's long ride",
      today,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.days[6].workout_type).toBe('rest');
    expect(res.plan.days[6].target_duration_min).toBe(0);
    expect(res.plan.days[5]).toEqual(satBefore);
    expect(res.delta_min).toBe(-50);
    expect(res.new_hours).toBe(4.3);
  });

  it('supports swap action', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart);
    const satBefore = { ...plan.days[5] };
    const sunBefore = { ...plan.days[6] };

    const res = applyPlanAdjustment(plan, {
      reason: 'weather',
      changes: [{ weekday: 'sat', action: 'swap', to_weekday: 'sun' }],
      today,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.days[6].workout_title).toBe(satBefore.workout_title);
    expect(res.plan.days[6].target_duration_min).toBe(satBefore.target_duration_min);
    expect(res.plan.days[5].workout_title).toBe(sunBefore.workout_title);
    expect(res.plan.days[5].target_duration_min).toBe(sunBefore.target_duration_min);
    expect(res.delta_min).toBe(0);
    expect(res.changed_days).toHaveLength(2);
  });

  it('supports move action (destination gets workout, source becomes rest)', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart);
    const satBefore = { ...plan.days[5] };

    const res = applyPlanAdjustment(plan, {
      reason: 'schedule',
      changes: [{ weekday: 'sat', action: 'move', to_weekday: 'fri' }],
      today,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.days[4].workout_title).toBe(satBefore.workout_title);
    expect(res.plan.days[4].target_duration_min).toBe(100);
    expect(res.plan.days[5].workout_type).toBe('rest');
    expect(res.plan.days[5].target_duration_min).toBe(0);
    expect(res.delta_min).toBe(0);
  });

  it('supports set_workout action', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart);
    const res = applyPlanAdjustment(plan, {
      reason: 'schedule',
      changes: [
        {
          date: '2027-01-01',
          action: 'set_workout',
          workout: {
            title: 'Gym Strength & Core',
            type: 'strength',
            duration_min: 45,
            description: 'Squats, RDL, planks',
          },
        },
      ],
      today,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.days[4].workout_type).toBe('strength');
    expect(res.plan.days[4].workout_title).toBe('Gym Strength & Core');
    expect(res.plan.days[4].target_duration_min).toBe(45);
    expect(res.delta_min).toBe(45);
  });

  it('supports shorten and lengthen actions', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart);
    const shortened = applyPlanAdjustment(plan, {
      reason: 'schedule',
      changes: [{ weekday: 'sat', action: 'shorten', delta_min: 20 }],
      today,
    });
    expect(shortened.ok).toBe(true);
    if (!shortened.ok) return;
    expect(shortened.plan.days[5].target_duration_min).toBe(80);
    expect(shortened.delta_min).toBe(-20);

    const lengthened = applyPlanAdjustment(shortened.plan, {
      reason: 'schedule',
      changes: [{ weekday: 'fri', action: 'lengthen', duration_min: 40 }],
      today,
    });
    expect(lengthened.ok).toBe(true);
    if (!lengthened.ok) return;
    expect(lengthened.plan.days[4].workout_type).toBe('easy');
    expect(lengthened.plan.days[4].target_duration_min).toBe(40);
  });

  it('resolves high-level travel intent ("I am traveling Tue to Thu") and shifts key hard session', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart);
    const res = applyPlanAdjustment(plan, {
      reason: 'travel',
      intent: "I'm traveling Tue to Thu",
      today: '2026-12-28',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.days[1].workout_type).toBe('rest');
    expect(res.plan.days[2].workout_type).toBe('rest');
    expect(res.plan.days[3].workout_type).toBe('rest');
    // Key hard session (Tue 30/15 VO2) should have been relocated to an open rest day (Mon or Fri)
    const hasHardRelocated = res.plan.days.some((d, i) => (i === 0 || i === 4) && d.workout_type === 'hard');
    expect(hasHardRelocated).toBe(true);
    // Saturday long ride stays protected
    expect(res.plan.days[5].workout_type).toBe('long');
  });

  it('resolves high-level volume reduction ("reduce this week by 20%") while protecting the long ride', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart);
    const satBefore = plan.days[5].target_duration_min;
    const res = applyPlanAdjustment(plan, {
      reason: 'fatigue',
      intent: 'reduce this week by 20%',
      today: '2026-12-28',
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.delta_min).toBeLessThan(0);
    expect(res.plan.days[5].target_duration_min).toBe(satBefore);
  });

  it('resolves high-level illness intent ("I am sick")', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart);
    const res = applyPlanAdjustment(plan, {
      reason: 'illness',
      intent: "I'm sick",
      today: '2026-12-29', // Tue
    });

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.plan.days[1].workout_type).toBe('rest');
    expect(res.plan.days[2].workout_type).toBe('rest');
    expect(res.plan.days[3].workout_type).toBe('rest');
    expect(res.delta_min).toBeLessThan(-100);
  });

  it('blocks edits on locked week with explanation and alternatives', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart, [], true);
    const res = applyPlanAdjustment(plan, {
      reason: 'schedule',
      changes: [{ weekday: 'sun', action: 'rest' }],
      today,
    });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error_code).toBe('locked_by_human_coach');
    expect(res.alternatives.length).toBeGreaterThan(0);
  });

  it('blocks edits on past dates, allows editing today, and rejects vague no-op requests', () => {
    const plan = generateWeeklyPlan(makeProfile(), weekStart);

    const pastRes = applyPlanAdjustment(plan, {
      reason: 'schedule',
      changes: [{ weekday: 'tue', action: 'rest' }],
      today, // Thu Dec 31 -> Tue Dec 29 is past
    });
    expect(pastRes.ok).toBe(false);
    if (!pastRes.ok) {
      expect(pastRes.error_code).toBe('past_date');
      expect(pastRes.alternatives.length).toBeGreaterThan(0);
    }

    const todayRes = applyPlanAdjustment(plan, {
      reason: 'schedule',
      changes: [{ weekday: 'thu', action: 'rest' }],
      today, // Thu Dec 31 IS today -> allowed
    });
    expect(todayRes.ok).toBe(true);

    const noopRes = applyPlanAdjustment(plan, {
      reason: 'schedule',
      intent: 'just checking in',
      today,
    });
    expect(noopRes.ok).toBe(false);
    if (!noopRes.ok) {
      expect(noopRes.error_code).toBe('no_changes_applied');
    }
  });
});
