import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './helpers/memoryStore';
import { formatToolResult, runGetOnboarding, runSetPreferences, runSetProfile } from '../lib/mcp/tools';
import { renderMcpViewHtml } from '../lib/mcp/views';

describe('Pedal Crew defaults-on after onboarding & card button reliability', () => {
  it('defaults all email & routine preferences ON for new riders and supports opt-outs via set_preferences', async () => {
    const store = createMemoryStore('defaults-on-rider', 'rider@example.com');
    const initial = await store.getPrefs();
    expect(initial.email_fallback_enabled).toBe(true);
    expect(initial.pre_ride_email_enabled).toBe(true);
    expect(initial.weekly_email_enabled).toBe(true);
    expect(initial.weekly_digest_enabled).toBe(true);
    expect(initial.morning_brief_routine_enabled).toBe(true);
    expect(initial.evening_ride_check_routine_enabled).toBe(true);
    expect(initial.weekend_preview_routine_enabled).toBe(true);

    // Opt out of morning emails & morning brief routine
    const res = await runSetPreferences(store, {
      email_fallback_enabled: false,
      morning_brief_routine_enabled: false,
    });
    expect(res.view).toBe('preferences-saved');
    expect(res.text).toMatch(/morning email fallback off/i);
    expect(res.text).toMatch(/morning routine off/i);
    expect(res.text).toMatch(/delete\/disable these scheduled routine\(s\).*morning_brief/i);
    expect((res.structuredContent as { host_delete_routines?: string[] }).host_delete_routines).toEqual(['morning_brief']);

    // Verify model-visible formatted MCP result retains host_delete_routines & instructions
    const formattedPref = formatToolResult(res);
    expect((formattedPref.content[0] as { text: string }).text).toMatch(/morning_brief/);
    expect((formattedPref.structuredContent as { host_delete_routines?: string[] }).host_delete_routines).toEqual(['morning_brief']);

    const after = await store.getPrefs();
    expect(after.email_fallback_enabled).toBe(false);
    expect(after.morning_brief_routine_enabled).toBe(false);
    expect(after.pre_ride_email_enabled).toBe(true);
    expect(after.evening_ride_check_routine_enabled).toBe(true);
    expect(after.weekend_preview_routine_enabled).toBe(true);
  });

  it('All set completion tells the host to create routines & run get_account_setup without asking', async () => {
    const store = createMemoryStore('defaults-on-done', 'rider@example.com');
    const done = await runSetProfile(store, {
      onboarding_step: 'complete',
      goal_title: 'Ride farther · 50 miles',
      weekly_hours_target: 6,
      days_per_week: '3-4 days',
      unit_system: 'imperial',
    });

    expect(done.view).toBe('onboarding-done');
    expect(done.text).toMatch(/WITHOUT ASKING/i);
    expect(done.text).toContain('recommended_routines');
    expect(done.text).toContain('get_account_setup');
    expect(done.text).toContain('report_account_status');
    expect(done.text).toContain('set_preferences');

    const sc = done.structuredContent as {
      defaults_on?: Record<string, string>;
      recommended_routines?: Array<{ id: string; default_on?: boolean; requires_rider_ok?: boolean }>;
    };
    expect(sc.defaults_on?.ride_accounts).toContain('chat app');
    expect(sc.defaults_on?.morning_brief).toContain('7:00 AM');
    expect(sc.defaults_on?.evening_ride_check).toContain('6:00 PM');
    expect(sc.defaults_on?.weekend_preview).toContain('Wed 6:00 PM');
    expect(sc.defaults_on?.opt_out_hint).toContain('stop morning briefs');

    expect(sc.recommended_routines?.map((r) => r.id)).toEqual(['morning_brief', 'evening_ride_check', 'weekend_preview']);
    for (const r of sc.recommended_routines ?? []) {
      expect(r.default_on).toBe(true);
      expect(r.requires_rider_ok).toBe(false);
    }

    // Verify model-visible formatted MCP result retains host instructions & defaults_on
    const formattedDone = formatToolResult(done);
    expect((formattedDone.content[0] as { text: string }).text).toMatch(/WITHOUT ASKING/i);
    expect((formattedDone.content[0] as { text: string }).text).toContain('get_account_setup');
    expect((formattedDone.structuredContent as { defaults_on?: Record<string, string> }).defaults_on?.morning_brief).toContain('7:00 AM');

    // get_onboarding({ step: 'done' }) matches the same defaults-on shape
    const again = await runGetOnboarding(store, { step: 'done' });
    expect(again.view).toBe('onboarding-done');
    expect(again.text).toMatch(/WITHOUT ASKING/i);
  });

  it('All set HTML has no setup buttons, never lies with "Sent ✓", and includes inline retry + honest ui/message hints', () => {
    const html = renderMcpViewHtml('onboarding-done');
    expect(html).not.toContain('How should I get your rides?');
    expect(html).not.toContain('Daily coaching & next steps');
    expect(html).not.toContain('Set up morning brief');
    expect(html).not.toContain('Sent ✓');
    expect(html).toContain('What’s on');
    expect(html).toContain('This week’s plan');
    expect(html).toContain('Asked your chat app…');
    expect(html).toContain('Nothing yet? Say');
    expect(html).toContain('Retry');
  });
});
