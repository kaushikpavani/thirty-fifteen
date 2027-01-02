import {
  METERS_PER_MILE,
  buildPreRideBriefSummaryText,
  buildRidePrescription,
  generateWeeklyPlan,
  isoWeekStart,
  type NextAction,
  type PaceGroup,
  type RecentAdherenceRecord,
  type RideOptionKind,
  type RideType,
  type RouteSegment,
} from '@pedalcrew/coach-core';
import { resolveAutomationPaths } from '../accountSetup';
import { buildLivePreRideBrief, type RideDetailPatchInput } from '../preRideBriefService';
import {
  evolveRiderProfile,
} from '../profileFields';
import {
  buildWeekendPreviewRoutine,
  bumpMixPrefs,
  clubMatchesRideType,
  computeMixWeights,
  computeUpcomingWeekendDates,
  extractPastRoutes,
  inferRideTypeFromHistory,
  isClubStale,
  normalizeClubDedupeKey,
  normalizeRideType,
  normalizeSingleRideTypes,
  validateAndFilterWeekendPlans,
  validateAndRankRideOptions,
  type LocalClubRecord,
  type RideOptionInput,
  type SingleRideType,
  type WeekendPlanOptionInput,
} from '../rideOptions';
import type { PedalCrewStore } from '../store';
import { addDaysIso, todayIsoInTz, type ToolOutput } from './shared';

export type LocationSource = 'device' | 'memory' | 'ip_guess' | 'rider';
export type LocalRideWhen = 'this_week' | 'next_14_days' | 'next_30_days' | 'date';

export interface LocalRideInput {
  title: string;
  organizer?: string;
  date: string;
  start_time: string;
  start_location: string;
  distance_mi?: number;
  elevation_ft?: number;
  pace?: string;
  level?: string;
  registration_required?: boolean;
  registration_url?: string;
  source_url: string;
  notes?: string;
}

export interface ValidatedLocalRide {
  title: string;
  organizer: string;
  date: string;
  start_time: string;
  start_location: string;
  distance_mi: number | null;
  elevation_ft: number | null;
  pace: string | null;
  level: string | null;
  registration_required: boolean | null;
  registration_url: string | null;
  source_url: string;
  notes: string | null;
  dedupe_key: string;
}

export function normalizeCityKey(city: string): string {
  return city
    .toLowerCase()
    .replace(/[^a-z0-9s]/g, ' ')
    .replace(/s+/g, ' ')
    .trim();
}

export function suggestCityFromTimezone(tz?: string | null): string | null {
  if (!tz) return null;
  const map: Record<string, string> = {
    'America/Los_Angeles': 'Seattle, WA',
    'America/Vancouver': 'Vancouver, BC',
    'America/Denver': 'Denver, CO',
    'America/Phoenix': 'Phoenix, AZ',
    'America/Chicago': 'Chicago, IL',
    'America/New_York': 'New York, NY',
    'America/Toronto': 'Toronto, ON',
    'America/Anchorage': 'Anchorage, AK',
    'Pacific/Honolulu': 'Honolulu, HI',
    'Europe/London': 'London, UK',
    'Europe/Paris': 'Paris, France',
    'Europe/Berlin': 'Berlin, Germany',
    'Europe/Amsterdam': 'Amsterdam, Netherlands',
    'Australia/Sydney': 'Sydney, Australia',
    'Australia/Melbourne': 'Melbourne, Australia',
  };
  return map[tz] ?? null;
}

export function computeLocalRideWindow(
  todayIso: string,
  when?: LocalRideWhen | string,
  specificDate?: string
): { windowKey: string; windowLabel: string; startDate: string; endDate: string } {
  if (when === 'date' && specificDate && /^\d{4}-\d{2}-\d{2}$/.test(specificDate)) {
    const start = specificDate < todayIso ? todayIso : specificDate;
    return {
      windowKey: `date:${start}`,
      windowLabel: start,
      startDate: start,
      endDate: start,
    };
  }
  if (when === 'this_week') {
    return {
      windowKey: 'this_week',
      windowLabel: 'this week',
      startDate: todayIso,
      endDate: addDaysIso(todayIso, 6),
    };
  }
  if (when === 'next_30_days') {
    return {
      windowKey: 'next_30_days',
      windowLabel: 'the next 30 days',
      startDate: todayIso,
      endDate: addDaysIso(todayIso, 30),
    };
  }
  return {
    windowKey: 'next_14_days',
    windowLabel: 'the next 2 weeks',
    startDate: todayIso,
    endDate: addDaysIso(todayIso, 14),
  };
}

function windowLabelFromKey(windowKey?: string): string {
  if (!windowKey || windowKey === 'next_14_days') return 'the next 2 weeks';
  if (windowKey === 'this_week') return 'this week';
  if (windowKey === 'next_30_days') return 'the next 30 days';
  if (windowKey.startsWith('date:')) return windowKey.slice(5);
  return windowKey;
}

function isValidHttpUrl(val?: string | null): boolean {
  if (!val) return false;
  try {
    const u = new URL(val.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function buildLocalRideDedupeKey(ride: { date: string; title: string; start_location: string; source_url: string }): string {
  const normTitle = ride.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const normLoc = ride.start_location.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return `${ride.date}|${normTitle}|${normLoc}`;
}

function scoreRideCompleteness(r: ValidatedLocalRide): number {
  let score = 0;
  if (r.distance_mi != null) score += 2;
  if (r.elevation_ft != null) score += 1;
  if (r.pace) score += 2;
  if (r.level) score += 1;
  if (r.registration_url) score += 2;
  if (r.notes) score += 1;
  return score;
}

export function validateAndDedupeLocalRides(
  rides: LocalRideInput[],
  todayIso: string
): {
  accepted: ValidatedLocalRide[];
  rejected_past_count: number;
  rejected_invalid_count: number;
  deduped_count: number;
} {
  let rejected_past_count = 0;
  let rejected_invalid_count = 0;
  let deduped_count = 0;
  const byKey = new Map<string, ValidatedLocalRide>();
  const byUrlDate = new Map<string, string>();

  for (const raw of rides) {
    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    const date = typeof raw.date === 'string' ? raw.date.trim() : '';
    const start_time = typeof raw.start_time === 'string' ? raw.start_time.trim() : '';
    const start_location = typeof raw.start_location === 'string' ? raw.start_location.trim() : '';
    const source_url = typeof raw.source_url === 'string' ? raw.source_url.trim() : '';

    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !start_time || !start_location || !isValidHttpUrl(source_url)) {
      rejected_invalid_count++;
      continue;
    }
    if (date < todayIso) {
      rejected_past_count++;
      continue;
    }

    const regUrl = raw.registration_url && isValidHttpUrl(raw.registration_url) ? raw.registration_url.trim() : null;
    const organizer = typeof raw.organizer === 'string' && raw.organizer.trim() ? raw.organizer.trim() : 'Local cycling group';
    const dedupe_key = buildLocalRideDedupeKey({ date, title, start_location, source_url });

    const normalized: ValidatedLocalRide = {
      title,
      organizer,
      date,
      start_time,
      start_location,
      distance_mi: typeof raw.distance_mi === 'number' && Number.isFinite(raw.distance_mi) && raw.distance_mi >= 0 ? Math.round(raw.distance_mi * 10) / 10 : null,
      elevation_ft: typeof raw.elevation_ft === 'number' && Number.isFinite(raw.elevation_ft) && raw.elevation_ft >= 0 ? Math.round(raw.elevation_ft) : null,
      pace: typeof raw.pace === 'string' && raw.pace.trim() ? raw.pace.trim() : null,
      level: typeof raw.level === 'string' && raw.level.trim() ? raw.level.trim() : null,
      registration_required: typeof raw.registration_required === 'boolean' ? raw.registration_required : null,
      registration_url: regUrl,
      source_url,
      notes: typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim().slice(0, 280) : null,
      dedupe_key,
    };

    const urlDateKey = `${date}|${source_url.toLowerCase().replace(/\/$/, '')}`;
    const existingKey = byKey.has(dedupe_key) ? dedupe_key : byUrlDate.get(urlDateKey);
    if (existingKey && byKey.has(existingKey)) {
      deduped_count++;
      const prev = byKey.get(existingKey)!;
      if (scoreRideCompleteness(normalized) > scoreRideCompleteness(prev)) {
        byKey.set(existingKey, { ...normalized, dedupe_key: existingKey });
      }
      continue;
    }

    byKey.set(dedupe_key, normalized);
    byUrlDate.set(urlDateKey, dedupe_key);
  }

  const accepted = Array.from(byKey.values()).sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return a.start_time.localeCompare(b.start_time);
  });

  return { accepted, rejected_past_count, rejected_invalid_count, deduped_count };
}

