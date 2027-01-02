import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BRAND } from '@pedalcrew/coach-core';
import { registerPedalCrewMcpServer } from '../lib/mcp/handler';
import { createMemoryStore } from '../lib/mcp/store';
import { extractFirstNameFromAuthUser } from '../lib/mcp/jwt';
import { MCP_APP_MIME } from '../lib/mcp/views';

async function createConnectedTestMcp() {
  const store = createMemoryStore('00000000-0000-4000-8000-000000000001', 'rider@example.com');
  const server = new McpServer({ name: BRAND.mcpServerName, version: BRAND.mcpServerVersion });
  registerPedalCrewMcpServer(server, () => store);

  const client = new Client({ name: 'test-claude-host', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, server, store };
}

const RELAY_PREFIX =
  "If the Pedal Crew card rendered above, don't restate it. If no card is visible (e.g. scheduled task), summarize this for the rider:";

describe('End-to-end MCP server over JSON-RPC (all 15 tools + 11+ ui:// views)', () => {
  it('registers all 15 tools and all ui://pedalcrew/* resources and exercises every tool end-to-end', async () => {
    const { client } = await createConnectedTestMcp();

    const toolsList = await client.listTools();
    expect(toolsList.tools).toHaveLength(27);
    const names = toolsList.tools.map((t) => t.name).sort();
    expect(names).toEqual([
      'add_club',
      'add_event',
      'adjust_plan',
      'connect_source',
      'delete_my_data',
      'export_activity_file',
      'export_my_data',
      'find_local_rides',
      'get_account_setup',
      'get_onboarding',
      'get_plan',
      'get_progress',
      'get_ride_brief',
      'get_ride_options',
      'get_sync_status',
      'get_today_brief',
      'log_activity',
      'log_measurement',
      'pick_ride_option',
      'query_data',
      'report_account_status',
      'set_goal',
      'set_preferences',
      'set_profile',
      'show_local_rides',
      'show_ride_options',
      'update_ride_details',
    ]);

    const resList = await client.listResources();
    expect(resList.resources.length).toBeGreaterThanOrEqual(11);
    const viewHtml = await client.readResource({ uri: 'ui://pedalcrew/today-brief' });
    expect((viewHtml.contents[0] as { text?: string }).text).toContain('Pedal Crew');

    // 1. set_profile (onboarding)
    const prof = await client.callTool({
      name: 'set_profile',
      arguments: {
        city: 'Redmond, WA',
        timezone: 'America/Los_Angeles',
        unit_system: 'imperial',
        philosophy: 'polarized',
        involvement: 'week_by_week',
        weekly_hours_target: 6,
        client_id: 'onboard-1',
      },
    });
    expect((prof.content as Array<{ text: string }>)[0].text).toContain('Shown to the rider in the Pedal Crew');
    expect((prof._meta as { fallback_text: string }).fallback_text).toContain('Redmond, WA');
    expect((prof.structuredContent as { fallback_text?: string }).fallback_text).toBeUndefined();

    // 2. set_goal (two competing goals -> conflict check)
    await client.callTool({
      name: 'set_goal',
      arguments: { title: 'Lose 10 lb', measure: 'weight_kg', baseline: 82, target: 77, priority: 1 },
    });
    const goal2 = await client.callTool({
      name: 'set_goal',
      arguments: { title: 'Reach 260W FTP', measure: 'ftp_w', baseline: 240, target: 260, priority: 2 },
    });
    expect((goal2.content as Array<{ text: string }>)[0].text).toContain('Shown to the rider in the Pedal Crew');
    expect((goal2.content as Array<{ text: string }>)[0].text).toContain('conflicts with another goal');
    expect((goal2._meta as { fallback_text: string }).fallback_text).toContain('Conflict note');

    // 3. set_preferences
    const prefs = await client.callTool({
      name: 'set_preferences',
      arguments: { brief_time_local: '07:00', email_fallback_enabled: true, weekly_email_enabled: true },
    });
    expect((prefs.content as Array<{ text: string }>)[0].text).toContain('Shown to the rider in the Pedal Crew');
    expect((prefs._meta as { fallback_text: string }).fallback_text).toContain('07:00');

    // 4. log_activity (no-power ride + idempotency check)
    const log1 = await client.callTool({
      name: 'log_activity',
      arguments: {
        title: 'Eastside Loop',
        local_date: '2026-12-30',
        duration_min: 150,
        distance: 42,
        distance_unit: 'mi',
        avg_hr_bpm: 146,
        rpe: 7,
        client_id: 'ride-1',
      },
    });
    const log1Retry = await client.callTool({
      name: 'log_activity',
      arguments: {
        title: 'Eastside Loop',
        local_date: '2026-12-30',
        duration_min: 150,
        distance: 42,
        distance_unit: 'mi',
        client_id: 'ride-1',
      },
    });
    const actId = (log1.structuredContent as { activity_id?: string })?.activity_id;
    expect(actId).toBeTruthy();
    expect((log1Retry.structuredContent as { activity_id?: string })?.activity_id).toBe(actId);

    // 5. log_measurement (lb -> kg)
    const meas = await client.callTool({
      name: 'log_measurement',
      arguments: { type_code: 'weight_kg', value: 172, unit: 'lb', local_date: '2026-12-30' },
    });
    expect((meas.content as Array<{ text: string }>)[0].text).toContain('Shown to the rider in the Pedal Crew');
    expect((meas._meta as { fallback_text: string }).fallback_text).toContain('weight_kg');

    // 6. get_today_brief
    const brief = await client.callTool({ name: 'get_today_brief', arguments: { date: '2026-12-31' } });
    expect((brief.content as Array<{ text: string }>)[0].text).toContain(RELAY_PREFIX);
    expect((brief.content as Array<{ text: string }>)[0].text).toContain('Eastside Loop');
    expect((brief._meta as { fallback_text: string }).fallback_text).toContain('Eastside Loop');

    // 7. get_progress
    const prog = await client.callTool({ name: 'get_progress', arguments: { scope: 'goals' } });
    expect((prog.content as Array<{ text: string }>)[0].text).toContain(RELAY_PREFIX);
    expect((prog._meta as { fallback_text: string }).fallback_text).toContain('1 rides');

    // 8. query_data — no-power rider asks for peak 250W -> no_power_data + friendly suggestion
    const qNoPower = await client.callTool({
      name: 'query_data',
      arguments: {
        entity: 'activities',
        metrics: [{ field: 'local_date', agg: 'count_distinct_days' }],
        filters: { where: [{ field: 'peak_20m_w', op: 'gte', value: 250 }] },
      },
    });
    const qStruct = qNoPower.structuredContent as { status: string; no_data_reason: string };
    expect(qStruct.status).toBe('no_data');
    expect(qStruct.no_data_reason).toBe('no_power_data');
    expect((qNoPower.content as Array<{ text: string }>)[0].text).toContain('power meter');

    // 9. get_plan, add_event (with next_actions registration handoff), adjust_plan
    const plan = await client.callTool({ name: 'get_plan', arguments: { week: '2026-05-04' } });
    expect((plan.content as Array<{ text: string }>)[0].text).toContain(RELAY_PREFIX);
    expect((plan.content as Array<{ text: string }>)[0].text).toContain('Week of 2026-05-04');
    expect((plan._meta as { fallback_text: string }).fallback_text).toContain('Week of 2026-05-04');

    const ev = await client.callTool({
      name: 'add_event',
      arguments: {
        title: 'Saturday Eastside 52',
        event_date: '2026-05-09',
        distance: 52,
        distance_unit: 'mi',
        source_url: 'https://cascade.org/rides/eastside-52',
        priority: 'B',
      },
    });
    const evStruct = ev.structuredContent as { next_actions: Array<{ type: string; url: string }> };
    expect(evStruct.next_actions[0].type).toBe('register_for_event');
    expect(evStruct.next_actions[0].url).toBe('https://cascade.org/rides/eastside-52');

    const adj = await client.callTool({
      name: 'adjust_plan',
      arguments: {
        week: 'next',
        reason: 'weather',
        changes: [{ weekday: 'tue', action: 'swap', to_weekday: 'wed' }],
        note: 'Swap Tuesday and Wednesday due to rain',
      },
    });
    expect((adj.content as Array<{ text: string }>)[0].text).toContain(RELAY_PREFIX);
    expect((adj.content as Array<{ text: string }>)[0].text).toContain('Updated week of');
    expect((adj._meta as { fallback_text: string }).fallback_text).toContain('Updated week of');

    // 10. connect_source
    const conn = await client.callTool({
      name: 'connect_source',
      arguments: { provider: 'intervals_icu', action: 'start' },
    });
    expect((conn.content as Array<{ text: string }>)[0].text).toContain('Intervals.icu');
    expect((conn.content as Array<{ text: string }>)[0].text).not.toContain('encrypted at rest');

    // 11. export_activity_file (Action Handoff for Strava)
    const fit = await client.callTool({ name: 'export_activity_file', arguments: { activity_id: actId } });
    const fitStruct = fit.structuredContent as { fit_url: string; next_actions: Array<{ type: string; target_url: string }> };
    expect(fitStruct.fit_url).toContain('.fit');
    expect(fitStruct.next_actions[0].type).toBe('upload_to_strava');
    expect(fitStruct.next_actions[0].target_url).toBe('https://www.strava.com/upload/select');

    // 12. export_my_data
    const exp = await client.callTool({ name: 'export_my_data', arguments: { format: 'zip' } });
    expect((exp.content as Array<{ text: string }>)[0].text).toContain('Your data archive is ready');
    expect((exp._meta as { fallback_text: string }).fallback_text).toContain('.zip');

    // 13. delete_my_data (two-step)
    const delWarn = await client.callTool({ name: 'delete_my_data', arguments: { confirm: false } });
    expect((delWarn.structuredContent as { confirm_required: boolean }).confirm_required).toBe(true);
    const delDone = await client.callTool({ name: 'delete_my_data', arguments: { confirm: true } });
    expect((delDone.structuredContent as { deleted: boolean }).deleted).toBe(true);
    expect((delDone.content as Array<{ text: string }>)[0].text).toContain('account data is deleted');
    expect((delDone._meta as { fallback_text: string }).fallback_text).toContain('Erase this phone');
  });
});

describe('Card results do not repeat card data in text content', () => {
  const textOf = (r: unknown) => ((r as { content?: Array<{ text: string }> }).content ?? [])[0]?.text ?? "";

  it('returns one short next-step line for every tool that returns a view, and keeps the full text in fallback_text', async () => {
    const { client } = await createConnectedTestMcp();
    const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [
      { name: 'set_profile', arguments: { city: 'Redmond, WA', timezone: 'America/Los_Angeles', client_id: 'c-prof' } },
      { name: 'set_goal', arguments: { title: 'First 100 miles', measure: 'distance_m', target: 160934 } },
      { name: 'set_preferences', arguments: { brief_time_local: '06:30' } },
      { name: 'get_today_brief', arguments: {} },
      { name: 'get_progress', arguments: { scope: 'goals' } },
      { name: 'get_progress', arguments: { scope: 'conflicts' } },
      { name: 'get_progress', arguments: { scope: 'latest_activity' } },
      { name: 'get_plan', arguments: {} },
      { name: 'adjust_plan', arguments: { week: 'next', reason: 'schedule', changes: [{ weekday: 'sun', action: 'rest' }] } },
      { name: 'connect_source', arguments: { provider: 'intervals_icu', action: 'status' } },
      { name: 'delete_my_data', arguments: { confirm: false } },
    ];
    for (const call of calls) {
      const res = await client.callTool(call);
      expect(res._meta, call.name).toMatchObject({ ui: { resourceUri: expect.stringMatching(/^ui:\/\/pedalcrew\//) } });
      const text = textOf(res);
      const meta = res._meta as { fallback_text?: string; view_slug?: string } | undefined;
      expect(meta?.fallback_text, call.name).toBeTruthy();
      expect(meta?.view_slug, call.name).toBeTruthy();
      expect((res.structuredContent as { fallback_text?: string }).fallback_text, call.name).toBeUndefined();
      expect((res.structuredContent as { view_slug?: string }).view_slug, call.name).toBeUndefined();
      const isRead = ['get_today_brief', 'get_progress', 'get_plan', 'adjust_plan'].includes(call.name);
      if (isRead) {
        // Read tools carry a compact summary so scheduled runs with no card can relay it.
        expect(text, call.name).toContain(RELAY_PREFIX);
        const summary = text.slice(text.indexOf(RELAY_PREFIX) + RELAY_PREFIX.length).trim();
        expect(summary.length, call.name).toBeGreaterThan(10);
      } else {
        expect(text, call.name).toContain('Shown to the rider in the Pedal Crew');
        expect(text, call.name).toContain("Don't list or restate it.");
      }
      expect(text, call.name).not.toBe(meta?.fallback_text);
      expect(text.split('\n'), call.name).toHaveLength(1);
      expect(text, call.name).not.toMatch(/^- /m);
    }
  });

  it('keeps the full text for query_data results that have no chart view', async () => {
    const { client } = await createConnectedTestMcp();
    await client.callTool({
      name: 'log_activity',
      arguments: { title: 'Lunch Ride', local_date: '2026-12-30', duration_min: 60, client_id: 'q-1' },
    });
    const plain = await client.callTool({
      name: 'query_data',
      arguments: { entity: 'activities', metrics: [{ field: 'duration_s', agg: 'sum' }] },
    });
    expect(plain._meta).toBeUndefined();
    expect((plain.structuredContent as { fallback_text?: string }).fallback_text).toBeUndefined();
    expect(textOf(plain)).toContain('status:');

    const chart = await client.callTool({
      name: 'query_data',
      arguments: {
        entity: 'activities',
        metrics: [{ field: 'duration_s', agg: 'sum' }],
        group_by: 'week',
      },
    });
    expect(chart._meta).toMatchObject({ ui: { resourceUri: 'ui://pedalcrew/metric-trends' } });
    expect(textOf(chart)).toContain(RELAY_PREFIX);
    expect(textOf(chart)).toContain('Buckets:');
    expect((chart._meta as { fallback_text: string }).fallback_text).toContain('Buckets:');
  });

  it('tells the model not to repeat card contents', async () => {
    const { client } = await createConnectedTestMcp();
    const tools = await client.listTools();
    for (const t of tools.tools) {
      expect(t.description, t.name).toContain('the card IS the answer');
      expect(t.description, t.name).toContain('never list or restate');
    }
  });

  it('runs the new-user onboarding sequence (welcome -> set 1 -> set 2 -> all set) without repeating welcome', async () => {
    const { client } = await createConnectedTestMcp();

    // Brand-new rider: get_onboarding(auto) and get_today_brief both show Welcome
    const welcome = await client.callTool({ name: 'get_onboarding', arguments: { step: 'auto' } });
    expect(welcome._meta).toMatchObject({ ui: { resourceUri: 'ui://pedalcrew/welcome' } });
    expect(textOf(welcome).split('\n')).toHaveLength(1);

    const firstBrief = await client.callTool({ name: 'get_today_brief', arguments: {} });
    expect(firstBrief._meta).toMatchObject({ ui: { resourceUri: 'ui://pedalcrew/welcome' } });

    // Set 1 of 2: all optional, defaults + why-text
    const q1 = await client.callTool({ name: 'get_onboarding', arguments: { step: 'questions_1' } });
    expect(q1._meta).toMatchObject({ ui: { resourceUri: 'ui://pedalcrew/onboarding-questions' } });
    const q1Sc = (q1._meta as Record<string, unknown>)['pedalcrew/view'] as { step_number: number; questions: Array<{ optional: boolean; why: string; default_display: string }> };
    expect((q1.structuredContent as Record<string, unknown>).questions).toBeUndefined();
    expect(q1Sc.step_number).toBe(1);
    expect(q1Sc.questions.length).toBe(6);
    for (const q of q1Sc.questions) {
      expect(q.optional).toBe(true);
      expect(q.why.length).toBeGreaterThan(10);
      expect(q.default_display.length).toBeGreaterThan(0);
    }

    // Confirm single-card onboarding -> returns All Set directly
    const q2 = await client.callTool({
      name: 'set_profile',
      arguments: {
        onboarding_step: 'complete',
        weekly_hours_target: 5,
        days_per_week: '3–4 days',
        goal_title: 'Raise FTP from 180 to 200 W',
        goal_deadline: '2027-04-01',
        age_range: '40_49',
        sex: 'male',
        client_id: 'onb-1',
      },
    });
    expect(q2._meta).toMatchObject({ ui: { resourceUri: 'ui://pedalcrew/onboarding-done' } });
    expect((q2.structuredContent as { onboarding_completed: boolean }).onboarding_completed).toBe(true);

    // Confirm Set 2 -> returns All Set
    const done = await client.callTool({
      name: 'set_profile',
      arguments: {
        onboarding_step: 'complete',
        segment: 'enthusiast',
        philosophy: 'pyramidal',
        unit_system: 'imperial',
        client_id: 'onb-2',
      },
    });
    expect(done._meta).toMatchObject({ ui: { resourceUri: 'ui://pedalcrew/onboarding-done' } });
    expect((done.structuredContent as { onboarding_completed: boolean }).onboarding_completed).toBe(true);
    expect(textOf(done).split('\n')).toHaveLength(1);

    // Subsequent auto onboarding never repeats Welcome; get_today_brief shows today-brief
    const afterAuto = await client.callTool({ name: 'get_onboarding', arguments: { step: 'auto' } });
    expect(afterAuto._meta).toMatchObject({ ui: { resourceUri: 'ui://pedalcrew/onboarding-done' } });

    const realBrief = await client.callTool({ name: 'get_today_brief', arguments: {} });
    expect(realBrief._meta).toMatchObject({ ui: { resourceUri: 'ui://pedalcrew/today-brief' } });
  });

  it('lazily asks for city only when find_local_rides is called and saves it once provided', async () => {
    const { client } = await createConnectedTestMcp();

    const ask = await client.callTool({ name: 'find_local_rides', arguments: {} });
    expect(ask._meta).toMatchObject({ ui: { resourceUri: 'ui://pedalcrew/local-rides' } });
    const askSc = (ask._meta as Record<string, unknown>)['pedalcrew/view'] as { needs_city: boolean; why: string };
    expect(askSc.needs_city).toBe(true);
    expect(askSc.why.toLowerCase()).toContain('local');

    const withCity = await client.callTool({ name: 'find_local_rides', arguments: { city: 'Redmond, WA', location_source: 'rider' } });
    const withSc = withCity.structuredContent as { needs_city: boolean; city: string; search_queries: string[] };
    expect(withSc.needs_city).toBe(false);
    expect(withSc.city).toBe('Redmond, WA');
    expect(withSc.search_queries.length).toBeGreaterThan(0);

    // Second call remembers city without re-asking
    const remembered = await client.callTool({ name: 'find_local_rides', arguments: {} });
    expect((remembered.structuredContent as { needs_city: boolean; city: string }).needs_city).toBe(false);
    expect((remembered.structuredContent as { city: string }).city).toBe('Redmond, WA');
  });

  it('renders designed HTML (no raw JSON pre dumps) with logo and SEP-1865 bridge for every ui:// resource', async () => {
    const { client } = await createConnectedTestMcp();
    const list = await client.listResources();
    expect(list.resources.length).toBeGreaterThanOrEqual(16);
    for (const r of list.resources) {
      const readRes = await client.readResource({ uri: r.uri });
      const html = (readRes.contents[0] as { text: string }).text;
      expect(html, r.uri).toContain('data:image/webp;base64,');
      expect(html, r.uri).toContain('ui/message');
      expect(html, r.uri).toContain('prefers-color-scheme: light');
      expect(html, r.uri).not.toContain('JSON.stringify');
    }
  });


  it('exposes SEP-1865 _meta.ui.resourceUri + ui/resourceUri on every tool and text/html;profile=mcp-app + _meta.ui on every resource', async () => {
    const { client } = await createConnectedTestMcp();
    const toolsList = await client.listTools();
    expect(toolsList.tools).toHaveLength(27);
    for (const t of toolsList.tools) {
      const meta = (t as unknown as { _meta?: Record<string, unknown> })._meta;
      expect(meta, t.name).toBeDefined();
      const nestedUri = (meta?.ui as { resourceUri?: string } | undefined)?.resourceUri;
      const flatUri = meta?.['ui/resourceUri'];
      expect(nestedUri, t.name).toMatch(/^ui:\/\/pedalcrew\//);
      expect(flatUri, t.name).toBe(nestedUri);
    }

    const resList = await client.listResources();
    expect(resList.resources.length).toBe(19);
    for (const r of resList.resources) {
      expect(r.mimeType, r.uri).toBe(MCP_APP_MIME);
      const readRes = await client.readResource({ uri: r.uri });
      const item = readRes.contents[0] as { mimeType?: string; _meta?: { ui?: { prefersBorder?: boolean; csp?: unknown } } };
      expect(item.mimeType, r.uri).toBe('text/html;profile=mcp-app');
      expect(item._meta?.ui?.prefersBorder, r.uri).toBe(false);
      expect(item._meta?.ui?.csp, r.uri).toBeDefined();
    }
  });

  it('personalizes Welcome from Google/Apple auth metadata or email fallback', async () => {
    expect(extractFirstNameFromAuthUser({ user_metadata: { full_name: 'Kaushik Pavani' }, email: 'pavanikaushik@gmail.com' })).toBe('Kaushik');
    expect(extractFirstNameFromAuthUser({ user_metadata: { given_name: 'Ada' }, email: 'ada@example.com' })).toBe('Ada');
    expect(extractFirstNameFromAuthUser({ user_metadata: { name: { firstName: 'Renuka' } }, email: 'r@example.com' })).toBe('Renuka');
    expect(extractFirstNameFromAuthUser({ user_metadata: {}, email: 'pavanikaushik@gmail.com' })).toBe('pavanikaushik');
    expect(extractFirstNameFromAuthUser({ user_metadata: {}, email: null })).toBeNull();

    const store = createMemoryStore('00000000-0000-4000-8000-000000000099', 'pavanikaushik@gmail.com', 'Kaushik');
    const server = new McpServer({ name: BRAND.mcpServerName, version: BRAND.mcpServerVersion });
    registerPedalCrewMcpServer(server, () => store);
    const client = new Client({ name: 'test-grok-host', version: '1.0.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);

    const welcome = await client.callTool({ name: 'get_onboarding', arguments: { step: 'auto' } });
    expect((welcome.structuredContent as { display_name: string }).display_name).toBe('Kaushik');
    expect((welcome._meta as { view_slug: string }).view_slug).toBe('welcome');
    expect(textOf(welcome)).toContain('Kaushik');
  });

  it('uses plain-English Set 2 questions (no jargon), saves weekly_notes, returns recommended_routine, and supports bulk deduped log_activity + zero-key connect_source', async () => {
    const { client, store } = await createConnectedTestMcp();

    const q2 = await client.callTool({ name: 'get_onboarding', arguments: { step: 'questions_2' } });
    expect((q2.structuredContent as Record<string, unknown>).questions).toBeUndefined();
    const q2Sc = (q2._meta as Record<string, unknown>)['pedalcrew/view'] as {
      questions: Array<{ id: string; label: string; options: Array<{ label: string }> }>;
      free_text_prompt?: { title: string; hint: string };
    };
    const labels = q2Sc.questions.map((q) => q.label);
    expect(labels).toContain('What do you want from riding?');
    expect(labels).toContain('How far?');
    expect(labels).toContain('When is your target date?');
    expect(labels).toContain('How much can you ride each week?');
    expect(labels).toContain('Age range');
    expect(labels).toContain('Sex');
    expect(JSON.stringify(q2Sc)).not.toMatch(/Polarized|Pyramidal/i);

    const done = await client.callTool({
      name: 'set_profile',
      arguments: {
        onboarding_step: 'complete',
        segment: 'enthusiast',
        unit_system: 'imperial',
        days_per_week: 'Weekends only',
        weekly_notes: 'Weekend long rides, midweek gym strength days',
        client_id: 'onb-notes-1',
      },
    });
    const prof = await store.getProfile();
    expect((prof.availability as Record<string, unknown>).weekly_notes).toBe('Weekend long rides, midweek gym strength days');
    const routine = (done.structuredContent as { recommended_routine?: { schedule: string; prompt: string; requires_rider_ok: boolean; default_on?: boolean } }).recommended_routine;
    expect(routine?.requires_rider_ok).toBe(false);
    expect(routine?.default_on).toBe(true);
    expect(routine?.prompt).toContain('log_activity');
    expect(routine?.prompt).toContain('get_today_brief');

    const src = await client.callTool({ name: 'connect_source', arguments: { provider: 'strava', action: 'start' } });
    expect(textOf(src)).not.toContain('/settings');
    expect(textOf(src)).not.toMatch(/API key/i);
    expect((src.structuredContent as { requires_api_key: boolean }).requires_api_key).toBe(false);

    const bulk1 = await client.callTool({
      name: 'log_activity',
      arguments: {
        activities: [
          { title: 'Lake Sammamish Loop', local_date: '2026-12-29', started_at: '2026-12-29T15:00:00Z', duration_min: 90, distance: 26, distance_unit: 'mi', source: 'strava', source_record_id: 'strava-101' },
          { title: 'Snoqualmie Valley Spin', local_date: '2026-12-30', started_at: '2026-12-30T16:00:00Z', duration_min: 60, distance: 18, distance_unit: 'mi', source: 'strava', source_record_id: 'strava-102' },
        ],
      },
    });
    expect((bulk1.structuredContent as { imported_count: number; skipped_duplicates: number }).imported_count).toBe(2);
    expect((bulk1.structuredContent as { skipped_duplicates: number }).skipped_duplicates).toBe(0);

    // Re-importing the same rides skips duplicates automatically
    const bulk2 = await client.callTool({
      name: 'log_activity',
      arguments: {
        activities: [
          { title: 'Lake Sammamish Loop', local_date: '2026-12-29', started_at: '2026-12-29T15:00:00Z', duration_min: 90, distance: 26, distance_unit: 'mi', source: 'strava', source_record_id: 'strava-101' },
          { title: 'Snoqualmie Valley Spin', local_date: '2026-12-30', started_at: '2026-12-30T16:01:00Z', duration_min: 60, distance: 18, distance_unit: 'mi', source: 'garmin' },
        ],
      },
    });
    expect((bulk2.structuredContent as { imported_count: number }).imported_count).toBe(0);
    expect((bulk2.structuredContent as { skipped_duplicates: number }).skipped_duplicates).toBe(2);
  });


  it('adjust_plan actually rewrites days, recomputes totals, persists changes, and blocks no-ops/past dates', async () => {
    const { client } = await createConnectedTestMcp();
    await client.callTool({
      name: 'set_profile',
      arguments: { weekly_hours_target: 5, philosophy: 'polarized', involvement: 'week_by_week', client_id: 'adj-prof' },
    });

    const before = await client.callTool({ name: 'get_plan', arguments: { week: 'next' } });
    // Read tools expose compact day facts to the model so no-card runs can relay the plan.
    expect((before.structuredContent as { days: unknown[] }).days).toHaveLength(7);
    const beforePlan = (before._meta as Record<string, unknown>)['pedalcrew/view'] as {
      week_start: string;
      target_hours: number;
      days: Array<{ local_date: string; workout_type: string; target_duration_min: number }>;
    };
    expect(beforePlan.target_hours).toBe(5.1);
    expect(beforePlan.days[5].workout_type).toBe('long');
    expect(beforePlan.days[5].target_duration_min).toBe(100);
    expect(beforePlan.days[6].target_duration_min).toBe(50);

    // Repro case: make Sunday a rest day and keep Saturday's long ride
    const adj = await client.callTool({
      name: 'adjust_plan',
      arguments: {
        week: 'next',
        reason: 'schedule',
        changes: [{ weekday: 'sun', action: 'rest' }],
        note: "Make Sunday a rest day and keep Saturday's long ride",
        client_id: 'adj-sun-rest',
      },
    });
    expect((adj.structuredContent as Record<string, unknown>).plan).toBeUndefined();
    const adjSc = (adj._meta as Record<string, unknown>)['pedalcrew/view'] as {
      plan: typeof beforePlan;
      changed_dates: string[];
      delta_min: number;
      previous_hours: number;
      new_hours: number;
      change_summary: string;
    };
    expect(adjSc.delta_min).toBe(-50);
    expect(adjSc.previous_hours).toBe(5.1);
    expect(adjSc.new_hours).toBe(4.3);
    expect(adjSc.plan.target_hours).toBe(4.3);
    expect(adjSc.plan.days[6].workout_type).toBe('rest');
    expect(adjSc.plan.days[6].target_duration_min).toBe(0);
    expect(adjSc.plan.days[5].target_duration_min).toBe(100);
    expect(adjSc.changed_dates).toEqual([beforePlan.days[6].local_date]);
    expect(textOf(adj)).toContain(RELAY_PREFIX);
    expect(textOf(adj)).toContain('Updated week of');

    // Re-fetching get_plan must show the persisted updated days and total
    const after = await client.callTool({ name: 'get_plan', arguments: { week: 'next' } });
    const afterPlan = (after._meta as Record<string, unknown>)['pedalcrew/view'] as typeof beforePlan;
    expect(afterPlan.target_hours).toBe(4.3);
    expect(afterPlan.days[6].workout_type).toBe('rest');
    expect(afterPlan.days[6].target_duration_min).toBe(0);

    // High-level intent: traveling Tue to Thu
    const travel = await client.callTool({
      name: 'adjust_plan',
      arguments: {
        week: 'next',
        reason: 'travel',
        intent: "I'm traveling Tue to Thu",
        client_id: 'adj-travel',
      },
    });
    const travelPlan = ((travel._meta as Record<string, unknown>)['pedalcrew/view'] as { plan: typeof beforePlan }).plan;
    expect(travelPlan.days[1].workout_type).toBe('rest');
    expect(travelPlan.days[2].workout_type).toBe('rest');
    expect(travelPlan.days[3].workout_type).toBe('rest');
    expect(travelPlan.days[5].workout_type).toBe('long');

    // Blocked no-op: never silently note-only
    const blocked = await client.callTool({
      name: 'adjust_plan',
      arguments: {
        week: 'next',
        reason: 'schedule',
        intent: 'just saying hi',
      },
    });
    expect((blocked.structuredContent as { blocked?: boolean }).blocked).toBe(true);
    expect((blocked.structuredContent as { error_code?: string }).error_code).toBe('no_changes_applied');
  });

  it('hides card render data (questions, options, plan days, brief bullets, chart buckets) in _meta["pedalcrew/view"] so the model cannot restate the card', async () => {
    const { client } = await createConnectedTestMcp();

    const q1 = await client.callTool({ name: 'get_onboarding', arguments: { step: 'questions_1' } });
    const q1Model = JSON.stringify({ text: textOf(q1), sc: q1.structuredContent });
    expect(q1Model).not.toContain('Ride my first 60-mile ride');
    expect(q1Model).not.toContain('Finish a 100-mile century');
    expect(q1Model).not.toContain('Why we ask');
    expect((q1._meta as Record<string, unknown>)['pedalcrew/view']).toBeTruthy();

    const q2 = await client.callTool({
      name: 'set_profile',
      arguments: { onboarding_step: 'set_1', goal_title: 'Ride my first 60-mile ride', weekly_hours_target: 5, client_id: 'iso-1' },
    });
    const q2Model = JSON.stringify({ text: textOf(q2), sc: q2.structuredContent });
    expect(q2Model).not.toContain('How would you describe your riding');
    expect(q2Model).not.toContain('Regular amateur');
    expect(q2Model).not.toContain('Log them here in chat');
    expect((q2._meta as Record<string, unknown>)['pedalcrew/view']).toBeTruthy();

    const plan = await client.callTool({ name: 'get_plan', arguments: { week: 'next' } });
    const planModel = JSON.stringify({ text: textOf(plan), sc: plan.structuredContent });
    expect(planModel).not.toContain('workout_type');
    expect(planModel).not.toContain('target_duration_min');
    expect((plan._meta as Record<string, unknown>)['pedalcrew/view']).toBeTruthy();
  });
});

describe('Read tools are relayable when no card is shown (scheduled routines, pushes)', () => {
  const textOf = (r: unknown) => ((r as { content?: Array<{ text: string }> }).content ?? [])[0]?.text ?? '';

  it('daily brief and week plan return non-empty model-readable content', async () => {
    const { client } = await createConnectedTestMcp();
    await client.callTool({
      name: 'set_profile',
      arguments: { onboarding_step: 'complete', weekly_hours_target: 5, goal_title: 'First 50-mile ride', client_id: 'relay-1' },
    });

    const brief = await client.callTool({ name: 'get_today_brief', arguments: {} });
    const briefText = textOf(brief);
    expect(briefText).toContain("If the Pedal Crew card rendered above, don't restate it.");
    expect(briefText).toContain('If no card is visible (e.g. scheduled task), summarize this for the rider:');
    expect(briefText).toMatch(/Today \(\d{4}-\d{2}-\d{2}\): .+\(\d+ min\)/);
    expect(briefText).toContain('Fuel & sleep:');
    const briefSc = brief.structuredContent as {
      summary: string;
      today_workout: { workout: string; duration_min: number } | null;
      fuel_cue: string | null;
      sleep_cue: string | null;
    };
    expect(briefSc.summary.length).toBeGreaterThan(20);
    expect(briefSc.today_workout?.workout).toBeTruthy();
    expect(typeof briefSc.today_workout?.duration_min).toBe('number');
    expect(briefSc.fuel_cue).toBeTruthy();
    expect(briefSc.sleep_cue).toBeTruthy();

    const plan = await client.callTool({ name: 'get_plan', arguments: {} });
    const planText = textOf(plan);
    expect(planText).toContain('If no card is visible (e.g. scheduled task), summarize this for the rider:');
    expect(planText).toContain('Week of ');
    const planSc = plan.structuredContent as { summary: string; days: Array<{ date: string; workout: string }> };
    expect(planSc.summary.length).toBeGreaterThan(20);
    expect(planSc.days).toHaveLength(7);
    expect(planSc.days.every((d) => d.workout && d.date)).toBe(true);
  });

  it('a rider who finished Quick Setup with no saved plan gets a generated, saved plan', async () => {
    const { client, store } = await createConnectedTestMcp();
    await client.callTool({
      name: 'set_profile',
      arguments: { onboarding_step: 'complete', weekly_hours_target: 5, client_id: 'relay-2' },
    });
    const brief = await client.callTool({ name: 'get_today_brief', arguments: {} });
    expect(textOf(brief)).toMatch(/Today \(\d{4}-\d{2}-\d{2}\)/);
    const profile = await store.getProfile();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: profile.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const d = new Date(today + 'T12:00:00Z');
    const dow = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - dow);
    const saved = await store.getTrainingPlan(d.toISOString().slice(0, 10));
    expect(saved?.days.length).toBe(7);
  });

  it('a brand-new rider still gets the Welcome card, plus a readable starter brief', async () => {
    const { client } = await createConnectedTestMcp();
    const brief = await client.callTool({ name: 'get_today_brief', arguments: {} });
    expect(brief._meta).toMatchObject({ ui: { resourceUri: 'ui://pedalcrew/welcome' } });
    expect(textOf(brief)).toContain('If no card is visible');
    expect(textOf(brief)).toMatch(/Today \(\d{4}-\d{2}-\d{2}\)/);
    expect((brief.structuredContent as { summary: string }).summary).toContain('Setup isn’t finished yet');
  });

  it('the All set routine prompt tells the assistant to relay the brief in plain text', async () => {
    const { client } = await createConnectedTestMcp();
    const done = await client.callTool({
      name: 'set_profile',
      arguments: { onboarding_step: 'complete', weekly_hours_target: 5, client_id: 'relay-3' },
    });
    const routine = (done.structuredContent as { recommended_routine?: { prompt: string } }).recommended_routine;
    expect(routine?.prompt).toContain('in plain text');
    expect(routine?.prompt).toContain('Scheduled runs usually show no card');
  });
});
