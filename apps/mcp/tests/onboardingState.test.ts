import { describe, expect, it } from 'vitest';
import {
  buildCompactOnboardingMessage,
  buildSetProfileArgs,
  canSubmitOnboarding,
  createOnboardingSelectionState,
  selectOnboardingOption,
  setOnboardingFreeText,
  setOnboardingFreeTextFocused,
  shouldAutoAdvanceOnboarding,
} from '../lib/mcp/onboardingState';
import { buildOnboardingSet1, buildOnboardingSet2 } from '../lib/mcp/tools';

describe('onboardingState (in-card selection & auto-advance logic)', () => {
  it('pre-populates Set 1 defaults so one-tap "Looks right" works without auto-submitting on mount', () => {
    const set1 = buildOnboardingSet1('2026-12-31');
    const state = createOnboardingSelectionState(set1.questions);

    expect(state.choiceQuestionIds).toEqual(['goal', 'target_date', 'weekly_hours_target']);
    expect(state.values.goal).toBe('Ride my first 60-mile ride');
    expect(state.values.target_date).toBe('2027-03-25');
    expect(state.values.weekly_hours_target).toBe(5);
    expect(canSubmitOnboarding(state)).toBe(true);
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);

    const args = buildSetProfileArgs(1, state);
    expect(args).toEqual({
      onboarding_step: 'set_1',
      goal_title: 'Ride my first 60-mile ride',
      goal_deadline: '2027-03-25',
      weekly_hours_target: 5,
    });
  });

  it('auto-advances Set 1 only once all 3 choice questions have a selection (including tapping a default)', () => {
    const set1 = buildOnboardingSet1('2026-12-31');
    let state = createOnboardingSelectionState(set1.questions);

    state = selectOnboardingOption(state, 'goal', 'Finish a 100-mile century', '100-mile century');
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);

    state = selectOnboardingOption(state, 'target_date', '2027-07-15', 'This summer');
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);

    // Tapping the default option on the 3rd question counts as answering it
    state = selectOnboardingOption(state, 'weekly_hours_target', 5, '5 hrs/wk');
    expect(shouldAutoAdvanceOnboarding(state)).toBe(true);

    expect(buildSetProfileArgs(1, state)).toEqual({
      onboarding_step: 'set_1',
      goal_title: 'Finish a 100-mile century',
      goal_deadline: '2027-07-15',
      weekly_hours_target: 5,
    });
    expect(buildCompactOnboardingMessage(1, state)).toBe(
      'Pedal Crew setup: save my Set 1 answers (goal=100-mile century, target=This summer, hours=5 hrs/wk) and show Set 2.'
    );
  });

  it('omits goal_deadline when "No fixed date" is chosen and lets optional custom event text override goal_title', () => {
    const set1 = buildOnboardingSet1('2026-12-31');
    let state = createOnboardingSelectionState(set1.questions);
    state = selectOnboardingOption(state, 'goal', 'Train for a specific event', 'Specific event');
    state = selectOnboardingOption(state, 'target_date', '', 'No fixed date');
    state = selectOnboardingOption(state, 'weekly_hours_target', 7.5, '7–8 hrs/wk');

    // Free-text empty does NOT block auto-advance
    expect(shouldAutoAdvanceOnboarding(state)).toBe(true);

    // Focusing free-text pauses auto-advance; blurring resumes it
    state = setOnboardingFreeTextFocused(state, true);
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);
    state = setOnboardingFreeText(state, 'custom_goal', 'STP 2027 (207 mi)');
    state = setOnboardingFreeTextFocused(state, false);
    expect(shouldAutoAdvanceOnboarding(state)).toBe(true);

    const args = buildSetProfileArgs(1, state);
    expect(args).toEqual({
      onboarding_step: 'set_1',
      goal_title: 'STP 2027 (207 mi)',
      weekly_hours_target: 7.5,
    });
    expect(args.goal_deadline).toBeUndefined();
    expect(buildCompactOnboardingMessage(1, state)).toBe(
      'Pedal Crew setup: save my Set 1 answers (goal=STP 2027 (207 mi), target=No fixed date, hours=7–8 hrs/wk) and show Set 2.'
    );
  });

  it('tracks Set 2 selections, leaves weekly_notes optional, and maps plain-English choices to set_profile fields', () => {
    const set2 = buildOnboardingSet2(
      { segment: 'enthusiast', unit_system: 'imperial', weekly_hours_target: 5 },
      { title: 'STP 2027', deadline: '2027-07-10' }
    );
    expect(set2.previous_step_summary).toEqual({
      label: 'Set 1',
      text: 'STP 2027 · 5 hrs/wk',
      edit_step: 'questions_1',
      edit_message: 'Edit Set 1 answers.',
    });

    let state = createOnboardingSelectionState(set2.questions);
    expect(state.choiceQuestionIds).toEqual(['riding_level', 'days_per_week', 'unit_system', 'data_sources']);
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);

    state = selectOnboardingOption(state, 'riding_level', 'Weekend rider', 'Weekend rider');
    state = selectOnboardingOption(state, 'days_per_week', 'Weekends only', 'Weekends only');
    state = selectOnboardingOption(state, 'unit_system', 'metric', 'Kilometers (km)');
    expect(shouldAutoAdvanceOnboarding(state)).toBe(false);

    state = selectOnboardingOption(state, 'data_sources', 'strava_or_garmin', 'Strava or Garmin');
    // Optional weekly_notes left empty does NOT block auto-advance
    expect(shouldAutoAdvanceOnboarding(state)).toBe(true);

    state = setOnboardingFreeText(state, 'weekly_notes', 'Weekend rides + Tue/Thu gym');
    expect(buildSetProfileArgs(2, state)).toEqual({
      onboarding_step: 'complete',
      segment: 'enthusiast',
      involvement: 'weekends_only',
      days_per_week: 'Weekends only',
      unit_system: 'metric',
      ride_source_preference: 'strava_or_garmin',
      weekly_notes: 'Weekend rides + Tue/Thu gym',
    });
    expect(buildCompactOnboardingMessage(2, state)).toBe(
      'Pedal Crew setup: save my Set 2 answers (level=Weekend rider, days=Weekends only, units=Kilometers (km), rides=Strava or Garmin, notes=Weekend rides + Tue/Thu gym) and finish setup.'
    );
  });

  it('pre-selects saved Set 1 values when rider taps Edit to return to Set 1', () => {
    const set1Edit = buildOnboardingSet1('2026-12-31', {
      goal_title: 'Finish a 100-mile century',
      goal_deadline: '2027-07-15',
      weekly_hours_target: 7.5,
    });
    const state = createOnboardingSelectionState(set1Edit.questions);
    expect(state.values.goal).toBe('Finish a 100-mile century');
    expect(state.values.target_date).toBe('2027-07-15');
    expect(state.values.weekly_hours_target).toBe(7.5);
  });
});


