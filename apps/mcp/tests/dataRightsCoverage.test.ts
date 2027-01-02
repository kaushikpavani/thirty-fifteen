import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import {
  CATALOG_TABLES,
  EXPORT_KEY_BY_TABLE,
  USER_OWNED_TABLES,
} from '../lib/dataRights/userTables';
import { buildExportDocument, buildUserExportZip, type ExportBundleInput } from '../lib/dataRights/exportZip';
import { createMemoryStore } from '../lib/mcp/store';
import { runExportMyData, runLogActivity, runLogMeasurement } from '../lib/mcp/tools';

const MIGRATIONS_DIR = resolve(__dirname, '../../../supabase/migrations');

function readAllMigrations(): { name: string; sql: string }[] {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  return files.map((name) => ({
    name,
    sql: readFileSync(join(MIGRATIONS_DIR, name), 'utf8'),
  }));
}

/**
 * Extracts every `create table [if not exists] public.<name> (...)` from all SQL migrations.
 */
function discoverPublicTables(allSql: string): { name: string; isUserOwned: boolean }[] {
  const byName = new Map<string, boolean>();
  const re = /(?:create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z0-9_]+)\s*\(([\s\S]*?)\);|drop\s+table\s+(?:if\s+exists\s+)?public\.([a-z0-9_]+)\s*;)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(allSql)) !== null) {
    if (match[1]) {
      const name = match[1].toLowerCase();
      const body = match[2].toLowerCase();
      const hasUserId = /\buser_id\s+uuid\b/.test(body);
      const hasAuthIdPk = /\bid\s+uuid\s+primary\s+key\s+references\s+auth\.users\b/.test(body);
      byName.set(name, hasUserId || hasAuthIdPk);
    } else if (match[3]) {
      byName.delete(match[3].toLowerCase());
    }
  }
  return Array.from(byName.entries()).map(([name, isUserOwned]) => ({ name, isUserOwned }));
}