export async function runFindLocalRides(
  store: PedalCrewStore,
  input: {
    city?: string;
    lat?: number;
    lon?: number;
    location_source?: LocationSource;
    save_as_home?: boolean;
    when?: LocalRideWhen;
    date?: string;
    max_distance_mi?: number;
    pace?: string;
    ride_type?: string;
  }
): Promise<ToolOutput> {
  let profile = await store.getProfile();
  const today = todayIsoInTz(profile.timezone);
  const windowInfo = computeLocalRideWindow(today, input.when, input.date);
  const savedHome = profile.city?.trim() || null;

  const coordLabel =
    input.lat != null && input.lon != null && Number.isFinite(input.lat) && Number.isFinite(input.lon)
      ? `${input.lat.toFixed(3)}, ${input.lon.toFixed(3)}`
      : '';
  const providedCity = input.city?.trim() || coordLabel;

  // Case 1: Neither saved home city nor host-provided location
  if (!providedCity && !savedHome) {
    const why = 'Your city lets your assistant check local cycling club and bike shop ride calendars near you.';
    const suggestedCity = suggestCityFromTimezone(profile.timezone);
    return {
      view: 'local-rides',
      cardSummary: 'city picker for local group rides',
      cardText:
        'First check if you already know the rider’s location (device location, memory, or conversation) and call find_local_rides again with city (or lat/lon + city) and location_source. Only if you truly cannot determine it, stop and let the rider enter their city in the card above.',
      text: `Where do you ride? ${why}`,
      structuredContent: {
        state: 'needs_city',
        needs_city: true,
        why,
        suggested_city: suggestedCity,
        timezone: profile.timezone,
        when: windowInfo.windowKey,
      },
    };
  }

  const effectiveCity = providedCity || savedHome!;
  const matchesSavedHome = Boolean(savedHome && normalizeCityKey(effectiveCity) === normalizeCityKey(savedHome));

  const effectiveSource: LocationSource = !providedCity || matchesSavedHome
    ? 'rider'
    : (input.location_source ?? 'device');

  // Save as home ONLY when:
  // - explicitly requested (save_as_home: true), OR
  // - no home city is saved yet AND the rider themselves provided it (location_source: 'rider' and save_as_home !== false)
  const shouldSaveHome =
    Boolean(providedCity) &&
    !matchesSavedHome &&
    (input.save_as_home === true || (!savedHome && input.location_source === 'rider' && input.save_as_home !== false));

  if (shouldSaveHome) {
    profile = await store.upsertProfile({ city: effectiveCity });
    await store.recordAuditEvent({
      event_type: 'local_rides_city_saved',
      source: 'mcp',
      actor: 'rider',
      tool_name: 'find_local_rides',
      entity_type: 'rider_profiles',
      entity_id: store.userId,
      detail: { city: profile.city, location_source: effectiveSource },
    });
  }

  const currentHome = profile.city?.trim() || null;
  const isTraveling = Boolean(currentHome && normalizeCityKey(effectiveCity) !== normalizeCityKey(currentHome));
  const isUnconfirmedGuess = !currentHome && effectiveSource !== 'rider';
  const showConfirmLine = isTraveling || isUnconfirmedGuess;
  const confirmPrefix = isTraveling
    ? 'Near'
    : effectiveSource === 'ip_guess'
      ? 'Best guess:'
      : 'Based on your location:';

  const rideType = input.ride_type?.trim() || 'group cycling rides';
  const yearMonth = today.slice(0, 7);
  const searchQueries = [
    `${effectiveCity} cycling club ride calendar ${yearMonth}`,
    `${rideType} near ${effectiveCity} calendar ${today.slice(0, 4)}`,
    `bike shop group rides ${effectiveCity} schedule`,
  ];

  const filterHints = [
    input.max_distance_mi ? `max distance ${input.max_distance_mi} mi` : null,
    input.pace ? `pace ${input.pace}` : null,
  ].filter(Boolean);

  const hostGuidance =
    `Search for dated local group rides near ${effectiveCity} between ${windowInfo.startDate} and ${windowInfo.endDate} (today is ${today}${filterHints.length ? `, ${filterHints.join(', ')}` : ''}). Open actual local cycling club and bike shop ride calendar pages in your browser (not just stale search snippets), filter strictly to rides dated ${windowInfo.startDate} to ${windowInfo.endDate}, discard any past or undated pages, then call show_local_rides({ city: "${effectiveCity}", location_source: "${effectiveSource}", window: "${windowInfo.windowKey}", rides: [...] }). Pass rides: [] if none found. Never list rides in chat text.`;

  return {
    view: 'local-rides',
    cardSummary: `searching rides near ${effectiveCity} for ${windowInfo.windowLabel}`,
    cardText: hostGuidance,
    text: `Searching for dated local group rides near ${effectiveCity} (${windowInfo.startDate} to ${windowInfo.endDate}). ${hostGuidance}`,
    structuredContent: {
      state: 'searching',
      needs_city: false,
      city: effectiveCity,
      home_city: currentHome,
      is_traveling: isTraveling,
      show_confirm_line: showConfirmLine,
      confirm_prefix: confirmPrefix,
      location_source: effectiveSource,
      today,
      window: windowInfo.windowKey,
      window_label: windowInfo.windowLabel,
      window_start: windowInfo.startDate,
      window_end: windowInfo.endDate,
      max_distance_mi: input.max_distance_mi ?? null,
      pace: input.pace ?? null,
      my_clubs: profile.my_clubs ?? [],
      search_queries: searchQueries,
    },
  };
}