import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BRAND } from '@pedalcrew/coach-core';
import { registerPedalCrewMcpServer } from '../lib/mcp/handler';
import { createMemoryStore } from '../lib/mcp/store';

describe('onboarding resume-aware auto step, answers passthrough, and _meta.ui.visibility', () => {
  async function connect() {
    const store = createMemoryStore('00000000-0000-4000-8000-000000000099', 'test@example.com');
    const server = new McpServer({ name: BRAND.mcpServerName, version: BRAND.mcpServerVersion });
    registerPedalCrewMcpServer(server, () => store);
    const client = new Client({ name: 'test-host', version: '1.0.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);
    return { client, store };
  }

  it('declares _meta.ui.visibility including "app" on tools so SEP-1865 hosts permit view-initiated tools/call', async () => {
    const { client } = await connect();
    const list = await client.listTools();
    const setProfile = list.tools.find((t) => t.name === 'set_profile');
    const getOnboarding = list.tools.find((t) => t.name === 'get_onboarding');
    expect((setProfile?._meta as { ui?: { visibility?: string[] } })?.ui?.visibility).toEqual(['model', 'app']);
    expect((getOnboarding?._meta as { ui?: { visibility?: string[] } })?.ui?.visibility).toEqual(['model', 'app']);
  });

  it('makes get_onboarding(step="auto") resume-aware: returns Set 2 (never Welcome) once Set 1 is saved', async () => {
    const { client } = await connect();
    const step0 = await client.callTool({ name: 'get_onboarding', arguments: { step: 'auto' } });
    expect((step0._meta as { view_slug?: string }).view_slug).toBe('welcome');

    await client.callTool({
      name: 'set_profile',
      arguments: {
        onboarding_step: 'set_1',
        goal_title: 'Ride my first 60-mile ride',
        goal_deadline: '2027-03-26',
        weekly_hours_target: 5,
      },
    });

    // Calling get_onboarding({ step: 'auto' }) after Set 1 MUST resume at Set 2, not restart Welcome
    const resumed = await client.callTool({ name: 'get_onboarding', arguments: { step: 'auto' } });
    expect((resumed._meta as { view_slug?: string }).view_slug).toBe('onboarding-questions');
    expect((resumed.structuredContent as { step_number?: number }).step_number).toBe(2);
  });

  it('accepts answers directly in get_onboarding({ step: "questions_2", answers }) and saves + advances', async () => {
    const { client } = await connect();
    const res = await client.callTool({
      name: 'get_onboarding',
      arguments: {
        step: 'questions_2',
        answers: {
          goal_title: 'Finish a 100-mile century',
          goal_deadline: '2027-07-15',
          weekly_hours_target: 7.5,
        },
      },
    });
    expect((res._meta as { view_slug?: string }).view_slug).toBe('onboarding-questions');
    expect((res.structuredContent as { step_number?: number }).step_number).toBe(2);
    expect((res.structuredContent as Record<string, unknown>).questions).toBeUndefined();
    expect(((res._meta as Record<string, unknown>)['pedalcrew/view'] as { previous_step_summary?: { text: string } }).previous_step_summary?.text).toBe(
      'Finish a 100-mile century · 7.5 hrs/wk'
    );
  });
});
