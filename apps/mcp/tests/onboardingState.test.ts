import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  BRAND,
  estimateMaxHrFromAgeRange,
  generateWeeklyPlan,
  getDayTypeFuelCue,
  resolveMaxHrBpm,
  weeklyRampCapPct,
} from '@pedalcrew/coach-core';
import {
  buildCompactOnboardingMessage,
  buildSetProfileArgs,
  canSubmitOnboarding,
  createOnboardingSelectionState,
  hasKnownEventDate,
  inferUnitSystemFromLocale,
  selectOnboardingOption,
  setOnboardingFreeText,
  setOnboardingFreeTextFocused,
  shouldAutoAdvanceOnboarding,
} from '../lib/mcp/onboardingState';
import { buildOnboardingQuestions } from '../lib/mcp/tools';
import { registerPedalCrewMcpServer } from '../lib/mcp/handler';
import { createMemoryStore } from '../lib/mcp/store';

describe('single-card onboarding selection state & auto-advance', () => {
  it('pre-populates goal, target_date, and combined weekly_commitment defaults while leaving age_range and sex unselected', () => {
    const card = buildOnboardingQuestions('2027-01-01');
    expect(card.total_steps).toBe(1);
    expect(card.questions.map((q) => q.id)).toEqual([
      'goal',
      'target_date',
      'weekly_commitment',
      'age_range',
      'sex',
    ]);

    const state = createOnboardingSelectionState(card.questions, { hostLocale: 'en-US' });
    expect(state.values.goal).toBe('Ride my first 60-mile ride');
    expect(state.values.weekly_commitment).toBe('3_4d_5h');
    expect(state.values.age_range).toBeUndefined();
    expect(state.values.sex).toBeUndefined();
    expect(state.inferredUnits).toBe('imperial');

    // Unanswered optional age/sex must NOT block "Looks right — finish setup"
    expect(canSubmitOnboarding(state)).toBe(true);
    // Must NOT auto-advance on mount
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);

    const args = buildSetProfileArgs(state);
    expect(args).toEqual({
      onboarding_step: 'complete',
      goal_title: 'Ride my first 60-mile ride',
      goal_deadline: '2027-03-26',
      weekly_hours_target: 5,
      days_per_week: '3–4 days',
      involvement: 'week_by_week',
      unit_system: 'imperial',
    });
    expect(args.age_range).toBeUndefined();
    expect(args.sex).toBeUndefined();
  });

  it('auto-advances once all visible questions have a value (defaults + tapped age/sex) and maps combined days+hours', () => {
    const card = buildOnboardingQuestions('2027-01-01');
    let state = createOnboardingSelectionState(card.questions, { hostLocale: 'en-GB' });
    expect(state.inferredUnits).toBe('metric');

    // Tapping weekly_commitment alone does NOT auto-advance because age_range and sex have no default
    state = selectOnboardingOption(state, 'weekly_commitment', 'weekends_4h', 'Weekends only · 4 h');
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);

    // Tapping age_range still waits for sex
    state = selectOnboardingOption(state, 'age_range', '50_59', '50–59');
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);

    // Tapping sex completes all 5 visible questions (3 defaults/tapped + 2 tapped) -> auto-advance!
    state = selectOnboardingOption(state, 'sex', 'female', 'Female');
    expect(shouldAutoAdvanceOnboarding(state)).toBe(true);

    expect(buildSetProfileArgs(state)).toEqual({
      onboarding_step: 'complete',
      goal_title: 'Ride my first 60-mile ride',
      goal_deadline: '2027-03-26',
      weekly_hours_target: 4,
      days_per_week: 'Weekends only',
      involvement: 'weekends_only',
      age_range: '50_59',
      sex: 'female',
      unit_system: 'metric',
    });
    expect(buildCompactOnboardingMessage(state)).toBe(
      'Pedal Crew setup: save my setup answers (goal=60-mile ride, target=~12 weeks (2027-03-26), weekly=Weekends only · 4 h, age=50–59, sex=Female, units=metric) and finish setup.'
    );
  });

  it('auto-skips target_date when custom event free-text includes a date and pauses auto-advance while focused', () => {
    expect(hasKnownEventDate('STP 2027, Jul 10')).toBe(true);
    expect(hasKnownEventDate('2027-07-10')).toBe(true);
    expect(hasKnownEventDate('Local charity ride')).toBe(false);
    expect(inferUnitSystemFromLocale('de-DE')).toBe('metric');
    expect(inferUnitSystemFromLocale('en-US')).toBe('imperial');

    const card = buildOnboardingQuestions('2027-01-01');
    let state = createOnboardingSelectionState(card.questions);
    state = selectOnboardingOption(state, 'goal', 'Train for a specific event', 'Specific event');
    state = setOnboardingFreeTextFocused(state, true);
    state = setOnboardingFreeText(state, 'custom_goal', 'STP 2027, July 10');
    expect(state.hiddenQuestionIds).toContain('target_date');

    state = selectOnboardingOption(state, 'age_range', '40_49', '40–49');
    state = selectOnboardingOption(state, 'sex', 'male', 'Male');
    // Still focused -> paused
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);
    state = setOnboardingFreeTextFocused(state, false);
    expect(shouldAutoAdvanceOnboarding(state)).toBe(true);

    const args = buildSetProfileArgs(state);
    expect(args.goal_title).toBe('STP 2027, July 10');
    expect(args.goal_deadline).toBeUndefined();
  });
});

