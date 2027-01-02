import { computeEventFueling } from './plan';
import { resolveMetricBasis } from './prescription';
import type {
  ActivityRecord,
  MorningWeatherChange,
  PreRideBrief,
  RideOptionKind,
  RidePrescription,
  RideRouteData,
  RideWeatherWindow,
  RiderProfile,
  RoutePoint,
  UnitSystem,
  WeatherSnapshot,
  WorkoutType,
} from './types';

const METERS_PER_MILE = 1609.344;
const FT_PER_METER = 3.28084;
const KPH_PER_MPH = 1.609344;
const MPS_PER_MPH = 0.44704;

export function degreesToCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const norm = ((deg % 360) + 360) % 360;
  return dirs[Math.round(norm / 45) % 8];
}

/** Initial compass bearing (0-359 deg) from point A to point B. */
export function bearingBetweenPoints(a: RoutePoint, b: RoutePoint): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const phi1 = toRad(a.lat);
  const phi2 = toRad(b.lat);
  const dLon = toRad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/** Computes outward bearing (start -> midpoint) when a route has >= 2 points. */
export function computeRouteBearingDeg(points?: RoutePoint[] | null): number | null {
  if (!points || points.length < 2) return null;
  const midIdx = Math.max(1, Math.floor(points.length / 2));
  const start = points[0];
  const mid = points[midIdx];
  if (Math.abs(start.lat - mid.lat) < 0.0005 && Math.abs(start.lon - mid.lon) < 0.0005) {
    const end = points[points.length - 1];
    if (Math.abs(start.lat - end.lat) < 0.0005 && Math.abs(start.lon - end.lon) < 0.0005) return null;
    return Math.round(bearingBetweenPoints(start, end));
  }
  return Math.round(bearingBetweenPoints(start, mid));
}

function angularDiffDeg(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 540) % 360 - 180);
  return d;
}

/**
 * Translates meteorological wind direction (where wind blows FROM) against the route's outward bearing.
 * If wind blows FROM the same direction you are riding toward (diff <= 50 deg), it's a headwind out / tailwind back.
 */
export function describeWindRelativeToBearing(
  windFromDeg: number,
  windSpeedKmh: number,
  bearingOutDeg?: number | null
): string | null {
  if (bearingOutDeg == null || !Number.isFinite(bearingOutDeg) || windSpeedKmh < 10) return null;
  const diffOut = angularDiffDeg(windFromDeg, bearingOutDeg);
  if (diffOut <= 50) return 'Headwind on the way out, tailwind coming back — save a match early.';
  if (diffOut >= 130) return 'Tailwind on the way out, headwind coming back — keep something in reserve for the return.';
  return 'Mostly crosswind — stay sheltered in the pack and watch exposed stretches.';
}

