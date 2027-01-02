import { describe, expect, it, afterEach } from 'vitest';
import { gzipSync, strToU8 } from 'fflate';
import { createMemoryStore } from './helpers/memoryStore';
import { runConnectSource, runGetOnboarding, runGetSyncStatus, runLogActivity } from '../lib/mcp/tools';
import { parseActivityFileBytes, estimateSilentEffortFromGeometry } from '../lib/ingest/activityFile';
import { signActivityUploadToken, verifyActivityUploadToken } from '../lib/ingest/uploadToken';
import {
  buildIntervalsAuthorizeUrl,
  isIntervalsOAuthConfigured,
  signIntervalsState,
  verifyIntervalsState,
  verifyIntervalsWebhookSecret,
} from '../lib/ingest/intervalsOAuth';

function makeSampleTcx(withSensors = true): string {
  const points: string[] = [];
  const baseMs = Date.parse('2027-01-01T17:00:00Z');
  for (let i = 0; i < 120; i++) {
    const t = new Date(baseMs + i * 1000).toISOString();
    const dist = (i * 8.5).toFixed(1);
    const ele = (30 + Math.sin(i / 20) * 8 + i * 0.1).toFixed(1);
    const lat = (47.62 + i * 0.00005).toFixed(6);
    const lng = (-122.08 - i * 0.00003).toFixed(6);
    points.push(`
      <Trackpoint>
        <Time>${t}</Time>
        <Position><LatitudeDegrees>${lat}</LatitudeDegrees><LongitudeDegrees>${lng}</LongitudeDegrees></Position>
        <AltitudeMeters>${ele}</AltitudeMeters>
        <DistanceMeters>${dist}</DistanceMeters>
        ${withSensors ? `<HeartRateBpm><Value>${145 + (i % 10)}</Value></HeartRateBpm><Cadence>${88 + (i % 4)}</Cadence><Extensions><TPX><Watts>${210 + (i % 25)}</Watts></TPX></Extensions>` : ''}
      </Trackpoint>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase>
  <Activities><Activity Sport="Biking"><Lap><Calories>420</Calories><Track>${points.join('')}</Track></Lap></Activity></Activities>
</TrainingCenterDatabase>`;
}

function makeSampleGpx(): string {
  const pts: string[] = [];
  const baseMs = Date.parse('2027-01-01T18:00:00Z');
  for (let i = 0; i < 90; i++) {
    const t = new Date(baseMs + i * 1000).toISOString();
    pts.push(`<trkpt lat="${(47.65 + i * 0.00006).toFixed(6)}" lon="${(-122.10 + i * 0.00004).toFixed(6)}"><ele>${(40 + i * 0.2).toFixed(1)}</ele><time>${t}</time></trkpt>`);
  }
  return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1"><trk><name>Lake Sammamish Loop</name><trkseg>${pts.join('')}</trkseg></trk></gpx>`;
}

afterEach(() => {
  delete process.env.INTERVALS_CLIENT_ID;
  delete process.env.INTERVALS_CLIENT_SECRET;
  delete process.env.INTERVALS_WEBHOOK_SECRET;
});

describe('Automatic ride sync, file ingest, silent backfill & Intervals.icu OAuth', () => {
  it('get_sync_status returns check window, signed upload URL, both routines, and stamps last_ride_sync_at when mark_checked=true', async () => {
    const store = createMemoryStore('sync-user-1');
    const first = await runGetSyncStatus(store);
    const sc1 = first.structuredContent as Record<string, unknown>;
    expect(typeof sc1.check_from_date).toBe('string');
    expect(typeof sc1.check_to_date).toBe('string');
    expect(String(sc1.activity_upload_url)).toContain('/api/activities/upload?token=');
    const routines = sc1.recommended_routines as Array<{ id: string; prompt: string }>;
    expect(routines.map((r) => r.id)).toEqual(['morning_brief', 'evening_ride_check', 'weekend_preview']);
    expect(routines[1].prompt).toContain('export_original');
    expect(routines[1].prompt).toContain('skip quietly');
    expect(routines[1].prompt).toContain('Only mention metrics that exist');

    const checked = await runGetSyncStatus(store, { mark_checked: true, source: 'strava' });
    const syncStatus = (checked.structuredContent as { sync_status: { last_sync_at: string | null; last_sync_source: string | null } }).sync_status;
    expect(syncStatus.last_sync_at).toBeTruthy();
    expect(syncStatus.last_sync_source).toBe('strava');
  });

  it('parses gzipped TCX with power/HR/cadence/GPS, computes NP/IF/TSS/zones, saves streams & includes them in export', async () => {
    const store = createMemoryStore('file-user-1');
    await store.upsertProfile({ ftp_w: 250, max_hr_bpm: 185, resting_hr_bpm: 52, unit_system: 'imperial' });
    await store.upsertGoal({ title: 'STP 2027', measure: 'event_finish', status: 'active' });

    const tcxGz = gzipSync(strToU8(makeSampleTcx(true)));
    const res = await runLogActivity(store, {
      title: 'Lake Sammamish Loop',
      source: 'strava',
      source_record_id: 'strava-999',
      file_base64: Buffer.from(tcxGz).toString('base64'),
      file_format: 'tcx',
    });

    const sc = res.structuredContent as {
      imported_count: number;
      streams_saved: boolean;
      activity: { avg_power_w: number; np_w: number; avg_hr_bpm: number; max_hr_bpm: number; primary_load: number; load_method: string; has_gps: boolean; calories: number };
      post_ride_note: { plain_text: string; goal_impact: string; fuel_recovery: string };
    };
    expect(sc.imported_count).toBe(1);
    expect(sc.streams_saved).toBe(true);
    expect(sc.activity.avg_power_w).toBeGreaterThan(200);
    expect(sc.activity.np_w).toBeGreaterThan(200);
    expect(sc.activity.avg_hr_bpm).toBeGreaterThan(140);
    expect(sc.activity.max_hr_bpm).toBeGreaterThanOrEqual(150);
    expect(sc.activity.has_gps).toBe(true);
    expect(sc.activity.calories).toBe(420);
    expect(sc.post_ride_note.goal_impact).toContain('STP 2027');
    expect(res.text).toContain('Fuel & recovery:');

    const bundle = await store.exportAllUserData();
    expect(bundle.activity_streams.length).toBe(1);
  });

  it('silently handles sensor-free GPX ride without nagging about missing HR or power', async () => {
    const store = createMemoryStore('nosensor-user-1');
    const gpxBytes = strToU8(makeSampleGpx());
    const parsed = parseActivityFileBytes(gpxBytes);
    expect(parsed.format).toBe('gpx');
    expect(parsed.has_gps).toBe(true);
    expect(parsed.power_stream).toBeNull();
    expect(parsed.hr_stream).toBeNull();

    const res = await runLogActivity(store, {
      title: 'Casual Spin',
      local_date: '2027-01-01',
      duration_min: 60,
      distance: 15,
      distance_unit: 'mi',
      elevation_gain: 800,
      elevation_unit: 'ft',
      source: 'strava',
    });

    const sc = res.structuredContent as { activity: { primary_load: number | null; load_method: string } };
    expect(sc.activity.primary_load).toBeGreaterThan(0);
    expect(res.text.toLowerCase()).not.toContain('missing');
    expect(res.text.toLowerCase()).not.toContain('heart rate');
    expect(res.text.toLowerCase()).not.toContain('power');
    expect(estimateSilentEffortFromGeometry({ duration_s: 3600, distance_m: 25000, elevation_gain_m: 300 })).not.toBeNull();
  });

  it('re-logging a summary-only ride quietly backfills HR, power, NP, cadence, calories without creating a duplicate', async () => {
    const store = createMemoryStore('backfill-user-1');
    await store.upsertProfile({ ftp_w: 240, max_hr_bpm: 180, unit_system: 'imperial' });

    // Initial summary-only log (like Claude's first Strava scrape without HR/power)
    const first = await runLogActivity(store, {
      title: 'Lake Sammamish Loop',
      local_date: '2027-01-01',
      duration_min: 159,
      distance: 33.2,
      distance_unit: 'mi',
      elevation_gain: 925,
      elevation_unit: 'ft',
      source: 'strava',
    });
    expect((first.structuredContent as { imported_count: number }).imported_count).toBe(1);

    // Re-log same ride with full power & HR stats
    const second = await runLogActivity(store, {
      title: 'Lake Sammamish Loop',
      local_date: '2027-01-01',
      started_at: '2027-01-01T18:15:00Z',
      duration_min: 159,
      distance: 33.2,
      distance_unit: 'mi',
      avg_power_w: 178,
      np_w: 194,
      max_power_w: 580,
      avg_hr_bpm: 146,
      max_hr_bpm: 172,
      avg_cadence_rpm: 84,
      calories: 1620,
      source: 'strava',
      source_record_id: 'strava-12345',
    });

    const sc2 = second.structuredContent as {
      imported_count: number;
      updated_count: number;
      skipped_duplicates: number;
      activity: { avg_power_w: number; np_w: number; max_power_w: number; avg_hr_bpm: number; max_hr_bpm: number; avg_cadence_rpm: number; calories: number; tss: number; load_method: string };
    };
    expect(sc2.imported_count).toBe(0);
    expect(sc2.updated_count).toBe(1);
    expect(sc2.skipped_duplicates).toBe(0);
    expect(sc2.activity.avg_power_w).toBe(178);
    expect(sc2.activity.np_w).toBe(194);
    expect(sc2.activity.max_power_w).toBe(580);
    expect(sc2.activity.avg_hr_bpm).toBe(146);
    expect(sc2.activity.max_hr_bpm).toBe(172);
    expect(sc2.activity.avg_cadence_rpm).toBe(84);
    expect(sc2.activity.calories).toBe(1620);
    expect(sc2.activity.tss).toBeGreaterThan(100);
    expect(sc2.activity.load_method).toBe('tss');

    const all = await store.listActivities();
    expect(all).toHaveLength(1);
  });

  it('signs & verifies activity upload tokens and rejects tampering', () => {
    const tok = signActivityUploadToken('user-abc', 3600);
    const verified = verifyActivityUploadToken(tok);
    expect(verified?.userId).toBe('user-abc');
    expect(verifyActivityUploadToken(tok + 'x')).toBeNull();
    expect(verifyActivityUploadToken('bad.token')).toBeNull();
  });

  it('gates Intervals.icu OAuth behind env vars and verifies state & webhook secret', async () => {
    const store = createMemoryStore('iv-user-1');
    expect(isIntervalsOAuthConfigured()).toBe(false);

    const doneUnconfigured = await runGetOnboarding(store, { step: 'done' });
    expect((doneUnconfigured.structuredContent as { intervals_oauth_configured: boolean }).intervals_oauth_configured).toBe(false);

    process.env.INTERVALS_CLIENT_ID = 'client-123';
    process.env.INTERVALS_CLIENT_SECRET = 'secret-456';
    process.env.INTERVALS_WEBHOOK_SECRET = 'wh-secret-789';

    expect(isIntervalsOAuthConfigured()).toBe(true);
    const { url, state } = buildIntervalsAuthorizeUrl('iv-user-1', 'https://heypedalcrew.com/api/intervals/start');
    expect(url).toContain('https://intervals.icu/oauth/authorize?');
    expect(url).toContain('client_id=client-123');
    expect(url).toContain('ACTIVITY%3AREAD%2CWELLNESS%3AREAD');

    const verifiedState = verifyIntervalsState(state);
    expect(verifiedState?.userId).toBe('iv-user-1');
    expect(verifyIntervalsState(state + 'tamper')).toBeNull();
    expect(verifyIntervalsState(signIntervalsState('iv-user-1', -10))).toBeNull();

    expect(verifyIntervalsWebhookSecret('wh-secret-789')).toBe(true);
    expect(verifyIntervalsWebhookSecret('wrong')).toBe(false);

    const connectStart = await runConnectSource(store, { provider: 'intervals_icu', action: 'start' });
    expect((connectStart.structuredContent as { auth_mode: string; intervals_oauth_configured: boolean }).auth_mode).toBe('oauth');
    expect((connectStart.structuredContent as { intervals_oauth_configured: boolean }).intervals_oauth_configured).toBe(true);
  });
});
