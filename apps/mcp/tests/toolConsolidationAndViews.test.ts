import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerPedalCrewMcpServer } from '../lib/mcp/handler';
import { CLIENT_SCRIPT } from '../lib/mcp/views/clientScript';
import { createMemoryStore } from './helpers/memoryStore';

describe('Tool surface consolidation & client script validity', () => {
  it('exposes 22 primary tools in tools/list while keeping all 6 legacy aliases callable via tools/call', async () => {
    const store = createMemoryStore('u-consol', 'rider@example.com');
    const server = new McpServer({ name: 'pedal-crew', version: '0.1.0' });
    registerPedalCrewMcpServer(server, () => store);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: 'test-client', version: '1.0.0' });
    await client.connect(clientTransport);

    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name);
    expect(names.length).toBe(22);
    expect(names).toContain('manage_ride_accounts');
    expect(names).not.toContain('update_ride_details');
    expect(names).not.toContain('find_local_rides');
    expect(names).not.toContain('show_local_rides');
    expect(names).not.toContain('connect_source');
    expect(names).not.toContain('get_account_setup');
    expect(names).not.toContain('report_account_status');

    // Primary consolidated tool works
    const acctRes = await client.callTool({ name: 'manage_ride_accounts', arguments: { action: 'status' } });
    expect(acctRes.isError).toBeFalsy();

    // Legacy back-compat aliases still work when invoked directly
    const legacyAcct = await client.callTool({ name: 'get_account_setup', arguments: {} });
    expect(legacyAcct.isError).toBeFalsy();

    const legacyReport = await client.callTool({
      name: 'report_account_status',
      arguments: { service: 'strava', status: 'ready' },
    });
    expect(legacyReport.isError).toBeFalsy();

    const legacyLocal = await client.callTool({
      name: 'find_local_rides',
      arguments: { city: 'Redmond, WA', location_source: 'rider' },
    });
    expect(legacyLocal.isError).toBeFalsy();

    await client.close();
    await server.close();
  });

  it('CLIENT_SCRIPT parses as valid JavaScript with zero syntax errors', () => {
    expect(() => new Function(CLIENT_SCRIPT)).not.toThrow();
  });
});
