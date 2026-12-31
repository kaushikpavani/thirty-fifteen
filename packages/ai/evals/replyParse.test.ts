import { afterEach, describe, expect, it, vi } from 'vitest';
import { heuristicParseEmailReply, parseEmailReply } from '../src/index';

describe('email reply parser', () => {
  afterEach(() => {
    delete process.env.AI_GATEWAY_API_KEY;
    delete process.env.AI_GATEWAY_DISABLED;
  });

  it('parses ride + weight in one reply deterministically', () => {
    const res = heuristicParseEmailReply('did 42 miles today, felt strong, 2h30m, 172 lb', '2026-12-31', 'imperial');
    expect(res.intent).toBe('log');
    expect(res.activities).toHaveLength(1);
    expect(res.activities[0].distance).toBe(42);
    expect(res.activities[0].distance_unit).toBe('mi');
    expect(res.activities[0].duration_min).toBe(150);
    expect(res.measurements).toHaveLength(1);
    expect(res.measurements[0].type_code).toBe('weight_kg');
    expect(res.measurements[0].value).toBe(172);
    expect(res.measurements[0].unit).toBe('lb');
  });

  it('refuses forbidden actions by email', () => {
    const res = heuristicParseEmailReply('Please delete my account and all data', '2026-12-31', 'imperial');
    expect(res.intent).toBe('forbidden');
    expect(res.forbidden_action).toBe('delete_my_data');
  });

  it('parses pause and weather plan adjustments', () => {
    const pause = heuristicParseEmailReply('pause emails for 2 weeks', '2026-12-31', 'imperial');
    expect(pause.intent).toBe('pause');
    expect(pause.pause_days).toBe(14);

    const adj = heuristicParseEmailReply('rain tomorrow, move Saturday long ride to Sunday', '2026-12-31', 'imperial');
    expect(adj.intent).toBe('adjust_plan');
    expect(adj.adjust_plan?.reason).toBe('weather');
  });

  it('retries 429 with backoff (1s -> 3s) and succeeds when AI Gateway recovers', async () => {
    process.env.AI_GATEWAY_API_KEY = 'test-key';
    const sleeps: number[] = [];
    let calls = 0;
    const mockFetch = vi.fn(async () => {
      calls++;
      if (calls === 1) return new Response('rate limited', { status: 429 });
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  intent: 'log',
                  activities: [{ distance: 42, distance_unit: 'mi', duration_min: 150 }],
                  measurements: [{ type_code: 'weight_kg', value: 172, unit: 'lb' }],
                  summary: 'Logged 42 mi ride and 172 lb.',
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const outcome = await parseEmailReply({
      replyText: 'did 42 miles today, 2h30m, 172 lb',
      todayIso: '2026-12-31',
      unitSystem: 'imperial',
      fetchFn: mockFetch,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    expect(outcome.ok).toBe(true);
    expect(outcome.usedFallbackParser).toBe(false);
    expect(sleeps).toEqual([1000]);
    expect(outcome.parsed?.activities[0].distance).toBe(42);
  });

  it('returns rateLimited=true cleanly after exhausting 429 retries', async () => {
    process.env.AI_GATEWAY_API_KEY = 'test-key';
    const sleeps: number[] = [];
    const mockFetch = vi.fn(async () => new Response('rate limited', { status: 429 })) as unknown as typeof fetch;

    const outcome = await parseEmailReply({
      replyText: 'rode 20 miles',
      todayIso: '2026-12-31',
      unitSystem: 'imperial',
      fetchFn: mockFetch,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
    });

    expect(outcome.ok).toBe(false);
    expect(outcome.rateLimited).toBe(true);
    expect(sleeps).toEqual([1000, 3000]);
  });
});