describe('Backend Data Rights, Provenance & RLS Coverage Guard', () => {
  const migrations = readAllMigrations();
  const combinedSql = migrations.map((m) => m.sql).join('\n\n');
  const discoveredTables = discoverPublicTables(combinedSql);
  const discoveredUserTables = discoveredTables.filter((t) => t.isUserOwned).map((t) => t.name).sort();
  const discoveredCatalogTables = discoveredTables.filter((t) => !t.isUserOwned).map((t) => t.name).sort();

  it('registers EVERY user-owned table from supabase/migrations in USER_OWNED_TABLES', () => {
    expect([...USER_OWNED_TABLES].sort()).toEqual(discoveredUserTables);
    expect([...CATALOG_TABLES].sort()).toEqual(discoveredCatalogTables);
  });

  it('enables RLS on EVERY public table in migrations', () => {
    for (const tbl of discoveredTables) {
      const rlsRe = new RegExp(`alter\\s+table\\s+public\\.${tbl.name}\\s+enable\\s+row\\s+level\\s+security`, 'i');
      expect(combinedSql, `Missing RLS on public.${tbl.name}`).toMatch(rlsRe);
    }
  });

  it('covers EVERY user-owned table in export_my_data (data.json)', () => {
    const emptyBundle: ExportBundleInput = {
      exported_at: '2026-12-31T00:00:00.000Z',
      user_id: '00000000-0000-4000-8000-000000000001',
      rider_profiles: [],
      activities: [],
      activity_power_curve: [],
      activity_laps: [],
      activity_streams: [],
      daily_training_load: [],
      daily_readiness: [],
      observations: [],
      user_source_priorities: [],
      observation_types: [],
      goals: [],
      events: [],
      training_plans: [],
      plan_days: [],
      local_ride_results: [],
      rider_club_memberships: [],
      ride_option_picks: [],
      profile_question_log: [],
      external_connections: [{ provider: 'intervals_icu', status: 'connected', encrypted_credentials: 'SECRET_SHOULD_BE_REDACTED' }],
      ride_account_statuses: [],
      daily_loop_prefs: [],
      daily_loop_sends: [],
      mcp_write_idempotency: [],
      audit_events: [],
      thirty_fifteen_profiles: [],
      thirty_fifteen_devices: [],
      thirty_fifteen_app_events: [],
      thirty_fifteen_workout_sessions: [],
      thirty_fifteen_app_feedback: [],
      thirty_fifteen_connections: [],
      thirty_fifteen_imported_activities: [],
    };

    const doc = buildExportDocument(emptyBundle);
    for (const table of USER_OWNED_TABLES) {
      const key = EXPORT_KEY_BY_TABLE[table];
      expect(key, `No EXPORT_KEY_BY_TABLE entry for ${table}`).toBeTruthy();
      expect(doc, `data.json missing key "${key}" for table ${table}`).toHaveProperty(key);
      expect(Array.isArray(doc[key])).toBe(true);
    }

    // Credentials must be redacted
    const conns = doc.external_connections as Record<string, unknown>[];
    expect(conns[0]).not.toHaveProperty('encrypted_credentials');

    // ZIP round-trip includes data.json and README.txt
    const zipBytes = buildUserExportZip(emptyBundle);
    const unzipped = unzipSync(zipBytes);
    expect(unzipped['data.json']).toBeDefined();
    expect(unzipped['README.txt']).toBeDefined();
    const parsed = JSON.parse(strFromU8(unzipped['data.json'])) as Record<string, unknown>;
    expect(parsed.format).toBe('pedalcrew-export');
    expect(parsed.format_version).toBe(2);
    expect(parsed.tables_included).toEqual([...USER_OWNED_TABLES]);
  });

  it('covers EVERY user-owned table in the latest delete_user_cloud_data SQL function', () => {
    const latestDeleteMig = [...migrations]
      .reverse()
      .find((m) => /create\s+or\s+replace\s+function\s+public\.delete_user_cloud_data/i.test(m.sql));
    expect(latestDeleteMig, 'delete_user_cloud_data migration not found').toBeDefined();

    const fnStart = latestDeleteMig!.sql.search(/create\s+or\s+replace\s+function\s+public\.delete_user_cloud_data/i);
    const fnBody = latestDeleteMig!.sql.slice(fnStart, latestDeleteMig!.sql.indexOf('$$;', fnStart + 20));

    // Must enable the append-only deletion flag inside the transaction
    expect(fnBody).toMatch(/set_config\('app\.deleting_account',\s*'on',\s*true\)/i);

    for (const table of USER_OWNED_TABLES) {
      if (table === 'devices') {
        expect(fnBody, 'devices must be unlinked in delete_user_cloud_data').toMatch(
          /update\s+public\.devices\s+set\s+user_id\s*=\s*null\s+where\s+user_id\s*=\s*p_uid/i
        );
      } else {
        const delRe = new RegExp(`delete\\s+from\\s+public\\.${table}\\s+where\\s+(user_id|id)\\s*=\\s*p_uid`, 'i');
        expect(fnBody, `delete_user_cloud_data missing DELETE for public.${table}`).toMatch(delRe);
      }
    }
  });

  it('enforces append-only trigger on audit_events in migrations', () => {
    expect(combinedSql).toMatch(/create\s+trigger\s+trg_audit_events_append_only/i);
    expect(combinedSql).toMatch(/audit_events is append-only/i);
  });

  it('preserves raw_payload, true source (including strava), and audit_events on log_activity, log_measurement, and export_my_data', async () => {
    const store = createMemoryStore();
    await store.ensureLoginEventLogged('TestHost');

    const rawStrava = { id: 987654321, name: 'Marymoor Loop', elapsed_time: 3600, distance: 32186.8 };
    const actRes = await runLogActivity(store, {
      title: 'Marymoor Loop',
      duration_min: 60,
      distance: 20,
      distance_unit: 'mi',
      source: 'strava',
      source_record_id: 'strava-987654321',
      raw_payload: rawStrava,
    });
    const savedAct = (actRes.structuredContent as { activity: Record<string, unknown> }).activity;
    expect(savedAct.source).toBe('strava');
    expect(savedAct.actor).toBe('host_assistant');
    expect(savedAct.raw_payload).toEqual(rawStrava);

    const rawWithings = { grpid: 42, weight_kg: 74.2, fat_pct: 16.5 };
    const measRes = await runLogMeasurement(store, {
      type_code: 'weight_kg',
      value: 74.2,
      unit: 'kg',
      source: 'withings',
      source_record_id: 'withings-42',
      raw_payload: rawWithings,
    });
    const savedMeas = (measRes.structuredContent as { measurement: Record<string, unknown> }).measurement;
    expect(savedMeas.source).toBe('withings');
    expect(savedMeas.raw_payload).toEqual(rawWithings);

    const expRes = await runExportMyData(store);
    const counts = (expRes.structuredContent as { counts: Record<string, number> }).counts;
    expect(counts.activities).toBe(1);
    expect(counts.observations).toBe(1);
    expect(counts.audit_events).toBeGreaterThanOrEqual(4); // first_connect, activity_logged, measurement_logged, export_requested
  });
});