export function parseClockMinutes(timeLocal?: string | null): number | null {
  if (!timeLocal) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(timeLocal.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

export function formatClockMinutes(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(norm / 60);
  const mm = norm % 60;
  const period = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, '0')} ${period}`;
}

export function formatClock24(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = Math.floor(norm / 60);
  const mm = norm % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatTemp(tempC: number, unit: UnitSystem): string {
  if (unit === 'imperial') return `${Math.round((tempC * 9) / 5 + 32)}°F`;
  return `${Math.round(tempC)}°C`;
}

export function formatWind(kmh: number, unit: UnitSystem): string {
  if (unit === 'imperial') return `${Math.round(kmh / KPH_PER_MPH)} mph`;
  return `${Math.round(kmh)} km/h`;
}

export function estimateRideDurationMin(input: {
  distanceM?: number | null;
  elevationGainM?: number | null;
  profile: RiderProfile;
  activities: ActivityRecord[];
  prescription?: RidePrescription | null;
  fallbackDurationMin?: number | null;
}): { durationMin: number; speedMps: number } {
  const basis = resolveMetricBasis(input.profile, input.activities);
  const distMi = input.distanceM && input.distanceM > 0 ? input.distanceM / METERS_PER_MILE : null;
  const elevFt = input.elevationGainM && input.elevationGainM > 0 ? input.elevationGainM * FT_PER_METER : 0;
  const isHilly = distMi != null && distMi > 0 ? elevFt / distMi >= 40 : false;

  let mph = isHilly ? basis.hillyCruiseMph : basis.flatCruiseMph;
  const pg = input.prescription?.recommended_pace_group;
  if (pg) {
    if (pg.min_mph != null && pg.max_mph != null) mph = (pg.min_mph + pg.max_mph) / 2;
    else if (pg.min_mph != null) mph = pg.min_mph + 0.5;
    else if (pg.max_mph != null) mph = Math.max(9, pg.max_mph - 1);
  }
  mph = Math.max(8, Math.min(25, mph));
  const speedMps = mph * MPS_PER_MPH;

  if (distMi != null && distMi > 0) {
    const rawMin = Math.round((distMi / mph) * 60);
    // Add modest stop/climb buffer (10% on rides >= 25 mi)
    const buffered = distMi >= 25 ? Math.round(rawMin * 1.1) : rawMin;
    return { durationMin: Math.max(30, buffered), speedMps };
  }
  return {
    durationMin: Math.max(30, input.fallbackDurationMin ?? 90),
    speedMps,
  };
}

export function buildWeatherSnapshot(weather: RideWeatherWindow, nowIso = new Date().toISOString()): WeatherSnapshot {
  return {
    temp_start_c: Math.round(weather.start.temp_c * 10) / 10,
    wind_max_kmh: Math.round(
      Math.max(weather.start.wind_speed_kmh, weather.midpoint.wind_speed_kmh, weather.finish.wind_speed_kmh) * 10
    ) / 10,
    precip_prob_max: Math.max(
      weather.start.precip_prob_pct,
      weather.midpoint.precip_prob_pct,
      weather.finish.precip_prob_pct
    ),
    fetched_at: nowIso,
  };
}

export function detectMaterialWeatherChange(
  previous: WeatherSnapshot | null | undefined,
  current: RideWeatherWindow | null | undefined,
  unit: UnitSystem = 'imperial'
): MorningWeatherChange {
  if (!previous || !current) {
    return { changed: false, summary: 'No prior weather baseline to compare.', reasons: [] };
  }
  const nowSnap = buildWeatherSnapshot(current);
  const reasons: string[] = [];

  const precipDelta = nowSnap.precip_prob_max - previous.precip_prob_max;
  if (precipDelta >= 25 || (previous.precip_prob_max < 25 && nowSnap.precip_prob_max >= 40)) {
    reasons.push(
      `Rain chance jumped from ${Math.round(previous.precip_prob_max)}% to ${Math.round(nowSnap.precip_prob_max)}% — pack a rain shell.`
    );
  }

  const windDelta = nowSnap.wind_max_kmh - previous.wind_max_kmh;
  if (windDelta >= 12 && nowSnap.wind_max_kmh >= 22) {
    reasons.push(
      `Wind picked up to ${formatWind(nowSnap.wind_max_kmh, unit)} (was ${formatWind(previous.wind_max_kmh, unit)}).`
    );
  }

  const tempDelta = nowSnap.temp_start_c - previous.temp_start_c;
  if (Math.abs(tempDelta) >= 5) {
    const dir = tempDelta < 0 ? 'colder' : 'warmer';
    reasons.push(
      `Start is ${dir} than last night’s forecast (${formatTemp(nowSnap.temp_start_c, unit)} vs ${formatTemp(previous.temp_start_c, unit)}).`
    );
  }

  if (reasons.length === 0) {
    return { changed: false, summary: 'Forecast is steady since last night — no kit changes needed.', reasons: [] };
  }
  return {
    changed: true,
    summary: `Morning weather update: ${reasons.join(' ')}`,
    reasons,
  };
}

function hasElectronicShifting(profile: RiderProfile): boolean {
  const gearStr = JSON.stringify(profile.gear ?? {}).toLowerCase();
  return /di2|etap|axs|eps|electronic/.test(gearStr);
}

function hasPowerMeter(profile: RiderProfile, activities: ActivityRecord[]): boolean {
  const gearStr = JSON.stringify(profile.gear ?? {}).toLowerCase();
  if (/power|stages|quarq|assioma|rally|vector|fc-rd+.*p|8100-p/.test(gearStr)) return true;
  return activities.some((a) => a.has_power);
}

function buildKitAdvice(weather: RideWeatherWindow | null, unit: UnitSystem, startMin: number, durationMin: number): string[] {
  if (!weather) {
    return ['Dress in breathable layers you can unzip as you warm up, and carry a packable wind vest.'];
  }
  const advice: string[] = [];
  const startFeel = weather.start.feels_like_c;
  const maxFeel = Math.max(weather.start.feels_like_c, weather.midpoint.feels_like_c, weather.finish.feels_like_c);
  const maxRain = Math.max(weather.start.precip_prob_pct, weather.midpoint.precip_prob_pct, weather.finish.precip_prob_pct);
  const maxWind = Math.max(weather.start.wind_speed_kmh, weather.midpoint.wind_speed_kmh, weather.finish.wind_speed_kmh);

  if (startFeel < 6) {
    advice.push(
      `Cold rollout (${formatTemp(startFeel, unit)} feels-like): thermal jersey + windproof jacket, tights or knee warmers, full-finger gloves, and toe covers.`
    );
  } else if (startFeel < 12) {
    advice.push(
      `Chilly start (${formatTemp(startFeel, unit)} feels-like) warming to ${formatTemp(maxFeel, unit)}: short-sleeve jersey with arm warmers, wind vest/gilet, and light gloves you can pocket later.`
    );
  } else if (startFeel < 18) {
    advice.push(
      `Mild start (${formatTemp(startFeel, unit)} feels-like) up to ${formatTemp(maxFeel, unit)}: jersey + bibs, optional light gilet for the first 30 min.`
    );
  } else {
    advice.push(
      `Warm ride (${formatTemp(startFeel, unit)}–${formatTemp(maxFeel, unit)} feels-like): lightweight jersey, vents open, sunscreen, and sunglasses.`
    );
  }

  if (maxRain >= 50) {
    advice.push(`Rain likely (${Math.round(maxRain)}%): waterproof shell, clear/amber lenses, and fenders if your bike takes them.`);
  } else if (maxRain >= 30) {
    advice.push(`Shower chance (${Math.round(maxRain)}%): pack a light rain shell in your middle pocket.`);
  }

  if (maxWind >= 22 && maxRain < 50) {
    advice.push(`Breezy (up to ${formatWind(maxWind, unit)}): fitted vest so nothing flaps in the wind.`);
  }

  const sunriseMin = parseClockMinutes(weather.sunrise_local);
  const sunsetMin = parseClockMinutes(weather.sunset_local);
  const finishMin = startMin + durationMin;
  const nearDark =
    (sunriseMin != null && startMin <= sunriseMin + 45) ||
    (sunsetMin != null && finishMin >= sunsetMin - 45);
  if (nearDark || maxRain >= 40) {
    advice.push('Front and rear daytime/low-light blinkies — rollout or finish is close to low light.');
  }

  return advice;
}

export interface BuildPreRideBriefInput {
  date: string;
  profile: RiderProfile;
  activities: ActivityRecord[];
  ride: {
    title: string;
    kind: RideOptionKind | 'event' | 'plan';
    organizer?: string | null;
    start_time_local?: string | null;
    start_location?: string | null;
    registration_url?: string | null;
    route_url?: string | null;
    source_url?: string | null;
    workout_intent?: string | null;
    workout_type?: WorkoutType;
    distance_m?: number | null;
    elevation_gain_m?: number | null;
    target_duration_min?: number | null;
    route_data?: RideRouteData | null;
  };
  prescription: RidePrescription | null;
  weather: RideWeatherWindow | null;
  routeMapUrl?: string | null;
  gpxDownloadUrl?: string | null;
  previousWeatherSnapshot?: WeatherSnapshot | null;
  checkMorningUpdate?: boolean;
}

export function buildPreRideBrief(input: BuildPreRideBriefInput): PreRideBrief {
  const unit: UnitSystem = input.profile.unit_system ?? 'imperial';
  const est = estimateRideDurationMin({
    distanceM: input.ride.distance_m,
    elevationGainM: input.ride.elevation_gain_m,
    profile: input.profile,
    activities: input.activities,
    prescription: input.prescription,
    fallbackDurationMin: input.ride.target_duration_min,
  });
  const durationMin = est.durationMin;
  const durationHrs = durationMin / 60;

  const isKeyRide =
    input.ride.kind === 'organized' ||
    input.ride.kind === 'club' ||
    input.ride.kind === 'event' ||
    input.ride.workout_type === 'long' ||
    input.ride.workout_type === 'event' ||
    durationMin >= 105;

  const hasExplicitStart = Boolean(parseClockMinutes(input.ride.start_time_local) != null);
  const startMin = parseClockMinutes(input.ride.start_time_local) ?? 8 * 60;

  // Bearing + headwind note
  const routeData = input.ride.route_data ?? null;
  const bearingOutDeg =
    routeData?.bearing_out_deg ?? computeRouteBearingDeg(routeData?.points);

  let weather = input.weather;
  if (weather && !weather.headwind_note && bearingOutDeg != null) {
    const hw = describeWindRelativeToBearing(
      weather.start.wind_direction_deg,
      Math.max(weather.start.wind_speed_kmh, weather.midpoint.wind_speed_kmh),
      bearingOutDeg
    );
    weather = { ...weather, headwind_note: hw };
  }

  // Key climbs & refill stops
  const keyClimbs = (routeData?.segments ?? []).slice(0, 5).map((s) => {
    const distVal =
      unit === 'metric'
        ? s.distance_km ?? (s.distance_mi != null ? Math.round(s.distance_mi * KPH_PER_MPH * 10) / 10 : null)
        : s.distance_mi ?? (s.distance_km != null ? Math.round((s.distance_km / KPH_PER_MPH) * 10) / 10 : null);
    const markerLabel = distVal != null ? `${distVal} ${unit === 'metric' ? 'km' : 'mi'}` : null;
    const gradeLabel = s.grade_pct != null ? `${s.grade_pct}% avg` : null;
    return { name: s.name, marker_label: markerLabel, grade_label: gradeLabel };
  });

  const refillStops = (routeData?.refill_stops ?? []).slice(0, 5).map((r) => {
    const distVal =
      unit === 'metric'
        ? r.distance_km ?? (r.distance_mi != null ? Math.round(r.distance_mi * KPH_PER_MPH * 10) / 10 : null)
        : r.distance_mi ?? (r.distance_km != null ? Math.round((r.distance_km / KPH_PER_MPH) * 10) / 10 : null);
    const markerLabel = distVal != null ? `${unit === 'metric' ? 'km' : 'mi'} ${distVal}` : null;
    return { name: r.name, marker_label: markerLabel, notes: r.notes ?? null };
  });

  // Kit advice
  const kitAdvice = buildKitAdvice(weather, unit, startMin, durationMin);

  // Morning timing
  const preStartLeadMin = durationMin >= 120 || input.ride.kind === 'organized' || input.ride.kind === 'event' ? 165 : 105;
  const wakeMin = startMin - preStartLeadMin;
  const breakfastMin = startMin - (durationMin >= 120 ? 150 : 90);
  const leaveMin = input.ride.start_location ? startMin - 35 : null;
  const sleepMin = wakeMin - 8 * 60;

  // Night before
  const fueling = computeEventFueling(input.profile.weight_kg, Math.max(1, durationHrs));
  const dinnerCarbsCue =
    durationMin >= 150
      ? `Carb-forward dinner (~1.5–2 g/kg): pasta, rice bowl, or roasted potatoes with lean protein; keep fiber & heavy fat modest.`
      : durationMin >= 90
        ? `Normal balanced dinner with an extra scoop of rice, pasta, or bread so glycogen starts full.`
        : `Normal balanced dinner — no special carb-load needed for a shorter ride.`;

  const hydrationCue =
    durationMin >= 120
      ? 'Sip 500 ml water with a pinch of salt or an electrolyte tab this evening; stage your bottles tonight.'
      : 'Drink a glass of water with dinner and fill your bottle tonight.';

  // Bike check (only mention electronic shifting / power meter when rider actually has them)
  const bikeCheck: string[] = [];
  const elec = hasElectronicShifting(input.profile);
  const pm = hasPowerMeter(input.profile, input.activities);
  if (elec && pm) {
    bikeCheck.push('Charge electronic shifting (Di2/eTap) and power meter batteries tonight.');
  } else if (elec) {
    bikeCheck.push('Check and top off electronic shifting battery tonight.');
  } else if (pm) {
    bikeCheck.push('Check power meter battery / charge tonight.');
  }
  bikeCheck.push('Set tire pressure in the morning (check tread for glass or cuts tonight).');
  if (kitAdvice.some((k) => k.toLowerCase().includes('light') || k.toLowerCase().includes('blink'))) {
    bikeCheck.push('Charge front and rear lights.');
  }
  bikeCheck.push(
    durationMin >= 120
      ? 'Prep 2 bottles (water + carb/electrolyte mix) and pack ride food in pockets.'
      : 'Prep 1–2 bottles and a pocket snack.'
  );
  bikeCheck.push('Check saddle bag: spare tube or tubeless plugs, CO2/mini-pump, tire levers, and multitool.');

  // Warm-up matched to ride
  let warmUp: string;
  if (input.ride.kind === 'organized' || input.ride.kind === 'club' || input.ride.kind === 'event') {
    warmUp =
      'Arrive 15 min early; spin 10 min easy before rollout with two 20–30 s high-cadence openers so a brisk group start doesn’t spike your legs.';
  } else if (input.ride.workout_type === 'hard' || input.ride.workout_type === 'moderate') {
    warmUp = '15 min progressive spin in Z1→Z2 with three 1 min cadence builds before the first effort.';
  } else {
    warmUp = 'Ease into the first 15 min in Z1–low Z2 and let cadence settle around 85–90 rpm.';
  }

  // On-bike fueling (add sodium explicitly in warm weather >= 21°C / 70°F)
  const peakTempC = weather
    ? Math.max(weather.start.temp_c, weather.midpoint.temp_c, weather.finish.temp_c)
    : 15;
  const carbsGHr = durationMin < 75 ? 30 : fueling.on_bike_carbs_g_hr;
  const fluidMlHr = peakTempC >= 24 ? Math.max(700, fueling.fluid_ml_hr + 150) : peakTempC >= 20 ? Math.max(600, fueling.fluid_ml_hr + 50) : fueling.fluid_ml_hr;
  const sodiumMgHr = peakTempC >= 21 ? (peakTempC >= 26 ? 750 : 500) : null;
  const timingCues =
    durationMin >= 90
      ? `Start sipping at 15 min and take your first carbs by 25 min; aim for ~${carbsGHr} g/hr every 25–30 min so you stay ahead of fatigue.`
      : 'Sip every 15–20 min; one gel or half a bar mid-ride if energy dips.';

  const morningWeatherChange =
    input.checkMorningUpdate && input.previousWeatherSnapshot
      ? detectMaterialWeatherChange(input.previousWeatherSnapshot, weather, unit)
      : null;

  return {
    date: input.date,
    unit_system: unit,
    is_key_ride: isKeyRide,
    ride: {
      title: input.ride.title,
      kind: input.ride.kind,
      organizer: input.ride.organizer ?? null,
      start_time_local: input.ride.start_time_local ?? null,
      start_location: input.ride.start_location ?? null,
      registration_url: input.ride.registration_url ?? null,
      route_url: input.ride.route_url ?? null,
      source_url: input.ride.source_url ?? null,
      workout_intent: input.ride.workout_intent ?? null,
    },
    route: {
      distance_m: input.ride.distance_m ?? null,
      elevation_gain_m: input.ride.elevation_gain_m ?? null,
      expected_duration_min: durationMin,
      expected_speed_mps: est.speedMps,
      key_climbs: keyClimbs,
      refill_stops: refillStops,
      where_it_goes:
        routeData?.where_it_goes?.trim() ||
        (routeData?.waypoints && routeData.waypoints.length >= 2
          ? routeData.waypoints.join(' → ')
          : null),
      waypoints: (routeData?.waypoints ?? []).filter(Boolean),
      missing_route_details: !(input.ride.distance_m && input.ride.distance_m > 0),
      has_map: Boolean(input.routeMapUrl),
      route_map_url: input.routeMapUrl ?? null,
      gpx_download_url: input.gpxDownloadUrl ?? null,
      bearing_out_deg: bearingOutDeg,
    },
    prescription: input.prescription,
    weather,
    kit_advice: kitAdvice,
    night_before: {
      dinner_carbs_cue: dinnerCarbsCue,
      hydration_cue: hydrationCue,
      sleep_target_local: hasExplicitStart ? formatClockMinutes(sleepMin) : `~8 h before rollout (${formatClockMinutes(sleepMin)} for an 8:00 AM start)`,
    },
    bike_check: bikeCheck,
    morning: {
      wake_time_local: hasExplicitStart ? formatClockMinutes(wakeMin) : '2–2.5 h before rollout',
      breakfast_time_local: hasExplicitStart ? formatClockMinutes(breakfastMin) : '2–3 h before rollout',
      breakfast_examples:
        durationMin >= 120
          ? 'Oatmeal with banana & honey, toast with peanut butter & jam, or rice with eggs + coffee.'
          : 'Toast with jam or banana + coffee, light and easy to digest.',
      leave_time_local: leaveMin != null && hasExplicitStart ? formatClockMinutes(leaveMin) : null,
    },
    warm_up: warmUp,
    on_bike_fueling: {
      carbs_g_hr: carbsGHr,
      fluid_ml_hr: fluidMlHr,
      sodium_mg_hr: sodiumMgHr,
      timing_cues: timingCues,
    },
    morning_weather_change: morningWeatherChange,
  };
}

export function buildPreRideBriefSummaryText(brief: PreRideBrief): string {
  const u = brief.unit_system;
  const parts: string[] = [];

  const headerBits = [brief.ride.title, brief.date];
  if (brief.ride.start_time_local) headerBits.push(`rollout ${brief.ride.start_time_local}`);
  if (brief.ride.start_location) headerBits.push(`from ${brief.ride.start_location}`);
  parts.push(`Pre-ride brief: ${headerBits.join(' · ')}.`);

  if (brief.route.distance_m) {
    const dist =
      u === 'metric'
        ? `${(brief.route.distance_m / 1000).toFixed(1)} km`
        : `${(brief.route.distance_m / METERS_PER_MILE).toFixed(1)} mi`;
    const elev = brief.route.elevation_gain_m
      ? u === 'metric'
        ? `, +${Math.round(brief.route.elevation_gain_m)} m`
        : `, +${Math.round(brief.route.elevation_gain_m * FT_PER_METER)} ft`
      : '';
    const durH = Math.floor(brief.route.expected_duration_min / 60);
    const durM = brief.route.expected_duration_min % 60;
    const durStr = durH > 0 ? `${durH}h ${durM}m` : `${durM}m`;
    const whereStr = brief.route.where_it_goes ? ` · Where it goes: ${brief.route.where_it_goes}` : '';
    parts.push(`Route: ${dist}${elev} (est. ${durStr})${whereStr}.`);
  } else {
    parts.push(`Route: est. ${brief.route.expected_duration_min} min (distance not saved yet — pull distance, climbing, and RideWithGPS/Strava route link from the event page and call update_ride_details).`);
  }
  if (brief.route.key_climbs.length > 0) {
    parts.push(`Climbs: ${brief.route.key_climbs.map((c) => [c.name, c.marker_label, c.grade_label].filter(Boolean).join(' ')).join('; ')}.`);
  }
  if (brief.route.refill_stops.length > 0) {
    parts.push(`Regroup/refill: ${brief.route.refill_stops.map((r) => [r.name, r.marker_label].filter(Boolean).join(' (') + (r.marker_label ? ')' : '')).join(', ')}.`);
  }
  if (brief.route.gpx_download_url || brief.ride.route_url) {
    parts.push(`Garmin/GPX: ${brief.route.gpx_download_url || brief.ride.route_url}`);
  }

  if (brief.prescription) {
    const pg = brief.prescription.recommended_pace_group
      ? `Group: ${brief.prescription.recommended_pace_group.name} (${brief.prescription.recommended_pace_group.speed_range}). `
      : '';
    const guard = brief.prescription.guardrails[0] ? ` ${brief.prescription.guardrails[0]}` : '';
    parts.push(`How to ride: ${pg}${brief.prescription.headline}.${guard}`);
  }

  if (brief.weather) {
    const w = brief.weather;
    const hw = w.headwind_note ? ` ${w.headwind_note}` : '';
    parts.push(
      `Weather (${w.location_label}): Start ${w.start.time_local} ${formatTemp(w.start.temp_c, u)} (wind ${formatWind(w.start.wind_speed_kmh, u)} ${w.start.wind_cardinal}, ${w.start.precip_prob_pct}% rain) → Mid ${w.midpoint.time_local} ${formatTemp(w.midpoint.temp_c, u)} → Finish ${w.finish.time_local} ${formatTemp(w.finish.temp_c, u)}.${hw}`
    );
  }

  if (brief.kit_advice.length > 0) {
    parts.push(`Kit: ${brief.kit_advice.join(' ')}`);
  }
  parts.push(`Tonight: ${brief.night_before.dinner_carbs_cue} Sleep by ${brief.night_before.sleep_target_local}.`);
  parts.push(`Bike check: ${brief.bike_check.slice(0, 3).join(' ')}`);
  parts.push(
    `Morning: Wake ${brief.morning.wake_time_local}, breakfast ${brief.morning.breakfast_time_local}${brief.morning.leave_time_local ? `, leave by ${brief.morning.leave_time_local}` : ''}. Warm-up: ${brief.warm_up}`
  );
  const sod = brief.on_bike_fueling.sodium_mg_hr ? `, ~${brief.on_bike_fueling.sodium_mg_hr} mg sodium/hr` : '';
  parts.push(
    `Fueling: ~${brief.on_bike_fueling.carbs_g_hr} g carbs/hr, ~${brief.on_bike_fueling.fluid_ml_hr} ml/hr fluid${sod}. ${brief.on_bike_fueling.timing_cues}`
  );
  return parts.join(' | ');
}
