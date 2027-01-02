import { describe, it, expect } from 'vitest';
import { createMemoryStore } from './helpers/memoryStore';
import {
  runAddClub,
  runGetOnboarding,
  runGetRideOptions,
  runGetSyncStatus,
  runLogActivity,
  runPickRideOption,
  runShowRideOptions,
  formatToolResult,
} from '../lib/mcp/tools';
import {
  inferRideTypeFromHistory,
  isClubStale,
  matchesStrictRideType,
  type LocalClubRecord,
} from '../lib/mcp/rideOptions';
import { renderMcpViewHtml } from '../lib/mcp/views';

describe('Ride Options — routes, clubs, strict filtering & preference learning', () => {
  it('lazily asks for ride_type when rider has no rides or saved ride_type, then saves choice', async () => {
    const store = createMemoryStore('u-new', 'new@example.com', null, { profile: { city: 'Redmond, WA' } });
    const ask = await runGetRideOptions(store, { scope: 'weekend' });
    expect(ask.view).toBe('ride-options');
    expect(ask.structuredContent.state).toBe('needs_ride_type');

    const brief = await runGetRideOptions(store, { scope: 'weekend', ride_type: 'road' });
    expect(brief.structuredContent.state).toBe('search_brief');
    expect(brief.structuredContent.strict_ride_type).toBe('road');
    const prof = await store.getProfile();
    expect(prof.ride_type).toBe('road');
    expect(prof.ride_type_source).toBe('rider');
  });

  it('infers road ride_type from Strava activity history and Strava clubs without asking', async () => {
    const store = createMemoryStore('u-road', 'road@example.com', null, { profile: { city: 'Redmond, WA' } });
    await runLogActivity(store, {
      title: 'Lake Sammamish Loop',
      local_date: '2027-01-01',
      duration_min: 118,
      distance: 31,
      distance_unit: 'mi',
      elevation_gain: 420,
      sport: 'cycling',
      source: 'strava',
      strava_clubs: [{ name: 'Element Cycles', url: 'https://www.strava.com/clubs/elementcycles', ride_types: ['road'] }],
    });

    const prof = await store.getProfile();
    expect(prof.ride_type).toBe('road');
    expect(prof.ride_type_source).toBe('inferred_history');
    const mems = await store.listClubMemberships();
    expect(mems.map((m) => m.club_name)).toContain('Element Cycles');

    const brief = await runGetRideOptions(store, { scope: 'weekend' });
    expect(brief.structuredContent.state).toBe('search_brief');
    expect(brief.structuredContent.strict_ride_type).toBe('road');
    expect((brief.structuredContent.past_routes as Array<{ title: string }>)[0]?.title).toBe('Lake Sammamish Loop');
  });

  it('strictly filters out gravel and MTB options and weekend plan legs for road riders', async () => {
    expect(matchesStrictRideType({ ride_type: 'gravel', title: 'Snoqualmie Valley Gravel' }, 'road')).toBe(false);
    expect(matchesStrictRideType({ title: 'Tiger Mountain Singletrack' }, 'road')).toBe(false);
    expect(matchesStrictRideType({ ride_type: 'road', title: 'Redmond-Issaquah-Fall City' }, 'road')).toBe(true);

    const store = createMemoryStore('u-strict', 'strict@example.com', null, {
      profile: { city: 'Redmond, WA', ride_type: 'road', ride_type_source: 'rider' },
    });
    await runLogActivity(store, {
      title: 'Lake Sammamish Loop',
      local_date: '2027-01-01',
      duration_min: 118,
      distance: 31,
      distance_unit: 'mi',
      elevation_gain: 420,
    });

    const shown = await runShowRideOptions(store, {
      city: 'Redmond, WA',
      scope: 'weekend',
      options: [
        {
          title: 'Redmond-Issaquah-Fall City Steady',
          option_kind: 'organized',
          ride_type: 'road',
          date: '2027-01-02',
          organizer: 'Cascade Bicycle Club',
          distance_mi: 42,
          elevation_ft: 2100,
          source_url: 'https://cascade.org/rides-events/ride-event-search',
        },
        {
          title: 'Snoqualmie Gravel Grinder',
          option_kind: 'club',
          ride_type: 'gravel',
          date: '2027-01-02',
          organizer: 'Eastside Gravel',
          distance_mi: 40,
          source_url: 'https://example.org/gravel',
        },
        {
          title: 'Duthie Hill Singletrack Session',
          option_kind: 'solo',
          date: '2027-01-02',
          distance_mi: 18,
          route_url: 'https://example.org/duthie',
        },
      ],
    });

    const opts = shown.structuredContent.options as Array<{ title: string; why_it_fits: string }>;
    expect(opts).toHaveLength(1);
    expect(opts[0].title).toBe('Redmond-Issaquah-Fall City Steady');
    expect(opts[0].why_it_fits).toContain('Lake Sammamish Loop');
    expect(shown.structuredContent.rejected_ride_type_count).toBe(2);

    const formatted = formatToolResult(shown);
    expect((formatted._meta as Record<string, unknown>)['pedalcrew/view']).toBeTruthy();
    expect(formatted.content[0].text).toContain('Redmond-Issaquah-Fall City Steady');
  });

  it('shares discovered local clubs across riders, flags >30d staleness, and keeps memberships private', async () => {
    const sharedClubs: LocalClubRecord[] = [];
    const rider1 = createMemoryStore('u-1', 'r1@example.com', null, { profile: { city: 'Redmond, WA', ride_type: 'road', ride_type_source: 'rider' }, localClubs: sharedClubs });
    const rider2 = createMemoryStore('u-2', 'r2@example.com', null, { profile: { city: 'Redmond, WA', ride_type: 'road', ride_type_source: 'rider' }, localClubs: sharedClubs });

    await runAddClub(rider1, {
      city: 'Redmond, WA',
      is_member: true,
      name: 'Redmond Cycling Club',
      url: 'https://www.redmondcycling.club/',
      calendar_url: 'https://www.redmondcycling.club/',
      ride_types: ['road'],
    });

    // Rider 2 sees the shared club in known_clubs, but NOT rider 1's private membership
    const brief2 = await runGetRideOptions(rider2, { scope: 'weekend' });
    const known2 = brief2.structuredContent.known_clubs as Array<{ name: string; stale: boolean }>;
    const my2 = brief2.structuredContent.my_clubs as Array<{ name: string }>;
    expect(known2.map((c) => c.name)).toContain('Redmond Cycling Club');
    expect(known2[0].stale).toBe(false);
    expect(my2).toHaveLength(0);

    // >30 days old triggers stale flag
    const oldIso = new Date(Date.now() - 40 * 86_400_000).toISOString();
    expect(isClubStale(oldIso)).toBe(true);

    // Export includes rider 1's private membership
    const exp1 = await rider1.exportAllUserData();
    expect(exp1.rider_club_memberships).toHaveLength(1);
  });

  it('supports 3 weekend plans, pick_ride_option updates plan + mix prefs + has_weekend_pick', async () => {
    const store = createMemoryStore('u-plans', 'plans@example.com', null, {
      profile: { city: 'Redmond, WA', ride_type: 'road', ride_type_source: 'rider' },
    });

    const beforeBrief = await runGetRideOptions(store, { scope: 'weekend' });
    expect(beforeBrief.structuredContent.has_weekend_pick).toBe(false);
    const weekend = beforeBrief.structuredContent.weekend_dates as { saturday: string; sunday: string };

    const shown = await runShowRideOptions(store, {
      city: 'Redmond, WA',
      scope: 'weekend',
      plans: [
        {
          label: 'Organized Weekend',
          style: 'organized',
          legs: [
            { day_label: 'Sat', title: 'Cascade Eastside Endurance', option_kind: 'organized', ride_type: 'road', date: weekend.saturday, organizer: 'Cascade Bicycle Club', distance_mi: 45, elevation_ft: 2200, source_url: 'https://cascade.org/rides-events/ride-event-search', registration_url: 'https://cascade.org/rides-events/ride-event-search' },
            { day_label: 'Sun', title: 'Sammamish River Trail Spin', option_kind: 'solo', ride_type: 'road', date: weekend.sunday, distance_mi: 22, elevation_ft: 200, route_url: 'https://www.strava.com/routes' },
          ],
        },
        {
          label: 'Club Crew Weekend',
          style: 'club',
          legs: [
            { day_label: 'Sat', title: 'Redmond Cycling Club Saturday Ride', option_kind: 'club', ride_type: 'road', date: weekend.saturday, organizer: 'Redmond Cycling Club', distance_mi: 40, elevation_ft: 1800, source_url: 'https://www.redmondcycling.club/' },
          ],
        },
        {
          label: 'Solo Endurance Weekend',
          style: 'solo',
          legs: [
            { day_label: 'Sat', title: 'Lake Sammamish + East Lake Hills', option_kind: 'solo', ride_type: 'road', date: weekend.saturday, distance_mi: 44, elevation_ft: 2400, route_url: 'https://ridewithgps.com/' },
          ],
        },
      ],
    });

    expect(shown.structuredContent.state).toBe('plans');
    expect((shown.structuredContent.plans as unknown[]).length).toBe(3);

    const picked = await runPickRideOption(store, {
      plan_bundle_label: 'Organized Weekend',
      legs: [
        { plan_date: weekend.saturday, option_kind: 'organized', title: 'Cascade Eastside Endurance', organizer: 'Cascade Bicycle Club', distance_mi: 45, elevation_ft: 2200, registration_url: 'https://cascade.org/rides-events/ride-event-search' },
        { plan_date: weekend.sunday, option_kind: 'solo', title: 'Sammamish River Trail Spin', distance_mi: 22, elevation_ft: 200, route_url: 'https://www.strava.com/routes' },
      ],
      register_with_host: true,
    });

    expect(picked.next_actions?.some((a) => a.type === 'register_for_event')).toBe(true);
    const prof = await store.getProfile();
    expect(prof.ride_mix_prefs?.organized).toBe(1);
    expect(prof.ride_mix_prefs?.solo).toBe(1);

    const afterBrief = await runGetRideOptions(store, { scope: 'weekend' });
    expect(afterBrief.structuredContent.has_weekend_pick).toBe(true);
  });

  it('surfaces the Wednesday Weekend Preview routine in get_sync_status and onboarding-done, and renders ride-options HTML', async () => {
    const store = createMemoryStore('u-push', 'push@example.com', null, { profile: { city: 'Redmond, WA' } });
    const sync = await runGetSyncStatus(store, {});
    const routines = sync.structuredContent.recommended_routines as Array<{ id: string; day_of_week?: string }>;
    const wp = routines.find((r) => r.id === 'weekend_preview');
    expect(wp).toBeTruthy();
    expect(wp?.day_of_week).toBe('Wednesday');

    const done = await runGetOnboarding(store, { step: 'done' });
    expect(done.structuredContent.weekend_preview_routine).toBeTruthy();

    const html = renderMcpViewHtml('ride-options');
    expect(html).toContain('renderRideOptions');
    expect(html).toContain('Pick this plan');
  });

  it('infers mixed ride_type when a rider logs both road and gravel rides', () => {
    const res = inferRideTypeFromHistory([
      { id: '1', user_id: 'u', source: 'strava', started_at: '2027-01-01T10:00:00Z', local_date: '2027-01-01', sport: 'Ride', indoor: false, title: 'Road Loop', tags: [], duration_s: 3600, has_power: false, has_hr: false, has_cadence: false, has_gps: false, has_rpe: false, load_method: 'none' },
      { id: '2', user_id: 'u', source: 'strava', started_at: '2027-01-02T10:00:00Z', local_date: '2027-01-02', sport: 'GravelRide', indoor: false, title: 'Snoqualmie Gravel', tags: [], duration_s: 3600, has_power: false, has_hr: false, has_cadence: false, has_gps: false, has_rpe: false, load_method: 'none' },
    ]);
    expect(res.ride_type).toBe('mixed');
  });

  it('generates prescriptions for Cascade pace groups & solo climbs, compares post-ride TCX vs prescription, and stores adherence', async () => {
    const store = createMemoryStore('u-rx', 'rx@example.com', null, {
      profile: { city: 'Redmond, WA', ride_type: 'road', ride_type_source: 'rider', ftp_w: 240, unit_system: 'imperial' },
    });

    // Seed a flat recent ride (~15.5 mph)
    await runLogActivity(store, {
      title: 'Lake Sammamish Loop',
      local_date: '2026-12-30',
      duration_min: 120,
      distance: 31,
      distance_unit: 'mi',
      elevation_gain: 300,
    });

    const cascadeGroups = [
      { name: 'Easy', max_mph: 10 },
      { name: 'Leisurely', min_mph: 10, max_mph: 12 },
      { name: 'Steady', min_mph: 12, max_mph: 14 },
      { name: 'Moderate', min_mph: 14, max_mph: 16 },
      { name: 'Brisk', min_mph: 16, max_mph: 18 },
    ];

    const picked = await runPickRideOption(store, {
      plan_bundle_label: 'Cascade + Climb Weekend',
      legs: [
        {
          plan_date: '2027-01-02',
          option_kind: 'organized',
          title: 'Cascade Eastside Endurance',
          organizer: 'Cascade Bicycle Club',
          distance_mi: 42,
          elevation_ft: 2100,
          pace_groups: cascadeGroups,
        },
        {
          plan_date: '2027-01-03',
          option_kind: 'solo',
          title: 'Zoo Hill Intervals',
          distance_mi: 26,
          elevation_ft: 1900,
          segments: [{ name: 'Zoo Hill', distance_mi: 1.8, elevation_ft: 620, grade_pct: 6.5 }],
        },
      ],
    });

    const picks = await store.listRideOptionPicks({ limit: 10 });
    const satPick = picks.find((p) => p.plan_date === '2027-01-02');
    const sunPick = picks.find((p) => p.plan_date === '2027-01-03');
    expect(satPick?.prescription?.recommended_pace_group?.name).toBeTruthy();
    expect(satPick?.prescription?.guardrails.length).toBeGreaterThan(0);
    expect(sunPick?.prescription?.blocks.some((b) => b.segment_name === 'Zoo Hill')).toBe(true);
    expect(picked.text).toContain('How to ride:');

    // Upload a TCX file on 2027-01-02 that ran right inside Z2 (~160 W avg) -> on_target
    const tcxPoints = Array.from({ length: 60 }, (_, i) => {
      const sec = String(i).padStart(2, '0');
      const dist = i * 6.5;
      return `<Trackpoint><Time>2027-01-02T16:00:${sec}Z</Time><DistanceMeters>${dist}</DistanceMeters><HeartRateBpm><Value>138</Value></HeartRateBpm><Extensions><TPX xmlns="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Watts>160</Watts></TPX></Extensions></Trackpoint>`;
    }).join('');
    const tcxXml = `<?xml version="1.0" encoding="UTF-8"?><TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Biking"><Id>2027-01-02T16:00:00Z</Id><Lap StartTime="2027-01-02T16:00:00Z"><TotalTimeSeconds>3600</TotalTimeSeconds><DistanceMeters>24000</DistanceMeters><Track>${tcxPoints}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`;

    const logged = await runLogActivity(store, {
      title: 'Cascade Eastside Endurance',
      local_date: '2027-01-02',
      source: 'strava',
      file_format: 'tcx',
      file_base64: Buffer.from(tcxXml, 'utf8').toString('base64'),
    });

    const prn = logged.structuredContent.post_ride_note as { adherence_status?: string; adherence_line?: string };
    expect(prn.adherence_status).toBe('on_target');
    expect(prn.adherence_line).toContain('Prescription check:');

    const picksAfter = await store.listRideOptionPicks({ limit: 10 });
    expect(picksAfter.find((p) => p.plan_date === '2027-01-02')?.adherence_status).toBe('on_target');
  });
});