export async function runShowLocalRides(
  store: PedalCrewStore,
  input: {
    city: string;
    location_source?: LocationSource;
    window?: string;
    rides: LocalRideInput[];
  }
): Promise<ToolOutput> {
  const profile = await store.getProfile();
  const today = todayIsoInTz(profile.timezone);
  const city = input.city.trim() || profile.city?.trim() || 'your area';
  const savedHome = profile.city?.trim() || null;
  const matchesSavedHome = Boolean(savedHome && normalizeCityKey(city) === normalizeCityKey(savedHome));

  const locSource: LocationSource = matchesSavedHome ? 'rider' : (input.location_source ?? (savedHome ? 'device' : 'device'));
  const isTraveling = Boolean(savedHome && !matchesSavedHome);
  const isUnconfirmedGuess = !savedHome && locSource !== 'rider';
  const showConfirmLine = isTraveling || isUnconfirmedGuess;
  const confirmPrefix = isTraveling
    ? 'Near'
    : locSource === 'ip_guess'
      ? 'Best guess:'
      : 'Based on your location:';

  const windowKey = input.window?.trim() || 'next_14_days';
  const windowLabel = windowLabelFromKey(windowKey);

  const { accepted, rejected_past_count, rejected_invalid_count, deduped_count } = validateAndDedupeLocalRides(
    Array.isArray(input.rides) ? input.rides : [],
    today
  );

  if (accepted.length > 0) {
    await store.saveLocalRideResults(
      accepted.map((r) => ({
        city,
        location_source: locSource,
        search_window: windowKey,
        title: r.title,
        organizer: r.organizer,
        ride_date: r.date,
        start_time: r.start_time,
        start_location: r.start_location,
        distance_mi: r.distance_mi,
        elevation_ft: r.elevation_ft,
        pace: r.pace,
        level: r.level,
        registration_required: r.registration_required,
        registration_url: r.registration_url,
        source_url: r.source_url,
        notes: r.notes,
        dedupe_key: r.dedupe_key,
        raw_payload: r as unknown as Record<string, unknown>,
      }))
    );
  }

  await store.recordAuditEvent({
    event_type: 'local_rides_shown',
    source: 'mcp',
    actor: 'system',
    tool_name: 'show_local_rides',
    entity_type: 'local_ride_results',
    entity_id: store.userId,
    detail: {
      city,
      location_source: locSource,
      window: windowKey,
      accepted_count: accepted.length,
      rejected_past_count,
      rejected_invalid_count,
      deduped_count,
    },
  });

  const recommendedWatchRoutine = buildWeekendPreviewRoutine(profile.timezone, city);
  const state = accepted.length > 0 ? 'results' : 'empty';

  const fallbackText =
    accepted.length > 0
      ? `Found ${accepted.length} upcoming local ${accepted.length === 1 ? 'ride' : 'rides'} near ${city} (${windowLabel}): ` +
        accepted
          .map((r) => `${r.date} ${r.start_time} — ${r.title} (${r.organizer}, ${r.start_location}${r.distance_mi != null ? `, ${r.distance_mi} mi` : ''}${r.pace ? `, ${r.pace}` : ''}) ${r.source_url}`)
          .join('; ')
      : `No dated local rides found near ${city} for ${windowLabel}. You can widen the search to 30 days or set up a weekly watch routine.`;

  return {
    view: 'local-rides',
    relaySummary: true,
    cardSummary:
      accepted.length > 0
        ? `${accepted.length} upcoming local ${accepted.length === 1 ? 'ride' : 'rides'} near ${city} (${windowLabel})`
        : `no dated rides found near ${city} for ${windowLabel}`,
    text: fallbackText,
    structuredContent: {
      state,
      needs_city: false,
      city,
      home_city: savedHome,
      is_traveling: isTraveling,
      show_confirm_line: showConfirmLine,
      confirm_prefix: confirmPrefix,
      location_source: locSource,
      window: windowKey,
      window_label: windowLabel,
      today,
      rides: accepted,
      rejected_past_count,
      rejected_invalid_count,
      deduped_count,
      recommended_watch_routine: recommendedWatchRoutine,
    },
  };
}

// 1. get_today_brief

// ── Ride Options (plan-matched organized rides, club rides & solo routes) ──

async function resolveOrInferRideType(
  store: PedalCrewStore,
  explicitRideType?: string | null
): Promise<{
  profile: Awaited<ReturnType<PedalCrewStore['getProfile']>>;
  rideType: RideType | null;
  activities: Awaited<ReturnType<PedalCrewStore['listActivities']>>;
  memberships: Awaited<ReturnType<PedalCrewStore['listClubMemberships']>>;
}> {
  let profile = await store.getProfile();
  const [activities, memberships] = await Promise.all([
    store.listActivities(80),
    store.listClubMemberships(),
  ]);

  const normalizedExplicit = normalizeRideType(explicitRideType);
  if (normalizedExplicit) {
    if (profile.ride_type !== normalizedExplicit || profile.ride_type_source !== 'rider') {
      profile = await store.upsertProfile({
        ride_type: normalizedExplicit,
        ride_type_source: 'rider',
      });
    }
    return { profile, rideType: normalizedExplicit, activities, memberships };
  }

  if (profile.ride_type && profile.ride_type_source === 'rider') {
    return { profile, rideType: profile.ride_type, activities, memberships };
  }

  const inferred = inferRideTypeFromHistory(activities, memberships, profile.gear);
  if (inferred.ride_type) {
    if (profile.ride_type !== inferred.ride_type) {
      profile = await store.upsertProfile({
        ride_type: inferred.ride_type,
        ride_type_source: inferred.source ?? 'inferred_history',
        ride_type_inferred_from: inferred.inferred_from as unknown as Record<string, unknown>,
        field_provenance: {
          ...(profile.field_provenance ?? {}),
          ride_type: {
            source: 'inferred',
            inferred_from: inferred.source === 'inferred_clubs' ? 'club_memberships' : 'ride_history',
            updated_at: new Date().toISOString(),
          },
        },
      });
    }
    return { profile, rideType: inferred.ride_type, activities, memberships };
  }

  return { profile, rideType: profile.ride_type ?? null, activities, memberships };
}

export async function loadRecentAdherence(store: PedalCrewStore): Promise<RecentAdherenceRecord[]> {
  const picks = await store.listRideOptionPicks({ limit: 30 });
  return picks
    .filter((p) => p.adherence_status === 'on_target' || p.adherence_status === 'over_cooked' || p.adherence_status === 'under_target')
    .map((p) => ({
      plan_date: p.plan_date,
      status: p.adherence_status!,
      workout_intent: p.workout_intent ?? null,
    }));
}

async function ensurePlanForDateRange(
  store: PedalCrewStore,
  profile: Awaited<ReturnType<PedalCrewStore['getProfile']>>,
  anchorIso: string
) {
  const weekStart = isoWeekStart(anchorIso);
  let plan = await store.getTrainingPlan(weekStart);
  if (!plan || !plan.days || plan.days.length === 0) {
    const [events, recentActivities, recentAdherence, planGoals] = await Promise.all([
      store.listEvents(),
      store.listActivities(40),
      loadRecentAdherence(store),
      store.listGoals(),
    ]);
    plan = await store.saveTrainingPlan(
      generateWeeklyPlan(profile, weekStart, events, false, { recentActivities, recentAdherence, goals: planGoals })
    );
  }
  return plan;
}

