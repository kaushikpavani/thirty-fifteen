import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './helpers/memoryStore';
import {
  formatToolResult,
  runAddEvent,
  runFindLocalRides,
  runShowLocalRides,
  validateAndDedupeLocalRides,
} from '../lib/mcp/tools';

describe('Local Rides flow (find_local_rides + show_local_rides)', () => {
  it('validates, rejects past/invalid rides, and deduplicates by date+title+location and date+url', () => {
    const today = '2027-01-01';
    const res = validateAndDedupeLocalRides(
      [
        // Past ride -> rejected
        {
          title: 'Old 2025 Ride',
          organizer: 'Cascade Bicycle Club',
          date: '2025-11-15',
          start_time: '09:00 AM',
          start_location: 'Marymoor Park, Redmond',
          source_url: 'https://cascade.org/rides/old-2025',
        },
        // Yesterday -> rejected
        {
          title: 'Yesterday Ride',
          date: '2026-12-31',
          start_time: '10:00 AM',
          start_location: 'Redmond Town Center',
          source_url: 'https://cascade.org/rides/yesterday',
        },
        // Invalid URL -> rejected
        {
          title: 'Bad URL Ride',
          date: '2027-01-02',
          start_time: '10:00 AM',
          start_location: 'Redmond',
          source_url: 'not-a-url',
        },
        // Valid ride 1 (less complete)
        {
          title: 'Eastside Friday Morning Loop',
          organizer: 'Cascade Bicycle Club',
          date: '2027-01-02',
          start_time: '10:00 AM',
          start_location: 'Marymoor Park, Redmond, WA',
          source_url: 'https://cascade.org/rides/eastside-friday-jan2',
        },
        // Duplicate of ride 1 (richer fields -> should win)
        {
          title: 'Eastside Friday Morning Loop',
          organizer: 'Cascade Bicycle Club',
          date: '2027-01-02',
          start_time: '10:00 AM',
          start_location: 'Marymoor Park, Redmond, WA',
          distance_mi: 28,
          elevation_ft: 1150,
          pace: '14–16 mph (Moderate)',
          registration_required: true,
          registration_url: 'https://cascade.org/rides/eastside-friday-jan2/register',
          source_url: 'https://cascade.org/rides/eastside-friday-jan2',
        },
        // Valid ride 2 on a later date
        {
          title: 'Lake Sammamish Coffee Spin',
          organizer: 'Redmond Bike Shop',
          date: '2027-01-04',
          start_time: '08:30 AM',
          start_location: 'Redmond Town Center',
          distance_mi: 22,
          pace: 'Social / No-drop',
          source_url: 'https://example.com/rides/lake-sammamish',
        },
      ],
      today
    );

    expect(res.rejected_past_count).toBe(2);
    expect(res.rejected_invalid_count).toBe(1);
    expect(res.deduped_count).toBe(1);
    expect(res.accepted).toHaveLength(2);
    expect(res.accepted[0].title).toBe('Eastside Friday Morning Loop');
    expect(res.accepted[0].distance_mi).toBe(28);
    expect(res.accepted[0].registration_url).toBe('https://cascade.org/rides/eastside-friday-jan2/register');
    expect(res.accepted[1].date).toBe('2027-01-04');
  });

  it('asks host to determine location first when no city is saved or passed, with inline city fallback', async () => {
    const store = createMemoryStore('u-no-city', 'rider@example.com');
    const out = await runFindLocalRides(store, {});
    const formatted = formatToolResult(out);

    expect(formatted.content[0].text).toContain('device location, memory, or conversation');
    expect(formatted.structuredContent).toMatchObject({
      status: 'needs_location',
      needs_city: true,
    });
    const view = (formatted._meta as Record<string, unknown>)['pedalcrew/view'] as Record<string, unknown>;
    expect(view.state).toBe('needs_city');
    expect(view.suggested_city).toBe('Seattle, WA'); // default America/Los_Angeles
  });

  it('shows confirm line for host-guessed location without saving home, then saves home when rider picks a ride', async () => {
    const store = createMemoryStore('u-guess', 'rider@example.com');

    // IP guess -> does not save home, shows "Best guess:" confirm bar
    const ipOut = await runFindLocalRides(store, { city: 'Redmond, WA', location_source: 'ip_guess' });
    expect((await store.getProfile()).city).toBeUndefined();
    expect(ipOut.structuredContent).toMatchObject({
      state: 'searching',
      city: 'Redmond, WA',
      show_confirm_line: true,
      confirm_prefix: 'Best guess:',
      is_traveling: false,
    });

    // Device guess -> shows "Based on your location:" confirm bar
    const devOut = await runFindLocalRides(store, { city: 'Redmond, WA', location_source: 'device' });
    expect(devOut.structuredContent).toMatchObject({
      show_confirm_line: true,
      confirm_prefix: 'Based on your location:',
    });

    // Rider picks a ride from the guessed location -> saves home city
    await runAddEvent(store, {
      title: 'Eastside Friday Morning Loop',
      event_date: '2027-01-02',
      start_time_local: '10:00 AM',
      start_location: 'Marymoor Park, Redmond, WA',
      save_home_city: 'Redmond, WA',
    });
    expect((await store.getProfile()).city).toBe('Redmond, WA');
  });

  it('saved city means no city prompt and no confirm line on future requests', async () => {
    const store = createMemoryStore('u-home', 'rider@example.com');

    // Rider enters home city
    const savedOut = await runFindLocalRides(store, { city: 'Redmond, WA', location_source: 'rider' });
    expect((await store.getProfile()).city).toBe('Redmond, WA');
    expect(savedOut.structuredContent).toMatchObject({
      state: 'searching',
      needs_city: false,
      city: 'Redmond, WA',
      show_confirm_line: false,
      is_traveling: false,
    });

    // Future call with no city uses saved home silently (no city prompt, no confirm line)
    const futureFind = await runFindLocalRides(store, {});
    expect(futureFind.structuredContent).toMatchObject({
      state: 'searching',
      needs_city: false,
      city: 'Redmond, WA',
      show_confirm_line: false,
      is_traveling: false,
    });

    // show_local_rides for saved home also has no confirm line
    const futureShow = await runShowLocalRides(store, {
      city: 'Redmond, WA',
      window: 'next_14_days',
      rides: [
        {
          title: 'Marymoor Morning Spin',
          organizer: 'Cascade Bicycle Club',
          date: '2027-01-05',
          start_time: '10:00 AM',
          start_location: 'Marymoor Park, Redmond, WA',
          distance_mi: 25,
          pace: '14–16 mph',
          source_url: 'https://cascade.org/rides/marymoor-jan5',
        },
      ],
    });
    expect(futureShow.structuredContent).toMatchObject({
      state: 'results',
      city: 'Redmond, WA',
      show_confirm_line: false,
      is_traveling: false,
    });
  });

  it('handles traveling (different city from saved home) without overwriting home', async () => {
    const store = createMemoryStore('u-travel', 'rider@example.com');
    await store.upsertProfile({ city: 'Redmond, WA' });

    const travelOut = await runFindLocalRides(store, { city: 'Portland, OR', location_source: 'device' });
    expect((await store.getProfile()).city).toBe('Redmond, WA');
    expect(travelOut.structuredContent).toMatchObject({
      state: 'searching',
      city: 'Portland, OR',
      home_city: 'Redmond, WA',
      is_traveling: true,
      show_confirm_line: true,
      confirm_prefix: 'Near',
    });
  });

  it('persists local_ride_results, logs audit event, hides ride details from model structuredContent, and handles empty state', async () => {
    const store = createMemoryStore('u-show', 'rider@example.com');
    await store.upsertProfile({ city: 'Redmond, WA' });

    const resOut = await runShowLocalRides(store, {
      city: 'Redmond, WA',
      window: 'next_14_days',
      rides: [
        {
          title: 'Friday Morning Sammamish Loop',
          organizer: 'Cascade Bicycle Club',
          date: '2027-01-02',
          start_time: '10:00 AM',
          start_location: 'Marymoor Park, Redmond, WA',
          distance_mi: 28,
          pace: '14–16 mph',
          source_url: 'https://cascade.org/rides/sammamish-jan2',
        },
      ],
    });

    const formatted = formatToolResult(resOut);
    // Model-visible structuredContent must NOT include ride list/titles
    expect(formatted.structuredContent).toMatchObject({
      status: 'shown',
      view: 'local_rides',
      ride_count: 1,
    });
    expect(formatted.structuredContent).not.toHaveProperty('rides');

    // View payload in _meta carries full rides
    const view = (formatted._meta as Record<string, unknown>)['pedalcrew/view'] as { rides: unknown[] };
    expect(view.rides).toHaveLength(1);

    // Persisted in store + export + audit
    const exported = await store.exportAllUserData();
    expect(exported.local_ride_results).toHaveLength(1);
    const audits = await store.listAuditEvents();
    expect(audits.some((a) => a.event_type === 'local_rides_shown')).toBe(true);

    // Empty state includes recommended_watch_routine
    const emptyOut = await runShowLocalRides(store, {
      city: 'Redmond, WA',
      window: 'next_14_days',
      rides: [],
    });
    expect(emptyOut.structuredContent).toMatchObject({
      state: 'empty',
    });
    const emptyFormatted = formatToolResult(emptyOut);
    expect(emptyFormatted.structuredContent).toHaveProperty('recommended_watch_routine');
  });
});
