import { describe, expect, it } from 'vitest';
import {
  addCalendarDays,
  formatRelativeDayLabel,
  riderLocalDate,
  timestampToRiderLocalDate,
} from '../src';

describe('riderLocalDate & UTC day-boundary handling', () => {
  it('computes Fri Jan 1 (not Sat Jan 2) at 18:51 PT (02:51 UTC Jan 2)', () => {
    const boundary = new Date('2027-01-02T02:51:00Z');
    expect(riderLocalDate('America/Los_Angeles', 0, boundary)).toBe('2027-01-01');
    expect(riderLocalDate('America/Los_Angeles', 1, boundary)).toBe('2027-01-02');
    expect(riderLocalDate('America/Los_Angeles', -1, boundary)).toBe('2026-12-31');
    // Same instant in Tokyo is already Jan 2
    expect(riderLocalDate('Asia/Tokyo', 0, boundary)).toBe('2027-01-02');
  });

  it('converts evening PT activity timestamps to local date instead of UTC next day', () => {
    expect(timestampToRiderLocalDate('2027-01-02T01:30:00Z', 'America/Los_Angeles')).toBe('2027-01-01');
  });

  it('labels tomorrow and future dates accurately relative to rider local today', () => {
    expect(formatRelativeDayLabel('2027-01-01', '2027-01-01')).toMatchObject({
      kind: 'today',
      session_heading: 'Today’s session',
      recent_ride_heading: 'Yesterday',
    });
    expect(formatRelativeDayLabel('2027-01-02', '2027-01-01')).toMatchObject({
      kind: 'tomorrow',
      day_label: 'Tomorrow',
      session_heading: 'Tomorrow’s session',
      recent_ride_heading: 'Recent ride',
    });
  });

  it('handles calendar day arithmetic cleanly across year & DST boundaries', () => {
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addCalendarDays('2027-03-14', 1)).toBe('2027-03-15');
  });
});
