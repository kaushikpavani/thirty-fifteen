import { describe, expect, it } from 'vitest';
import { escapeHtml, renderEmailShell } from '../lib/dailyLoop/emailTemplate';
import { runHourlyDailyLoop } from '../lib/dailyLoop/runner';
import type { SupabaseClient } from '@supabase/supabase-js';

function createMockSupabase(riders: Array<Record<string, unknown>>, prefs: Array<Record<string, unknown>>) {
  const tableData: Record<string, Array<Record<string, unknown>>> = {
    rider_profiles: riders,
    daily_loop_prefs: prefs,
    training_plans: [],
    plan_days: [],
    daily_readiness: [],
    activities: [],
    ride_option_picks: [],
    events: [],
    goals: [],
    audit_events: [],
  };

  const from = (table: string) => {
    const rows = tableData[table] ?? [];
    const chain = {
      select: () => chain,
      not: () => chain,
      eq: (col: string, val: unknown) => {
        const filtered = rows.filter((r) => r[col] === val);
        return {
          ...chain,
          maybeSingle: async () => ({ data: filtered[0] ?? null, error: null }),
          order: () => ({ limit: async () => ({ data: filtered, error: null }) }),
          gte: () => ({ lte: () => ({ order: async () => ({ data: filtered, error: null }) }) }),
          then: (cb: (v: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: filtered, error: null }).then(cb),
        };
      },
      in: (col: string, vals: unknown[]) => {
        const filtered = rows.filter((r) => vals.includes(r[col]));
        return Promise.resolve({ data: filtered, error: null });
      },
      range: async (start: number, end: number) => ({ data: rows.slice(start, end + 1), error: null }),
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      insert: async () => ({ data: null, error: null }),
      upsert: async () => ({ data: null, error: null }),
      update: () => ({ eq: async () => ({ data: null, error: null }) }),
    };
    return chain;
  };

  return { from } as unknown as SupabaseClient;
}

describe('Daily loop runner & shared email template', () => {
  it('escapes HTML entities and wraps content in Pedal Crew email shell without /settings or /insights', () => {
    expect(escapeHtml('<script>"a" & \'b\'</script>')).toBe('&lt;script&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/script&gt;');
    const html = renderEmailShell({
      kicker: 'Weekly Review',
      title: '3 rides · 4h 30m',
      bodyHtml: '<p>Great consistency.</p>',
    });
    expect(html).toContain('Pedal Crew');
    expect(html).toContain('Weekly Review');
    expect(html).not.toContain('/settings');
    expect(html).not.toContain('/insights');
  });

  it('paginates riders, skips paused riders, and runs safely with bounded concurrency', async () => {
    const mockSb = createMockSupabase(
      [
        { user_id: 'u1', email: 'a@example.com', timezone: 'America/Los_Angeles', unit_system: 'imperial' },
        { user_id: 'u2', email: 'b@example.com', timezone: 'America/Los_Angeles', unit_system: 'metric' },
      ],
      [
        { user_id: 'u1', paused_until: '2099-12-31', email_fallback_enabled: true },
        { user_id: 'u2', paused_until: null, email_fallback_enabled: false, pre_ride_email_enabled: false, weekly_email_enabled: false, weekly_insights_enabled: false },
      ]
    );

    const summary = await runHourlyDailyLoop(mockSb, new Date('2027-01-01T18:00:00Z'));
    expect(summary.checked_riders).toBe(2);
    expect(summary.skipped).toBe(1);
    expect(summary.morning_fallbacks_sent).toBe(0);
  });
});