describe('coach-core conservative age_range and sex guidance', () => {
  it('estimates max HR via Tanaka midpoint fallback and always prefers measured max_hr_bpm', () => {
    expect(estimateMaxHrFromAgeRange('under_30')).toBe(191);
    expect(estimateMaxHrFromAgeRange('40_49')).toBe(177);
    expect(estimateMaxHrFromAgeRange('60_plus')).toBe(163);
    expect(resolveMaxHrBpm({ age_range: '50_59', max_hr_bpm: null })).toEqual({
      max_hr_bpm: 170,
      source: 'estimated_tanaka',
    });
    expect(resolveMaxHrBpm({ age_range: '50_59', max_hr_bpm: 182 })).toEqual({
      max_hr_bpm: 182,
      source: 'measured',
    });
  });

  it('applies conservative 6%/wk ramp cap and recovery spacing for masters (50+) riders', () => {
    expect(weeklyRampCapPct('30_39')).toBe(10);
    expect(weeklyRampCapPct('50_59')).toBe(6);
    expect(weeklyRampCapPct('60_plus')).toBe(6);

    const plan = generateWeeklyPlan(
      {
        user_id: 'u1',
        timezone: 'America/Los_Angeles',
        unit_system: 'imperial',
        segment: 'enthusiast',
        philosophy: 'time_crunched',
        involvement: 'week_by_week',
        weekly_hours_target: 6,
        age_range: '50_59',
      },
      '2027-01-04'
    );
    const hardCount = plan.days.filter((d) => d.workout_type === 'hard').length;
    expect(hardCount).toBe(1);
    expect(plan.summary).toContain('≤6%/wk ramp cap');
  });

  it('adds modest fueling & iron recovery guidance for female riders on hard/long/race days only', () => {
    const femaleHard = getDayTypeFuelCue('hard', 60, 'female');
    const femaleEasy = getDayTypeFuelCue('easy', 60, 'female');
    const maleHard = getDayTypeFuelCue('hard', 75, 'male');

    expect(femaleHard.summary).toContain('iron');
    expect(femaleHard.summary).toContain('fasted');
    expect(femaleEasy.summary).not.toContain('iron');
    expect(maleHard.summary).not.toContain('iron');
  });
});

describe('MCP onboarding tools: 1-card flow, backward-compatible aliases, visibility & age/sex persistence', () => {
  async function connect() {
    const store = createMemoryStore('00000000-0000-4000-8000-000000000099', 'test@example.com');
    const server = new McpServer({ name: BRAND.mcpServerName, version: BRAND.mcpServerVersion });
    registerPedalCrewMcpServer(server, () => store);
    const client = new Client({ name: 'test-host', version: '1.0.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);
    return { client, store };
  }

  it('supports step="questions" + backward-compatible questions_1/questions_2 aliases and saves age_range + sex', async () => {
    const { client, store } = await connect();

    const list = await client.listTools();
    const setProfile = list.tools.find((t) => t.name === 'set_profile');
    expect((setProfile?._meta as { ui?: { visibility?: string[] } })?.ui?.visibility).toEqual(['model', 'app']);

    const q = await client.callTool({ name: 'get_onboarding', arguments: { step: 'questions' } });
    expect((q._meta as { view_slug?: string }).view_slug).toBe('onboarding-questions');
    expect((q.structuredContent as Record<string, unknown>).questions).toBeUndefined();
    const view = (q._meta as Record<string, unknown>)['pedalcrew/view'] as { questions: Array<{ id: string }> };
    expect(view.questions.map((x) => x.id)).toEqual(['goal', 'target_date', 'weekly_commitment', 'age_range', 'sex']);

    // Backward-compatible alias questions_1 returns the same single card
    const qAlias = await client.callTool({ name: 'get_onboarding', arguments: { step: 'questions_1' } });
    expect((qAlias._meta as { view_slug?: string }).view_slug).toBe('onboarding-questions');

    // Save via set_profile with age_range & sex -> returns All set directly
    const done = await client.callTool({
      name: 'set_profile',
      arguments: {
        onboarding_step: 'complete',
        goal_title: 'Finish a 100-mile century',
        goal_deadline: '2027-07-15',
        weekly_hours_target: 7,
        days_per_week: '4–5 days',
        age_range: '40_49',
        sex: 'male',
      },
    });
    expect((done._meta as { view_slug?: string }).view_slug).toBe('onboarding-done');
    const saved = await store.getProfile();
    expect(saved.age_range).toBe('40_49');
    expect(saved.sex).toBe('male');
  });
});
