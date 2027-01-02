import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './helpers/memoryStore';
import {
  runGetAccountSetup,
  runGetRideBrief,
  runGetSyncStatus,
  runGetTodayBrief,
  runPickRideOption,
  runReportAccountStatus,
} from '../lib/mcp/tools';

describe('Chat-app ride account automation (universal up front, just-in-time clubs)', () => {
  it('lists ONLY universal accounts (Strava, Garmin Connect, Ride with GPS) up front — never hardcodes Cascade', async () => {
    const store = createMemoryStore('u-acct', 'rider@example.com');
    await store.upsertProfile({
      display_name: 'Redmond Rider',
      city: 'Redmond, WA',
      timezone: 'America/Los_Angeles',
      ride_type: 'road',
      gear: { computer: 'Garmin Edge 840' },
      onboarding_completed_at: '2027-01-01T00:00:00Z',
    });

    const res = await runGetAccountSetup(store);
    expect(res.view).toBe('account-setup');
    expect(res.text).toContain("If the Pedal Crew card rendered above, don't restate it.");
    expect(res.text).toContain('Do NOT ask for club site logins up front');

    const sc = res.structuredContent as {
      services: Array<{ service: string; status: string; default_selected: boolean; linking_step?: string | null }>;
      automation_paths: { garmin_route_path: string; ride_pull_path: string };
    };
    expect(sc.services.map((s) => s.service)).toEqual(['strava', 'garmin_connect', 'ride_with_gps']);
    expect(sc.services.find((s) => s.service === 'garmin_connect')?.default_selected).toBe(true);
    expect(sc.services.find((s) => s.service === 'ride_with_gps')?.linking_step).toContain('link Garmin Connect');
    expect(sc.automation_paths.garmin_route_path).toBe('needs_setup');
  });

  it('adds multiple clubs dynamically ONLY from memberships or picked club rides (just-in-time, not pre-checked)', async () => {
    const store = createMemoryStore('u-clubs', 'clubs@example.com');
    await store.upsertProfile({
      city: 'Redmond, WA',
      timezone: 'America/Los_Angeles',
      onboarding_completed_at: '2027-01-01T00:00:00Z',
    });
    await store.upsertClubMembership({
      club_name: 'Redmond Cycling Club',
      club_url: 'https://redmondcyclingclub.org',
      ride_types: ['road'],
    });
    await runPickRideOption(store, {
      plan_date: '2027-01-02',
      option_kind: 'organized',
      title: 'CHEW 1 Steady',
      organizer: 'Cascade Bicycle Club',
      distance_mi: 42,
      elevation_ft: 2100,
    });

    const res = await runGetAccountSetup(store);
    const sc = res.structuredContent as {
      services: Array<{ service: string; label: string; default_selected: boolean; just_in_time?: boolean }>;
    };
    const labels = sc.services.map((s) => s.label);
    expect(labels).toEqual(['Strava', 'Garmin Connect', 'Ride with GPS', 'Redmond Cycling Club', 'Cascade Bicycle Club']);
    expect(sc.services.find((s) => s.label === 'Redmond Cycling Club')?.default_selected).toBe(false);
    expect(sc.services.find((s) => s.label === 'Cascade Bicycle Club')?.just_in_time).toBe(true);
  });

  it('chooses automation paths automatically from reported statuses (RWGPS linked -> Garmin fallback; Strava -> Garmin)', async () => {
    const store = createMemoryStore('u-acct2', 'rider2@example.com');
    await store.upsertProfile({
      city: 'Redmond, WA',
      timezone: 'America/Los_Angeles',
      onboarding_completed_at: '2027-01-01T00:00:00Z',
    });

    await runReportAccountStatus(store, { service: 'garmin_connect', status: 'ready' });
    const afterGarmin = await runGetAccountSetup(store);
    expect((afterGarmin.structuredContent as { automation_paths: { garmin_route_path: string; ride_pull_path: string } }).automation_paths).toMatchObject({
      garmin_route_path: 'garmin_connect_gpx_import',
      ride_pull_path: 'garmin_connect',
    });

    await runReportAccountStatus(store, {
      service: 'ride_with_gps',
      status: 'ready',
      linked_to: ['garmin_connect'],
    });
    await runReportAccountStatus(store, { service: 'strava', status: 'ready' });

    const afterAll = await runGetAccountSetup(store);
    expect((afterAll.structuredContent as { automation_paths: { garmin_route_path: string; ride_pull_path: string } }).automation_paths).toMatchObject({
      garmin_route_path: 'rwgps_send_to_garmin',
      ride_pull_path: 'strava',
    });

    const sync = await runGetSyncStatus(store);
    const routines = (sync.structuredContent as { recommended_routines: Array<{ id: string; on_signin_failure?: string }> }).recommended_routines;
    const evening = routines.find((r) => r.id === 'evening_ride_check')!;
    expect(evening.on_signin_failure).toContain('report_account_status');
    expect(evening.on_signin_failure).toContain('never nag on a schedule');

    const brief = await runGetRideBrief(store, {
      date: '2027-01-02',
      fetchFn: (async () => new Response('{}', { status: 404 })) as typeof fetch,
    });
    expect(brief.text).toContain('Auto-selected path: Ride with GPS is ready & linked to Garmin');
  });

  it('daily brief stays quiet when sessions are ready, and shows one quiet line ONLY when needs_signin', async () => {
    const store = createMemoryStore('u-acct3', 'rider3@example.com');
    await store.upsertProfile({
      city: 'Redmond, WA',
      timezone: 'America/Los_Angeles',
      onboarding_completed_at: '2027-01-01T00:00:00Z',
    });

    await runReportAccountStatus(store, { service: 'strava', status: 'ready' });
    const cleanBrief = await runGetTodayBrief(store, { date: '2027-01-01' });
    expect((cleanBrief.structuredContent as { account_signin_note?: string }).account_signin_note).toBeUndefined();

    await runReportAccountStatus(store, { service: 'garmin_connect', status: 'needs_signin' });
    const warnBrief = await runGetTodayBrief(store, { date: '2027-01-01' });
    expect((warnBrief.structuredContent as { account_signin_note?: string }).account_signin_note).toContain('Garmin Connect needs a quick sign-in again');
    expect(warnBrief.text).toContain('Garmin Connect needs a quick sign-in again');
  });
});
