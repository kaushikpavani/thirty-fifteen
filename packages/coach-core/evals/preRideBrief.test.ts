import { describe, expect, it } from 'vitest';
import {
  buildPreRideBrief,
  buildPreRideBriefSummaryText,
  computeRouteBearingDeg,
  describeWindRelativeToBearing,
  detectMaterialWeatherChange,
  buildRidePrescription,
  type ActivityRecord,
  type RiderProfile,
  type RideWeatherWindow,
} from '../src';

const baseProfile: RiderProfile = {
  user_id: 'u1',
  display_name: 'Alex',
  city: 'Redmond, WA',
  timezone: 'America/Los_Angeles',
  unit_system: 'imperial',
  segment: 'enthusiast',
  philosophy: 'polarized',
  involvement: 'week_by_week',
  ftp_w: 240,
  weight_kg: 74,
  gear: { bike: 'SuperSix EVO', electronic_shifting: 'Ultegra Di2', power_meter: 'FC-R8100-P' },
};

const flatRide: ActivityRecord = {
  id: 'a1',
  user_id: 'u1',
  source: 'strava',
  started_at: '2026-12-28T16:00:00Z',
  local_date: '2026-12-28',
  sport: 'cycling',
  indoor: false,
  title: 'Sammamish River Trail',
  tags: [],
  duration_s: 5400,
  moving_s: 5400,
  distance_m: 38000,
  elevation_gain_m: 200,
  avg_speed_mps: 7.0,
  has_power: true,
  has_hr: true,
  has_cadence: true,
  has_gps: true,
  has_rpe: false,
  load_method: 'tss',
};

const sampleWeather: RideWeatherWindow = {
  location_label: 'Redmond, WA',
  date: '2027-01-02',
  sunrise_local: '07:57',
  sunset_local: '16:28',
  start: { label: 'Start', time_local: '08:30', temp_c: 5, feels_like_c: 3, wind_speed_kmh: 16, wind_direction_deg: 180, wind_cardinal: 'S', precip_prob_pct: 45 },
  midpoint: { label: 'Midpoint', time_local: '10:00', temp_c: 8, feels_like_c: 6, wind_speed_kmh: 18, wind_direction_deg: 185, wind_cardinal: 'S', precip_prob_pct: 35 },
  finish: { label: 'Finish', time_local: '11:30', temp_c: 10, feels_like_c: 9, wind_speed_kmh: 15, wind_direction_deg: 190, wind_cardinal: 'S', precip_prob_pct: 20 },
};

describe('preRideBrief', () => {
  it('computes route bearing and headwind-out / tailwind-back advice', () => {
    const bearing = computeRouteBearingDeg([
      { lat: 47.664, lon: -122.118 },
      { lat: 47.53, lon: -122.03 }, // heading roughly south
      { lat: 47.664, lon: -122.118 },
    ]);
    expect(bearing).not.toBeNull();
    expect(bearing!).toBeGreaterThan(130);
    expect(bearing!).toBeLessThan(190);
    const hw = describeWindRelativeToBearing(180, 18, bearing);
    expect(hw).toContain('Headwind on the way out');
  });

  it('builds a full briefing with Di2/power check only when rider has them', () => {
    const rx = buildRidePrescription({
      profile: baseProfile,
      recentActivities: [flatRide],
      workoutType: 'long',
      durationMin: 180,
      optionKind: 'organized',
      distanceMi: 42,
      elevationFt: 2100,
      paceGroups: [
        { name: 'Steady', min_mph: 12, max_mph: 14 },
        { name: 'Moderate', min_mph: 14, max_mph: 16 },
      ],
    });
    const brief = buildPreRideBrief({
      date: '2027-01-02',
      profile: baseProfile,
      activities: [flatRide],
      ride: {
        title: 'Cascade Saturday Steady',
        kind: 'organized',
        organizer: 'Cascade Bicycle Club',
        start_time_local: '08:30',
        start_location: 'Marymoor Park, Redmond, WA',
        distance_m: 42 * 1609.344,
        elevation_gain_m: 2100 / 3.28084,
        workout_type: 'long',
        route_data: {
          lat: 47.664,
          lon: -122.118,
          points: [
            { lat: 47.664, lon: -122.118 },
            { lat: 47.53, lon: -122.03 },
            { lat: 47.664, lon: -122.118 },
          ],
          waypoints: ['Marymoor Park, Redmond', 'Issaquah', 'Fall City', 'Marymoor Park'],
          segments: [{ name: 'Zoo Hill', distance_mi: 4.1, grade_pct: 5.2 }],
          refill_stops: [{ name: 'Fall City Market', distance_mi: 22 }],
        },
      },
      prescription: rx,
      weather: sampleWeather,
      routeMapUrl: 'https://heypedalcrew.com/api/route-map/tok.png',
      gpxDownloadUrl: 'https://heypedalcrew.com/api/route-gpx/tok.gpx',
    });

    expect(brief.is_key_ride).toBe(true);
    expect(brief.weather?.headwind_note).toContain('Headwind');
    expect(brief.bike_check.join(' ')).toContain('electronic shifting');
    expect(brief.bike_check.join(' ')).toContain('power meter');
    expect(brief.kit_advice.join(' ')).toContain('light');
    expect(brief.morning.leave_time_local).toBe('7:55 AM');
    const summary = buildPreRideBriefSummaryText(brief);
    expect(summary).toContain('Cascade Saturday Steady');
    expect(brief.route.where_it_goes).toContain('Issaquah → Fall City');
    expect(brief.route.gpx_download_url).toContain('/api/route-gpx/');
    expect(summary).toContain('Marymoor Park');
    expect(summary).toContain('Where it goes:');
  });

  it('never mentions missing sensors when rider has no power meter or electronic shifting', () => {
    const basicProfile: RiderProfile = { ...baseProfile, ftp_w: null, gear: {} };
    const brief = buildPreRideBrief({
      date: '2027-01-02',
      profile: basicProfile,
      activities: [{ ...flatRide, has_power: false, has_hr: false }],
      ride: { title: 'Easy Spin', kind: 'solo', distance_m: 20000, workout_type: 'easy' },
      prescription: null,
      weather: null,
    });
    const text = brief.bike_check.join(' ').toLowerCase();
    expect(text).not.toContain('power');
    expect(text).not.toContain('di2');
    expect(text).not.toContain('electronic');
  });

  it('detects material morning weather changes and stays quiet when steady', () => {
    const snap = { temp_start_c: 8, wind_max_kmh: 12, precip_prob_max: 15, fetched_at: '2027-01-01T18:00:00Z' };
    const quiet = detectMaterialWeatherChange(snap, {
      ...sampleWeather,
      start: { ...sampleWeather.start, temp_c: 7, precip_prob_pct: 20, wind_speed_kmh: 14 },
      midpoint: { ...sampleWeather.midpoint, precip_prob_pct: 20, wind_speed_kmh: 15 },
      finish: { ...sampleWeather.finish, precip_prob_pct: 15, wind_speed_kmh: 14 },
    });
    expect(quiet.changed).toBe(false);

    const loud = detectMaterialWeatherChange(snap, {
      ...sampleWeather,
      start: { ...sampleWeather.start, temp_c: 2, precip_prob_pct: 65, wind_speed_kmh: 28 },
    });
    expect(loud.changed).toBe(true);
    expect(loud.reasons.length).toBeGreaterThanOrEqual(2);
  });
});