export async function runGetRideOptions(
  store: PedalCrewStore,
  input: {
    scope?: 'weekend' | 'week' | 'date';
    date?: string;
    city?: string;
    lat?: number;
    lon?: number;
    location_source?: LocationSource;
    save_as_home?: boolean;
    ride_type?: RideType;
    count?: number;
    include_plans?: boolean;
  }
): Promise<ToolOutput> {
  const { profile: resolvedProfile, rideType: initialRideType, activities, memberships } = await resolveOrInferRideType(
    store,
    input.ride_type
  );
  let profile = resolvedProfile;
  const scope = input.scope ?? 'weekend';
  const today = todayIsoInTz(profile.timezone);
  const weekend = computeUpcomingWeekendDates(today);

  const rideOptEvo = profile.onboarding_completed_at
    ? await evolveRiderProfile(store, {
        surface: 'ride_options',
        riderToday: today,
        includeWhatsNew: false,
        includeQuestion: !initialRideType,
        profile,
        activities,
        memberships,
      })
    : null;
  if (rideOptEvo?.profile) {
    profile = rideOptEvo.profile;
  }
  const effectiveRideType = initialRideType ?? profile.ride_type ?? null;

  // Lazy one-tap ask for ride type ONLY if unknown, not inferred, and not suppressed by skip/1-per-day cap
  if (!effectiveRideType) {
    const canAsk = !profile.onboarding_completed_at || Boolean(rideOptEvo?.profile_question?.field_id === 'ride_type');
    if (canAsk) {
      return {
        view: 'ride-options',
        cardSummary: 'one-tap ride type picker',
        cardText: 'Pick your bike type in the card above so every suggestion strictly matches what you ride.',
        text: 'What kind of riding do you do? Pick Road, Gravel, Mountain, or Mix so Pedal Crew filters every route and club strictly to your bike.',
        structuredContent: {
          state: 'needs_ride_type',
          needs_ride_type: true,
          scope,
          date: input.date ?? null,
          city: input.city ?? profile.city ?? null,
          include_plans: Boolean(input.include_plans ?? scope === 'weekend'),
          why: 'We filter every club, organized ride, and solo route strictly to your bike type.',
          ...(rideOptEvo?.profile_question ? { profile_question: rideOptEvo.profile_question } : {}),
        },
      };
    }
  }
  const rideType: RideType = effectiveRideType ?? 'mixed';

  // Lazy location-first city resolution (same rules as find_local_rides)
  const savedHome = profile.city?.trim() || null;
  const coordLabel =
    input.lat != null && input.lon != null && Number.isFinite(input.lat) && Number.isFinite(input.lon)
      ? `${input.lat.toFixed(3)}, ${input.lon.toFixed(3)}`
      : '';
  const providedCity = input.city?.trim() || coordLabel;

  if (!providedCity && !savedHome) {
    const suggestedCity = suggestCityFromTimezone(profile.timezone);
    return {
      view: 'ride-options',
      cardSummary: 'city picker for ride options',
      cardText:
        'First check if you already know the rider’s location (device location, memory, or conversation) and call get_ride_options again with city and location_source. Only if you truly cannot determine it, let the rider enter their city in the card above.',
      text: 'Where do you ride? Your city lets your assistant check local clubs, organized rides, and popular routes near you.',
      structuredContent: {
        state: 'needs_city',
        needs_city: true,
        scope,
        strict_ride_type: rideType,
        suggested_city: suggestedCity,
        why: 'Your city lets your assistant check local clubs, organized rides, and popular routes near you.',
      },
    };
  }

  const effectiveCity = providedCity || savedHome!;
  const matchesSavedHome = Boolean(savedHome && normalizeCityKey(effectiveCity) === normalizeCityKey(savedHome));
  const shouldSaveHome =
    Boolean(providedCity) &&
    !matchesSavedHome &&
    (input.save_as_home === true || (!savedHome && input.location_source === 'rider' && input.save_as_home !== false));

  if (shouldSaveHome) {
    profile = await store.upsertProfile({ city: effectiveCity });
  }

  // Resolve target workouts from the plan
  const anchorDate =
    scope === 'date' && input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
      ? input.date
      : scope === 'weekend'
        ? weekend.saturday
        : today;

  const plan = await ensurePlanForDateRange(store, profile, anchorDate);
  let targetWorkouts = plan.days.filter((d) => {
    if (scope === 'date' && input.date) return d.local_date === input.date;
    if (scope === 'weekend') return d.local_date === weekend.saturday || d.local_date === weekend.sunday;
    return d.local_date >= today && d.workout_type !== 'rest';
  });
  if (targetWorkouts.length === 0) {
    targetWorkouts = plan.days.filter((d) => d.local_date >= today).slice(0, 3);
  }

  const areaKey = normalizeCityKey(effectiveCity);
  const [allAreaClubs, picks] = await Promise.all([
    store.listLocalClubs(areaKey),
    store.listRideOptionPicks({ fromDate: today, limit: 50 }),
  ]);

  const nowMs = Date.now();
  const knownClubs = allAreaClubs
    .filter((c) => clubMatchesRideType(c.ride_types, rideType))
    .map((c) => ({
      id: c.id,
      name: c.name,
      url: c.url,
      calendar_url: c.calendar_url ?? c.url,
      ride_types: c.ride_types,
      organizer_kind: c.organizer_kind,
      last_verified_at: c.last_verified_at,
      stale: isClubStale(c.last_verified_at, nowMs),
    }));

  const myClubs = memberships
    .filter((m) => m.status === 'active' && (m.ride_types.length === 0 || clubMatchesRideType(m.ride_types, rideType)))
    .map((m) => ({
      name: m.club_name,
      url: m.club_url ?? null,
      calendar_url: m.calendar_url ?? null,
      ride_types: m.ride_types,
    }));

  const pastRoutes = extractPastRoutes(activities, 8);
  const mixPrefs = computeMixWeights(profile.ride_mix_prefs, picks);
  const hasWeekendPick = picks.some((p) => p.plan_date === weekend.saturday || p.plan_date === weekend.sunday);

  const needsDiscovery = knownClubs.length === 0;
  const staleClubs = knownClubs.filter((c) => c.stale);
  const includePlans = Boolean(input.include_plans ?? (scope === 'weekend'));
  const desiredCount = Math.min(Math.max(input.count ?? 3, 1), 6);

  const hostInstructions: string[] = [
    `STRICT FILTER: ${rideType.toUpperCase()} ONLY. Never include ${rideType === 'road' ? 'gravel or mountain bike' : rideType === 'gravel' ? 'road-only or singletrack MTB' : rideType === 'mtb' ? 'road or gravel' : 'off-discipline'} rides or routes.`,
    needsDiscovery
      ? `No ${rideType} clubs are saved for ${effectiveCity} yet. Search the web for real public ${rideType} cycling clubs, regional ride organizers, and bike-shop group ride calendars near ${effectiveCity}, then save them with add_club({ city: "${effectiveCity}", clubs: [...] }).`
      : staleClubs.length > 0
        ? `Re-verify stale clubs (>30 days old): ${staleClubs.map((c) => c.name).join(', ')} and refresh them with add_club.`
        : `Open the saved club calendar URLs for ${effectiveCity} (${knownClubs.map((c) => c.name).join(', ')}) to find dated upcoming rides.`,
    `Match each option to the target plan workouts (${targetWorkouts.map((w) => `${w.local_date}: ${w.workout_title} ${w.target_duration_min}m`).join('; ')}). Check Strava route suggestions (in the rider’s logged-in browser) or Ride with GPS for popular ${rideType} solo routes.`,
    'For organized/club rides, read the real pace levels and speed ranges directly from the event page (e.g. Cascade Easy/Leisurely/Steady/Moderate/Brisk mph ranges — never invent them) and pass them in pace_groups[]. For solo routes, pass notable climbs in segments[] (name, distance_mi, grade_pct) so Pedal Crew can place intervals and give guardrails.',
    includePlans
      ? `Call show_ride_options with ${desiredCount} alternative weekend plans in plans[] (e.g., Organized, Group/Club, Solo) plus individual options[] so the rider gets one-tap Pick buttons.`
      : `Call show_ride_options with ranked options[] mixing organized rides, club group rides, and solo routes.`,
  ];

  const previewRoutine = buildWeekendPreviewRoutine(profile.timezone, effectiveCity);

  const summaryText = [
    `Ride options brief for ${effectiveCity} (${scope}, strict ${rideType}):`,
    `Target workouts: ${targetWorkouts.map((w) => `${w.local_date} ${w.workout_title} (${w.target_duration_min} min)`).join(', ')}.`,
    knownClubs.length > 0
      ? `Known clubs (${knownClubs.length}): ${knownClubs.map((c) => `${c.name}${c.stale ? ' [stale]' : ''}`).join(', ')}.`
      : `No clubs saved yet for ${effectiveCity} — search the web and save them with add_club.`,
    hasWeekendPick ? 'Rider already has a pick on the upcoming weekend.' : 'No weekend ride picked yet.',
  ].join(' ');

  return {
    view: 'ride-options',
    relaySummary: true,
    cardSummary: `ride options brief for ${effectiveCity} (${rideType})`,
    cardText:
      'Use this brief to discover/check club calendars and solo routes strictly for the rider’s ride type, save any new/re-verified clubs via add_club, and then call show_ride_options to render the options card.',
    text: summaryText,
    structuredContent: {
      state: 'search_brief',
      scope,
      city: effectiveCity,
      home_city: profile.city ?? null,
      strict_ride_type: rideType,
      ride_type_source: profile.ride_type_source ?? null,
      today,
      weekend_dates: weekend,
      has_weekend_pick: hasWeekendPick,
      include_plans: includePlans,
      requested_count: desiredCount,
      target_workouts: targetWorkouts.map((w) => ({
        local_date: w.local_date,
        title: w.workout_title,
        workout_type: w.workout_type,
        duration_min: w.target_duration_min,
        notes: w.notes ?? null,
      })),
      known_clubs: knownClubs,
      my_clubs: myClubs,
      past_routes: pastRoutes,
      mix_preferences: mixPrefs,
      host_instructions: hostInstructions,
      recommended_preview_routine: previewRoutine,
    },
  };
}

