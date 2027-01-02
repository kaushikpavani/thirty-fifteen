/**
 * Free weather, daylight & respectful reverse-geocoding helpers:
 * - Open-Meteo (free, no API key) for daily + hourly start/midpoint/finish ride weather.
 * - Nominatim (free, cached, polite User-Agent) for plain-English "where it goes" waypoints.
 */

import {
  degreesToCardinal,
  describeWindRelativeToBearing,
  formatClock24,
  parseClockMinutes,
  type RideWeatherWindow,
  type RoutePoint,
  type WeatherPointForecast,
} from '@pedalcrew/coach-core';

export interface CityDayForecast {
  city: string;
  date: string;
  temp_max_c: number;
  temp_min_c: number;
  precip_prob_max: number;
  wind_max_kmh: number;
  sunrise: string;
  sunset: string;
}

const geoCache = new Map<string, { lat: number; lon: number; name: string } | null>();
const reverseGeoCache = new Map<string, string | null>();

async function geocodeCity(
  city: string,
  fetchFn: typeof fetch = fetch
): Promise<{ lat: number; lon: number; name: string } | null> {
  const key = city.trim().toLowerCase();
  if (!key) return null;
  if (geoCache.has(key)) return geoCache.get(key) ?? null;
  try {
    // Open-Meteo geocoder works best with city name before comma if full "City, ST" fails
    const tryQuery = async (q: string) => {
      const res = await fetchFn(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=3&language=en&format=json`
      );
      if (!res.ok) return null;
      const body = (await res.json()) as {
        results?: Array<{ latitude: number; longitude: number; name: string; admin1?: string }>;
      };
      return body.results ?? null;
    };

    let results = await tryQuery(city.trim());
    if ((!results || results.length === 0) && city.includes(',')) {
      const [cityPart, regionPart] = city.split(',').map((s) => s.trim());
      results = await tryQuery(cityPart);
      if (results && regionPart) {
        const regLower = regionPart.toLowerCase();
        const match = results.find(
          (r) => r.admin1?.toLowerCase().startsWith(regLower) || (regLower === 'wa' && r.admin1 === 'Washington')
        );
        if (match) results = [match];
      }
    }
    const place = results?.[0];
    const resolved = place ? { lat: place.latitude, lon: place.longitude, name: place.name } : null;
    geoCache.set(key, resolved);
    return resolved;
  } catch {
    return null;
  }
}

export async function fetchCityForecast(
  city: string,
  dateIso: string,
  fetchFn: typeof fetch = fetch
): Promise<CityDayForecast | null> {
  if (!city.trim()) return null;
  try {
    const place = await geocodeCity(city, fetchFn);
    if (!place) return null;

    const wxRes = await fetchFn(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset&timezone=auto&start_date=${dateIso}&end_date=${dateIso}`
    );
    if (!wxRes.ok) return null;
    const wx = (await wxRes.json()) as {
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_probability_max?: number[];
        wind_speed_10m_max?: number[];
        sunrise?: string[];
        sunset?: string[];
      };
    };
    if (!wx.daily?.temperature_2m_max?.length) return null;
    return {
      city: place.name,
      date: dateIso,
      temp_max_c: wx.daily.temperature_2m_max[0],
      temp_min_c: wx.daily.temperature_2m_min?.[0] ?? wx.daily.temperature_2m_max[0],
      precip_prob_max: wx.daily.precipitation_probability_max?.[0] ?? 0,
      wind_max_kmh: wx.daily.wind_speed_10m_max?.[0] ?? 0,
      sunrise: wx.daily.sunrise?.[0] ?? '',
      sunset: wx.daily.sunset?.[0] ?? '',
    };
  } catch {
    return null;
  }
}

export interface FetchHourlyRideWeatherInput {
  lat?: number | null;
  lon?: number | null;
  city?: string | null;
  locationLabel?: string | null;
  dateIso: string;
  startTimeLocal?: string | null;
  durationMin: number;
  bearingOutDeg?: number | null;
  fetchFn?: typeof fetch;
}

function hhmmFromIso(iso?: string | null): string | null {
  if (!iso) return null;
  const m = /T(\d{2}:\d{2})/.exec(iso);
  return m ? m[1] : null;
}

