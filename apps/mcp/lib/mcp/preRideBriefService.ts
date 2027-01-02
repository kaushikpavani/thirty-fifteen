/**
 * Shared Pre-Ride Briefing service used by:
 * - MCP tools: get_ride_brief, update_ride_details
 * - Hourly cron runner: day-before 18:00 HTML email + morning-of weather-delta email
 */

import {
  addCalendarDays,
  buildPreRideBrief,
  computeDailyReadiness,
  riderLocalDate,
  buildRidePrescription,
  buildWeatherSnapshot,
  computeRouteBearingDeg,
  estimateRideDurationMin,
  generateWeeklyPlan,
  isoWeekStart,
  type PaceGroup,
  type PlanDay,
  type PreRideBrief,
  type RefillStop,
  type RideOptionKind,
  type RideRouteData,
  type RoutePoint,
  type RouteSegment,
  type WeatherSnapshot,
} from '@pedalcrew/coach-core';
import { appBaseUrl } from './config';
import type { PedalCrewStore } from './store';
import { signRouteGpxToken, signRouteMapToken, parseGpxXml } from '../dailyLoop/routeMap';
import { deriveWaypointsFromPoints, fetchHourlyRideWeather } from '../dailyLoop/weather';

const METERS_PER_MILE = 1609.344;
const FT_PER_METER = 3.28084;

export interface RideDetailPatchInput {
  date?: string;
  title?: string;
  start_time?: string;
  start_location?: string;
  distance_mi?: number;
  distance_km?: number;
  elevation_ft?: number;
  elevation_m?: number;
  route_url?: string;
  lat?: number;
  lon?: number;
  route_points?: RoutePoint[];
  gpx_base64?: string;
  gpx_xml?: string;
  waypoints?: string[];
  where_it_goes?: string;
  segments?: RouteSegment[];
  refill_stops?: RefillStop[];
  pace_groups?: PaceGroup[];
  check_morning_update?: boolean;
  persist_details?: boolean;
  fetchFn?: typeof fetch;
}

const addDaysIso = addCalendarDays;
const todayIsoInTz = (tz?: string | null) => riderLocalDate(tz);