export async function runShowRideOptions(
  store: PedalCrewStore,
  input: {
    city?: string;
    scope?: 'weekend' | 'week' | 'date';
    ride_type?: RideType;
    window?: string;
    options?: RideOptionInput[];
    plans?: WeekendPlanOptionInput[];
  }
): Promise<ToolOutput> {
  const { profile, rideType, activities, memberships } = await resolveOrInferRideType(store, input.ride_type);
  const today = todayIsoInTz(profile.timezone);
  const city = input.city?.trim() || profile.city?.trim() || 'your area';
  const scope = input.scope ?? 'weekend';
  const weekend = computeUpcomingWeekendDates(today);

  const anchorDate = scope === 'weekend' ? weekend.saturday : today;
  const plan = await ensurePlanForDateRange(store, profile, anchorDate);
  const targetWorkouts = plan.days.filter((d) =>
    scope === 'weekend'
      ? d.local_date === weekend.saturday || d.local_date === weekend.sunday
      : d.local_date >= today
  );

  const picks = await store.listRideOptionPicks({ limit: 50 });
  const pastRoutes = extractPastRoutes(activities, 8);
  const mixWeights = computeMixWeights(profile.ride_mix_prefs, picks);
  const myClubNames = memberships.filter((m) => m.status === 'active').map((m) => m.club_name);

  const ctx = {
    todayIso: today,
    riderRideType: rideType,
    targetWorkouts,
    pastRoutes,
    mixWeights,
    myClubNames,
  };

  const optRes = validateAndRankRideOptions(Array.isArray(input.options) ? input.options : [], ctx);
  const planRes = validateAndFilterWeekendPlans(input.plans, ctx);
  const totalRejectedRideType = optRes.rejected_ride_type_count + planRes.rejected_ride_type_count;
  const recentAdherence = await loadRecentAdherence(store);
  const workoutByDate = new Map(targetWorkouts.map((w) => [w.local_date, w]));
  const attachPrescription = (o: (typeof optRes.accepted)[number]) => {
    const w = (o.workout_date ? workoutByDate.get(o.workout_date) : undefined) ?? targetWorkouts[0];
    const durMin = o.distance_mi && o.distance_mi > 0 ? Math.max(45, Math.round((o.distance_mi / 15) * 60)) : (w?.target_duration_min ?? 90);
    o.prescription = buildRidePrescription({
      profile,
      recentActivities: activities,
      recentAdherence,
      workoutType: w?.workout_type ?? 'long',
      durationMin: durMin,
      optionKind: o.option_kind,
      distanceMi: o.distance_mi,
      elevationFt: o.elevation_ft,
      segments: o.segments,
      paceGroups: o.pace_groups,
    });
  };
  for (const o of optRes.accepted) attachPrescription(o);
  for (const pl of planRes.plans) {
    for (const leg of pl.legs) attachPrescription(leg);
  }

  // Persist dated organized/club options in local_ride_results for reuse
  const persistable = optRes.accepted.filter((o) => o.option_kind !== 'solo' && o.date && o.source_url);
  if (persistable.length > 0) {
    await store.saveLocalRideResults(
      persistable.map((o) => ({
        city,
        location_source: 'rider',
        search_window: input.window?.trim() || scope,
        title: o.title,
        organizer: o.organizer ?? 'Local club',
        ride_date: o.date!,
        start_time: o.start_time ?? 'TBD',
        start_location: o.start_location ?? city,
        distance_mi: o.distance_mi,
        elevation_ft: o.elevation_ft,
        pace: o.pace,
        level: o.level,
        registration_required: o.registration_required,
        registration_url: o.registration_url,
        source_url: o.source_url!,
        notes: o.why_it_fits,
        dedupe_key: o.dedupe_key,
        raw_payload: o as unknown as Record<string, unknown>,
      }))
    );
  }

  await store.recordAuditEvent({
    event_type: 'ride_options_shown',
    source: 'mcp',
    actor: 'system',
    tool_name: 'show_ride_options',
    entity_type: 'ride_options',
    entity_id: store.userId,
    detail: {
      city,
      scope,
      strict_ride_type: rideType,
      plan_count: planRes.plans.length,
      option_count: optRes.accepted.length,
      rejected_ride_type_count: totalRejectedRideType,
    },
  });

  const state = planRes.plans.length > 0 ? 'plans' : optRes.accepted.length > 0 ? 'results' : 'empty';
  const previewRoutine = buildWeekendPreviewRoutine(profile.timezone, city);

  const summaryParts: string[] = [];
  if (planRes.plans.length > 0) {
    summaryParts.push(
      `${planRes.plans.length} ${rideType ?? 'cycling'} weekend ${planRes.plans.length === 1 ? 'plan' : 'plans'} near ${city}:`
    );
    for (const pl of planRes.plans) {
      const legsStr = pl.legs
        .map((l) => `${l.day_label}: ${l.title}${l.distance_mi != null ? ` (${l.distance_mi} mi)` : ''}${l.prescription?.recommended_pace_group ? ` [Join ${l.prescription.recommended_pace_group.name} ${l.prescription.recommended_pace_group.speed_range}]` : ''}${l.prescription ? ` (${l.prescription.headline})` : ''} — ${l.why_it_fits}`)
        .join(' | ');
      summaryParts.push(`• ${pl.label}: ${legsStr}`);
    }
  }
  if (optRes.accepted.length > 0) {
    summaryParts.push(
      `${optRes.accepted.length} ${rideType ?? 'cycling'} ride ${optRes.accepted.length === 1 ? 'option' : 'options'} near ${city}: ` +
        optRes.accepted
          .map((o) => `[${o.option_kind}] ${o.title}${o.distance_mi != null ? ` (${o.distance_mi} mi)` : ''} — ${o.why_it_fits}`)
          .join('; ')
    );
  }
  if (summaryParts.length === 0) {
    summaryParts.push(
      `No matching ${rideType ?? 'cycling'} ride options found near ${city}. You can widen to 30 days, try solo routes, or turn on the Wednesday weekend preview.`
    );
  }

  return {
    view: 'ride-options',
    relaySummary: true,
    cardSummary:
      planRes.plans.length > 0
        ? `${planRes.plans.length} ${rideType ?? ''} weekend plans near ${city}`.trim()
        : optRes.accepted.length > 0
          ? `${optRes.accepted.length} ${rideType ?? ''} ride options near ${city}`.trim()
          : `no ${rideType ?? ''} ride options found near ${city}`.trim(),
    text: summaryParts.join('\n'),
    structuredContent: {
      state,
      city,
      scope,
      strict_ride_type: rideType ?? 'road',
      today,
      plans: planRes.plans,
      options: optRes.accepted,
      target_workouts: targetWorkouts.map((w) => ({
        local_date: w.local_date,
        title: w.workout_title,
        workout_type: w.workout_type,
        duration_min: w.target_duration_min,
      })),
      mix_preferences: mixWeights,
      rejected_ride_type_count: totalRejectedRideType,
      rejected_past_count: optRes.rejected_past_count,
      recommended_preview_routine: previewRoutine,
    },
  };
}