export async function fetchHourlyRideWeather(
  input: FetchHourlyRideWeatherInput
): Promise<RideWeatherWindow | null> {
  const fetchFn = input.fetchFn ?? fetch;
  try {
    let lat = input.lat ?? null;
    let lon = input.lon ?? null;
    let label = input.locationLabel?.trim() || input.city?.trim() || '';

    if ((lat == null || lon == null) && input.city?.trim()) {
      const place = await geocodeCity(input.city, fetchFn);
      if (!place) return null;
      lat = place.lat;
      lon = place.lon;
      if (!label) label = place.name;
    }
    if (lat == null || lon == null) return null;
    if (!label) label = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&hourly=temperature_2m,apparent_temperature,precipitation_probability,wind_speed_10m,wind_direction_10m` +
      `&daily=sunrise,sunset&timezone=auto&start_date=${input.dateIso}&end_date=${input.dateIso}`;

    const res = await fetchFn(url);
    if (!res.ok) return null;
    const body = (await res.json()) as {
      hourly?: {
        time?: string[];
        temperature_2m?: number[];
        apparent_temperature?: number[];
        precipitation_probability?: number[];
        wind_speed_10m?: number[];
        wind_direction_10m?: number[];
      };
      daily?: {
        sunrise?: string[];
        sunset?: string[];
      };
    };

    const times = body.hourly?.time ?? [];
    if (times.length === 0) return null;

    const startMin = parseClockMinutes(input.startTimeLocal) ?? 8 * 60;
    const durMin = Math.max(30, input.durationMin || 120);
    const midMin = Math.min(23 * 60 + 30, startMin + Math.round(durMin / 2));
    const finMin = Math.min(23 * 60 + 45, startMin + durMin);

    const pickPoint = (labelKey: 'Start' | 'Midpoint' | 'Finish', targetMin: number): WeatherPointForecast => {
      const hourIdx = Math.max(0, Math.min(times.length - 1, Math.round(targetMin / 60)));
      const temp = body.hourly?.temperature_2m?.[hourIdx] ?? 12;
      const feels = body.hourly?.apparent_temperature?.[hourIdx] ?? temp;
      const wind = body.hourly?.wind_speed_10m?.[hourIdx] ?? 0;
      const windDir = body.hourly?.wind_direction_10m?.[hourIdx] ?? 0;
      const precip = body.hourly?.precipitation_probability?.[hourIdx] ?? 0;
      return {
        label: labelKey,
        time_local: formatClock24(targetMin),
        temp_c: Math.round(temp * 10) / 10,
        feels_like_c: Math.round(feels * 10) / 10,
        wind_speed_kmh: Math.round(wind * 10) / 10,
        wind_direction_deg: Math.round(windDir),
        wind_cardinal: degreesToCardinal(windDir),
        precip_prob_pct: Math.round(precip),
      };
    };

    const start = pickPoint('Start', startMin);
    const midpoint = pickPoint('Midpoint', midMin);
    const finish = pickPoint('Finish', finMin);
    const headwindNote = describeWindRelativeToBearing(
      start.wind_direction_deg,
      Math.max(start.wind_speed_kmh, midpoint.wind_speed_kmh),
      input.bearingOutDeg
    );

    return {
      location_label: label,
      date: input.dateIso,
      sunrise_local: hhmmFromIso(body.daily?.sunrise?.[0]),
      sunset_local: hhmmFromIso(body.daily?.sunset?.[0]),
      start,
      midpoint,
      finish,
      headwind_note: headwindNote,
    };
  } catch {
    return null;
  }
}

/**
 * Respectfully reverse-geocodes up to 3–4 sampled route points via Nominatim (with an in-memory cache
 * keyed to ~1 km cells) to build a plain-English "where it goes" waypoint list.
 */
export async function deriveWaypointsFromPoints(
  points: RoutePoint[],
  startLocation?: string | null,
  fetchFn: typeof fetch = fetch
): Promise<string[]> {
  if (!points || points.length < 2) return startLocation ? [startLocation] : [];

  const sampleIndices = Array.from(
    new Set([
      0,
      Math.floor(points.length * 0.33),
      Math.floor(points.length * 0.55),
      points.length - 1,
    ])
  ).filter((i) => i >= 0 && i < points.length);

  const names: string[] = [];
  let fetchedCount = 0;

  for (let idx = 0; idx < sampleIndices.length; idx++) {
    const ptIdx = sampleIndices[idx];
    if (ptIdx === 0 && startLocation?.trim()) {
      names.push(startLocation.trim());
      continue;
    }
    const pt = points[ptIdx];
    const cacheKey = `${pt.lat.toFixed(2)},${pt.lon.toFixed(2)}`;
    let placeName: string | null = null;
    if (reverseGeoCache.has(cacheKey)) {
      placeName = reverseGeoCache.get(cacheKey) ?? null;
    } else if (fetchedCount < 3) {
      fetchedCount++;
      try {
        const res = await fetchFn(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${pt.lat.toFixed(4)}&lon=${pt.lon.toFixed(4)}&zoom=13`,
          {
            headers: { 'User-Agent': 'PedalCrew/1.0 (https://heypedalcrew.com; coach@mail.heypedalcrew.com)' },
          }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            address?: {
              suburb?: string;
              town?: string;
              city?: string;
              village?: string;
              hamlet?: string;
              road?: string;
            };
          };
          const a = data.address;
          placeName = a?.town || a?.city || a?.village || a?.suburb || a?.hamlet || a?.road || null;
        }
      } catch {
        placeName = null;
      }
      reverseGeoCache.set(cacheKey, placeName);
    }

    if (placeName && names[names.length - 1] !== placeName) {
      names.push(placeName);
    }
  }

  // Close loop nicely if end is within ~1.5 km of start
  const first = points[0];
  const last = points[points.length - 1];
  const isLoop = Math.hypot(first.lat - last.lat, first.lon - last.lon) < 0.015;
  if (isLoop && startLocation?.trim() && names.length >= 2 && names[names.length - 1] !== startLocation.trim()) {
    names.push(startLocation.trim());
  }

  return names;
}
