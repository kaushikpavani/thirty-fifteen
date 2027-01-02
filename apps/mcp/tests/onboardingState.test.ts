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
import { buildOnboardingQuestions, parseEventDateFromText } from '../lib/mcp/tools';
import { classifyGoal } from '@pedalcrew/coach-core';
import { registerPedalCrewMcpServer } from '../lib/mcp/handler';
import { createMemoryStore } from './helpers/memoryStore';

describe('single-card onboarding selection state & auto-advance', () => {
  it('leaves the goal unselected (no default), keeps target date and weekly defaults, and hides How far? initially', () => {
    const card = buildOnboardingQuestions('2027-01-01');
    expect(card.total_steps).toBe(1);
    expect(card.questions.map((q) => q.id)).toEqual([
      'goal',
      'goal_distance',
      'target_date',
      'weekly_commitment',
      'age_range',
      'sex',
    ]);
    const goalQ = card.questions.find((q) => q.id === 'goal')!;
    expect(goalQ.options!.map((o) => (typeof o === 'string' ? o : o.label))).toEqual([
      'Ride farther',
      'Get faster',
      'Train for an event',
      'Get fitter & healthier',
      'Ride more & enjoy it',
    ]);
    expect(goalQ.options!.some((o) => typeof o !== 'string' && o.is_default)).toBe(false);

    const state = createOnboardingSelectionState(card.questions, { hostLocale: 'en-US' });
    expect(state.values.goal).toBeUndefined();
    expect(state.hiddenQuestionIds).toContain('goal_distance');
    expect(state.values.weekly_commitment).toBe('3_4d_5h');
    expect(state.values.age_range).toBeUndefined();
    expect(state.values.sex).toBeUndefined();
    expect(state.inferredUnits).toBe('imperial');

    // Unanswered optional age/sex must NOT block "Looks right — finish setup"
    expect(canSubmitOnboarding(state)).toBe(true);
    // Must NOT auto-advance on mount
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);
    // "Looks right" without a goal saves no goal instead of a road default
    expect(buildSetProfileArgs(state).goal_title).toBeUndefined();
  });

  it('requires the goal (and How far? for Ride farther) before auto-advancing, and maps the distance into the goal title', () => {
    const card = buildOnboardingQuestions('2027-01-01');
    let state = createOnboardingSelectionState(card.questions, { hostLocale: 'en-GB' });
    expect(state.inferredUnits).toBe('metric');

    state = selectOnboardingOption(state, 'weekly_commitment', 'weekends_4h', 'Weekends only · 4 h');
    // No goal yet -> no auto-advance
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);

    state = selectOnboardingOption(state, 'goal', 'ride_farther', 'Ride farther');
    expect(state.hiddenQuestionIds).not.toContain('goal_distance');
    state = selectOnboardingOption(state, 'age_range', '50_59', '50–59');
    state = selectOnboardingOption(state, 'sex', 'female', 'Female');
    // How far? still unanswered
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);

    state = selectOnboardingOption(state, 'goal_distance', '80km', '80 km');
    expect(shouldAutoAdvanceOnboarding(state)).toBe(true);

    expect(buildSetProfileArgs(state)).toEqual({
      onboarding_step: 'complete',
      goal_title: 'Ride farther · 80 km',
      goal_kind: 'ride_farther',
      goal_deadline: '2027-03-26',
      weekly_hours_target: 4,
      days_per_week: 'Weekends only',
      involvement: 'weekends_only',
      age_range: '50_59',
      sex: 'female',
      unit_system: 'metric',
    });
    expect(buildCompactOnboardingMessage(state)).toBe(
      'Pedal Crew setup: save my setup answers (goal=Ride farther · 80 km, target=~12 weeks (2027-03-26), weekly=Weekends only · 4 h, age=50–59, sex=Female, units=metric) and finish setup.'
    );

    // Switching away from Ride farther hides How far? again
    state = selectOnboardingOption(state, 'goal', 'get_faster', 'Get faster');
    expect(state.hiddenQuestionIds).toContain('goal_distance');
    expect(buildSetProfileArgs(state).goal_title).toBe('Get faster');
  });

  it('skips the target date for Ride more & enjoy it and keeps legacy goal titles working', () => {
    const card = buildOnboardingQuestions('2027-01-01');
    let state = createOnboardingSelectionState(card.questions);
    state = selectOnboardingOption(state, 'goal', 'ride_enjoy', 'Ride more & enjoy it');
    expect(state.hiddenQuestionIds).toContain('target_date');
    expect(buildSetProfileArgs(state).goal_deadline).toBeUndefined();
    expect(buildSetProfileArgs(state).goal_title).toBe('Ride more & enjoy it');
    state = selectOnboardingOption(state, 'goal', 'fitter_healthier', 'Fitter & healthier');
    expect(state.hiddenQuestionIds).not.toContain('target_date');

    let legacy = createOnboardingSelectionState(card.questions);
    legacy = selectOnboardingOption(legacy, 'goal', 'Ride my first 60-mile ride', '60-mile ride');
    expect(legacy.hiddenQuestionIds).not.toContain('goal_distance');
    expect(buildSetProfileArgs(legacy).goal_title).toBe('Ride my first 60-mile ride');
  });

  it('auto-skips target_date when custom event free-text includes a date and pauses auto-advance while focused', () => {
    expect(hasKnownEventDate('STP 2027, Jul 10')).toBe(true);
    expect(hasKnownEventDate('2027-07-10')).toBe(true);
    expect(hasKnownEventDate('Local charity ride')).toBe(false);
    expect(inferUnitSystemFromLocale('de-DE')).toBe('metric');
    expect(inferUnitSystemFromLocale('en-US')).toBe('imperial');

    const card = buildOnboardingQuestions('2027-01-01');
    let state = createOnboardingSelectionState(card.questions);
    state = selectOnboardingOption(state, 'goal', 'train_event', 'Event');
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
    expect(view.questions.map((x) => x.id)).toEqual(['goal', 'goal_distance', 'target_date', 'weekly_commitment', 'age_range', 'sex']);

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

describe('bike-neutral goals -> coach goal kinds and plan shaping', () => {
  const base = {
    user_id: 'u1',
    timezone: 'America/Los_Angeles',
    unit_system: 'imperial' as const,
    segment: 'enthusiast' as const,
    philosophy: 'pyramidal' as const,
    involvement: 'week_by_week' as const,
    weekly_hours_target: 5,
  };
  const goal = (title: string, measure = 'event', measure_params: Record<string, unknown> = {}) => ({
    id: 'g1',
    user_id: 'u1',
    title,
    measure,
    measure_params,
    priority: 1,
    status: 'active' as const,
  });

  it('classifies new and legacy goal titles', () => {
    expect(classifyGoal({ title: 'Ride farther · 50 miles' })).toMatchObject({ kind: 'distance', distance: { value: 50, unit: 'mi' } });
    expect(classifyGoal({ title: 'Ride farther · 80 km' })).toMatchObject({ kind: 'distance', distance: { value: 80, unit: 'km' } });
    expect(classifyGoal({ title: 'Ride farther · An all-day adventure' })).toMatchObject({ kind: 'distance', adventure: true });
    expect(classifyGoal({ title: 'Get faster' }).kind).toBe('performance');
    expect(classifyGoal({ title: 'STP 2027, July 10' }).kind).toBe('event');
    expect(classifyGoal({ title: 'Get fitter & healthier' }).kind).toBe('fitness');
    expect(classifyGoal({ title: 'Ride more & enjoy it' }).kind).toBe('consistency');
    // Legacy stored values
    expect(classifyGoal({ title: 'Ride my first 60-mile ride' })).toMatchObject({ kind: 'distance', distance: { value: 60, unit: 'mi' } });
    expect(classifyGoal({ title: 'Finish a 100-mile century' })).toMatchObject({ kind: 'distance', distance: { value: 100, unit: 'mi' } });
    expect(classifyGoal({ title: 'Raise my FTP / get faster' }).kind).toBe('performance');
    expect(classifyGoal({ title: 'Train for a specific event' }).kind).toBe('event');
  });

  it('shapes the long ride toward the target distance and respects ride type', () => {
    const farther = generateWeeklyPlan(base, '2027-01-04', [], false, { goals: [goal('Ride farther · 50 miles', 'distance')] });
    const long = farther.days.find((d) => d.workout_type === 'long')!;
    expect(long.workout_title).toBe('Long Ride — Build Toward 50 miles');
    expect(farther.summary).toContain('building toward 50 miles');

    const gravel = generateWeeklyPlan({ ...base, ride_type: 'gravel' as const }, '2027-01-04', [], false, { goals: [goal('Ride farther · 50 miles', 'distance')] });
    expect(gravel.days.find((d) => d.workout_type === 'long')!.workout_title).toBe('Gravel Long Ride — Build Toward 50 miles');

    const enjoy = generateWeeklyPlan(base, '2027-01-04', [], false, { goals: [goal('Ride more & enjoy it', 'consistency')] });
    expect(enjoy.days.some((d) => d.workout_type === 'hard')).toBe(false);

    const mtb = generateWeeklyPlan({ ...base, ride_type: 'mtb' as const }, '2027-01-04', [], false, { goals: [goal('Get faster', 'performance')] });
    expect(mtb.days.some((d) => d.workout_title === 'Trail Efforts / Climb Repeats')).toBe(true);

    // No goals: unchanged legacy behaviour
    const plain = generateWeeklyPlan(base, '2027-01-04');
    expect(plain.days.find((d) => d.workout_type === 'long')!.workout_title).toBe('Long Endurance Ride');
  });

  it('parses event dates from event text', () => {
    expect(parseEventDateFromText('STP 2027, July 10', '2027-01-01')).toBe('2027-07-10');
    expect(parseEventDateFromText('2027-07-10', '2027-01-01')).toBe('2027-07-10');
    expect(parseEventDateFromText('Gran fondo 7/10/2027', '2027-01-01')).toBe('2027-07-10');
    expect(parseEventDateFromText('Local charity ride', '2027-01-01')).toBeNull();
  });
});

describe('set_profile saves goal kinds and All set leads with the first ride idea', () => {
  async function connect() {
    const store = createMemoryStore('00000000-0000-4000-8000-000000000098', 'rider@example.com');
    const server = new McpServer({ name: BRAND.mcpServerName, version: BRAND.mcpServerVersion });
    registerPedalCrewMcpServer(server, () => store);
    const client = new Client({ name: 'test-host', version: '1.0.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);
    return { client, store };
  }

  it('stores Ride farther as a distance goal with target distance and returns a first ride idea', async () => {
    const { client, store } = await connect();
    const done = await client.callTool({
      name: 'set_profile',
      arguments: {
        onboarding_step: 'complete',
        goal_title: 'Ride farther · 50 miles',
        goal_kind: 'ride_farther',
        goal_deadline: '2027-03-26',
        weekly_hours_target: 5,
      },
    });
    const goals = await store.listGoals();
    expect(goals).toHaveLength(1);
    expect(goals[0].measure).toBe('distance');
    expect(goals[0].measure_params).toMatchObject({ onboarding_goal: 'ride_farther', target_distance: 50, distance_unit: 'mi' });
    expect(goals[0].target).toBeGreaterThan(80000);
    const view = (done._meta as Record<string, unknown>)['pedalcrew/view'] as { first_ride_idea?: { headline: string } };
    expect(view.first_ride_idea?.headline).toBeTruthy();
    const modelText = JSON.stringify({ t: done.content, sc: done.structuredContent });
    expect(modelText).not.toContain(view.first_ride_idea!.headline);

    // Editing setup updates the same goal instead of adding a duplicate
    await client.callTool({
      name: 'set_profile',
      arguments: { onboarding_step: 'complete', goal_title: 'Get faster', goal_kind: 'get_faster' },
    });
    const after = await store.listGoals();
    expect(after).toHaveLength(1);
    expect(after[0].measure).toBe('performance');
  });

  it('maps legacy titles and stores an event date parsed from the event text', async () => {
    const { client, store } = await connect();
    await client.callTool({ name: 'set_profile', arguments: { onboarding_step: 'complete', goal_title: 'Finish a 100-mile century' } });
    let goals = await store.listGoals();
    expect(goals[0].measure).toBe('distance');
    expect(goals[0].measure_params).toMatchObject({ target_distance: 100, distance_unit: 'mi' });

    await client.callTool({ name: 'set_profile', arguments: { onboarding_step: 'complete', goal_title: 'STP 2027, July 10', goal_kind: 'train_event' } });
    goals = await store.listGoals();
    expect(goals).toHaveLength(1);
    expect(goals[0].measure).toBe('event');
    expect(goals[0].deadline).toBe('2027-07-10');
  });
});