export async function runPickRideOption(
  store: PedalCrewStore,
  input: {
    plan_date?: string;
    option_kind?: RideOptionKind;
    title?: string;
    organizer?: string;
    ride_type?: RideType;
    source_url?: string;
    registration_url?: string;
    route_url?: string;
    distance_mi?: number;
    elevation_ft?: number;
    start_time?: string;
    start_location?: string;
    workout_intent?: string;
    why_it_fits?: string;
    segments?: RouteSegment[];
    pace_groups?: PaceGroup[];
    plan_bundle_label?: string;
    legs?: Array<{
      plan_date: string;
      option_kind: RideOptionKind;
      title: string;
      organizer?: string;
      ride_type?: RideType;
      source_url?: string;
      registration_url?: string;
      route_url?: string;
      distance_mi?: number;
      elevation_ft?: number;
      start_time?: string;
      start_location?: string;
      why_it_fits?: string;
      segments?: RouteSegment[];
      pace_groups?: PaceGroup[];
    }>;
    register_with_host?: boolean;
    save_route_to_device?: boolean;
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('pick_ride_option', input.client_id);
  if (cached) return cached;

  let profile = await store.getProfile();
  const today = todayIsoInTz(profile.timezone);
  const legsToCommit =
    Array.isArray(input.legs) && input.legs.length > 0
      ? input.legs
      : [
          {
            plan_date: input.plan_date || today,
            option_kind: input.option_kind || 'solo',
            title: input.title || 'Planned ride',
            organizer: input.organizer,
            ride_type: input.ride_type,
            source_url: input.source_url,
            registration_url: input.registration_url,
            route_url: input.route_url,
            distance_mi: input.distance_mi,
            elevation_ft: input.elevation_ft,
            start_time: input.start_time,
            start_location: input.start_location,
            why_it_fits: input.why_it_fits,
            segments: input.segments,
            pace_groups: input.pace_groups,
          },
        ];

  const [recentActivities, recentAdherence] = await Promise.all([
    store.listActivities(40),
    loadRecentAdherence(store),
  ]);
  let nextMixPrefs = profile.ride_mix_prefs ?? {};
  const savedPicks = [];
  const nextActions: NextAction[] = [];
  let updatedPlan = null;

  for (const leg of legsToCommit) {
    let eventId: string | null = null;
    if (leg.option_kind === 'organized' || leg.option_kind === 'club') {
      const ev = await store.upsertEvent({
        title: leg.title,
        event_date: leg.plan_date,
        start_time_local: leg.start_time ?? null,
        distance_m: leg.distance_mi != null ? Math.round(leg.distance_mi * METERS_PER_MILE) : null,
        elevation_gain_m: leg.elevation_ft != null ? Math.round(leg.elevation_ft / 3.28084) : null,
        start_location: leg.start_location ?? profile.city ?? null,
        source_url: leg.registration_url ?? leg.source_url ?? null,
        priority: leg.option_kind === 'organized' ? 'B' : 'C',
        status: 'planned',
      });
      eventId = ev.id;
    }

    // Update the matching plan day so the week plan reflects the picked ride
    const plan = await ensurePlanForDateRange(store, profile, leg.plan_date);
    const dayIdx = plan.days.findIndex((d) => d.local_date === leg.plan_date);
    const existingDay = dayIdx >= 0 ? plan.days[dayIdx] : null;
    const estMin =
      leg.distance_mi != null && leg.distance_mi > 0
        ? Math.max(30, Math.round((leg.distance_mi / 15) * 60))
        : (existingDay?.target_duration_min ?? 90);
    const intentType = existingDay && existingDay.workout_type !== 'rest' ? existingDay.workout_type : 'long';
    const prescription = buildRidePrescription({
      profile,
      recentActivities,
      recentAdherence,
      workoutType: intentType,
      durationMin: estMin,
      optionKind: leg.option_kind,
      distanceMi: leg.distance_mi ?? null,
      elevationFt: leg.elevation_ft ?? null,
      segments: leg.segments ?? null,
      paceGroups: leg.pace_groups ?? null,
    });

    if (dayIdx >= 0) {
      const updatedDays = [...plan.days];
      updatedDays[dayIdx] = {
        ...updatedDays[dayIdx],
        workout_title: leg.title,
        workout_type: leg.option_kind === 'organized' ? 'event' : updatedDays[dayIdx].workout_type === 'rest' ? 'long' : updatedDays[dayIdx].workout_type,
        target_duration_min: estMin,
        notes: leg.why_it_fits || updatedDays[dayIdx].notes,
        prescription,
      };
      const totalHrs = Math.round((updatedDays.reduce((s, d) => s + d.target_duration_min, 0) / 60) * 10) / 10;
      updatedPlan = await store.saveTrainingPlan({
        ...plan,
        days: updatedDays,
        target_hours: totalHrs,
      });
    }

    const pick = await store.saveRideOptionPick({
      plan_date: leg.plan_date,
      option_kind: leg.option_kind,
      ride_type: leg.ride_type ?? profile.ride_type ?? null,
      title: leg.title,
      organizer: leg.organizer ?? null,
      source_url: leg.source_url ?? leg.route_url ?? null,
      registration_url: leg.registration_url ?? null,
      distance_mi: leg.distance_mi ?? null,
      elevation_ft: leg.elevation_ft ?? null,
      workout_intent: input.workout_intent ?? intentType,
      why_it_fits: leg.why_it_fits ?? null,
      plan_bundle_label: input.plan_bundle_label ?? null,
      event_id: eventId,
      prescription,
      start_time_local: leg.start_time ?? null,
      start_location: leg.start_location ?? null,
      route_url: leg.route_url ?? null,
      route_data: leg.segments && leg.segments.length > 0 ? { segments: leg.segments } : null,
    });
    savedPicks.push(pick);
    nextMixPrefs = bumpMixPrefs(nextMixPrefs, leg.option_kind);

    if (input.register_with_host && (leg.registration_url || leg.source_url)) {
      nextActions.push({
        type: 'register_for_event',
        url: leg.registration_url ?? leg.source_url!,
        event_title: leg.title,
        event_date: leg.plan_date,
      });
    }
    if (input.save_route_to_device && (leg.route_url || leg.source_url)) {
      nextActions.push({
        type: 'save_route_to_strava_or_garmin',
        url: leg.route_url ?? leg.source_url!,
        route_title: leg.title,
        plan_date: leg.plan_date,
      });
    }
  }

  profile = await store.upsertProfile({ ride_mix_prefs: nextMixPrefs });
  await store.recordAuditEvent({
    event_type: 'ride_option_picked',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'pick_ride_option',
    entity_type: 'ride_option_picks',
    entity_id: savedPicks[0]?.id ?? store.userId,
    detail: {
      count: savedPicks.length,
      bundle: input.plan_bundle_label ?? null,
      mix_prefs: nextMixPrefs,
    },
  });

  const label = input.plan_bundle_label || savedPicks.map((p) => p.title).join(' + ');
  const summaryLines = [
    `Added to your plan: ${label}.`,
    ...savedPicks.map((p) => {
      const pr = p.prescription;
      const groupPart = pr?.recommended_pace_group ? ` · Join ${pr.recommended_pace_group.name} (${pr.recommended_pace_group.speed_range})` : '';
      const targetPart = pr ? ` · How to ride: ${pr.headline}` : '';
      const guardPart = pr?.guardrails?.[0] ? ` · ${pr.guardrails[0]}` : '';
      const fuelPart = pr?.fueling_cue ? ` · Fuel: ${pr.fueling_cue}` : '';
      return `• ${p.plan_date}: ${p.title} (${p.option_kind}${p.distance_mi != null ? `, ${p.distance_mi} mi` : ''})${groupPart}${targetPart}${guardPart}${fuelPart}`;
    }),
  ];

  const out: ToolOutput = {
    view: 'week-plan',
    relaySummary: true,
    cardSummary: `added ${label} to your plan`,
    cardText: `Added ${label} to your plan.`,
    text: summaryLines.join('\n'),
    structuredContent: {
      picked: savedPicks,
      mix_preferences: computeMixWeights(nextMixPrefs, savedPicks),
      plan: updatedPlan ?? (await ensurePlanForDateRange(store, profile, legsToCommit[0].plan_date)),
      today,
    },
    next_actions: nextActions.length > 0 ? nextActions : undefined,
  };
  await store.saveIdempotent('pick_ride_option', input.client_id, out);
  return out;
}

export async function runAddClub(
  store: PedalCrewStore,
  input: {
    name?: string;
    city?: string;
    lat?: number;
    lon?: number;
    url?: string;
    calendar_url?: string;
    ride_types?: string[];
    organizer_kind?: 'club' | 'organizer' | 'shop' | 'community';
    is_member?: boolean;
    source?: string;
    notes?: string;
    clubs?: Array<{
      name: string;
      city?: string;
      lat?: number;
      lon?: number;
      url: string;
      calendar_url?: string;
      ride_types?: string[];
      organizer_kind?: 'club' | 'organizer' | 'shop' | 'community';
      notes?: string;
    }>;
  }
): Promise<ToolOutput> {
  const profile = await store.getProfile();
  const defaultCity = input.city?.trim() || profile.city?.trim() || '';
  const now = new Date().toISOString();

  const batch =
    Array.isArray(input.clubs) && input.clubs.length > 0
      ? input.clubs
      : input.name?.trim()
        ? [
            {
              name: input.name.trim(),
              city: defaultCity,
              lat: input.lat,
              lon: input.lon,
              url: input.url?.trim() || '',
              calendar_url: input.calendar_url?.trim(),
              ride_types: input.ride_types,
              organizer_kind: input.organizer_kind,
              notes: input.notes,
            },
          ]
        : [];

  if (batch.length === 0) {
    return {
      text: 'Tell me the club name (and website if you have it) so I can save it.',
      structuredContent: { saved_clubs: [], memberships: [] },
    };
  }

  const validClubsToUpsert: Array<Omit<LocalClubRecord, 'id'>> = [];
  for (const item of batch) {
    const cName = item.name?.trim();
    const cCity = (item.city?.trim() || defaultCity || 'unknown').trim();
    const areaKey = normalizeCityKey(cCity);
    const cUrl = item.url?.trim() || '';
    const hasHttpUrl = /^https?:\/\//i.test(cUrl);
    const fallbackType: SingleRideType[] =
      profile.ride_type === 'gravel' || profile.ride_type === 'mtb' ? [profile.ride_type] : ['road'];
    const rideTypes = normalizeSingleRideTypes(item.ride_types, fallbackType);

    if (cName && hasHttpUrl && areaKey && areaKey !== 'unknown') {
      validClubsToUpsert.push({
        area_key: areaKey,
        city: cCity,
        lat: item.lat ?? null,
        lon: item.lon ?? null,
        name: cName,
        url: cUrl,
        calendar_url: item.calendar_url && /^https?:\/\//i.test(item.calendar_url) ? item.calendar_url.trim() : null,
        ride_types: rideTypes,
        organizer_kind: item.organizer_kind ?? 'club',
        source: input.source ?? (input.is_member ? 'rider_added' : 'host_search'),
        added_by_kind: input.is_member ? 'rider' : 'host_assistant',
        last_verified_at: now,
        notes: item.notes?.trim() ?? null,
        dedupe_key: normalizeClubDedupeKey(areaKey, cName, cUrl),
      });
    }
  }

  const savedClubs = validClubsToUpsert.length > 0 ? await store.upsertLocalClubs(validClubsToUpsert) : [];
  const savedMemberships = [];

  if (input.is_member) {
    for (const item of batch) {
      const cName = item.name?.trim();
      if (!cName) continue;
      const matchedClub = savedClubs.find((c) => c.name.toLowerCase() === cName.toLowerCase());
      const fallbackType: SingleRideType[] =
        profile.ride_type === 'gravel' || profile.ride_type === 'mtb' ? [profile.ride_type] : ['road'];
      const rideTypes = normalizeSingleRideTypes(item.ride_types, fallbackType);
      const mem = await store.upsertClubMembership({
        club_id: matchedClub?.id ?? null,
        club_name: cName,
        club_url: matchedClub?.url ?? (item.url && /^https?:\/\//i.test(item.url) ? item.url : null),
        calendar_url: matchedClub?.calendar_url ?? (item.calendar_url && /^https?:\/\//i.test(item.calendar_url) ? item.calendar_url : null),
        ride_types: rideTypes,
        source: input.source ?? 'rider',
      });
      savedMemberships.push(mem);
    }

    // Keep rider_profiles.my_clubs in sync for convenience
    const allMems = await store.listClubMemberships();
    const clubNames = allMems.filter((m) => m.status === 'active').map((m) => m.club_name);
    await store.upsertProfile({ my_clubs: clubNames });
  }

  await store.recordAuditEvent({
    event_type: input.is_member ? 'rider_club_membership_saved' : 'local_clubs_verified',
    source: 'mcp',
    actor: input.is_member ? 'rider' : 'host_assistant',
    tool_name: 'add_club',
    entity_type: input.is_member ? 'rider_club_memberships' : 'local_clubs',
    entity_id: store.userId,
    detail: {
      saved_club_count: savedClubs.length,
      membership_count: savedMemberships.length,
      city: defaultCity || null,
    },
  });

  const names = (savedMemberships.length > 0 ? savedMemberships.map((m) => m.club_name) : savedClubs.map((c) => c.name)).join(', ');
  const text = input.is_member
    ? `Saved your club membership: ${names}. I’ll include their rides when suggesting options.`
    : `Saved ${savedClubs.length} local ${savedClubs.length === 1 ? 'club' : 'clubs'} for ${defaultCity || 'your area'}: ${names}.`;

  return {
    text,
    structuredContent: {
      saved_clubs: savedClubs,
      memberships: savedMemberships,
      city: defaultCity || null,
    },
  };
}


export async function runAddEvent(
  store: PedalCrewStore,
  input: {
    action?: 'add' | 'update' | 'cancel';
    event_id?: string;
    title: string;
    event_date: string;
    start_time_local?: string;
    distance?: number;
    distance_unit?: 'mi' | 'km';
    elevation_gain?: number;
    start_location?: string;
    source_url?: string;
    priority?: 'A' | 'B' | 'C';
    save_home_city?: string;
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('add_event', input.client_id);
  if (cached) return cached;

  let profile = await store.getProfile();
  if (!profile.city && input.save_home_city?.trim()) {
    profile = await store.upsertProfile({ city: input.save_home_city.trim() });
    await store.recordAuditEvent({
      event_type: 'local_rides_city_saved',
      source: 'mcp',
      actor: 'rider',
      tool_name: 'add_event',
      entity_type: 'rider_profiles',
      entity_id: store.userId,
      detail: { city: profile.city, confirmed_via: 'add_event' },
    });
  }
  const action = input.action ?? 'add';

  if (action === 'cancel' && input.event_id) {
    const cancelled = await store.cancelEvent(input.event_id);
    const nextActions: NextAction[] = cancelled?.source_url
      ? [{ type: 'cancel_event_registration', url: cancelled.source_url, event_title: cancelled.title, event_date: cancelled.event_date }]
      : [];
    const out: ToolOutput = {
      view: 'week-plan',
      relaySummary: true,
      cardText: cancelled
        ? `Cancelled “${cancelled.title}”.${cancelled.source_url ? ' If you registered, want help cancelling the registration too?' : ''}`
        : 'I couldn’t find that event. Which event did you mean?',
      text: cancelled
        ? `Cancelled "${cancelled.title}" (${cancelled.event_date}) on your plan.${cancelled.source_url ? ` Registration page: ${cancelled.source_url}` : ''}`
        : 'Event not found.',
      structuredContent: { event: cancelled, cancelled: Boolean(cancelled) },
      next_actions: nextActions,
    };
    await store.saveIdempotent('add_event', input.client_id, out);
    return out;
  }

  const distUnit = input.distance_unit ?? (profile.unit_system === 'metric' ? 'km' : 'mi');
  const distanceM =
    input.distance != null ? Math.round(input.distance * (distUnit === 'mi' ? METERS_PER_MILE : 1000)) : null;

  const saved = await store.upsertEvent({
    id: input.event_id,
    title: input.title,
    event_date: input.event_date,
    start_time_local: input.start_time_local ?? null,
    distance_m: distanceM,
    elevation_gain_m: input.elevation_gain ?? null,
    start_location: input.start_location ?? null,
    source_url: input.source_url ?? null,
    priority: input.priority ?? 'B',
    status: 'planned',
  });

  // Regenerate that week's plan with automatic pre-event taper
  const allEvents = await store.listEvents();
  const weekStart = isoWeekStart(saved.event_date);
  const updatedPlan = await store.saveTrainingPlan(generateWeeklyPlan(profile, weekStart, allEvents, false, { goals: await store.listGoals() }));

  const nextActions: NextAction[] = saved.source_url
    ? [{ type: 'register_for_event', url: saved.source_url, event_title: saved.title, event_date: saved.event_date }]
    : [];

  const out: ToolOutput = {
    view: 'week-plan',
    relaySummary: true,
    cardText: `Added “${saved.title}” to your plan.${saved.source_url ? ' Want help registering?' : ' Looks right, or tell me what to change.'}`,
    text: `Added "${saved.title}" on ${saved.event_date} (priority ${saved.priority}). Updated the week of ${weekStart} with a pre-event openers day and scheduled your day-before brief.${saved.source_url ? ` Registration link: ${saved.source_url}` : ''}`,
    structuredContent: { event: saved, plan: updatedPlan },
    next_actions: nextActions,
  };
  await store.recordAuditEvent({
    event_type: 'event_saved',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'add_event',
    entity_type: 'events',
    entity_id: saved.id,
    detail: { title: saved.title, event_date: saved.event_date, priority: saved.priority },
  });
  await store.saveIdempotent('add_event', input.client_id, out);
  return out;
}

// 7. set_goal

export async function runGetRideBrief(
  store: PedalCrewStore,
  input: RideDetailPatchInput & { send_email?: boolean } = {}
): Promise<ToolOutput> {
  const [{ brief, pickId, eventId }, accountStatuses] = await Promise.all([
    buildLivePreRideBrief(store, input),
    store.listRideAccountStatuses(),
  ]);

  let emailSentConfirmation: string | null = null;
  let emailSent = false;
  if (input.send_email) {
    const emailRes = await store.sendPreRideBriefEmailNow(brief);
    if (emailRes.sent && emailRes.to) {
      emailSent = true;
      emailSentConfirmation = `Sent to ${emailRes.to} — the card below has the same briefing.`;
      const sentIso = new Date().toISOString();
      if (pickId) {
        await store.updateRideOptionPickDetails(pickId, { day_before_brief_sent_at: sentIso });
      }
      if (eventId) {
        await store.upsertEvent({ id: eventId, title: brief.ride.title, event_date: brief.date, day_before_brief_sent_at: sentIso });
      }
    } else if (emailRes.alreadySent && emailRes.to) {
      emailSent = true;
      emailSentConfirmation = `Already sent to ${emailRes.to} a moment ago — the card below has the same briefing.`;
    } else {
      emailSentConfirmation = `Couldn’t send the email right now (${emailRes.skippedReason || 'no email on account'}) — the full briefing is in the card below.`;
    }
  }
  const automationPaths = resolveAutomationPaths(accountStatuses);
  const summary = buildPreRideBriefSummaryText(brief);
  const chosenGarminPathNote =
    automationPaths.garmin_route_path === 'rwgps_send_to_garmin'
      ? ' [Auto-selected path: Ride with GPS is ready & linked to Garmin — open route_url on ridewithgps.com and click Send to Garmin.]'
      : automationPaths.garmin_route_path === 'garmin_connect_gpx_import'
        ? ' [Auto-selected path: Garmin Connect is ready — import Pedal Crew’s signed GPX into Garmin Connect → Courses.]'
        : ' [No Garmin route account is marked ready yet — you can call get_account_setup or sign in once via your secure login flow.]';

  const missingNote = brief.route.missing_route_details
    ? ' [Action needed before briefing: distance/route is missing — fetch distance, climbing, and RideWithGPS/Strava route link from the event page and call update_ride_details.]'
    : '';

  const morningNeeded = Boolean(brief.morning_weather_change?.changed);
  const text = input.check_morning_update
    ? morningNeeded
      ? `If the Pedal Crew card rendered above, don't restate it. If no card is visible (e.g. scheduled task), summarize this for the rider: ${brief.morning_weather_change!.summary} | Updated kit: ${brief.kit_advice.join(' ')}`
      : `No morning weather update needed for ${brief.ride.title} (${brief.date}) — forecast is steady since last night. Stay quiet.`
    : `${emailSentConfirmation ? emailSentConfirmation + ' ' : ''}If the Pedal Crew card rendered above, don't restate it. If no card is visible (e.g. scheduled task), summarize this for the rider: ${summary}${missingNote}${chosenGarminPathNote}${brief.route.gpx_download_url || brief.ride.route_url ? ' [Garmin route push rule: ' + "Do this yourself in your own browser — NEVER hand the click back to the rider. Order of attempts: (1) If signed in to ridewithgps.com (ask the rider once for a one-time secure sign-in and remember it), open route_url and click its \"Send to Garmin\" button (uses RWGPS linked to Garmin). (2) Otherwise, get the route GPX (RWGPS export, or Pedal Crew’s signed gpx_download_url if already supplied) and import it into Garmin Connect → Courses (connect.garmin.com/modern/courses). Once saved, confirm: \"Saved — it’ll appear on your device at next sync.\"" + ']' : ''}`;

  const nextActions: NextAction[] = [];
  if (brief.route.gpx_download_url || brief.ride.route_url) {
    nextActions.push({
      type: 'send_route_to_garmin',
      gpx_url: brief.route.gpx_download_url ?? null,
      route_url: brief.ride.route_url ?? null,
      route_title: brief.ride.title,
      plan_date: brief.date,
      label: 'Send route to my Garmin',
    });
  }

  return {
    view: 'ride-brief',
    text,
    cardText: text,
    structuredContent: {
      date: brief.date,
      is_key_ride: brief.is_key_ride,
      missing_route_details: brief.route.missing_route_details,
      morning_update_needed: morningNeeded,
      morning_weather_change: brief.morning_weather_change ?? null,
      gpx_download_url: brief.route.gpx_download_url ?? null,
      route_url: brief.ride.route_url ?? null,
      summary,
      ...(emailSentConfirmation ? { email_sent: emailSent, email_sent_confirmation: emailSentConfirmation } : {}),
      brief,
      automation_paths: automationPaths,
      next_actions: nextActions,
    },
    next_actions: nextActions,
  };
}

// 21. update_ride_details
export async function runUpdateRideDetails(
  store: PedalCrewStore,
  input: RideDetailPatchInput & { date: string }
): Promise<ToolOutput> {
  return runGetRideBrief(store, { ...input, persist_details: true });
}

// 22. get_account_setup
