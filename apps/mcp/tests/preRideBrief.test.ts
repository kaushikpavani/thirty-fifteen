import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './helpers/memoryStore';
import { runGetRideBrief, runGetTodayBrief, runPickRideOption, runUpdateRideDetails, buildRecommendedRoutines } from '../lib/mcp/tools';
import {
  buildGpxXml,
  parseGpxXml,
  renderRouteMapPng,
  signRouteGpxToken,
  signRouteMapToken,
  verifyRouteGpxToken,
  verifyRouteMapToken,
} from '../lib/dailyLoop/routeMap';
import { buildMorningWeatherUpdateEmail, buildPreRideBriefEmail } from '../lib/dailyLoop/preRideEmail';
import { detectMaterialWeatherChange } from '@pedalcrew/coach-core';

const mockOpenMeteoFetch: typeof fetch = (async (url: string | URL) => {
  const s = String(url);
  if (s.includes('api.open-meteo.com')) {
    const hours = Array.from({ length: 24 }, (_, h) => `2027-01-02T${String(h).padStart(2, '0')}:00`);
    return new Response(
      JSON.stringify({
        hourly: {
          time: hours,
          temperature_2m: hours.map((_, h) => 5 + h * 0.4),
          apparent_temperature: hours.map((_, h) => 3 + h * 0.4),
          precipitation_probability: hours.map((_, h) => (h <= 10 ? 45 : 20)),
          wind_speed_10m: hours.map(() => 18),
          wind_direction_10m: hours.map(() => 130),
        },
        daily: {
          sunrise: ['2027-01-02T07:57'],
          sunset: ['2027-01-02T16:28'],
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }
  return new Response(JSON.stringify({}), { status: 404 });
}) as typeof fetch;

describe('Pre-Ride Briefing (MCP + route map + GPX + HTML email)', () => {
  it('builds a full pre-ride brief with top-of-brief distance, where-it-goes, route map, Garmin GPX, and weather', async () => {
    const store = createMemoryStore('u-brief', 'rider@example.com');
    await store.upsertProfile({
      display_name: 'Redmond Rider',
      city: 'Redmond, WA',
      timezone: 'America/Los_Angeles',
      unit_system: 'imperial',
      ftp_w: 240,
      weight_kg: 74,
      ride_type: 'road',
      gear: { bike: 'SuperSix EVO', electronic_shifting: 'Ultegra Di2', power_meter: 'FC-R8100-P' },
    });

    await runPickRideOption(store, {
      plan_date: '2027-01-02',
      option_kind: 'organized',
      title: 'Cascade Saturday Steady — Redmond to Fall City',
      organizer: 'Cascade Bicycle Club',
      start_time: '08:30',
      start_location: 'Marymoor Park, Redmond, WA',
      distance_mi: 42,
      elevation_ft: 2100,
      route_url: 'https://ridewithgps.com/routes/42000001',
      pace_groups: [
        { name: 'Leisurely', min_mph: 10, max_mph: 12 },
        { name: 'Steady', min_mph: 12, max_mph: 14 },
        { name: 'Moderate', min_mph: 14, max_mph: 16 },
      ],
      segments: [{ name: 'Zoo Hill', distance_mi: 4.1, grade_pct: 5.2 }],
    });

    const updated = await runUpdateRideDetails(store, {
      date: '2027-01-02',
      route_points: [
        { lat: 47.664, lon: -122.118, ele_m: 15 },
        { lat: 47.5301, lon: -122.0326, ele_m: 38 },
        { lat: 47.5673, lon: -121.889, ele_m: 32 },
        { lat: 47.664, lon: -122.118, ele_m: 15 },
      ],
      waypoints: ['Marymoor Park, Redmond', 'Issaquah', 'Fall City', 'Marymoor Park'],
      refill_stops: [{ name: 'Fall City Market', distance_mi: 22 }],
      fetchFn: mockOpenMeteoFetch,
    });

    expect(updated.view).toBe('ride-brief');
    expect(updated.text).toContain("If the Pedal Crew card rendered above, don't restate it.");
    expect(updated.text).toContain('42.0 mi');
    expect(updated.text).toContain('Where it goes: Marymoor Park, Redmond → Issaquah → Fall City → Marymoor Park');
    expect(updated.text).toContain('/api/route-gpx/');

    const sc = updated.structuredContent as { brief: import('@pedalcrew/coach-core').PreRideBrief; next_actions: unknown[] };
    expect(sc.brief.route.has_map).toBe(true);
    expect(sc.brief.route.gpx_download_url).toContain('/api/route-gpx/');
    expect(sc.brief.weather?.start.time_local).toBe('08:30');
    expect(sc.brief.weather?.headwind_note).toContain('Headwind');
    expect(sc.next_actions.length).toBe(1);

    const email = buildPreRideBriefEmail(sc.brief);
    expect(email.html).not.toContain('/settings');
    expect(email.text).not.toContain('/settings');
    expect(email.subject).toContain('Cascade Saturday Steady');
    expect(email.html).toContain('Where it goes:');
    expect(email.html).toContain('Download GPX (for Garmin)');
    expect(email.html).toContain('/api/route-map/');
    expect(email.html).toContain('Fall City Market');

    const change = detectMaterialWeatherChange(
      { temp_start_c: 12, wind_max_kmh: 8, precip_prob_max: 10, fetched_at: '2027-01-01T18:00:00Z' },
      sc.brief.weather,
      'imperial'
    );
    expect(change.changed).toBe(true);
    const alertEmail = buildMorningWeatherUpdateEmail(sc.brief, change);
    expect(alertEmail.html).not.toContain('/settings');
    expect(alertEmail.text).not.toContain('/settings');
    expect(alertEmail.subject).toContain('Morning weather update');
  });

  it('signs/verifies route map PNG and GPX 1.1 round-trip', async () => {
    const pts = [
      { lat: 47.664, lon: -122.118, ele_m: 15 },
      { lat: 47.567, lon: -121.889, ele_m: 120 },
      { lat: 47.664, lon: -122.118, ele_m: 15 },
    ];
    const mapTok = signRouteMapToken({ title: 'CHEW 1 Loop', points: pts, distanceLabel: '42 mi', elevationLabel: '+2,100 ft' });
    const verifiedMap = verifyRouteMapToken(mapTok + '.png');
    expect(verifiedMap?.title).toBe('CHEW 1 Loop');
    const rendered = await renderRouteMapPng(verifiedMap!);
    expect(rendered.bytes.length).toBeGreaterThan(200);

    const gpxTok = signRouteGpxToken({ title: 'CHEW 1 Loop', points: pts });
    const verifiedGpx = verifyRouteGpxToken(gpxTok + '.gpx');
    const xml = buildGpxXml(verifiedGpx!);
    expect(xml).toContain('<gpx version="1.1"');
    const parsed = parseGpxXml(xml);
    expect(parsed.points.length).toBe(3);
    expect(parsed.distance_m).toBeGreaterThan(30000);
    expect(parsed.elevation_gain_m).toBe(105);
  });

  it('folds pre-ride briefing into evening_ride_check without cluttering recommended_routines', () => {
    const routines = buildRecommendedRoutines('America/Los_Angeles', '07:00');
    expect(routines.map((r) => r.id)).toEqual(['morning_brief', 'evening_ride_check', 'weekend_preview']);
    const evening = routines.find((r) => r.id === 'evening_ride_check')!;
    expect(evening.prompt).toContain('get_ride_brief');
    expect(evening.prompt).toContain('check_morning_update');
  });

  it('flags missing_route_details when distance is unknown so host fetches from event page', async () => {
    const store = createMemoryStore('u-missing', 'rider2@example.com');
    const res = await runGetRideBrief(store, { date: '2027-01-03', fetchFn: mockOpenMeteoFetch });
    expect((res.structuredContent as { missing_route_details: boolean }).missing_route_details).toBe(true);
    expect(res.text).toContain('update_ride_details');
  });

  it('get_today_brief for tomorrow redirects key rides to ride-brief and never stamps last_brief_viewed_at', async () => {
    const store = createMemoryStore('u-tz', 'tz@example.com');
    await store.upsertProfile({
      city: 'Redmond, WA',
      timezone: 'America/Los_Angeles',
      onboarding_completed_at: '2026-12-01T00:00:00Z',
    });
    const { riderLocalDate } = await import('@pedalcrew/coach-core');
    const tomorrow = riderLocalDate('America/Los_Angeles', 1);

    await runPickRideOption(store, {
      plan_date: tomorrow,
      option_kind: 'organized',
      title: 'Cascade CHEW 1 Steady',
      start_time: '10:00',
      start_location: 'Sixty Acres Park, Redmond, WA',
      distance_mi: 42,
      elevation_ft: 2100,
    });

    const res = await runGetTodayBrief(store, { date: tomorrow });
    expect(res.view).toBe('ride-brief');
    const prefs = await store.getPrefs();
    expect(prefs.last_brief_viewed_at ?? null).toBeNull();
  });

  it('get_today_brief for a non-key future date labels it Tomorrow (not Today) and leaves last_brief_viewed_at untouched', async () => {
    const store = createMemoryStore('u-tz2', 'tz2@example.com');
    await store.upsertProfile({
      city: 'Redmond, WA',
      timezone: 'America/Los_Angeles',
      onboarding_completed_at: '2026-12-01T00:00:00Z',
    });
    const { riderLocalDate, generateWeeklyPlan, isoWeekStart } = await import('@pedalcrew/coach-core');
    const tomorrow = riderLocalDate('America/Los_Angeles', 1);
    const prof = await store.getProfile();
    const plan = generateWeeklyPlan(prof, isoWeekStart(tomorrow));
    // Force tomorrow to be a short easy spin (non-key)
    for (const d of plan.days) {
      if (d.local_date === tomorrow) {
        d.workout_type = 'easy';
        d.workout_title = 'Easy Spin';
        d.target_duration_min = 45;
      }
    }
    await store.saveTrainingPlan(plan);

    const res = await runGetTodayBrief(store, { date: tomorrow });
    expect(res.view).toBe('today-brief');
    const sc = res.structuredContent as { day_label: string; session_heading: string; brief_viewed_stamped: boolean };
    expect(sc.day_label).toBe('Tomorrow');
    expect(sc.session_heading).toBe('Tomorrow’s session');
    expect(sc.brief_viewed_stamped).toBe(false);
    expect(res.text).toContain(`Tomorrow (${tomorrow})`);
    expect((await store.getPrefs()).last_brief_viewed_at ?? null).toBeNull();
  });

  it('get_ride_brief({ send_email: true }) sends on demand (overriding scheduled opt-out), is 10-min idempotent, and marks day_before_brief_sent_at while viewing alone does not', async () => {
    const store = createMemoryStore('u-email', 'rider@example.com');
    await store.upsertProfile({
      city: 'Redmond, WA',
      timezone: 'America/Los_Angeles',
      onboarding_completed_at: '2026-12-01T00:00:00Z',
    });
    await store.upsertPrefs({ pre_ride_email_enabled: false });
    await runPickRideOption(store, {
      plan_date: '2027-01-02',
      option_kind: 'organized',
      title: 'Cascade CHEW 1 Steady',
      start_time: '10:00',
      start_location: 'Sixty Acres Park, Redmond, WA',
      distance_mi: 42,
      elevation_ft: 2100,
    });

    // Viewing the card alone must NOT mark day_before_brief_sent_at
    await runGetRideBrief(store, { date: '2027-01-02', fetchFn: mockOpenMeteoFetch });
    let picks = await store.listRideOptionPicks({ fromDate: '2027-01-02' });
    expect(picks[0].day_before_brief_sent_at ?? null).toBeNull();

    // Explicit send_email: true sends right away even when pre_ride_email_enabled=false
    const sent = await runGetRideBrief(store, { date: '2027-01-02', send_email: true, fetchFn: mockOpenMeteoFetch });
    expect(sent.text).toContain('Sent to rider@example.com — the card below has the same briefing.');
    picks = await store.listRideOptionPicks({ fromDate: '2027-01-02' });
    expect(picks[0].day_before_brief_sent_at).toBeTruthy();

    // Second call within 10 min is idempotent
    const dup = await runGetRideBrief(store, { date: '2027-01-02', send_email: true, fetchFn: mockOpenMeteoFetch });
    expect(dup.text).toContain('Already sent to rider@example.com a moment ago');
  });
});
