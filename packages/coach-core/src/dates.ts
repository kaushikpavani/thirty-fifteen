/**
 * Rider-timezone calendar date helpers.
 * Always computes local YYYY-MM-DD in the rider's IANA timezone (never server UTC),
 * with safe noon-UTC calendar arithmetic so DST transitions never shift a day.
 */

export const DEFAULT_RIDER_TIMEZONE = 'America/Los_Angeles';

export function resolveRiderTimezone(timezone?: string | null): string {
  const tz = timezone?.trim();
  if (!tz) return DEFAULT_RIDER_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return DEFAULT_RIDER_TIMEZONE;
  }
}

/** Adds whole calendar days to a YYYY-MM-DD string without DST or UTC-midnight drift. */
export function addCalendarDays(isoDate: string, offsetDays: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

/** Returns YYYY-MM-DD in the rider's timezone, optionally shifted by offsetDays. */
export function riderLocalDate(
  timezone?: string | null,
  offsetDays = 0,
  now: Date = new Date()
): string {
  const tz = resolveRiderTimezone(timezone);
  const base = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return offsetDays === 0 ? base : addCalendarDays(base, offsetDays);
}

/** Converts an ISO timestamp or Date into YYYY-MM-DD in the rider's timezone. */
export function timestampToRiderLocalDate(
  timestamp: string | Date,
  timezone?: string | null
): string {
  const d = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(d.getTime())) return riderLocalDate(timezone);
  return riderLocalDate(timezone, 0, d);
}

export interface RelativeDayLabels {
  kind: 'today' | 'tomorrow' | 'yesterday' | 'future' | 'past';
  day_label: string;
  session_heading: string;
  recent_ride_heading: string;
}

/** Labels a requested date relative to the rider's true local today so tomorrow is never called "Today". */
export function formatRelativeDayLabel(targetIso: string, riderTodayIso: string): RelativeDayLabels {
  if (targetIso === riderTodayIso) {
    return {
      kind: 'today',
      day_label: 'Today',
      session_heading: 'Today’s session',
      recent_ride_heading: 'Yesterday',
    };
  }
  const tomorrowIso = addCalendarDays(riderTodayIso, 1);
  if (targetIso === tomorrowIso) {
    return {
      kind: 'tomorrow',
      day_label: 'Tomorrow',
      session_heading: 'Tomorrow’s session',
      recent_ride_heading: 'Recent ride',
    };
  }
  const yesterdayIso = addCalendarDays(riderTodayIso, -1);
  if (targetIso === yesterdayIso) {
    return {
      kind: 'yesterday',
      day_label: 'Yesterday',
      session_heading: 'Yesterday’s session',
      recent_ride_heading: 'Earlier ride',
    };
  }
  return {
    kind: targetIso > riderTodayIso ? 'future' : 'past',
    day_label: targetIso,
    session_heading: targetIso > riderTodayIso ? 'Upcoming session' : 'Past session',
    recent_ride_heading: 'Recent ride',
  };
}