export async function buildLivePreRideBrief(
  store: PedalCrewStore,
  input: RideDetailPatchInput = {}
): Promise<{
  brief: PreRideBrief;
  weatherSnapshot: WeatherSnapshot | null;
  pickId: string | null;
  eventId: string | null;
  alreadyBriefEmailed: boolean;
}> {
  const [profile, activities, events, picks] = await Promise.all([
    store.getProfile(),
    store.listActivities(60),
    store.listEvents(),
    store.listRideOptionPicks({ limit: 30 }),
  ]);

  const today = todayIsoInTz(profile.timezone);
  const tomorrow = addDaysIso(today, 1);
  const weekOut = addDaysIso(today, 7);

  // Pick target date: explicit -> tomorrow if it has a pick/event -> next pick/event within 7d -> tomorrow
  let targetDate = input.date?.trim() || '';
  if (!targetDate) {
    const hasTomorrowPick = picks.some((p) => p.plan_date === tomorrow);
    const hasTomorrowEvent = events.some((e) => e.status === 'planned' && e.event_date === tomorrow);
    if (hasTomorrowPick || hasTomorrowEvent) {
      targetDate = tomorrow;
    } else {
      const nextPick = picks
        .filter((p) => p.plan_date >= tomorrow && p.plan_date <= weekOut)
        .sort((a, b) => a.plan_date.localeCompare(b.plan_date))[0];
      const nextEvent = events
        .filter((e) => e.status === 'planned' && e.event_date >= tomorrow && e.event_date <= weekOut)
        .sort((a, b) => a.event_date.localeCompare(b.event_date))[0];
      if (nextPick && (!nextEvent || nextPick.plan_date <= nextEvent.event_date)) {
        targetDate = nextPick.plan_date;
      } else if (nextEvent) {
        targetDate = nextEvent.event_date;
      } else {
        targetDate = tomorrow;
      }
    }
  }

  // Ensure a plan exists for targetDate's week
  const weekStart = isoWeekStart(targetDate);
  let plan = await store.getTrainingPlan(weekStart);
  if (!plan) {
    plan = generateWeeklyPlan(profile, weekStart, events, undefined, {
      recentActivities: activities,
    });
    await store.saveTrainingPlan(plan);
  }

  const planDay: PlanDay | undefined = plan.days.find((d) => d.local_date === targetDate);
  const pick = picks.find((p) => p.plan_date === targetDate) ?? null;
  const event = events.find((e) => e.status === 'planned' && e.event_date === targetDate) ?? null;

  // Parse GPX if supplied
  let parsedGpx: ReturnType<typeof parseGpxXml> | null = null;
  const rawGpxXml =
    input.gpx_xml?.trim() ||
    (input.gpx_base64 ? Buffer.from(input.gpx_base64, 'base64').toString('utf8') : null);
  if (rawGpxXml) {
    const parsed = parseGpxXml(rawGpxXml);
    if (parsed.points.length > 0) parsedGpx = parsed;
  }

  // Merge route_data from pick -> event -> planDay -> input overrides
  const existingRouteData: RideRouteData = {
    ...(planDay?.route_data ?? {}),
    ...(event?.route_data ?? {}),
    ...(pick?.route_data ?? {}),
  };

  const mergedPoints =
    parsedGpx?.points ??
    (input.route_points && input.route_points.length > 0 ? input.route_points : existingRouteData.points ?? null);

  const mergedLat = input.lat ?? mergedPoints?.[0]?.lat ?? existingRouteData.lat ?? null;
  const mergedLon = input.lon ?? mergedPoints?.[0]?.lon ?? existingRouteData.lon ?? null;

  const startTimeLocal =
    input.start_time ??
    pick?.start_time_local ??
    event?.start_time_local ??
    planDay?.start_time_local ??
    null;

  const startLocation =
    input.start_location ??
    pick?.start_location ??
    event?.start_location ??
    planDay?.start_location ??
    null;

  const routeUrl =
    input.route_url ??
    pick?.route_url ??
    event?.route_url ??
    planDay?.route_url ??
    null;

  // Derive plain-English waypoints if points exist and waypoints/where_it_goes are absent
  let mergedWaypoints =
    input.waypoints && input.waypoints.length > 0
      ? input.waypoints
      : existingRouteData.waypoints ?? null;

  if ((!mergedWaypoints || mergedWaypoints.length < 2) && !input.where_it_goes && !existingRouteData.where_it_goes && mergedPoints && mergedPoints.length >= 2) {
    const derived = await deriveWaypointsFromPoints(mergedPoints, startLocation, input.fetchFn);
    if (derived.length >= 2) mergedWaypoints = derived;
  }

  const mergedRouteData: RideRouteData = {
    ...existingRouteData,
    ...(mergedLat != null ? { lat: mergedLat } : {}),
    ...(mergedLon != null ? { lon: mergedLon } : {}),
    ...(mergedPoints ? { points: mergedPoints } : {}),
    ...(mergedWaypoints ? { waypoints: mergedWaypoints } : {}),
    ...(input.where_it_goes ? { where_it_goes: input.where_it_goes } : {}),
    ...(input.segments ? { segments: input.segments } : {}),
    ...(input.refill_stops ? { refill_stops: input.refill_stops } : {}),
  };

  // Distance & elevation
  const distanceM: number | null =
    input.distance_mi != null
      ? Math.round(input.distance_mi * METERS_PER_MILE)
      : input.distance_km != null
        ? Math.round(input.distance_km * 1000)
        : parsedGpx?.distance_m && parsedGpx.distance_m > 0
          ? parsedGpx.distance_m
          : pick?.distance_mi != null
            ? Math.round(pick.distance_mi * METERS_PER_MILE)
            : event?.distance_m ?? null;

  const elevationGainM: number | null =
    input.elevation_ft != null
      ? Math.round(input.elevation_ft / FT_PER_METER)
      : input.elevation_m != null
        ? Math.round(input.elevation_m)
        : parsedGpx?.elevation_gain_m && parsedGpx.elevation_gain_m > 0
          ? parsedGpx.elevation_gain_m
          : pick?.elevation_ft != null
            ? Math.round(pick.elevation_ft / FT_PER_METER)
            : event?.elevation_gain_m ?? null;

  const title =
    input.title?.trim() ||
    pick?.title ||
    event?.title ||
    planDay?.workout_title ||
    'Scheduled Ride';

  const kind: RideOptionKind | 'event' | 'plan' =
    pick?.option_kind ?? (event ? 'event' : 'plan');

  // Persist overrides if requested or if any detail fields were supplied
  const hasDetailOverrides = Boolean(
    input.persist_details ||
      input.title ||
      input.start_time ||
      input.start_location ||
      input.route_url ||
      input.lat != null ||
      input.lon != null ||
      input.route_points ||
      rawGpxXml ||
      input.waypoints ||
      input.where_it_goes ||
      input.segments ||
      input.refill_stops ||
      input.distance_mi != null ||
      input.distance_km != null ||
      input.elevation_ft != null ||
      input.elevation_m != null
  );

  if (hasDetailOverrides) {
    if (pick) {
      await store.updateRideOptionPickDetails(pick.id, {
        ...(input.title ? { title } : {}),
        ...(startTimeLocal ? { start_time_local: startTimeLocal } : {}),
        ...(startLocation ? { start_location: startLocation } : {}),
        ...(distanceM != null ? { distance_mi: Math.round((distanceM / METERS_PER_MILE) * 10) / 10 } : {}),
        ...(elevationGainM != null ? { elevation_ft: Math.round(elevationGainM * FT_PER_METER) } : {}),
        ...(routeUrl ? { route_url: routeUrl } : {}),
        route_data: mergedRouteData,
      });
    } else if (event) {
      await store.upsertEvent({
        id: event.id,
        title,
        event_date: event.event_date,
        start_time_local: startTimeLocal,
        start_location: startLocation,
        distance_m: distanceM,
        elevation_gain_m: elevationGainM,
        route_url: routeUrl,
        route_data: mergedRouteData,
      });
    } else if (planDay && plan) {
      planDay.start_time_local = startTimeLocal;
      planDay.start_location = startLocation;
      planDay.route_url = routeUrl;
      planDay.route_data = mergedRouteData;
      if (input.title) planDay.workout_title = title;
      await store.saveTrainingPlan(plan);
    }
  }

  // Prescription: reuse saved or compute fresh
  const prescription =
    pick?.prescription ??
    planDay?.prescription ??
    (planDay && planDay.workout_type !== 'rest'
      ? buildRidePrescription({
          profile,
          recentActivities: activities,
          workoutType: planDay.workout_type,
          durationMin: planDay.target_duration_min,
          optionKind: pick?.option_kind ?? 'plan_day',
          distanceMi: distanceM != null ? distanceM / METERS_PER_MILE : null,
          elevationFt: elevationGainM != null ? elevationGainM * FT_PER_METER : null,
          segments: mergedRouteData.segments ?? undefined,
          paceGroups: input.pace_groups,
        })
      : null);

  // Estimate duration & bearing for Open-Meteo hourly window
  const est = estimateRideDurationMin({
    distanceM,
    elevationGainM,
    profile,
    activities,
    prescription,
    fallbackDurationMin: planDay?.target_duration_min ?? 120,
  });
  const bearingOutDeg =
    mergedRouteData.bearing_out_deg ?? computeRouteBearingDeg(mergedRouteData.points);

  // Fetch Open-Meteo hourly weather (start / midpoint / finish)
  const weather = await fetchHourlyRideWeather({
    lat: mergedLat,
    lon: mergedLon,
    city: profile.city,
    locationLabel: startLocation || profile.city,
    dateIso: targetDate,
    startTimeLocal,
    durationMin: est.durationMin,
    bearingOutDeg,
    fetchFn: input.fetchFn,
  });

  // Build signed static route map URL and GPX download URL when route/coords exist
  const baseUrl = appBaseUrl();
  let routeMapUrl: string | null = null;
  let gpxDownloadUrl: string | null = null;

  const mapPoints: RoutePoint[] =
    mergedPoints && mergedPoints.length > 0
      ? mergedPoints
      : mergedLat != null && mergedLon != null
        ? [{ lat: mergedLat, lon: mergedLon }]
        : [];

  if (mapPoints.length > 0) {
    const u = profile.unit_system ?? 'imperial';
    const distLbl =
      distanceM != null
        ? u === 'metric'
          ? `${(distanceM / 1000).toFixed(1)} km`
          : `${(distanceM / METERS_PER_MILE).toFixed(1)} mi`
        : undefined;
    const elevLbl =
      elevationGainM != null
        ? u === 'metric'
          ? `+${Math.round(elevationGainM)} m`
          : `+${Math.round(elevationGainM * FT_PER_METER)} ft`
        : undefined;
    const whereStr =
      mergedRouteData.where_it_goes ||
      (mergedRouteData.waypoints && mergedRouteData.waypoints.length >= 2
        ? mergedRouteData.waypoints.join(' → ')
        : undefined);

    const mapTok = signRouteMapToken({
      title,
      points: mapPoints,
      climbs: (mergedRouteData.segments ?? []).map((s) => ({ name: s.name })),
      distanceLabel: distLbl,
      elevationLabel: elevLbl,
      whereItGoes: whereStr,
    });
    routeMapUrl = `${baseUrl}/api/route-map/${mapTok}.png`;

    if (mapPoints.length >= 2) {
      const gpxTok = signRouteGpxToken({ title, points: mapPoints });
      gpxDownloadUrl = `${baseUrl}/api/route-gpx/${gpxTok}.gpx`;
    }
  }

  const prevSnap: WeatherSnapshot | null =
    pick?.morning_weather_snapshot ??
    event?.morning_weather_snapshot ??
    planDay?.morning_weather_snapshot ??
    null;

  const brief = buildPreRideBrief({
    date: targetDate,
    profile,
    activities,
    ride: {
      title,
      kind,
      organizer: pick?.organizer ?? null,
      start_time_local: startTimeLocal,
      start_location: startLocation,
      registration_url: pick?.registration_url ?? null,
      route_url: routeUrl,
      source_url: pick?.source_url ?? event?.source_url ?? null,
      workout_intent: pick?.workout_intent ?? planDay?.notes ?? null,
      workout_type: planDay?.workout_type ?? (event ? 'event' : 'long'),
      distance_m: distanceM,
      elevation_gain_m: elevationGainM,
      target_duration_min: planDay?.target_duration_min ?? est.durationMin,
      route_data: mergedRouteData,
    },
    prescription,
    weather,
    routeMapUrl,
    gpxDownloadUrl,
    previousWeatherSnapshot: prevSnap,
    checkMorningUpdate: input.check_morning_update,
  });

  const weatherSnapshot = weather ? buildWeatherSnapshot(weather) : null;
  if (targetDate === today) {
    const [obs, dLoad] = await Promise.all([
      store.listObservations({ primaryOnly: true, limit: 350 }),
      store.listDailyLoad(),
    ]);
    const todayReady = computeDailyReadiness({
      userId: store.userId,
      localDate: targetDate,
      observations: obs,
      todayPlan: planDay ?? null,
      dailyLoad: dLoad,
    });
    if (todayReady) {
      brief.readiness = todayReady;
    }
  }

  return {
    brief,
    weatherSnapshot,
    pickId: pick?.id ?? null,
    eventId: event?.id ?? null,
    alreadyBriefEmailed: Boolean(pick?.day_before_brief_sent_at || event?.day_before_brief_sent_at || planDay?.day_before_brief_sent_at),
  };
}
