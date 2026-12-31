import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BRAND } from '@pedalcrew/coach-core';
import { registerPedalCrewMcpServer } from '../lib/mcp/handler';
import { createMemoryStore } from '../lib/mcp/store';

async function createConnectedTestMcp() {
  const store = createMemoryStore('00000000-0000-4000-8000-000000000001', 'rider@example.com');
  const server = new McpServer({ name: BRAND.mcpServerName, version: BRAND.mcpServerVersion });
  registerPedalCrewMcpServer(server, () => store);

  const client = new Client({ name: 'test-claude-host', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, server, store };
}

describe('End-to-end MCP server over JSON-RPC (all 15 tools + 11+ ui:// views)', () => {
  it('registers all 15 tools and all ui://pedalcrew/* resources and exercises every tool end-to-end', async () => {
    const { client } = await createConnectedTestMcp();

    const toolsList = await client.listTools();
    expect(toolsList.tools).toHaveLength(15);
    const names = toolsList.tools.map((t) => t.name).sort();
    expect(names).toEqual([
      'add_event',
      'adjust_plan',
      'connect_source',
      'delete_my_data',
      'export_activity_file',
      'export_my_data',
      'get_plan',
      'get_progress',
      'get_today_brief',
      'log_activity',
      'log_measurement',
      'query_data',
      'set_goal',
      'set_preferences',
      'set_profile',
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
    expect((prof.content as Array<{ text: string }>)[0].text).toContain('Redmond, WA');

    // 2. set_goal (two competing goals -> conflict check)
    await client.callTool({
      name: 'set_goal',
      arguments: { title: 'Lose 10 lb', measure: 'weight_kg', baseline: 82, target: 77, priority: 1 },
    });
    const goal2 = await client.callTool({
      name: 'set_goal',
      arguments: { title: 'Reach 260W FTP', measure: 'ftp_w', baseline: 240, target: 260, priority: 2 },
    });
    expect((goal2.content as Array<{ text: string }>)[0].text).toContain('Conflict note');

    // 3. set_preferences
    const prefs = await client.callTool({
      name: 'set_preferences',
      arguments: { brief_time_local: '07:00', email_fallback_enabled: true, weekly_email_enabled: true },
    });
    expect((prefs.content as Array<{ text: string }>)[0].text).toContain('07:00');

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
    const actId = ((log1.structuredContent as { activity: { id: string } })?.activity?.id);
    expect(actId).toBeTruthy();
    expect(((log1Retry.structuredContent as { activity: { id: string } })?.activity?.id)).toBe(actId);

    // 5. log_measurement (lb -> kg)
    const meas = await client.callTool({
      name: 'log_measurement',
      arguments: { type_code: 'weight_kg', value: 172, unit: 'lb', local_date: '2026-12-30' },
    });
    expect((meas.content as Array<{ text: string }>)[0].text).toContain('weight_kg');

    // 6. get_today_brief
    const brief = await client.callTool({ name: 'get_today_brief', arguments: { date: '2026-12-31' } });
    expect((brief.content as Array<{ text: string }>)[0].text).toContain('Eastside Loop');

    // 7. get_progress
    const prog = await client.callTool({ name: 'get_progress', arguments: { scope: 'goals' } });
    expect((prog.content as Array<{ text: string }>)[0].text).toContain('1 rides');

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
    expect((plan.content as Array<{ text: string }>)[0].text).toContain('Week of 2026-05-04');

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
      arguments: { week: '2026-05-04', reason: 'weather', changes: 'Swap Tuesday and Wednesday due to rain' },
    });
    expect((adj.content as Array<{ text: string }>)[0].text).toContain('weather');

    // 10. connect_source
    const conn = await client.callTool({
      name: 'connect_source',
      arguments: { provider: 'intervals_icu', action: 'start' },
    });
    expect((conn.content as Array<{ text: string }>)[0].text).toContain('Intervals.icu');

    // 11. export_activity_file (Action Handoff for Strava)
    const fit = await client.callTool({ name: 'export_activity_file', arguments: { activity_id: actId } });
    const fitStruct = fit.structuredContent as { fit_url: string; next_actions: Array<{ type: string; target_url: string }> };
    expect(fitStruct.fit_url).toContain('.fit');
    expect(fitStruct.next_actions[0].type).toBe('upload_to_strava');
    expect(fitStruct.next_actions[0].target_url).toBe('https://www.strava.com/upload/select');

    // 12. export_my_data
    const exp = await client.callTool({ name: 'export_my_data', arguments: { format: 'zip' } });
    expect((exp.content as Array<{ text: string }>)[0].text).toContain('.zip');

    // 13. delete_my_data (two-step)
    const delWarn = await client.callTool({ name: 'delete_my_data', arguments: { confirm: false } });
    expect((delWarn.structuredContent as { confirm_required: boolean }).confirm_required).toBe(true);
    const delDone = await client.callTool({ name: 'delete_my_data', arguments: { confirm: true } });
    expect((delDone.structuredContent as { deleted: boolean }).deleted).toBe(true);
    expect((delDone.content as Array<{ text: string }>)[0].text).toContain('Erase this phone');
  });
});
